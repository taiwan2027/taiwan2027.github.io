// v0.4 數值與節奏修正的測試：行動點數、財政收支、冷卻、遞減報酬、數值回歸、
// 中國黨內路線檢討、存檔 v4、行事曆變體與情報摘要、危機升級與降級出口、最小結局系統。
import test from "node:test";
import assert from "node:assert/strict";
import { ARCS } from "../src/data/storyline.js";
import {
  createGame, country, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews,
  serialize, deserialize, EVENT_MAP, eventText, AP_PER_TURN, MAX_TURN, fiscalFlow, actionStatus,
  setForces, forcePool, continueAsNewPresident, continueAfterTerm,
} from "../src/engine/index.js";
import { regressionStep, LADDER_TENSION } from "../src/engine/turn.js";
import { eventWeight, isBriefOnly, CRISIS_TENSION } from "../src/engine/events.js";
import { holdPresidentialElection, removePresident } from "../src/engine/politics.js";
import { validateEvents } from "../src/engine/validate.js";
import { EVENTS } from "../src/data/events/index.js";
import { COUNTRIES } from "../src/data/countries.js";
import { ACTIONS } from "../src/data/actions.js";

const countryIds = Object.keys(COUNTRIES);
const game = (seed = 1, player = "taiwan") => createGame({ seed, player });
/** 結束回合並把所有待決事件選第一個可選項處理掉。 */
function step(S, n = 1) {
  for (let i = 0; i < n; i++) {
    if (S.gameOver?.continuable) continueAfterTerm(S); // 敗選或任期屆滿：照遊戲提供的選項接著玩
    assert.ok(endTurn(S).ok);
    for (let g = 0; S.pendingEvent && g < 8; g++) {
      const v = choiceViews(S, getPendingEvent(S)).find((x) => x.available);
      assert.ok(resolveEvent(S, v.index).ok);
    }
  }
}

// ───────── 1. 行動點數 ─────────
test("行動點數：每季 6 點，大型政策 2 點，用完就不能再行動，下一季重置", () => {
  const S = game(1, "china");
  country(S).budget = 80;
  assert.equal(S.ap, AP_PER_TURN);
  assert.equal(AP_PER_TURN, 6);
  for (const id of ["infrastructure", "welfare", "industry", "readiness"]) assert.equal(ACTIONS.find((a) => a.id === id).cost, 2, id);
  assert.ok(performAction(S, "infrastructure").ok);
  assert.ok(performAction(S, "welfare").ok);
  assert.equal(S.ap, 2);
  assert.ok(performAction(S, "dip_usa").ok);
  assert.equal(S.ap, 1);
  const r = performAction(S, "industry");
  assert.equal(r.ok, false);
  assert.match(r.message, /行動點數不足/);
  assert.ok(performAction(S, "consult").ok);
  assert.equal(S.ap, 0);
  assert.equal(performAction(S, "transparency").ok, false);
  step(S);
  assert.equal(S.ap, AP_PER_TURN);
});

// ───────── 2. 財政收支 ─────────
test("財政收支（每季）：收入 = (gdp×0.06 + trade×0.04)×2，固定支出 = (readiness×0.03 + stability×0.02)×2", () => {
  assert.deepEqual(fiscalFlow({ gdp: 50, trade: 50, readiness: 50, stability: 50 }), { income: 10, upkeep: 5, interest: 0, net: 5 });
  const S = game(2, "china"), c = country(S);
  Object.assign(c, { budget: 50, gdp: 60, trade: 60, readiness: 60, stability: 60 });
  S.tension = 40; S.world = 60;
  S.sim.arcs = Object.fromEntries(ARCS.map((x) => [x.id, 99])); // 故事線的財政效果另外測
  S.intelAlloc = { collection: 0, counter: 0, cyber: 0, vetting: 0 }; // 情報預算另外測
  const net = fiscalFlow(c).net;
  assert.ok(endTurn(S).ok);
  assert.equal(c.budget, 50 + net);
});

