import test from "node:test";
import assert from "node:assert/strict";
import { MAX_EVENTS_PER_TURN } from "../src/engine/events.js";
import {
  createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, eligibleEvents, pickEvent,
  scheduleEvent, checkCondition, serialize, EVENT_MAP,
} from "../src/engine/index.js";
import { EVENTS } from "../src/data/events/index.js";
import { validateEvents } from "../src/engine/validate.js";
import { COUNTRIES } from "../src/data/countries.js";
import { mem } from "../src/engine/state.js";
import { eventWeight } from "../src/engine/events.js";
import { scheduledEvents } from "../src/engine/index.js";

const countryIds = Object.keys(COUNTRIES);
const ids = (S) => eligibleEvents(S).map((e) => e.id);

function force(S, id) { S.pendingEvent = id; }
const pickAvailable = (S, pref = 0) => {
  const v = choiceViews(S, getPendingEvent(S));
  return (v[Math.min(pref, v.length - 1)].available ? v[Math.min(pref, v.length - 1)] : v.find((x) => x.available)).index;
};

test("事件資料通過驗證器（id、數值鍵、旗標、連鎖目標都自洽）", () => {
  const errors = validateEvents(EVENTS, { countryIds });
  assert.deepEqual(errors, []);
});

test("驗證器真的抓得到錯誤", () => {
  const bad = [
    { id: "a", category: "economy", title: "t", text: "x", weight: 5,
      conditions: [{ flag: "never_set" }, { stat: "gdpp", lt: 5 }],
      choices: [{ label: "l", effects: { budgett: 1 }, trigger: [{ event: "ghost" }] }] },
    { id: "a", category: "nope", title: "t", text: "x", weight: 0, choices: [] },
  ];
  const text = validateEvents(bad, { countryIds }).join("\n");
  for (const needle of ["id 有重複", "never_set", "gdpp", "budgett", "ghost", "category", "至少要有一個選項", "永遠不會出現"]) {
    assert.ok(text.includes(needle), `應偵測到：${needle}\n${text}`);
  }
});

test("內容規模：至少 40 個事件，且每個國家都有專屬事件", () => {
  assert.ok(EVENTS.length >= 40, `目前 ${EVENTS.length}`);
  for (const id of countryIds) assert.ok(EVENTS.some((e) => e.countries?.includes(id)), `${id} 沒有專屬事件`);
});

test("條件：數值、關係、旗標、已發生事件、anyOf / not", () => {
  const S = createGame({ seed: 1 });
  const c = country(S);
  c.gdp = 40; S.tension = 80;
  assert.ok(checkCondition(S, { stat: "gdp", lt: 50 }));
  assert.ok(!checkCondition(S, { stat: "gdp", gte: 50 }));
  assert.ok(checkCondition(S, { stat: "tension", gte: 70, lte: 90 }));
  assert.ok(checkCondition(S, { relation: "usa", gte: 70 }));
  assert.ok(!checkCondition(S, { relation: "taiwan", gte: 0 }), "對自己的關係不存在，視為不成立");
  assert.ok(!checkCondition(S, { flag: "x" }));
  mem(S).flags.x = 1;
  assert.ok(checkCondition(S, { flag: "x" }) && !checkCondition(S, { noFlag: "x" }));
  assert.ok(checkCondition(S, { anyOf: [{ flag: "nope" }, { stat: "gdp", lt: 50 }] }));
  assert.ok(checkCondition(S, { not: { flag: "nope" } }));
  mem(S).seen.trade_slowdown = { turn: 3, choice: 1 };
  S.turn = 5;
  // within 以「月」書寫，換算成季：6 個月 = 2 季、3 個月 = 1 季
  assert.ok(checkCondition(S, { seen: "trade_slowdown", within: 6 }));
  assert.ok(!checkCondition(S, { seen: "trade_slowdown", within: 3 }));
  assert.ok(checkCondition(S, { chose: "trade_slowdown", choice: 1 }));
  assert.ok(!checkCondition(S, { chose: "trade_slowdown", choice: 0 }));
  assert.throws(() => checkCondition(S, { bogus: 1 }));
});

test("條件決定事件池：高緊張才會出現危機升高事件、低緊張才有緩和契機", () => {
  const S = createGame({ seed: 1 });
  S.tension = 20;
  assert.ok(!ids(S).includes("crisis_escalation_spiral"));
  assert.ok(ids(S).includes("detente_opportunity"));
  S.tension = 85;
  assert.ok(ids(S).includes("crisis_escalation_spiral"));
  assert.ok(!ids(S).includes("detente_opportunity"));
});

