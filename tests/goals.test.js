// 三黨勝利條件與在野開局（docs/ENDINGS.md §1.5）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, serialize, deserialize, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, performAction, actionStatus, roleOf, goalsView } from "../src/engine/index.js";
import { ACTIONS } from "../src/data/actions.js";
import { EVENT_MAP } from "../src/engine/events.js";
import { coalitionTick, CALM_TENSION } from "../src/engine/parliament.js";
import { eventAllowed } from "../src/engine/roles.js";
import { goalsTick, partyVerdict } from "../src/engine/goals.js";
import { holdPresidentialElection } from "../src/engine/politics.js";
import { PARTY_GOALS, GOAL_N } from "../src/data/goals.js";
import { endGame } from "../src/engine/endings.js";

const game = (party, seed = 7) => createGame({ seed, player: "taiwan", party });
/** 讓 party 在下一次總統大選勝出（調整民意，不碰亂數）。 */
const landslide = (S, party) => { for (const id of ["hc", "ca", "xs"]) country(S).polls.truth["vote_" + id] = id === party ? 90 : 3; };
const step = (S) => { endTurn(S); for (let g = 0; S.pendingEvent && g < 8; g++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); };

test("開局身分：綠是現任總統，藍、白是在野黨主席，總統都是綠", () => {
  for (const [p, seats] of [["hc", 49], ["ca", 51], ["xs", 10]]) {
    const S = game(p);
    assert.equal(roleOf(S), p === "hc" ? "president" : "caucus");
    assert.equal(S.politics.presidentParty, "hc");
    assert.equal(S.politics.ly.seats[p], seats);
    assert.equal(goalsView(S).rows.length, 3);
  }
  assert.deepEqual(["hc", "ca", "xs"].map((p) => PARTY_GOALS[p].level), ["標準", "困難", "專家"]);
});

test("在野時不能用總統專屬行動，也不會遇到總統專屬事件", () => {
  const S = game("ca"); S.ap = 20;
  for (const a of ACTIONS.filter((x) => x.roles && !x.roles.includes("caucus"))) assert.equal(actionStatus(S, a).ok, false, a.id);
  for (const p of ["ca", "xs"]) for (let seed = 1; seed <= 4; seed++) {
    const G = game(p, seed);
    for (let i = 0; i < 20 && !G.gameOver; i++) {
      endTurn(G);
      for (let g = 0; G.pendingEvent && g < 8; g++) { assert.ok(eventAllowed(G, EVENT_MAP[G.pendingEvent]), G.pendingEvent); resolveEvent(G, choiceViews(G, getPendingEvent(G)).find((v) => v.available).index); }
    }
  }
});

test("總統大選：黨主席勝選轉為總統，再敗選回到在野，都不結束遊戲", () => {
  for (const p of ["ca", "xs"]) {
    const S = game(p);
    while (S.year === 2027) step(S);
    landslide(S, p); S.politics.president.pending = null; holdPresidentialElection(S);
    assert.equal(S.politics.president.pending.party, p);
    for (let i = 0; i < 3 && roleOf(S) !== "president"; i++) step(S);
    assert.equal(roleOf(S), "president", p); assert.equal(S.gameOver, null);
    goalsTick(S);
    landslide(S, "hc"); S.politics.president.pending = null; holdPresidentialElection(S);
    assert.equal(S.gameOver, null); assert.equal(roleOf(S), "caucus"); assert.equal(S.caucus.party, p);
  }
});

test("達成的項目永久保留；席次掉回去不收回", () => {
  const B = game("ca"); Object.assign(B.goals.done, { president: 6, term: 22 });
  assert.match(goalsView(B).rows[0].now, /已做滿一任/);
  const S = game("xs");
  S.politics.ly.seats.xs = GOAL_N.xsSeats; goalsTick(S);
  assert.ok(goalsView(S).rows[0].done);
  S.politics.ly.seats.xs = 8; goalsTick(S);
  assert.ok(goalsView(S).rows[0].done);
});

