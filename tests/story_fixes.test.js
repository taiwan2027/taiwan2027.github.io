// 劇情連貫性：在野戰時停火、開戰預警、事件時效、身分用語、停火後續（2026-12-22 劇情檢查第 1～17、19 項）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, goalsView, eventText, serialize, deserialize, EVENT_MAP } from "../src/engine/index.js";
import { startWar, warAlert, wartimeTick, warPhaseAct } from "../src/engine/wartime.js";
import { takeDue, govTruceChance, deadlineOf, scheduleEvent, checkCondition, checkAll, misfit } from "../src/engine/events.js";
import { govLine, govStance } from "../src/engine/oppstory.js";
import { guestOf } from "../src/ui/portrait.js";
import { PRESSURE_AGAIN } from "../src/data/events/pressure_again.js";
import { BILLS, billTitle } from "../src/data/bills.js";
import { SIDELINES } from "../src/data/sidelines.js";
import { checkTimeLimit } from "../src/engine/endings.js";
import { roleOf } from "../src/engine/parliament.js";

const logs = (S) => S.log.map((l) => (typeof l === "string" ? l : l.text ?? JSON.stringify(l)));
const resolveAll = (S, rnd) => { const ids = []; for (let g = 0; S.pendingEvent && g < 9; g++) { ids.push(S.pendingEvent); const vs = choiceViews(S, getPendingEvent(S)).filter((v) => v.available); resolveEvent(S, vs[Math.floor(rnd() * vs.length)].index); } return ids; };
const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
/** 台灣局、玩家在野（執政的是別黨）。 */
const opposition = (seed, party = "xs") => { const S = createGame({ seed, player: "taiwan", party }); if (roleOf(S) === "president") { S.politics.presidentParty = party === "hc" ? "ca" : "hc"; S.caucus = { party }; } return S; };
const drain = (S) => { const ids = []; country(S).mem.queue.forEach((q) => (q.due = Math.min(q.due, S.turn))); for (let e; (e = takeDue(S)); ) ids.push(e.id); return ids; };

/** 30 局隨機遊玩的紀錄，多個檢查共用。 */
const RUNS = ["hc", "ca", "xs"].flatMap((party) => Array.from({ length: 14 }, (_, k) => {
  const S = createGame({ seed: k * 7919 + 1, player: "taiwan", party }), rnd = lcg(k * 77 + 5), g = { party, S, ev: [], phases: [] };
  for (let t = 0; t < 60; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    const p0 = S.phase, passed = () => (S.politics.billsDone ?? []).filter((b) => b.pass);
    endTurn(S);
    if (S.phase !== p0) g.phases.push({ t: S.turn, from: p0, to: S.phase, role: roleOf(S), sudden: logs(S).some((l) => /事前沒有發出預警/.test(l)) });
    const from = S.pendingFrom;
    if (from) assert.ok(country(S).mem.seen[from], `「因為」指向沒演過的 ${from}`);
    for (const id of resolveAll(S, rnd)) g.ev.push({ t: S.turn, id, role: roleOf(S), phase: S.phase });
    g.titles = passed().map((b) => billTitle(b));
    if (t === 20) assert.deepEqual(deserialize(serialize(S)), S);
  }
  g.log = logs(S);
  return g;
}));

test("在野戰時：政府會依戰況接受停火，玩家的倡議提高機率；附加條件不逐季重複（第 1 項）", () => {
  const S = opposition(3); S.tension = 90; S.phase = "crisis"; startWar(S, "escalation");
  const ev = EVENT_MAP.war_ceasefire_talks, w = S.wartime, f = country(S).mem.flags;
  Object.assign(w, { will: 60, supply: 6, warTurns: 1, enemy: 80 });
  const early = govTruceChance(S, ev);
  Object.assign(w, { will: 30, supply: 2, warTurns: 9, enemy: 50 });
  const late = govTruceChance(S, ev);
  assert.ok(early < 0.02 && late > early * 3, `${early} ${late}`); // 不會一打就停
  f.opp_peace_motion = S.turn; const motion = govTruceChance(S, ev);
  f.opp_joint_statement = S.turn; const joint = govTruceChance(S, ev);
  assert.ok(late < motion && motion < joint && joint <= 0.6);
  // 真的走一次流程：撐不住時由政府接受停火（隨機玩法的比例下限在 war_endings.test.js）
  Object.assign(w, { will: 5, enemy: 20 }); country(S).mem.queue = []; scheduleEvent(S, "war_ceasefire_talks", 0); drain(S);
  assert.equal(S.phase, "ceasefire");
  for (const g of RUNS) assert.ok(g.log.filter((l) => /政府決策｜.*附加條件/.test(l)).length <= 2, "同一局反覆附加條件");
});