test("國別事件只會出現在對應國家", () => {
  for (const player of countryIds) {
    const S = createGame({ seed: 2, player });
    S.tension = 60; country(S).trade = 70; country(S).approval = 50;
    for (const ev of eligibleEvents(S)) {
      if (ev.countries) assert.ok(ev.countries.includes(player), `${ev.id} 不該出現在 ${player}`);
    }
  }
  const tw = createGame({ seed: 2, player: "taiwan" });
  const us = createGame({ seed: 2, player: "usa" });
  assert.ok(ids(tw).includes("tw_civil_resilience") && !ids(us).includes("tw_civil_resilience"));
});

test("冷卻：剛發生的事件在冷卻期內不會再被抽到，期滿後可再出現", () => {
  const S = createGame({ seed: 3 });
  S.tension = 20;
  assert.ok(ids(S).includes("detente_opportunity"));
  mem(S).seen.detente_opportunity = { turn: S.turn, choice: 0 };
  assert.ok(!ids(S).includes("detente_opportunity"));
  S.turn += 7;
  assert.ok(!ids(S).includes("detente_opportunity"));
  S.turn += 1; // 隨機事件至少隔 MIN_REPEAT_GAP 24 個月 = 8 季（比事件自己的 cooldown 12 個月長）
  assert.ok(ids(S).includes("detente_opportunity"));
});

test("once：發生過就不再出現", () => {
  const S = createGame({ seed: 3 });
  assert.ok(ids(S).includes("tech_investment_opportunity"));
  mem(S).seen.tech_investment_opportunity = { turn: 1, choice: 0 };
  S.turn += 500;
  assert.ok(!ids(S).includes("tech_investment_opportunity"));
});

test("weight 0 的連鎖專用事件不會被隨機抽到", () => {
  const S = createGame({ seed: 4 });
  S.tension = 80;
  for (const id of ["debt_review", "tech_dividend", "hotline_followup", "civil_unrest_escalation"]) {
    assert.ok(!ids(S).includes(id), id);
  }
});

test("選項的 requires：條件不足時不可選、被拒絕且不改變狀態", () => {
  const S = createGame({ seed: 5 });
  country(S).budget = 5;
  force(S, "natural_disaster");
  const v = choiceViews(S, getPendingEvent(S));
  assert.equal(v[0].available, false);
  assert.match(v[0].requiresText, /財政/);
  const before = serialize(S);
  const r = resolveEvent(S, 0);
  assert.equal(r.ok, false);
  assert.equal(serialize(S), before);
  assert.ok(resolveEvent(S, 2).ok);
});

test("旗標：選項會設定與清除旗標，並影響事件權重", () => {
  const S = createGame({ seed: 6 });
  S.tension = 60;
  force(S, "cyber_incident");
  const w0 = (() => { const ev = EVENT_MAP.cyber_incident; return eligibleEvents(S).includes(ev); })();
  assert.ok(w0);
  assert.ok(resolveEvent(S, 0).ok);
  assert.ok("cyber_hardening" in mem(S).flags);
  assert.equal(mem(S).seen.cyber_incident.choice, 0);
});

test("連鎖：發債 → 六個月（兩季）後必定出現債務檢討；處理後旗標被清除", () => {
  const S = createGame({ seed: 7 });
  S.politics.electionDelay = 999; // 只驗連鎖時程，不讓選舉提早結束這一局
  force(S, "fiscal_pressure");
  assert.ok(resolveEvent(S, 2).ok);
  assert.ok("debt_burden" in mem(S).flags);
  assert.equal(mem(S).queue.length, 1);
  assert.equal(mem(S).queue[0].event, "debt_review");

  let fired = null, turnsTaken = 0;
  while (!fired && turnsTaken < 20) {
    assert.ok(endTurn(S).ok); turnsTaken++;
    for (let g = 0; S.pendingEvent && g < 8 && !fired; g++) {
      if (S.pendingEvent === "debt_review") fired = S.pendingEvent;
      else assert.ok(resolveEvent(S, pickAvailable(S)).ok);
    }
  }
  assert.equal(fired, "debt_review");
  assert.ok(turnsTaken >= 2 && turnsTaken <= 4, `應在第 2 季起觸發（同季事件太多會順延），實際 ${turnsTaken}`);
  assert.ok(resolveEvent(S, 0).ok);
  assert.ok(!("debt_burden" in mem(S).flags));
  assert.ok(!mem(S).queue.some((q) => q.event === "debt_review"), "已處理的連鎖不應殘留在佇列");
});

test("連鎖具有機率：chance 小於 1 時有時不觸發（由種子決定，可重現）", () => {
  let triggered = 0, skipped = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const S = createGame({ seed });
    force(S, "protest_wave");
    resolveEvent(S, 2); // 強硬處理 → 70% 觸發
    if (mem(S).queue.length) triggered++; else skipped++;
  }
  assert.ok(triggered > 100 && skipped > 20, `triggered=${triggered} skipped=${skipped}`);
});