test("入閣的在野黨在聯盟穩定時每季降低兩岸緊張；不穩定、沒入閣或開戰時不會", () => {
  const cooled = (party, partners, stability, phase = "peace") => {
    const S = game(party); S.phase = phase; S.tension = 60; S.crossStrait = { attitude: 60, response: "", turn: 0 };
    S.politics.coalition = partners && { partners, since: 1, terms: {}, stability, consensus: 50 };
    coalitionTick(S); return [60 - S.tension, S.crossStrait.attitude - 60];
  };
  assert.deepEqual(cooled("xs", ["xs"], 80), [CALM_TENSION, 1]);
  assert.deepEqual(cooled("xs", ["xs"], 40), [0, 0]);
  assert.deepEqual(cooled("xs", null, 0), [0, 0]);
  assert.deepEqual(cooled("xs", ["xs"], 80, "war"), [0, 0]);
  assert.deepEqual(cooled("ca", ["xs"], 80), [0, 0]);
  assert.deepEqual(cooled("hc", ["xs"], 80), [0, 0]);
});

test("白可以加入聯合政府；綠、藍不行", () => {
  const S = game("xs"); S.caucus.influence = 100; S.ap = 5;
  for (let i = 0; i < 12 && !S.politics.coalition; i++) { S.ap = 5; S.cooldowns = {}; performAction(S, "cc_join"); }
  assert.deepEqual(S.politics.coalition?.partners, ["xs"]);
  const B = game("ca"); B.ap = 5; assert.equal(actionStatus(B, "cc_join").ok, false);
});

test("共同底線優先於目標：被迫統一、兩敗俱傷不算贏；三黨的戰爭結局評價", () => {
  for (const p of ["hc", "ca", "xs"]) {
    const S = game(p); for (const r of PARTY_GOALS[p].rows) S.goals.done[r.key] = 1;
    S.wartime = { warStart: 5 };
    for (const id of ["war_annexation", "war_mutual_ruin", "tw_blockade_capitulation", "tw_surrender_without_war", "tw_political_collapse"]) assert.match(partyVerdict(S, id).grade, /敗$/, `${p} ${id}`);
    assert.equal(partyVerdict(S, "war_mutual_ruin").grade, "慘敗");
  }
  const at = (p, set = () => {}) => { const S = game(p); S.wartime = { warStart: 5 }; set(S); return partyVerdict(S, "war_rival_sues_for_peace").grade; };
  assert.equal(at("hc"), "慘勝");
  assert.equal(at("ca", (S) => { S.goals.warGov = true; }), "平");
  assert.equal(at("ca", (S) => { country(S).mem.flags.opp_joint_statement = 5; }), "慘勝");
  assert.equal(at("xs"), "平");
  assert.equal(at("xs", (S) => { S.politics.coalition = { partners: ["xs"], since: 3 }; S.goals.co = { since: 3, q: 4, bills: 0, def: 0 }; }), "慘勝");
});

test("結局畫面帶著目標結算；進度在存檔裡", () => {
  const S = game("ca"); S.goals.done.majority = 5;
  const L = deserialize(serialize(S)); assert.equal(L.goals.done.majority, 5); assert.equal(roleOf(L), "caucus");
  endGame(L, "war_annexation", "x", "y");
  assert.equal(L.gameOver.grade, "慘敗"); assert.equal(L.gameOver.goals.rows.length, 3);
});

test("0.12 舊存檔：沒有目標欄位的藍、白總統局，維持總統身分並可繼續", () => {
  for (const p of ["ca", "xs"]) {
    const S = createGame({ seed: 3, player: "taiwan" }); S.politics.presidentParty = p; // 0.12 的開局：該黨直接是總統
    const old = JSON.parse(serialize(S)); delete old.state.goals;
    const L = deserialize(JSON.stringify(old));
    assert.equal(roleOf(L), "president"); assert.equal(L.goals.party, p); assert.equal(L.politics.presidentParty, p);
    for (let i = 0; i < 6 && !L.gameOver; i++) step(L);
    assert.ok(L.turn > 5 || L.gameOver);
  }
});