test("所有花錢的行動都檢查財政：沒有 minBudget 的以支出額為門檻", () => {
  const S = game(3, "china"), c = country(S);
  c.budget = 7;
  const r = performAction(S, "infrastructure"); // 支出 8
  assert.equal(r.ok, false);
  assert.match(r.message, /財政/);
  assert.equal(S.ap, AP_PER_TURN, "被拒絕時不扣點數");
  c.budget = 8;
  assert.ok(performAction(S, "infrastructure").ok);
  for (const a of ACTIONS) if ((a.effects?.budget ?? 0) < 0) assert.ok(!actionStatus({ ...S, ap: 9, countries: { ...S.countries, china: { ...c, budget: 0 } } }, a).ok, a.id);
});

// ───────── 3. 防衛透明溝通的代價與冷卻 ─────────
test("防衛透明溝通：支持率 −1，使用後下一季冷卻、隔一季可再用", () => {
  const S = game(4, "china"), c = country(S);
  c.approval = 50;
  assert.ok(performAction(S, "deescalate").ok);
  assert.equal(c.approval, 49);
  step(S);
  const r = performAction(S, "deescalate");
  assert.equal(r.ok, false, `第 ${S.turn} 回合仍在冷卻`);
  assert.match(r.message, /冷卻/);
  step(S);
  assert.ok(performAction(S, "deescalate").ok, "第 3 回合可再用");
});

// ───────── 4. 中國：黨內人事與路線檢討取代選舉 ─────────
test("中國不辦選舉：每 4 回合（一年）一次黨內人事與路線檢討，紀錄中沒有「選舉」", () => {
  const S = game(5, "china");
  assert.equal(performAction(S, "snap").ok, false);
  step(S, 5);
  assert.ok(S.log.some((l) => l.includes("黨內人事與路線檢討")));
  assert.ok(!S.log.some((l) => /選舉結果/.test(l)));
  assert.ok(!/選舉/.test(S.lastEvent));
});

// ───────── 5. 存檔 v4 ─────────
test("存檔：版本落後的存檔一律拒絕並提示重新開始；目前版本往返後可繼續玩", () => {
  const S = game(6);
  step(S, 3);
  for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) assert.throws(() => deserialize(JSON.stringify({ v, state: S })), /重新開始/);
  const m = deserialize(serialize(S));
  assert.equal(m.version, 12);
  assert.ok(performAction(m, "consult").ok);
  step(m, 3);
});

// ───────── 6. 遞減報酬 ─────────
test("同一行動同月或連續兩個月重複使用，效果減半（支出不減）；隔一個月恢復", () => {
  const S = game(7, "china"), c = country(S);
  const use = () => { c.approval = 40; c.budget = 60; assert.ok(performAction(S, "campaign").ok); return [c.approval - 40, c.budget - 60]; };
  assert.deepEqual(use(), [6, -3]);
  assert.deepEqual(use(), [3, -3], "同月第二次：效果減半，支出照付");
  step(S);
  assert.deepEqual(use(), [3, -3], "下個月：仍減半");
  step(S, 2);
  assert.deepEqual(use(), [6, -3], "隔一個月：恢復");
});

// ───────── 7. 數值回歸 ─────────
test("數值回歸：高於 85 每次 −2、高於 70 −1；低於 15 +2、低於 30 +1；每季套用兩次", () => {
  assert.deepEqual([95, 86, 80, 71, 50, 29, 14, 0].map(regressionStep), [-2, -2, -1, -1, 0, 1, 2, 2]);
  const S = game(8, "china"), c = country(S);
  S.tension = 40; S.world = 60;
  c.legitimacy = 95; c.relations.usa = 90;
  assert.ok(endTurn(S).ok);
  assert.equal(c.legitimacy, 91);
  assert.equal(c.relations.usa, 86);
});

test("什麼都不做的局，合法性與貿易不會被事件刷到 99", () => {
  for (let seed = 1; seed <= 16; seed++) {
    const S = game(seed, seed % 2 ? "taiwan" : "china");
    for (let t = 0; t < MAX_TURN && !S.gameOver; t++) step(S);
    const c = country(S);
    assert.ok(c.legitimacy < 99 && c.trade < 99, `seed ${seed}: legitimacy ${c.legitimacy} trade ${c.trade}`);
  }
});