test("random 結果：兩種結局都可能出現，且文字寫入紀錄", () => {
  const texts = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const S = createGame({ seed });
    force(S, "natural_disaster");
    const r = resolveEvent(S, 1);
    texts.add(r.outcomeText);
    assert.ok(S.log[0].includes(r.outcomeText));
  }
  assert.ok(texts.size === 2, [...texts].join("|"));
});

test("效果中的 relations.X 會改變關係；對象是自己時略過而不報錯", () => {
  const S = createGame({ seed: 9, player: "usa" });
  force(S, "natural_disaster");
  const jp0 = country(S).relations.japan;
  assert.ok(resolveEvent(S, 1).ok); // relations.usa 對美國玩家不存在 → 略過
  assert.equal(country(S).relations.japan, Math.min(100, jp0 + 2));
});

test("敘事記憶各國獨立：切換國家不會共用旗標與冷卻", () => {
  const S = createGame({ seed: 10 });
  mem(S).flags.strategic_reserve = 1;
  S.player = "japan";
  assert.ok(!("strategic_reserve" in mem(S).flags));
});

test("事件有機率落空（平靜回合），且後續事件不受機率影響", () => {
  const S = createGame({ seed: 11 });
  S.month = 6; // 排程事件本來就不受機率影響：第二季唯一的排程事件（五月世衛大會）先標成冷卻中
  mem(S).seen.side_dip_wha = { turn: Infinity, choice: 0 };
  let calm = 0, busy = 0;
  for (let i = 0; i < 400; i++) { S.turn++; (pickEvent(S) ? busy++ : calm++); }
  assert.ok(calm > 10 && busy > 250, `calm=${calm} busy=${busy}`);
  scheduleEvent(S, "hotline_followup", 1);
  S.turn += 1;
  assert.equal(pickEvent(S).id, "hotline_followup");
});

/** 大選前一季讓台灣玩家的政黨大幅領先，留任總統：這裡驗的是總統任內的事件池，不是選舉勝負。 */
const holdOffice = (S) => { if (S.player === "taiwan" && S.electionIn <= 1) Object.assign(S.countries.taiwan.polls.truth, { vote_hc: 90, vote_ca: 5, vote_xs: 5 }); };

