import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, actionStatus, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, proposeBill, continueAsCaucusLeader } from "../src/engine/index.js";
import { endTaiwanTerm } from "../src/engine/endings.js";
import { FOCUS_TREES } from "../src/data/focus_trees.js";
const TW_FOCUS = FOCUS_TREES.find((t) => t.country === "taiwan").focuses[0].id;
import { caucusTick, caucusAfterInauguration, billStance, billTick } from "../src/engine/parliament.js";

const asCaucus = (seed) => {
  const S = createGame({ seed }), c = country(S);
  c.cabinet = { defense: null, foreign: null, finance: null, intel: null, chief: null };
  S.focus.active = [{ id: TW_FOCUS, left: 3, rushed: false }];
  endTaiwanTerm(S, "turnover"); continueAsCaucusLeader(S); S.ap = 20;
  S.politics.presidentParty = S.caucus.party === "ca" ? "hc" : "ca"; // 下一季新總統就職
  S.turn++; caucusTick(S);
  return S;
};

test("換黨執政：新政府任命自己的政務官，前朝國策喊停", () => {
  const S = asCaucus(1), c = country(S);
  assert.ok(Object.values(c.cabinet).every(Boolean), JSON.stringify(c.cabinet));
  assert.ok(S.focus.active.every((a) => a.gov), "前朝國策喊停，只剩新政府的");
  assert.equal(S.caucus.gov, S.politics.presidentParty);
});

test("執政黨會送法案要你表態，也會推國策並每季彙報", () => {
  const S = asCaucus(2);
  S.pendingEvent = null; S.countries.taiwan.mem.queue = [];
  for (let i = 0; i < 12 && !S.politics.bill; i++) { S.turn++; caucusTick(S); }
  assert.equal(S.politics.bill?.by, "gov", "政府送了法案");
  assert.ok(S.countries.taiwan.mem.queue.some((q) => q.event === "opp_gov_bill"), "排入表態事件");
  assert.ok(S.focus.active.some((a) => a.gov), "政府推動國策");
  assert.ok(S.govBrief.focus.length && S.govBrief.cabinet.length && S.govBrief.bill, "彙報有國策、內閣與法案");
  assert.ok(billStance(S, "oppose").ok);
  assert.equal(S.politics.bill.opp, "oppose");
});

test("在野表態會改變表決：杯葛擋得下來的機率高於支持", () => {
  let passSupport = 0, passBoycott = 0;
  for (let seed = 0; seed < 30; seed++) {
    for (const stance of ["support", "boycott"]) {
      const S = asCaucus(100 + seed);
      S.politics.bill = { id: "territorial_resilience_act", clause: 1, strength: 2, stage: "floor", since: S.turn - 1, by: "gov", deals: {} };
      billStance(S, stance); S.politics.bill.since = S.turn - 1;
      billTick(S);
      if (S.politics.billsDone[0].pass) stance === "support" ? passSupport++ : passBoycott++;
    }
  }
  assert.ok(passSupport > passBoycott, `支持 ${passSupport}、杯葛 ${passBoycott}`);
});

test("在野提案：送審後可以拉攏第三勢力或找執政黨協商", () => {
  const S = asCaucus(3);
  assert.equal(actionStatus(S, "cc_court_third").ok, false, "沒有本黨提案時不能協商");
  assert.ok(proposeBill(S, "territorial_resilience_act", 0).ok);
  assert.equal(S.politics.bill.by, "caucus");
  S.caucus.influence = 100;
  let tries = 0;
  while (!Object.keys(S.politics.bill.deals).length && tries++ < 20) { S.ap = 20; S.actionsUsed = {}; performAction(S, "cc_court_third"); S.cooldowns = {}; }
  assert.ok(Object.keys(S.politics.bill.deals).length, "談成一個政黨");
});

test("重回執政：前朝政務官總辭，這一季免費組閣", () => {
  const S = asCaucus(4), c = country(S);
  S.caucus.returning = true;
  caucusAfterInauguration(S);
  assert.equal(S.role, "president");
  assert.ok(Object.values(c.cabinet).every((v) => v === null));
  assert.equal(S.cabWindow, S.turn, "組閣期從就職這一季開始");
});

test("整段在野：事件流不卡、表態與施政報告事件會出現", () => {
  const S = asCaucus(5), seen = new Set();
  for (let t = 0; t < 16 && !S.gameOver; t++) {
    assert.ok(endTurn(S).ok);
    for (let g = 0; S.pendingEvent && g < 8; g++) { seen.add(S.pendingEvent); resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); }
    if (S.gameOver) break;
  }
  assert.ok(seen.has("opp_gov_bill"), [...seen].join(","));
  assert.ok(seen.has("opp_gov_report"));
});