// ───────── 8. 行事曆：文字變體與情報摘要 ─────────
test("textVariants：依條件取第一個符合的版本，否則用 text", () => {
  const S = game(9, "china"), ev = EVENT_MAP.cn_two_sessions;
  S.tension = 70;
  assert.equal(eventText(S, ev), ev.textVariants[0].text);
  S.tension = 40; country(S).gdp = 40;
  assert.equal(eventText(S, ev), ev.textVariants[1].text);
  country(S).gdp = 70;
  assert.equal(eventText(S, ev), ev.text);
  for (const e of EVENTS.filter((x) => x.category === "calendar")) assert.ok(e.textVariants?.length >= 1, `${e.id} 至少有一個變體`);
});

test("局勢平穩時，行事曆事件只寫進情報摘要；alwaysAsk 或 briefUnless 成立時仍要決策", () => {
  const S = game(10, "taiwan");
  S.month = 10; S.tension = 30; // 下一回合進入次年第 1 季（含 3 月兩會）
  assert.ok(endTurn(S).ok);
  assert.ok(!["signal_two_sessions", "tw_two_sessions_language"].includes(S.pendingEvent));
  assert.ok(S.log.some((l) => l.includes("情報摘要") && l.includes("兩會")));
  // 有危機旗標時照樣要決策
  const T = game(11, "taiwan");
  T.countries.taiwan.mem.flags.ladder_accommodated = 1;
  T.tension = 30;
  assert.equal(isBriefOnly(T, EVENT_MAP.signal_two_sessions), false);
  // 中國自己的重要會議：寫了新戲的那幾年要開會決定，其餘年份寫成一行紀錄（src/data/events/cn_view_main.js）
  const C = game(12, "china");
  C.tension = 20; C.year = 2028;
  assert.equal(isBriefOnly(C, EVENT_MAP.cn_two_sessions), false);
  C.year = 2029;
  assert.equal(isBriefOnly(C, EVENT_MAP.cn_two_sessions), true);
  assert.equal(isBriefOnly(C, EVENT_MAP.cn_beidaihe), true);
});

test("驗證器：textVariants 格式錯誤、briefUnless 用在非行事曆事件都會被抓出", () => {
  const base = { id: "x", category: "economy", title: "t", text: "t", choices: [{ label: "a" }] };
  assert.ok(validateEvents([{ ...base, textVariants: [{ text: "no if" }] }], { countryIds }).length > 0);
  assert.ok(validateEvents([{ ...base, briefUnless: [{ stat: "tension", gte: 1 }] }], { countryIds }).length > 0);
  assert.deepEqual(validateEvents(EVENTS, { countryIds }), []);
});

// ───────── 9. 危機節奏與降級出口 ─────────
test("緊張度一季 ≥ 60 → 排入升級階梯（台灣：行政施壓；中國：施壓工具選擇）", () => {
  for (const [player, id] of [["taiwan", "ladder_admin_pressure"], ["china", "cn_ladder_decision"]]) {
    const S = game(13, player);
    S.story = null; // 測主軸 v2 以外的舊系統：關掉主軸，免得主軸事件佔掉本季名額
    let got = null;
    for (let i = 0; i < 1 && got === null; i++) {
      S.tension = LADDER_TENSION + 5;
      assert.ok(endTurn(S).ok);
      while (S.pendingEvent && S.pendingEvent !== id) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((x) => x.available).index); // 同一季可能排在章節的開場之後
      if (S.pendingEvent === id) got = i;
    }
    assert.equal(got, 0, `${player}：高緊張的那一季觸發 ${id}`);
  }
});

test("緊張度 > 50 時危機類事件權重加倍", () => {
  const S = game(14), ev = EVENT_MAP.ladder_admin_pressure;
  S.tension = CRISIS_TENSION;
  const w = eventWeight(S, ev);
  S.tension = CRISIS_TENSION + 1;
  assert.equal(eventWeight(S, ev), w * 2);
});

test("升級階梯頂端（能源封鎖）的每個選項都必定接上降溫通道", () => {
  for (const ch of EVENT_MAP.ladder_energy_quarantine.choices) {
    assert.ok(ch.trigger.some((t) => t.event === "ladder_offramp" && (t.chance ?? 1) === 1), ch.label);
  }
  assert.ok(EVENT_MAP.ladder_offramp.choices.some((c) => c.effects.tension < 0));
  assert.ok(EVENT_MAP.techwar_truce_offramp.choices.some((c) => c.effects.tension < 0));
});

