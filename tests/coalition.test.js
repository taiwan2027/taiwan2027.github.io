// 聯合政府：你的黨坐在別人的內閣裡。規則、畫面、場次都要跟著變（src/engine/parliament.js、politics.js、src/data/events/script_opp_co.js）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, performAction, actionStatus, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { inCoalition, coalitionCost, enterCoalition, CO_VOTE, CO_STANCE } from "../src/engine/parliament.js";
import { resolveNoConfidence, polFields } from "../src/engine/politics.js";
import { outsideOnly, checkCondition } from "../src/engine/events.js";
import { sceneTick } from "../src/engine/oppstory.js";
import { roleLabel } from "../src/engine/roles.js";
import { mem } from "../src/engine/state.js";
import { OPP_CO } from "../src/data/events/script_opp_co.js";
import { REPORTS } from "../src/data/events/reports.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
/** 白色力量黨，坐在綠色島嶼黨的內閣裡。 */
function inside(party = "xs", stability = 60) {
  const S = createGame({ seed: 7, player: "taiwan", party });
  S.politics.coalition = { partners: [party], since: S.turn, terms: {}, stability, consensus: 60 };
  assert.ok(inCoalition(S)); assert.equal(roleOf(S), "caucus");
  return S;
}
const file = (S, signers = 48) => { S.politics.nc = { filedTurn: S.turn, signers, by: ["ca"] }; };
const settle = (S, id, i) => { S.pendingEvent = id; const r = resolveEvent(S, i); assert.ok(r.ok, `${id} ${i} ${r.message}`); return r; };

test("不信任案：坐在內閣裡投贊成就是退出；投反對穩住夥伴，不領票傷感情，沒有問到你就不算表態", () => {
  const S = inside(); file(S); resolveNoConfidence(S, "yes");
  assert.equal(S.politics.coalition, null);
  assert.ok(S.log.some((l) => l.includes("你的黨團投下贊成票")));
  for (const mine of ["no", "skip"]) { const T = inside(); file(T); resolveNoConfidence(T, mine); assert.equal(T.politics.coalition.stability, 60 + CO_VOTE[mine], mine); }
  const U = inside(); file(U); resolveNoConfidence(U); assert.equal(U.politics.coalition.stability, 60);
  const V = createGame({ seed: 7, player: "taiwan", party: "xs" }); file(V); resolveNoConfidence(V, "yes"); assert.equal(V.politics.coalition, null); // 不在內閣裡：照舊
});

test("又入閣一次：賀知行的筆記接著寫，每一次一句；離開內閣幾季、入閣過幾次，條件讀得到", () => {
  const S = createGame({ seed: 7, player: "taiwan", party: "xs" }), said = () => S.log.filter((l) => /賀知行/.test(l));
  assert.equal(polFields(S).coLeft, 99);
  enterCoalition(S); assert.equal(said().length, 0, "第一次入閣，他還沒有出場"); mem(S).seen.opp_co_first = { turn: S.turn, choice: 0 };
  const lines = [0, 1, 2, 3].map((k) => { S.politics.coalition = null; enterCoalition(S); assert.ok(checkCondition(S, { my: "coAgain", eq: k + 1 })); return said()[0]; });
  assert.match(lines[0], /第十二本/); assert.match(lines[1], /第二十三本/); assert.match(lines[2], /第三十四本/); assert.equal(new Set(lines).size, 3);
  assert.equal(polFields(S).coLeft, 99, "還在裡面"); S.politics.coalition = null; S.story.coEnd = S.turn - 1; assert.equal(polFields(S).coLeft, 1);
  S.pendingEvent = "opp_co_back"; assert.match(eventText(S, getPendingEvent(S)), /三十三本/);
});