test("長期模擬：四個國家各跑數百回合不出錯、數值不越界，且絕大多數事件都有可能到達", () => {
  const fired = new Set();
  // 輪流把數值推向各種極端，模擬玩家走到不同局面；並優先選能觸發「尚未見過的連鎖」的選項
  const profiles = [
    { tension: 20, world: 80, budget: 70, stability: 80, readiness: 80, approval: 70, legitimacy: 75, trade: 80, gdp: 80, usa: 80 },
    { tension: 50, world: 40, budget: 10, stability: 40, readiness: 50, approval: 35, legitimacy: 45, trade: 55, gdp: 55, usa: 55 },
    { tension: 85, world: 60, budget: 40, stability: 60, readiness: 60, approval: 50, legitimacy: 60, trade: 65, gdp: 65, usa: 60 },
    { tension: 40, world: 72, budget: 55, stability: 65, readiness: 55, approval: 58, legitimacy: 50, trade: 70, gdp: 62, usa: 50 },
  ];
  const coverageChoice = (S) => {
    const views = choiceViews(S, getPendingEvent(S));
    const ev = getPendingEvent(S);
    const unseen = (t) => !fired.has(t.event);
    const good = views.find((v) => v.available && (ev.choices[v.index].trigger ?? []).some(unseen));
    return (good ?? views.find((v) => v.available && ((S.turn + v.index) % 2 === 0)) ?? views.find((v) => v.available)).index;
  };
  for (const player of countryIds) {
    for (let run = 0; run < 3; run++) {
      const noStory = (G) => ((G.story = null), G); // 這裡驗證舊事件池可達；主軸 v2 事件另由 story.test.js 驗證
      let S = noStory(createGame({ seed: 100 + countryIds.indexOf(player) * 10 + run, player }));
      for (let i = 0; i < 400; i++) {
        if (i % 4 === 0) {
          const pr = profiles[(i / 4 + run) % profiles.length], c = country(S);
          S.tension = pr.tension; S.world = pr.world;
          Object.assign(c, { budget: pr.budget, stability: pr.stability, readiness: pr.readiness, approval: pr.approval, legitimacy: pr.legitimacy, trade: pr.trade, gdp: pr.gdp });
          if (c.relations.usa !== undefined) c.relations.usa = pr.usa;
          c.debt = pr.tension; if (c.laws) { c.laws.mobilization = (i / 4) % 4; c.laws.trade = (i / 4 + 1) % 4; } // 債務與法律級別也輪替（財政、法律事件的條件）
          { const lo = (i / 4) % 3 === 0; // 財政調整、庫存、陣營狀態也輪替（v0.8–v0.9 事件的條件）
            if (c.fisc) Object.assign(c.fisc, lo ? { special: 2, aid: 3, tariff: 1, land: -1, soe: 1, localDebt: 80 } : { special: 0, aid: 0, tariff: 0, land: 0, soe: 0, localDebt: 30 });
            if (c.stocks) Object.assign(c.stocks, lo ? { energy: 8, food: 15, materials: 15, shipping: 30 } : { energy: 70, food: 70, materials: 70, shipping: 70 });
            if (c.allies) { Object.assign(c.allies.usa, lo ? { commit: 30, pressure: 75, arms: 0, sanction: 2 } : { commit: 75, pressure: 40, arms: 3, sanction: 0 }); c.allies.japan.pressure = lo ? 75 : 40; } }
        }
        if (S.gameOver) S = noStory(createGame({ seed: 1000 + i, player }));
        holdOffice(S); // 結局（任期結束、時間上限）後換一局繼續
        assert.ok(endTurn(S).ok);
        // 事件可能立即連鎖（例如不信任案通過 → 必須當場決定解散與否），所以要一路處理到沒有待決事件
        for (let guard = 0; S.pendingEvent && guard < 12; guard++) { fired.add(S.pendingEvent); assert.ok(resolveEvent(S, coverageChoice(S)).ok); }
        assert.equal(S.pendingEvent, null);
        const c = country(S);
        for (const k of ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"]) assert.ok(c[k] >= 0 && c[k] <= 100);
        assert.ok(S.tension >= 0 && S.tension <= 100);
      }
    }
  }
  const pool = EVENTS.filter((e) => !e.engineQueued && !e.audience && !e.party && !e.warPool && !e.id.startsWith("war_") && !(e.conditions ?? []).some((c) => "phase" in c)); // 在野／當選人專屬事件另由 roles.test.js 驗證；戰時事件由 wartime.test.js 驗證
  const missing = pool.filter((e) => !fired.has(e.id)).map((e) => e.id);
  assert.ok((pool.length - missing.length) / pool.length >= 0.92, `只出現 ${pool.length - missing.length}/${pool.length}：缺 ${missing.join(", ")}`);
});

test("條件式連鎖 trigger.if：條件不符時不排入後續事件", () => {
  // 已有 alt_shipping 旗標 → 「向國際組織申訴」不會再排入能源受限事件
  const a = createGame({ seed: 12 });
  mem(a).flags.alt_shipping = 1;
  force(a, "ladder_inspection_regime");
  assert.ok(resolveEvent(a, 2).ok);
  assert.equal(mem(a).queue.length, 0);
  // 沒有旗標時，同一選項有機率排入
  let queued = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const b = createGame({ seed });
    force(b, "ladder_inspection_regime");
    resolveEvent(b, 2);
    if (mem(b).queue.length) queued++;
  }
  assert.ok(queued > 70 && queued < 150, `queued=${queued}`);
});

test("升級階梯：低調配合會讓下一階更容易出現（兵推的「切香腸」效應）", () => {
  const rate = (choice) => {
    let n = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const S = createGame({ seed });
      force(S, "ladder_admin_pressure");
      resolveEvent(S, choice);
      if (mem(S).queue.length) n++;
    }
    return n / 300;
  };
  const resist = rate(0), appease = rate(2);
  assert.ok(appease > resist + 0.25, `resist=${resist} appease=${appease}`);
});

test("降溫通道：階梯每一階都有可能通往 ladder_offramp，且不會無限升級", () => {
  const S = createGame({ seed: 13 });
  force(S, "ladder_energy_quarantine");
  country(S).budget = 50;
  assert.ok(resolveEvent(S, 0).ok);
  // 整條階梯的終點事件只會導向 offramp，不再往上
  for (const ch of EVENT_MAP.ladder_energy_quarantine.choices) {
    for (const t of ch.trigger ?? []) assert.equal(t.event, "ladder_offramp");
  }
  for (const ch of EVENT_MAP.ladder_offramp.choices) assert.ok(!(ch.trigger ?? []).length);
});

test("紅線門檻：首次跨過 60 緊張度只觸發一次；危機小組旗標讓升級螺旋較少出現", () => {
  const S = createGame({ seed: 14 });
  S.tension = 62;
  assert.ok(ids(S).includes("tension_threshold_60"));
  mem(S).seen.tension_threshold_60 = { turn: 1, choice: 0 };
  S.turn = 100;
  assert.ok(!ids(S).includes("tension_threshold_60"));
  S.tension = 75;
  assert.ok(ids(S).includes("crisis_escalation_spiral"));
  const spiral = EVENT_MAP.crisis_escalation_spiral;
  const wBefore = eventWeight(S, spiral);
  mem(S).flags.crisis_cell = 1;
  assert.ok(ids(S).includes("offramp_window"));
  assert.ok(Math.abs(eventWeight(S, spiral) - wBefore * 0.6) < 1e-9, "有危機小組時，升級螺旋權重應降為 0.6 倍");
  delete mem(S).flags.crisis_cell;
  assert.ok(!ids(S).includes("offramp_window"));
});