test("每個會升級的危機事件都有不需條件、不再升級的選項（可走的出口）", () => {
  const escalates = (ch) => (ch.effects?.tension ?? 0) > 0 || (ch.trigger ?? []).some((t) => !/offramp|truce|release/.test(t.event));
  for (const e of EVENTS.filter((x) => x.category === "crisis" || /^ladder_|techwar/.test(x.id))) {
    if (!e.choices.some(escalates)) continue;
    assert.ok(e.choices.some((ch) => !ch.requires?.length && !escalates(ch)), `${e.id} 沒有出口`);
  }
});

test("先前從未觸發的事件：從台灣或中國可隨機抽到的事件出發，沿連鎖都能到達", () => {
  const playable = ["taiwan", "china"];
  const roots = EVENTS.filter((e) => ((e.weight ?? 10) > 0 || e.schedule) && (!e.countries || e.countries.some((c) => playable.includes(c))));
  const reach = new Set(roots.map((e) => e.id));
  // 引擎會直接排入的事件（升級階梯入口）
  reach.add("ladder_admin_pressure"); reach.add("cn_ladder_decision");
  for (let changed = true; changed;) {
    changed = false;
    for (const id of [...reach]) for (const ch of EVENT_MAP[id].choices) for (const o of [ch, ...(ch.random ?? [])]) {
      for (const t of o.trigger ?? []) if (!reach.has(t.event)) { reach.add(t.event); changed = true; }
    }
  }
  const targets = ["ladder_offramp", "ladder_inspection_regime", "ladder_energy_quarantine", "techwar_truce_offramp", "techwar_countermeasures",
    "cn_techwar_blowback", "focus_energy_milestone", "focus_finance_milestone", "focus_civil_milestone", "advisory_opinion_issued",
    "ship_release_outcome", "cn_international_backlash", "ally_wavering", "tw_poll_usa_doubt"];
  for (const id of targets) assert.ok(reach.has(id), id);
  // 仲裁連鎖的起點 legal_track_initiated 只給美日（台灣不是海洋法公約締約方），開放美日操作後才可達
  assert.ok(!reach.has("arbitration_award_outcome") && EVENT_MAP.legal_track_initiated.countries.every((c) => !playable.includes(c)));
});

test("雙邊關係也會回歸：不經營的話，對美關係從 78 往 70 掉（ally_wavering／tw_poll_usa_doubt 因此可能出現）", () => {
  const S = game(15, "taiwan"), c = country(S);
  S.story = null; // 測主軸 v2 以外的舊系統：關掉主軸，免得主軸事件佔掉本季名額
  c.relations.usa = 78;
  for (let i = 0; i < 4; i++) { S.tension = 40; step(S); } // 2028 年第 1 季大選前
  assert.ok(c.relations.usa <= 74, `對美關係 ${c.relations.usa}`); // 執政黨專屬事件可能小幅加回
  assert.ok(EVENT_MAP.ally_wavering.conditions[0].anyOf.some((x) => x.stat === "tension"), "緊張度高時也會出現");
});

// ───────── 10. 結局 ─────────
test("時間上限：第 40 回合（2036 年第 4 季）結束 → 長期僵持；之後 endTurn、performAction、resolveEvent 都失敗；存檔保留結局", () => {
  const S = game(16, "china");
  S.turn = MAX_TURN;
  const r = endTurn(S);
  assert.ok(r.ok);
  assert.equal(S.gameOver.id, "frozen_stalemate");
  assert.match(S.gameOver.text, /評價：(勝|慘勝|平|敗|慘敗)/);
  assert.equal(endTurn(S).ok, false);
  assert.equal(performAction(S, "consult").ok, false);
  assert.equal(resolveEvent(S, 0).ok, false);
  assert.deepEqual(deserialize(serialize(S)).gameOver, S.gameOver);
});

test("中國：合法性與穩定同時 < 15 連續 2 季 → 領導層更替；中斷一季就重算", () => {
  const S = game(17, "china"), c = country(S);
  const low = () => { c.legitimacy = 5; c.stability = 5; };
  low(); step(S);
  c.legitimacy = 50; step(S); // 中斷
  assert.equal(S.gameOver, null);
  low(); step(S);
  assert.equal(S.gameOver, null);
  low(); assert.ok(endTurn(S).ok);
  assert.equal(S.gameOver.id, "cn_leadership_change");
});