test("期滿時仍在交戰：寫「戰爭未止」，評價最高慘勝，不說戰火雖停（第 2 項）", () => {
  const S = createGame({ seed: 5, player: "taiwan", party: "hc" });
  S.phase = "war"; S.wartime = null; S.tension = 90; startWar(S, "escalation"); S.turn = 56; S.year = 2040; S.month = 10;
  Object.assign(country(S), { readiness: 95 }); country(S).relations.usa = 95; S.goals.done = { windows: true, strength: true, noStart: true, term: true };
  for (const w of Object.values(S.story.windows)) w.state = "closed";
  checkTimeLimit(S);
  const text = JSON.stringify(S.gameOver);
  assert.match(text, /戰爭未止/); assert.match(text, /仗還在打/);
  assert.ok(!/戰火雖停/.test(text));
  assert.match(text, /慘勝/); assert.ok(!/評價：[^慘]*勝/.test(text), text.slice(0, 400));
});

test("在野開戰當季有開戰事件，朝野共同聲明同一季（第 3 項）", () => {
  const S = opposition(7); S.tension = 90; S.phase = "crisis"; startWar(S, "escalation");
  const ids = drain(S);
  assert.ok(ids.includes("opp_war_01") && !ids.includes("war_opp_outbreak") && !ids.includes("war_outbreak"), ids.join()); // 第一次開戰演劇本版〈第一夜〉，舊版讓位
  assert.ok(ids.includes("war_opp_joint"));
  const P = createGame({ seed: 7, player: "taiwan", party: "hc" }); P.tension = 90; P.phase = "crisis"; startWar(P, "escalation");
  const own = drain(P);
  assert.ok(own.includes("war_outbreak") && !own.includes("war_opp_outbreak") && !own.includes("opp_war_01"));
});

test("開戰前先有危機與預警；沒預警的開戰都有文字交代（第 4 項）", () => {
  const S = createGame({ seed: 9, player: "taiwan", party: "hc" }); S.tension = 40; warAlert(S);
  assert.equal(S.phase, "crisis"); assert.ok(drain(S).includes("war_alert"));
  let wars = 0, sudden = 0;
  for (const g of RUNS) for (const p of g.phases.filter((x) => x.to === "war")) { wars++; if (p.from === "peace") { sudden++; assert.ok(p.sudden, g.party); } }
  assert.ok(wars >= 10 && sudden / wars < 0.25, `${sudden}/${wars}`);
});

test("支線：後一段等前一段演完，且不同季；不會永遠卡住（第 5 項）", () => {
  const pairs = [["side_dip_climax", "arc_lisa_3"], ["side_party_pact", "arc_chen_3"], ["side_home_price_freeze", "arc_hai_3"], ["side_mil_spy_case", "arc_huang_2"]];
  let both = 0;
  for (const g of RUNS) for (const [a, b] of pairs) {
    const x = g.ev.find((e) => e.id === a), y = g.ev.find((e) => e.id === b);
    if (x && y) { both++; assert.ok(x.t < y.t, `${a} ${x.t} / ${b} ${y.t}`); }
  }
  assert.ok(both >= 3, `樣本太少 ${both}`);
  const S = createGame({ seed: 11, player: "taiwan", party: "hc" }), m = country(S).mem; m.queue = [{ event: "arc_lisa_3", due: 1, from: "side_dip_climax" }];
  assert.equal(takeDue(S)?.id, "arc_lisa_3"); // 前一段已不在佇列 → 不再等
  assert.ok(Object.keys(SIDELINES).length > 0);
});