test("坐在內閣裡不能提不信任案或發動倒閣；質詢和刪預算可以，夥伴會記著", () => {
  const S = inside(); S.ap = 20; S.caucus.influence = 90;
  for (const id of ["cc_no_confidence", "cc_topple"]) { const st = actionStatus(S, id); assert.equal(st.ok, false, id); assert.match(st.message, /先退出聯合政府/); }
  for (const id of ["cc_interpellation", "cc_budget_cut"]) { const T = inside(); T.ap = 20; T.caucus.influence = 90; const r = performAction(T, id); assert.ok(r.ok, `${id} ${r.message}`); assert.ok(T.politics.coalition.stability < 60, id); }
  const O = createGame({ seed: 7, player: "taiwan", party: "xs" }); O.ap = 20; O.caucus.influence = 90;
  assert.doesNotMatch(actionStatus(O, "cc_no_confidence").message ?? "", /先退出聯合政府/);
});

test("選項上寫的聯盟穩定度，和實際變的一樣；會退出的寫明退出", () => {
  const ids = [...OPP_CO.filter((e) => e.id !== "opp_co_back").map((e) => e.id), "opp_nc_vote", "opp_gov_report"];
  for (const id of ids) for (const i of EVENT_MAP[id].choices.keys()) {
    const S = inside(); if (id === "opp_nc_vote") file(S); if (id === "opp_co_war") S.phase = "war";
    S.pendingEvent = id; const ev = getPendingEvent(S), view = choiceViews(S, ev)[i], cost = coalitionCost(S, ev.choices[i].acts);
    settle(S, id, i);
    if (cost.leave) { assert.match(view.preview, /退出聯合政府/, id); assert.equal(S.politics.coalition, null, id); }
    else { assert.equal(S.politics.coalition.stability, 60 + cost.d, `${id} ${i}`); if (cost.d) assert.ok(view.preview.includes(`聯盟穩定度${cost.d > 0 ? "↑" : "↓"}${Math.abs(cost.d)}`), `${id} ${i} ${view.preview}`); else assert.doesNotMatch(view.preview, /聯盟穩定度/); }
  }
  assert.deepEqual(Object.keys(CO_STANCE), ["support", "amend", "oppose", "boycott"]);
});

test("自己的黨過半了，就不會再去別人的內閣；換了夥伴，上一次入閣的場次不會接著演", () => {
  const S = createGame({ seed: 7, player: "taiwan", party: "xs" }); S.politics.president.pending = null; S.politics.coalition = null;
  Object.assign(S.politics.ly.seats, { hc: 40, ca: 12, xs: 58 });
  assert.match(actionStatus(S, "cc_join").message ?? "", /你們自己就過半了/);
  const after = OPP_CO.filter((e) => e.scene.sameCo && e.scene.after);
  assert.ok(after.length >= 1);
  for (const e of after) for (const [at, want] of [[20, false], [34, true]]) { // 前一場演在上一次入閣（第 20 回合）或這一次（第 34 回合）
    const T = inside(); T.turn = 40; T.politics.coalition.since = 30; mem(T).queue = [];
    mem(T).seen = Object.fromEntries(OPP_CO.filter((x) => x !== e).map((x) => [x.id, { turn: x.id === e.scene.after ? at : 31, choice: 0 }]));
    sceneTick(T, false);
    assert.equal(mem(T).queue.some((q) => q.event === e.id), want, `${e.id} 前一場在第 ${at} 回合`);
  }
});

test("身分、選項、施政報告：在內閣裡就不再叫你在野黨", () => {
  const S = inside(), O = createGame({ seed: 7, player: "taiwan", party: "xs" });
  assert.equal(roleLabel(S), "黨主席（聯合政府）"); assert.equal(roleLabel(O), "黨主席（在野）");
  assert.equal(polFields(S).inCo, 1); assert.equal(polFields(O).inCo, 0);
  file(S); S.pendingEvent = "opp_nc_vote"; const nc = getPendingEvent(S);
  assert.match(nc.choices[0].label, /退出/); assert.match(eventText(S, nc), /你們的部長|內閣/);
  S.politics.nc = null; S.pendingEvent = "opp_gov_report"; const rep = getPendingEvent(S);
  assert.doesNotMatch(rep.choices.map((c) => c.label).join(""), /在野/);
  assert.equal(REPORTS.filter((r) => r.key.startsWith("co")).length, 5);
});