test("兵推擴充內容：至少 60 個事件，且有各類別", () => {
  assert.ok(EVENTS.length >= 60, `目前 ${EVENTS.length}`);
  for (const cat of ["economy", "politics", "security", "diplomacy", "country", "crisis", "focus"]) {
    assert.ok(EVENTS.some((e) => e.category === cat), cat);
  }
});

test("扮演不同國家時，升級階梯的視角不同：中國是決策者，台美日是受壓方", () => {
  const cn = createGame({ seed: 15, player: "china" }); cn.tension = 50;
  const tw = createGame({ seed: 15, player: "taiwan" }); tw.tension = 50;
  assert.ok(ids(cn).includes("cn_ladder_decision") && !ids(cn).includes("ladder_admin_pressure"));
  assert.ok(ids(tw).includes("ladder_admin_pressure") && !ids(tw).includes("cn_ladder_decision"));
});

test("國際機構事件：參與資格符合各國現實（台灣無聯合國席位／非 G20 成員；中美為安理會常任理事國）", () => {
  const forPlayer = (player, tension = 70) => {
    const S = createGame({ seed: 20, player });
    S.tension = tension; S.world = 40;
    country(S).trade = 70; country(S).budget = 60; country(S).legitimacy = 60;
    const all = new Set(ids(S));
    for (let m = 1; m <= 12; m++) { S.month = m; scheduledEvents(S).forEach((e) => all.add(e.id)); } // 排程事件依月份出現
    return all;
  };
  const tw = forPlayer("taiwan"), us = forPlayer("usa"), cn = forPlayer("china"), jp = forPlayer("japan");
  for (const id of ["un_unga_resolution_vote", "unsc_emergency_session", "g20_summit", "icj_advisory_request"]) {
    assert.ok(!tw.has(id), `台灣不該出現 ${id}`);
  }
  assert.ok(tw.has("tw_un_participation_campaign") && tw.has("tw_g20_outside") && tw.has("tw_apec_chinese_taipei") && tw.has("tw_legal_standing_gap"));
  assert.ok(us.has("unsc_emergency_session") && cn.has("unsc_emergency_session"));
  assert.ok(!jp.has("unsc_emergency_session"), "日本不是常任理事國，不該有否決權事件");
  assert.ok(jp.has("unsc_lobbying") && jp.has("g20_summit"));
  assert.ok(cn.has("cn_international_law_posture") && !tw.has("cn_international_law_posture"));
});

test("法律途徑連鎖：提出程序 → 對方拒絕出庭 → 裁決公布；並累積法律紀錄旗標", () => {
  const S = createGame({ seed: 21, player: "japan" });
  S.pendingEvent = "legal_track_initiated";
  let queued = false;
  for (let seed = 1; seed <= 50 && !queued; seed++) {
    const T = createGame({ seed, player: "japan" });
    T.pendingEvent = "legal_track_initiated";
    assert.ok(resolveEvent(T, 0).ok);
    assert.ok("legal_record" in mem(T).flags);
    queued = mem(T).queue.some((q) => q.event === "arbitration_nonparticipation");
  }
  assert.ok(queued, "70% 機率應在 50 次內至少出現一次");
  for (const t of EVENT_MAP.arbitration_nonparticipation.choices.flatMap((c) => c.trigger ?? [])) assert.equal(t.event, "arbitration_award_outcome");
});

test("旗標解鎖選項：法律紀錄解鎖法律戰回應、區域經貿網絡解鎖制裁因應", () => {
  const S = createGame({ seed: 22 });
  S.pendingEvent = "lawfare_narrative";
  let v = choiceViews(S, getPendingEvent(S));
  const locked = v.find((x) => x.label.includes("法律紀錄"));
  assert.equal(locked.available, false);
  mem(S).flags.legal_record = 1;
  v = choiceViews(S, getPendingEvent(S));
  assert.equal(v.find((x) => x.label.includes("法律紀錄")).available, true);

  const T = createGame({ seed: 23 });
  T.pendingEvent = "sanctions_pressure";
  assert.equal(choiceViews(T, getPendingEvent(T)).find((x) => x.label.includes("經貿網絡")).available, false);
  mem(T).flags.trade_network = 1;
  assert.equal(choiceViews(T, getPendingEvent(T)).find((x) => x.label.includes("經貿網絡")).available, true);
});