test("有時效的事件過期取消，必要效果照樣結算；中國玩家照舊（第 6 項）", () => {
  const S = createGame({ seed: 13, player: "taiwan", party: "hc" }), m = country(S).mem;
  S.turn = 12; m.queue = [{ event: "side_elec_honeymoon", due: 8 }, { event: "tw_budget_review", due: 11 }];
  const before = JSON.stringify(country(S)); assert.equal(takeDue(S), null);
  assert.equal(m.lapsed.side_elec_honeymoon, 12); assert.ok(!m.seen.side_elec_honeymoon);
  assert.equal(m.seen.tw_budget_review.choice, 0); assert.notEqual(JSON.stringify(country(S)), before);
  assert.equal(deadlineOf(createGame({ seed: 1, player: "china" }), EVENT_MAP.side_elec_honeymoon), null);
  for (const g of RUNS) for (const e of g.ev) {
    if (e.id === "side_dip_wha") assert.equal(e.t % 4, 2, `WHA 在第 ${e.t} 回合`);
    if (/local_campaign$|^opp_l_local$/.test(e.id)) assert.ok([15, 31, 47].includes(e.t), `${e.id} 第 ${e.t} 回合`);
  }
});

test("用語照身分：在野不說「你給了台階」，民調爭議與敗選前總統各有版本（第 7～13 項）", () => {
  for (const g of RUNS) {
    for (const e of g.ev) {
      if (e.role === "caucus") assert.ok(!["tw_poll_dispute", "sl_turnover_own", "war_outbreak"].includes(e.id), `在野看到 ${e.id}`);
      if (e.role === "president") assert.ok(!["opp_poll_dispute", "sl_turnover_100", "war_opp_outbreak", "opp_war_01"].includes(e.id), `總統看到 ${e.id}`);
      if (["opp_cn_invite", "opp_us_visit"].includes(e.id)) assert.notEqual(e.phase, "war", e.id);
    }
    const reviews = g.ev.filter((e) => ["opp_party_review", "side_party_purge"].includes(e.id));
    reviews.slice(1).forEach((r, i) => assert.ok(r.t - reviews[i].t > 1, `連兩季檢討 ${g.party}`));
    if (g.ev.every((e) => e.role === "caucus")) assert.ok(!g.log.some((l) => /你給了台階|不是因為你關上/.test(l)));
  }
});

test("戰況箭頭與上一季公布的數字一致（第 14 項）", () => {
  const S = createGame({ seed: 17, player: "taiwan", party: "hc" }); S.tension = 90; S.phase = "crisis"; startWar(S, "escalation");
  const re = /航道 ([\d.]+)(↑|↓|→)[\d.]*、.*國際支持 ([\d.]+)(↑|↓|→)/; let prev, n = 0;
  for (let i = 0; i < 6 && S.phase === "war" && !S.gameOver; i++) {
    wartimeTick(S); const m = S.wartime.report.match(re); assert.ok(m, S.wartime.report);
    const cur = [+m[1], +m[3]], ar = [m[2], m[4]];
    if (prev) cur.forEach((v, k) => { n++; assert.equal(ar[k], v > prev[k] ? "↑" : v < prev[k] ? "↓" : "→"); });
    prev = cur; S.wartime.intl = Math.min(100, S.wartime.intl + 7); S.wartime.lanes = Math.max(0, S.wartime.lanes - 5); // 季中事件
  }
  assert.ok(n >= 4);
});

test("目標：未定案的項目標「暫計」，結局時定案（第 15 項）", () => {
  const S = createGame({ seed: 19, player: "taiwan", party: "hc" }), v = goalsView(S), row = v.rows.find((r) => r.key === "noStart");
  assert.ok(row.done && row.prov); assert.ok(!goalsView(S, true).rows.some((r) => r.prov));
});

test("通過後的法案以修正案名稱出現；加壓事件第二次起換內文（第 16、17 項）", () => {
  const id = BILLS[0].id; assert.notEqual(billTitle({ id, rev: 1 }), billTitle({ id, rev: 0 }));
  assert.equal(billTitle({ id }), BILLS[0].title); // 舊存檔沒有 rev
  for (const g of RUNS) assert.equal(new Set(g.titles).size, g.titles.length, g.titles.join());
  const S = createGame({ seed: 21, player: "taiwan", party: "hc" });
  for (const [k, text] of Object.entries(PRESSURE_AGAIN)) {
    assert.ok(EVENT_MAP[k], k); assert.ok(!/第一次/.test(text), k);
    delete S.story.used?.[k]; const first = eventText(S, EVENT_MAP[k]); (S.story.used ??= {})[k] = 3;
    assert.notEqual(eventText(S, EVENT_MAP[k]), first, k);
  }
});