test("台灣：罷免通過、彈劾成立、總統選舉政黨輪替 → 任期結束（文字依原因不同）", () => {
  const texts = new Set();
  for (const reason of ["recall", "impeachment"]) {
    const S = game(18);
    removePresident(S, reason === "recall" ? "罷免案通過" : "憲法法庭宣告彈劾成立", reason);
    assert.equal(S.gameOver.id, `tw_term_end_${reason}`);
    assert.equal(S.gameOver.title, "任期結束");
    texts.add(S.gameOver.text);
  }
  const S = game(19);
  S.politics.presidentParty = "xs"; // 小黨執政，選舉幾乎必定輪替
  holdPresidentialElection(S);
  assert.equal(S.gameOver?.id, "tw_term_end_turnover");
  texts.add(S.gameOver.text);
  assert.equal(texts.size, 3);
  // 同黨連任不結束
  const T = game(20);
  T.politics.presidentParty = "hc";
  T.countries.taiwan.polls.truth.vote_hc = 80;
  holdPresidentialElection(T);
  assert.equal(T.gameOver, null);
});

test("任期結束可選擇繼續：結局附評分、記入 endingsSeen、清除 gameOver 後照常進行；存檔保留", () => {
  const S = game(21);
  removePresident(S, "罷免案通過", "recall");
  assert.equal(S.gameOver.continuable, true);
  assert.match(S.gameOver.text, /綜合評分 \d+，評價：(勝|慘勝|平|敗|慘敗)/);
  assert.equal(endTurn(S).ok, false, "未選擇前不能繼續");
  const back = deserialize(serialize(S));
  assert.deepEqual(back.gameOver, S.gameOver);
  assert.ok(continueAsNewPresident(S).ok);
  assert.equal(S.gameOver, null);
  assert.equal(S.endingsSeen.length, 1);
  assert.equal(S.endingsSeen[0].id, "tw_term_end_recall");
  step(S, 3);
  assert.deepEqual(deserialize(serialize(S)).endingsSeen, S.endingsSeen);
  assert.equal(continueAsNewPresident(S).ok, false, "沒有結局時不能「繼續」");
});

test("長期僵持與中國領導層更替不能繼續", () => {
  const S = game(22, "china");
  S.turn = MAX_TURN;
  assert.ok(endTurn(S).ok);
  assert.ok(!S.gameOver.continuable);
  assert.equal(continueAsNewPresident(S).ok, false);
});

test("政黨輪替後只能轉任黨團領袖：遊戲照常進行，到原任期屆滿時新任總統就職、執政黨換人", () => {
  const S = game(23);
  S.politics.presidentParty = "xs";
  holdPresidentialElection(S);
  const winner = S.politics.president.pending.party;
  assert.equal(continueAsNewPresident(S).ok, false, "敗選後不能照樣當總統");
  assert.ok(continueAfterTerm(S).ok);
  assert.equal(S.role, "caucus");
  for (let i = 0; i < 60 && S.politics.presidentParty !== winner; i++) { // 本局的總統任期到 2030 年初
    if (S.gameOver) assert.ok(continueAfterTerm(S).ok);
    step(S);
  }
  assert.equal(S.politics.presidentParty, winner);
});

test("兵力調度：不花行動點；超過兵力池或非法態勢失敗；態勢改變平時訓練效果", () => {
  const S = game(24, "china"), ap = S.ap, pool = forcePool(S);
  assert.ok(setForces(S, { air: 1, sea: 1, reserve: 1, cyber: 1, deter: 1 }, { air: "attrit" }).ok);
  assert.equal(S.ap, ap);
  assert.equal(setForces(S, { air: pool + 1 }).ok, false);
  assert.equal(setForces(S, {}, { air: "衝鋒" }).ok, false);
  const r0 = country(S).units.find((u) => u.type === "空軍").readiness;
  step(S);
  assert.ok(country(S).units.find((u) => u.type === "空軍").readiness >= r0 - 2);
});