test("多邊參與計畫完成後，領袖會晤與聯大表決更常出現（權重提高）", () => {
  const S = createGame({ seed: 24, player: "usa" });
  S.tension = 50;
  const base = { summit: eventWeight(S, EVENT_MAP.leaders_summit_offer), ga: eventWeight(S, EVENT_MAP.un_unga_resolution_vote) };
  mem(S).flags.multilateral_credibility = 1;
  assert.ok(Math.abs(eventWeight(S, EVENT_MAP.leaders_summit_offer) - base.summit * 1.5) < 1e-9);
  assert.ok(Math.abs(eventWeight(S, EVENT_MAP.un_unga_resolution_vote) - base.ga * 1.3) < 1e-9);
});

test("國際機構類事件規模", () => {
  assert.ok(EVENTS.filter((e) => e.category === "institution").length >= 18);
  assert.ok(EVENTS.length >= 80, `目前 ${EVENTS.length}`);
});

// ───────── 排程事件（年度會議） ─────────
/** 讓下一次 endTurn 進入 month 所在的那一季。 */
const advanceTo = (S, month) => {
  S.month = Math.ceil(month / 3) * 3 - 2 - 3;
  if (S.month < 1) { S.month += 12; S.year--; }
};
/** 進入該季並處理完本季所有事件，回傳本季依序出現的事件 id。 */
const stepInto = (S, month) => {
  advanceTo(S, month);
  S.tension = S.player === "china" ? 50 : 59; // 緊張度 ≥ 58：行事曆事件要求決策（平穩時只寫進情報摘要）；< 60 不觸發升級階梯。中國的年度會議看年份，不看緊張度
  assert.ok(endTurn(S).ok);
  return drain(S);
};
const drain = (S) => {
  const out = [];
  for (let g = 0; S.pendingEvent && g < 8; g++) { out.push(S.pendingEvent); assert.ok(resolveEvent(S, pickAvailable(S)).ok); }
  return out;
};

test("排程事件：固定在指定的季發生，不受隨機機率影響（任何種子都一樣）", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const S = createGame({ seed, player: "china" }); S.year = 2028; // 年度會議只在寫了新戲的那幾年要決定
    assert.ok(stepInto(S, 3).includes("cn_two_sessions"), `seed=${seed}`);
  }
});

test("排程事件：不在其他季出現，也不會混進隨機事件池", () => {
  for (const player of countryIds) {
    const S = createGame({ seed: 30, player });
    S.tension = 60;
    for (const ev of eligibleEvents(S)) assert.ok(!ev.schedule, `${ev.id} 是排程事件，不該在隨機池`);
  }
  const S = createGame({ seed: 31, player: "china" });
  let fired = 0;
  for (let i = 0; i < 5; i++) { // 2028 Q1（同季事件太多時可能順延到 Q2）
    endTurn(S);
    if (drain(S).includes("cn_two_sessions")) fired++;
  }
  assert.equal(fired, 1, "一年只會發生一次");
});

test("排程事件：一整年依季出現中共年度會議行事曆", () => {
  const S = createGame({ seed: 32, player: "china" });
  const byQ = {};
  for (let i = 0; i < 8; i++) {
    S.tension = 59;
    endTurn(S);
    byQ[`${S.year}-Q${Math.ceil(S.month / 3)}`] = drain(S).filter((id) => id.startsWith("cn_"));
  }
  const names = [...Object.values(byQ).flat(), ...Object.keys(S.countries.china.mem.seen)]; // 每季只有一件要決策，其餘寫成情報摘要
  for (const id of ["cn_taiwan_work_conference", "cn_two_sessions", "cn_politburo_economy", "cn_beidaihe", "cn_central_economic_work"]) {
    assert.ok(names.includes(id), `缺少 ${id}：${JSON.stringify(byQ)}`);
  }
  for (const v of Object.values(byQ)) assert.ok(v.filter((id) => EVENT_MAP[id]?.category === "calendar").length <= 1, JSON.stringify(byQ));
});

test("黨代表大會每五年一次：2027／2032／2037 年 10 月由主線的場次演，那幾年沒有一般的秋季全會；全會只在寫了新戲的那幾年開會決定", () => {
  const cn = (year) => { const S = createGame({ seed: 33, player: "china" }); S.year = year; return [stepInto(S, 10), S]; };
  for (const [year, id] of [[2027, "cx_147"], [2032, "cx_22nd"], [2037, "cx_23rd"]]) {
    const [ids, S] = cn(year);
    assert.ok(ids.includes(id), `${year}：${ids}`); assert.ok(!ids.includes("cn_autumn_plenum") && !ids.includes("cn_party_congress"), `${year}：${ids}`);
    assert.ok(S.log.some((l) => /黨代表大會/.test(l.text ?? l)), "大會本身寫成一行會議紀錄");
  }
  assert.ok(cn(2030)[0].includes("cn_autumn_plenum"));
  const [ids, S] = cn(2028);
  assert.ok(!ids.includes("cn_autumn_plenum") && !ids.includes("cn_party_congress"));
  assert.ok(S.countries.china.mem.seen.cn_autumn_plenum, "沒有開會決定的那幾年，寫成一行紀錄");
});

