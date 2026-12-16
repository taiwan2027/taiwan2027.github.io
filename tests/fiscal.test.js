// 財政來源多元化：收入分項、上限、特別稅走立法院、評等與地方債務。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, performAction, actionStatus, fiscalFlow, endTurn } from "../src/engine/index.js";
import { revenueRows, fiscView, fiscalTick } from "../src/engine/fiscal.js";
import { EVENTS } from "../src/data/events/index.js";
import { ACTIONS } from "../src/data/actions.js";

test("沒有政策調整時，分項加總等於原本的收入公式", () => {
  const c = { gdp: 60, trade: 70, fisc: { soeBase: 0, landBase: 0 } };
  const sum = revenueRows(c).reduce((a, r) => a + r[2], 0);
  assert.ok(Math.abs(sum - (60 * 0.06 + 70 * 0.04) * 2) < 1e-9);
});

test("稅率調升有上限：第 4 次不能再調", () => {
  const S = createGame({ seed: 5 }), c = country(S);
  for (let i = 0; i < 3; i++) { S.ap = 6; S.cooldowns = {}; assert.ok(performAction(S, "fin_income_tax").ok); }
  S.ap = 6; S.cooldowns = {};
  assert.equal(actionStatus(S, "fin_income_tax").ok, false);
  assert.equal(c.fisc.incomeTax, 3);
  assert.ok(fiscView(c).burden >= 3, "稅負感累積");
});

test("特別稅要送立法院，三讀通過後才開徵；審議中不能再送", () => {
  const S = createGame({ seed: 6 });
  assert.ok(performAction(S, "fin_special_tax").ok);
  assert.equal(S.politics.bill.id, "special_tax");
  assert.equal(country(S).fisc.special, 0);
  S.ap = 6; S.cooldowns = {};
  assert.equal(actionStatus(S, "fin_special_tax").ok, false);
});

test("債務越高評等越低、利率越高；互換協議降低利率", () => {
  const c = { gdp: 50, budget: 40, debt: 10, fisc: {} };
  const a = fiscView(c).rate;
  c.debt = 70;
  const b = fiscView(c);
  assert.ok(b.rate > a && b.ratingIndex >= 2);
  c.fisc.swap = 3;
  assert.ok(fiscView(c).rate < b.rate);
});

test("中國：財政見底時以地方融資墊付，地方債務增加並產生利息", () => {
  const S = createGame({ seed: 7, player: "china" }), c = country(S);
  c.budget = 8;
  const before = c.fisc.localDebt, t = fiscalTick(c, 1);
  assert.ok(t.fx.budget > 0 && c.fisc.localDebt > before);
  c.fisc.localDebt = 80;
  assert.ok(fiscalFlow(c).interest >= 2);
  assert.ok(endTurn(S).ok);
});

test("財政行動都在財政組、都有冷卻或上限；財政事件 10–14 件且每個選項都有代價", () => {
  const fin = ACTIONS.filter((a) => a.id.startsWith("fin_"));
  assert.ok(fin.length >= 14);
  for (const a of fin) { assert.equal(a.group, "fiscal", a.id); assert.ok(a.cooldown || a.fiscCap, a.id); }
  const ev = EVENTS.filter((e) => e.id.startsWith("fin_"));
  assert.ok(ev.length >= 10 && ev.length <= 14, `${ev.length}`);
  for (const e of ev) for (const ch of e.choices) assert.ok(Object.entries(ch.effects).some(([k, d]) => (["tension", "debt", "fisc.localDebt"].includes(k) ? d > 0 : d < 0)), `${e.id}／${ch.label}`);
});