test("入閣以後的場次：第一場先演，隔兩季以上一場，只在內閣裡演；賀知行第一次出場就說明是誰", () => {
  assert.equal(OPP_CO.length, 14);
  assert.match(OPP_CO[0].text, /賀知行，他管過二十年安養院，是你們派進去管長照的部長/);
  const S = inside(); mem(S).queue = [];
  sceneTick(S, false);
  const has = (T) => mem(T).queue.map((q) => q.event).filter((id) => id.startsWith("opp_co_"));
  assert.deepEqual(has(S), ["opp_co_first"]);
  const O = createGame({ seed: 7, player: "taiwan", party: "xs" }); mem(O).queue = []; sceneTick(O, false); assert.deepEqual(has(O), []);
});

/** 隨機玩：一直想辦法入閣。 */
const RUNS = Array.from({ length: 14 }, (_, k) => {
  const S = createGame({ seed: 900 + k * 31, player: "taiwan", party: "xs" }), rnd = lcg(k * 91 + 3), g = { S, ev: [], in: 0 };
  for (let t = 0; t < 60; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    if (roleOf(S) === "caucus" && !S.politics.coalition) for (let i = 0; i < 3 && !S.politics.coalition; i++) { S.ap = Math.max(S.ap, 4); performAction(S, "cc_join"); }
    if (inCoalition(S)) { S.politics.coalition.stability = Math.max(S.politics.coalition.stability, 45); g.in++; }
    if (!endTurn(S).ok) break;
    if (S.focus?.dropped?.turn === S.turn) { g.dropped = (g.dropped ?? 0) + 1; for (const f of S.focus.active) assert.ok(!S.focus.dropped.ids.includes(f.id), `剛停掉的國策又啟動：${f.id}`); }
    for (let i = 0; S.pendingEvent && !S.gameOver && i < 12; i++) {
      const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available), c = vs[Math.floor(rnd() * vs.length)];
      g.ev.push({ id: ev.id, turn: S.turn, co: inCoalition(S), role: roleOf(S), phase: S.phase, text: `${ev.title}\n${eventText(S, ev)}\n${ev.choices.map((x) => x.label).join("\n")}` });
      assert.ok(resolveEvent(S, c.index).ok, ev.id);
    }
  }
  return g;
});

test("整局：只有外面的人才做的事，入閣時不會出現；入閣以後的戲不會在外面演", () => {
  const ids = new Set(OPP_CO.map((e) => e.id)), seen = new Set(), quarters = RUNS.reduce((a, g) => a + g.in, 0);
  assert.ok(quarters > 150, `入閣 ${quarters} 季`);
  for (const g of RUNS) {
    let last = -9;
    for (const e of g.ev) {
      if (e.co) { assert.ok(!outsideOnly(g.S, e.id) || !inCoalition(g.S), e.id); assert.doesNotMatch(e.text, /影子內閣|在野布局|在野黨主席|你們在野/, `${e.id}：${e.text.slice(0, 60)}`); }
      if (!ids.has(e.id)) continue;
      seen.add(e.id);
      assert.equal(e.co, e.id !== "opp_co_back", `${e.id} 演錯邊`);
      if (e.id !== "opp_co_back") { assert.ok(e.turn - last >= 1, e.id); last = e.turn; }
    }
  }
  assert.ok(seen.size >= 11, `演過 ${[...seen]}`);
  assert.ok(RUNS.reduce((a, g) => a + (g.dropped ?? 0), 0) >= 3, "換了政府，前朝的國策停下來");
});