test("同一季有多個排程事件時都在本季依序處理（每季最多 3 件，超過的順延、不會遺失）", () => {
  const S = createGame({ seed: 34, player: "taiwan" });
  S.story = null; // 測主軸 v2 以外的舊系統：關掉主軸，免得主軸事件佔掉本季名額
  const got = stepInto(S, 3);
  assert.equal(got.filter((id) => EVENT_MAP[id]?.category === "calendar").length, 1, JSON.stringify(got)); // 每季最多一件行事曆事件要決策，其餘寫成情報摘要
  assert.ok(mem(S).seen.tw_two_sessions_language, "台灣的兩會研判（決策或情報摘要）");
  assert.ok(got.length <= MAX_EVENTS_PER_TURN);
  // 塞超過上限的到期事件：多的留在佇列，下一季處理
  const T = createGame({ seed: 36, player: "taiwan" });
  T.story = null;
  for (const id of ["hotline_followup", "debt_review", "tech_dividend", "civil_unrest_escalation"]) scheduleEvent(T, id, 0);
  T.tension = 40;
  assert.ok(endTurn(T).ok);
  assert.equal(drain(T).length, MAX_EVENTS_PER_TURN);
  assert.ok(mem(T).queue.length >= 1, "超過上限的事件順延");
});

test("各國看到的是自己的視角：中國做決策，台美日研判對岸訊號", () => {
  const month3 = (player) => { const S = createGame({ seed: 35, player }); S.month = 3; return new Set(scheduledEvents(S).map((e) => e.id)); };
  assert.ok(month3("china").has("cn_two_sessions") && !month3("china").has("signal_two_sessions"));
  for (const p of ["usa", "japan"]) { // 台灣的兩會研判併入 tw_two_sessions_language
    assert.ok(month3(p).has("signal_two_sessions") && !month3(p).has("cn_two_sessions"), p);
  }
  assert.ok(month3("taiwan").has("tw_two_sessions_language") && !month3("usa").has("tw_two_sessions_language"));
});

test("聯大與 APEC 改為固定月份：9 月聯大（無台灣）、11 月 APEC（台灣以專屬事件參與）", () => {
  const at = (player, month, tension = 60) => { const S = createGame({ seed: 36, player }); S.tension = tension; S.month = month; return new Set(scheduledEvents(S).map((e) => e.id)); };
  assert.ok(at("usa", 9).has("un_unga_resolution_vote") && !at("taiwan", 9).has("un_unga_resolution_vote"));
  assert.ok(at("taiwan", 11).has("tw_apec_chinese_taipei") && !at("taiwan", 11).has("apec_trade_facilitation"));
  assert.ok(at("japan", 11).has("apec_trade_facilitation"));
  assert.ok(!at("usa", 9, 20).has("un_unga_resolution_vote"), "條件不成立（緊張度太低）時，排程事件也不會出現");
});

test("驗證器：schedule.month 必須是 1–12；month／year 可作為條件", () => {
  const bad = [{ id: "x", category: "calendar", title: "t", text: "x", schedule: { month: 13 }, conditions: [{ stat: "month", gte: 1 }], choices: [{ label: "l", effects: {} }] }];
  const errs = validateEvents(bad, { countryIds });
  assert.ok(errs.some((e) => e.includes("schedule.month")));
  assert.ok(!errs.some((e) => e.includes("未知的數值")), "month 是合法的條件鍵");
  const S = createGame({ seed: 1 }); S.month = 5; S.year = 2030;
  assert.ok(checkCondition(S, { stat: "month", eq: 5 }) && checkCondition(S, { stat: "year", gte: 2030 }));
});

// ───────── 科技戰與 AI 管控 ─────────
test("科技戰事件：各國視角不同（美國決定管制、台日被要求協調、中國選擇反制工具）", () => {
  const pool = (player) => { const S = createGame({ seed: 40, player }); S.tension = 50; country(S).trade = 70; country(S).budget = 60; country(S).legitimacy = 60; return new Set(ids(S)); };
  assert.ok(pool("usa").has("us_export_controls_decision") && !pool("taiwan").has("us_export_controls_decision"));
  assert.ok(pool("taiwan").has("techwar_new_controls") && pool("japan").has("techwar_new_controls") && !pool("usa").has("techwar_new_controls"));
  assert.ok(pool("china").has("cn_techwar_decision") && pool("china").has("cn_rare_earth_leverage") && !pool("usa").has("cn_rare_earth_leverage"));
  assert.ok(pool("taiwan").has("tw_chip_supply_leverage") && !pool("china").has("tw_chip_supply_leverage"));
});