test("停火後固定演重建與問責；緊張度不高就不回危機，滿一年轉入承平（第 19 項）", () => {
  for (const opp of [false, true]) {
    const S = opp ? opposition(23) : createGame({ seed: 23, player: "taiwan", party: "hc" }); S.tension = 90; S.phase = "crisis"; startWar(S, "escalation"); country(S).mem.queue = [];
    warPhaseAct(S, "ceasefire");
    const q = country(S).mem.queue.map((x) => x.event); assert.ok(q.includes("war_reconstruction") && q.includes("war_accountability"));
    S.tension = 50; S.turn += 2; wartimeTick(S); assert.equal(S.phase, "ceasefire");
    const ids = drain(S); assert.deepEqual(ids.filter((x) => /rebuild|reconstruction|accountability/.test(x)).sort(), opp ? ["war_opp_accountability", "war_opp_rebuild"] : ["war_accountability", "war_reconstruction"]);
    S.turn += 2; wartimeTick(S); assert.equal(S.phase, "peace");
  }
});

test("舊存檔沒有新欄位也能繼續玩", () => {
  const S = createGame({ seed: 25, player: "taiwan", party: "hc" }), rnd = lcg(9);
  for (let i = 0; i < 6; i++) { endTurn(S); resolveAll(S, rnd); }
  const old = deserialize(serialize(S)); delete old.story.warRoll; delete old.story.alertT; delete old.politics.billPassed; delete country(old).mem.lapsed;
  old.tension = 90; old.phase = "crisis"; startWar(old, "escalation"); delete old.wartime.shown;
  for (let i = 0; i < 8; i++) { if (old.gameOver?.continuable) continueAfterTerm(old); if (old.gameOver) break; assert.ok(endTurn(old).ok); resolveAll(old, rnd); }
  assert.ok(old.turn > 10 || old.gameOver);
});

test("場次裡「政府已經決定」：換了政府以後，照實說是上一個政府決定的", () => {
  const S = opposition(31), ev = Object.values(EVENT_MAP).find((e) => e.scene?.gov === "sv_window_warn"); S.caucus.govSince = S.turn;
  govStance(S, "sv_window_warn"); assert.match(govLine(S, ev), /^政府已經決定：[^：]+。$/);
  S.turn += 3; S.caucus.govSince = S.turn; assert.match(govLine(S, ev), /^上一個政府決定：[^：]+。換了人，沒有改。$/);
});

test("2031 年走廊上的那位總統：看你是哪一黨、誰在執政", () => {
  const say = (party, ruling) => { const S = createGame({ seed: 5, player: "taiwan", party }); S.politics.presidentParty = ruling; S.caucus ??= { party }; S.pendingEvent = "opp_t_2032"; return checkAll(S, EVENT_MAP.opp_t_2032.scene.if) ? eventText(S, getPendingEvent(S)) : null; };
  assert.match(say("hc", "ca"), /還沒有翻完/); assert.equal(say("hc", "xs"), null);
  for (const party of ["ca", "xs"]) assert.match(say(party, "hc"), /留給下一個人了。可能是你/);
  assert.match(say("xs", "ca"), /前總統沈慧如/); assert.match(say("ca", "xs"), /前總統沈慧如/);
  assert.equal(guestOf(EVENT_MAP.opp_t_2032, createGame({ seed: 5, player: "taiwan", party: "xs" })).name, "沈慧如");
});

test("孟景川案的最後一場：維持原判時拿信來的是江以寧；縣市長剛開完票那一季，不演「又到選舉」", () => {
  const S = opposition(33), ev = EVENT_MAP.case_6; S.story.trial = { ...S.story.trial, result: "keep" }; const kept = guestOf(ev, S);
  S.story.trial.result = "acquit"; const freed = guestOf(ev, S);
  assert.equal(kept.name, "江以寧"); assert.equal(freed.name, "孟景川");
  S.electionIn = 4; S.politics.local ??= {}; S.politics.local.last = { turn: S.turn - 1 }; assert.equal(misfit(S, "party_election_depoliticize_defense"), false);
  S.politics.local.last = { turn: S.turn }; assert.equal(misfit(S, "party_election_depoliticize_defense"), true);
});

test("條件 since／passed", () => {
  const S = createGame({ seed: 27, player: "taiwan", party: "hc" }); country(S).mem.flags.x = S.turn;
  assert.ok(checkCondition(S, { since: "x", within: 6 })); S.turn += 5; assert.ok(!checkCondition(S, { since: "x", within: 6 }));
  assert.ok(!checkCondition(S, { passed: BILLS[0].id })); S.politics.billPassed = { [BILLS[0].id]: 1 }; assert.ok(checkCondition(S, { passed: BILLS[0].id }));
});
