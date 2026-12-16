// v0.9 階段 3：補給與能源庫存。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, performAction, actionStatus } from "../src/engine/index.js";
import { stockDelta, importFlow, supplyTick, supplyFromStocks } from "../src/engine/supply.js";
import { EVENTS } from "../src/data/events/index.js";

test("開局四種庫存；台灣能源存量低於中國", () => {
  const t = country(createGame({ seed: 1, player: "taiwan" })), c = country(createGame({ seed: 1, player: "china" }));
  assert.deepEqual(Object.keys(t.stocks), ["energy", "food", "materials", "shipping"]);
  assert.ok(t.stocks.energy < c.stocks.energy);
});

test("進口流量受貿易、緊張度、貿易開放法律影響；台灣比中國更怕進口中斷", () => {
  const S = createGame({ seed: 2, player: "taiwan" }), c = country(S);
  const f0 = importFlow(S, c);
  S.tension = 90; assert.ok(importFlow(S, c) < f0);
  S.tension = 40; c.laws.trade = 0; assert.ok(importFlow(S, c) < f0);
  c.trade = 20; c.laws.trade = 2;
  const tw = stockDelta(S, c).energy;
  const C = createGame({ seed: 2, player: "china" }), cc = country(C); cc.trade = 20;
  assert.ok(tw < stockDelta(C, cc).energy, "貿易同樣萎縮時台灣的能源缺口較大");
});

test("庫存偏低拖累經濟與穩定；節約管制降低能源消耗", () => {
  const S = createGame({ seed: 3, player: "taiwan" }), c = country(S);
  c.stocks.energy = 5; c.trade = 10;
  const t = supplyTick(S, c);
  assert.ok(t.fx.gdp < 0 && t.fx.stability < 0);
  const d0 = stockDelta(S, c).energy;
  S.ap = 6; assert.ok(performAction(S, "sup_rationing").ok);
  assert.ok(stockDelta(S, c).energy > d0);
});

test("戰時不另外扣庫存：庫存跟著戰時量表；開戰時的補給季數由庫存換算", () => {
  const S = createGame({ seed: 4, player: "taiwan" }), c = country(S);
  assert.ok(supplyFromStocks({ stocks: { energy: 90, food: 90, materials: 90 } }) > supplyFromStocks({ stocks: { energy: 20, food: 20, materials: 20 } }));
  S.phase = "blockade"; S.wartime = { supply: 3, lanes: 30 };
  const t = supplyTick(S, c);
  assert.deepEqual(t.fx, {});
  assert.equal(c.stocks.shipping, 30);
  assert.ok(c.stocks.energy <= 27);
});

test("補給行動與事件：戰略儲備增加庫存；運補協議需要對美關係；事件條件與庫存相連", () => {
  const S = createGame({ seed: 5, player: "taiwan" }), c = country(S);
  const e0 = c.stocks.energy;
  assert.ok(performAction(S, "sup_reserve").ok && c.stocks.energy > e0);
  c.relations.usa = 30; S.ap = 6;
  assert.equal(actionStatus(S, "sup_tw_shipping_pact").ok, false);
  const sup = EVENTS.filter((e) => e.id.startsWith("sup_"));
  assert.ok(sup.length >= 6 && sup.every((e) => e.conditions.some((x) => "stock" in x)));
  for (let i = 0; i < 4; i++) assert.ok(endTurn(S).ok || S.pendingEvent);
});