test("科技戰階梯：管制 → 反制 → 休戰，且休戰是終點（不會無限升級）", () => {
  for (const ch of EVENT_MAP.techwar_countermeasures.choices.flatMap((c) => c.trigger ?? [])) assert.equal(ch.event, "techwar_truce_offramp");
  for (const ch of EVENT_MAP.techwar_truce_offramp.choices) assert.ok(!(ch.trigger ?? []).length);
  let queued = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const S = createGame({ seed, player: "usa" });
    S.pendingEvent = "us_export_controls_decision";
    resolveEvent(S, 0);
    if (mem(S).queue.some((q) => q.event === "techwar_countermeasures")) queued++;
  }
  assert.ok(queued > 25 && queued < 75, `queued=${queued}`);
});

test("科技長期計畫的旗標會解鎖選項：供應鏈韌性、AI 標準、人才研發", () => {
  const locked = (eventId, labelPart, flag, player = "usa") => {
    const S = createGame({ seed: 41, player });
    S.pendingEvent = eventId;
    const find = () => choiceViews(S, getPendingEvent(S)).find((v) => v.label.includes(labelPart));
    assert.equal(find().available, false, `${eventId} 無旗標時應鎖定`);
    mem(S).flags[flag] = 1;
    assert.equal(find().available, true, `${eventId} 有旗標時應解鎖`);
  };
  locked("techwar_countermeasures", "關鍵供應鏈備援", "chip_resilience");
  locked("ai_military_governance", "主導制定國際標準", "ai_standards");
  locked("ai_labor_disruption", "研發與人才培育體系", "rd_talent");
});

test("深偽事件：內容來源驗證旗標會降低其後再發生的機率", () => {
  const S = createGame({ seed: 42 });
  S.tension = 50;
  const w0 = eventWeight(S, EVENT_MAP.ai_deepfake_crisis);
  mem(S).flags.content_provenance = 1;
  assert.ok(Math.abs(eventWeight(S, EVENT_MAP.ai_deepfake_crisis) - w0 * 0.5) < 1e-9);
});

test("G7 AI 規範為 6 月固定事件，只對日本與美國", () => {
  const at = (p) => { const S = createGame({ seed: 43, player: p }); S.month = 6; return new Set(scheduledEvents(S).map((e) => e.id)); };
  assert.ok(at("japan").has("g7_ai_process") && at("usa").has("g7_ai_process"));
  assert.ok(!at("taiwan").has("g7_ai_process") && !at("china").has("g7_ai_process"));
});

test("科技與 AI 類事件規模", () => {
  assert.ok(EVENTS.filter((e) => e.category === "tech").length >= 18);
  assert.ok(EVENTS.length >= 110, `目前 ${EVENTS.length}`);
});

// ───────── v0.5：選項影響與事件來源 ─────────
test("每個事件選項都有至少 2 項可見影響，且預覽列出全部影響", async () => {
  const { weakChoices } = await import("../tools/check-effects.mjs");
  assert.deepEqual(weakChoices().map((x) => `${x.event}#${x.choice}`), []);
  const S = createGame({ seed: 40 });
  for (const ev of EVENTS) {
    choiceViews(S, ev).forEach((v, i) => {
      const n = Object.values(ev.choices[i].effects ?? {}).filter((d) => d !== 0).length;
      // 對玩家自己的關係會略過，所以預覽至少列出 n−1 項
      assert.ok(v.preview.split("｜").filter(Boolean).length >= Math.min(n, 2) - 1, `${ev.id}#${i}`);
    });
  }
});

test("連鎖事件的標題寫出來源「［因為：○○］」，標題與說明分行，不出現「事件之後」", () => {
  const S = createGame({ seed: 41 });
  S.politics.electionDelay = 999; // 只驗標題，不讓選舉提早結束這一局
  force(S, "fiscal_pressure");
  assert.ok(resolveEvent(S, 2).ok);
  let headline = null;
  for (let t = 0; t < 8 && !headline; t++) {
    assert.ok(endTurn(S).ok);
    for (let g = 0; S.pendingEvent && g < 8; g++) {
      if (S.pendingEvent === "debt_review") { headline = S.lastEvent; break; }
      assert.ok(resolveEvent(S, pickAvailable(S)).ok);
    }
  }
  assert.ok(headline, "債務檢討應該出現");
  const [first, second] = headline.split("\n");
  assert.ok(first.startsWith(`［因為：${EVENT_MAP.fiscal_pressure.title}］`), first);
  assert.ok(second && second.length > 0, "說明另起一行");
  for (const ev of EVENTS) assert.ok(!/事件之後/.test(ev.text ?? ""), ev.id);
});