test("從在野開局玩到 2040 年：不會卡住，每季都有事可做", () => {
  for (const p of ["ca", "xs"]) for (let seed = 1; seed <= 6; seed++) {
    const S = game(p, seed * 101);
    let quiet = 0;
    for (let i = 0; i < 60 && !S.gameOver; i++) {
      const before = S.turn, acts = ACTIONS.filter((a) => !a.extreme && actionStatus(S, a).ok).length;
      const log = S.log[0];
      step(S);
      if (S.gameOver?.continuable) continueAfterTerm(S);
      assert.ok(S.gameOver || S.turn === before + 1, `${p} ${seed} 卡在第 ${before} 回合`);
      if (!acts && S.log[0] === log) quiet++;
    }
    assert.ok(S.gameOver, `${p} ${seed} 沒有結局`); assert.equal(quiet, 0);
    assert.ok(S.gameOver.grade, S.gameOver.id);
  }
});

test("藍的國會過半：連續兩屆改選才算，中斷重算，開局席次不算", () => {
  const S = game("ca"), row = () => goalsView(S).rows.find((r) => r.key === "majority");
  const term = (n) => { S.politics.ly.seats.ca = n; S.politics.ly.termNo++; goalsTick(S); };
  S.politics.ly.seats.ca = 60; goalsTick(S); goalsTick(S);
  assert.match(row().now, /連續過半 0／2 屆/); assert.equal(row().done, false);
  term(57); goalsTick(S); assert.equal(row().done, false); assert.match(row().now, /已過半 1 屆，再贏下一次就達成/);
  term(56); assert.match(row().now, /0／2 屆/);
  term(60); assert.equal(row().done, false);
  term(58); assert.equal(row().done, true);
  term(30); assert.equal(row().done, true);
});

test("舊存檔：已達成的維持已達成；沒有屆數紀錄的從下一次改選開始算", () => {
  const S = game("ca"); delete S.goals.maj; S.goals.done.majority = 5; S.politics.ly.termNo++; goalsTick(S);
  assert.equal(goalsView(S).rows.find((r) => r.key === "majority").done, true);
  const L = game("ca"); delete L.goals.maj; L.politics.ly.seats.ca = 60; L.politics.ly.termNo++; goalsTick(L);
  assert.equal(L.goals.maj, 1); assert.equal(L.goals.done.majority, undefined);
});

test("白單獨過半一次就有「第三條路」；綠的目標沒有國會過半", () => {
  const S = game("xs"); S.politics.ly.seats.xs = 57; goalsTick(S); assert.ok(S.goals.ach.includes("第三條路"));
  assert.ok(!goalsView(game("hc")).rows.some((r) => r.key === "majority"));
});

test("已經做不到的那一項會說清楚，也不再教人怎麼做", () => {
  const row = (S, key) => goalsView(S).rows.find((r) => r.key === key);
  const S = game("hc"); assert.equal(row(S, "windows").lost, false); assert.match(row(S, "windows").how, /韌性/); assert.match(row(S, "windows").now, /共 6 個/);
  S.wartime = { warStart: 9, by: "rival" }; assert.equal(row(S, "windows").lost, true); assert.match(row(S, "windows").how, /不再算/); assert.match(row(S, "windows").now, /打過仗以後不再算/); assert.equal(row(S, "noStart").lost, false);
  S.wartime.by = "player"; assert.equal(row(S, "noStart").lost, true); assert.equal(row(S, "noStart").done, false);
  S.story.windows = Object.fromEntries([1, 2, 3, 4].map((k) => [k, { state: "closed" }])); assert.equal(row(S, "windows").done, true); assert.equal(row(S, "windows").lost, false, "開打以前就關滿四個，算達成");
  const C = game("ca"); assert.equal(row(C, "record").lost, false); C.goals.warGov = true; assert.equal(row(C, "record").lost, true); assert.match(row(C, "record").how, /開過戰/); C.goals.warGov = false; assert.equal(row(C, "record").lost, false, "開戰的時候不是你執政");
});
