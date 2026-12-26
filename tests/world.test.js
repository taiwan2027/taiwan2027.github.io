import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, performAction, actionStatus, fiscalFlow, serialize, deserialize, continueAsNewPresident, continueAfterTerm } from "../src/engine/index.js";
import { briefView, advanceWorld, SIM_KEYS } from "../src/engine/world.js";
import { ARCS } from "../src/data/storyline.js";
import { BRIEF_LINES } from "../src/data/briefs.js";

const clear = (S) => { for (let g = 0; S.pendingEvent && g < 8; g++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); };
const step = (S, n = 1) => { for (let i = 0; i < n; i++) { if (S.gameOver?.continuable) continueAfterTerm(S); assert.ok(endTurn(S).ok); clear(S); } };

test("每季都有對岸國情簡報：五項數值與變化、1–3 句政策或發言；美日各一句", () => {
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ seed: 50, player });
    for (let i = 0; i < 6; i++) {
      step(S);
      const b = briefView(S);
      assert.ok(b, `${player} 第 ${i + 1} 季沒有簡報`);
      assert.equal(b.rival, player === "taiwan" ? "china" : "taiwan");
      assert.deepEqual(b.stats.map((s) => s.key), SIM_KEYS);
      assert.ok(b.items.length >= 1 && b.items.length <= 3);
      assert.deepEqual(b.others.map((o) => o.id), ["usa", "japan"]);
    }
  }
});

test("背景國家模擬不動用主亂數，數值在範圍內，同種子可重現", () => {
  const a = createGame({ seed: 51 }), b = createGame({ seed: 51 });
  step(a, 8); step(b, 8);
  assert.equal(serialize(a), serialize(b));
  for (const c of Object.values(a.countries)) for (const k of SIM_KEYS) assert.ok(c[k] >= 0 && c[k] <= 100);
  assert.deepEqual(deserialize(serialize(a)), a);
});

test("每季至少一則本季頭條；故事線一季推進一幕，不會超過幕數", () => {
  const S = createGame({ seed: 52 });
  for (let i = 0; i < 39 && !S.gameOver; i++) {
    step(S);
    assert.ok(S.sim.headlines.length >= 1, `第 ${S.turn} 回合沒有頭條`);
  }
  for (const a of ARCS.filter((x) => x.countries.includes("taiwan"))) assert.ok((S.sim.arcs[a.id] ?? 0) <= a.scenes.length);
  assert.ok(Object.values(S.sim.arcs).some((n) => n >= 3), "十年內故事線應有推進");
});

test("國情簡報輪流出現：平常六季內不重複；圍海、打仗的時候只用寫給那個時候的句子", () => {
  const AT = new Map(Object.values(BRIEF_LINES).flat().map((x) => [x.text, x.at]));
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ seed: 57, player }), last = {};
    for (let i = 0; i < 30; i++) {
      S.phase = "peace"; S.tension = 40; S.turn = i + 1; S.month = [1, 4, 7, 10][i % 4];
      advanceWorld(S);
      for (const t of [...S.sim.brief.items, ...S.sim.brief.others].map((x) => x.text)) {
        assert.equal(AT.get(t), undefined, `平常出現了圍海或打仗的句子：${t}`);
        assert.ok(last[t] == null || S.turn - last[t] >= 6, `${player} 隔 ${S.turn - last[t]} 季就重複：${t}`);
        last[t] = S.turn;
      }
    }
    for (const [phase, at] of [["blockade", "block"], ["war", "war"]]) for (let i = 0; i < 6; i++) {
      S.phase = phase; S.turn++;
      advanceWorld(S);
      for (const t of [...S.sim.brief.items, ...S.sim.brief.others].map((x) => x.text)) assert.ok([at, "hot"].includes(AT.get(t)), `${phase} 出現了：${t}`);
    }
  }
});

test("財政增收：公債加財政也加債務並產生利息；稅制改革兩季後提高每季收入", () => {
  const S = createGame({ seed: 53 }), c = country(S);
  const b0 = c.budget;
  assert.ok(performAction(S, "bonds").ok);
  assert.equal(c.budget, Math.min(100, b0 + 12));
  assert.equal(c.debt, 12);
  assert.equal(fiscalFlow(c).interest, 1);
  const T = createGame({ seed: 53 }), t = country(T);
  assert.ok(performAction(T, "tax_reform").ok);
  assert.equal(t.revenue, 0);
  step(T); assert.equal(t.revenue, 0, "一季後尚未生效");
  step(T); assert.equal(t.revenue, 3, "兩季後生效");
  assert.equal(actionStatus(T, "tax_reform").ok, false, "冷卻中");
});

test("財政見底會扣支持率與穩定", () => {
  const S = createGame({ seed: 54 }), c = country(S);
  c.budget = 0; c.gdp = 0; c.trade = 0; c.readiness = 60; c.stability = 60;
  const a0 = c.approval;
  assert.ok(endTurn(S).ok);
  assert.ok(S.log.some((l) => l.includes("財政見底")));
  assert.ok(c.approval < a0 + 3);
});

test("兩岸對話：關係不足不能開官方會談；台灣與中國各有自己的工具", () => {
  const S = createGame({ seed: 55 });
  country(S).relations.china = 20;
  assert.match(actionStatus(S, "cs_official_talks").message, /關係不足/);
  country(S).relations.china = 35;
  const t0 = S.tension;
  assert.ok(performAction(S, "cs_official_talks").ok);
  assert.ok(S.tension < t0 && country(S).relations.china > 35);
  assert.equal(actionStatus(S, "cn_drills").ok, false);
  const C = createGame({ seed: 55, player: "china" });
  assert.ok(performAction(C, "cn_drills").ok);
  assert.equal(actionStatus(C, "cs_hotline").ok, false);
});
