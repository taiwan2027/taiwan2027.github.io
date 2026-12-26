// 財政來源多元化：收入分項、上限、特別稅走立法院、評等與地方債務。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, performAction, actionStatus, fiscalFlow, endTurn } from "../src/engine/index.js";
import { revenueRows, fiscView, fiscalTick } from "../src/engine/fiscal.js";
import { EVENTS } from "../src/data/events/index.js";
import { ACTIONS } from "../src/data/actions.js";
import { easeSpend, bookBudget, EVENT_SPEND } from "../src/engine/state.js";
import { hintOf, spendOf } from "../src/engine/actions.js";
import { startWar } from "../src/engine/wartime.js";
import { resolveEvent, choiceViews, getPendingEvent } from "../src/engine/index.js";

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

test("自己做的決定，後果等得到：漲電價有人上街，接援助附一張清單，加關稅有人反制，多賣地房市往下", () => {
  for (const [player, action, id] of [["taiwan", "fin_utility_price", "fin_utility_backlash"], ["taiwan", "fin_arms_offset", "fin_aid_strings"], ["china", "fin_tariff", "fin_tariff_retaliation"], ["china", "fin_land_property", "fin_property_slump"]]) {
    let hit = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const S = createGame({ seed, player }), c = country(S);
      for (let i = 0; i < 9 && !S.gameOver; i++) {
        c.budget = Math.max(c.budget, 50); if (i === 1) assert.ok(performAction(S, action).ok, action);
        endTurn(S);
        for (let g = 0; S.pendingEvent && g < 14; g++) { if (S.pendingEvent === id) hit++; resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); }
      }
      assert.equal(hit >= seed - 1, true, `${id} 前 ${seed} 局只來了 ${hit} 次`);
    }
  }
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

test("台灣的大筆支出打折、同一季的事件不會疊著扣穿；中國與還債不變", () => {
  const S = createGame({ seed: 8 }), cn = createGame({ seed: 8, player: "china" });
  assert.equal(easeSpend(S, { budget: -10 }).budget, -7); assert.equal(easeSpend(S, { budget: -4 }).budget, -4);
  assert.equal(easeSpend(S, { budget: -10, debt: -10 }).budget, -10); assert.equal(easeSpend(cn, { budget: -10 }).budget, -10);
  country(S).budget -= EVENT_SPEND; bookBudget(S, "事件", country(S).budget + EVENT_SPEND, true);
  assert.equal(easeSpend(S, { budget: -8 }, true).budget, -3); assert.equal(easeSpend(S, { budget: -8 }).budget, -6);
  const a = ACTIONS.find((x) => x.id === "buy_airdef"), b = country(S).budget;
  assert.ok(hintOf(S, a).includes(`財政 −${spendOf(S, a)}`)); assert.ok(performAction(S, "buy_airdef").ok);
  assert.equal(country(S).budget, b - spendOf(S, a));
});

test("財政明細：每一季記下的增減加起來等於財政實際的變化", () => {
  const S = createGame({ seed: 9 }), c = country(S);
  for (let i = 0; i < 30 && !S.gameOver; i++) {
    const from = c.budget;
    assert.ok(endTurn(S).ok);
    for (let k = 0; S.pendingEvent && k < 9; k++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index);
    performAction(S, "bonds"); performAction(S, "readiness");
    assert.equal(S.fiscLog.filter((x) => x.t === S.turn).reduce((a, x) => a + x.d, 0), c.budget - from, `第 ${S.turn} 季`);
  }
  assert.ok(S.fiscLog.every((x) => x.t >= S.turn - 1), "只留最近兩季");
});

test("新的賺錢行動：每項都有代價，供應鏈投資案三季後回收", () => {
  for (const id of ["fin_spectrum", "fin_subsidy_cut", "fin_supply_deal", "fin_ally_loan"]) {
    const a = ACTIONS.find((x) => x.id === id), cost = [a.effects, a.delayed.effects].some((fx) => Object.entries(fx).some(([, d]) => d < 0));
    assert.ok(cost, id); assert.ok(performAction(createGame({ seed: 3 }), id).ok, id);
  }
  const S = createGame({ seed: 3 }); performAction(S, "fin_supply_deal");
  assert.deepEqual(S.delayed.map((d) => [d.due - S.turn, d.effects.budget]), [[3, 13]]);
});

test("開戰那一季動用一次國安準備金；停火後再打不會再給，中國玩家沒有", () => {
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ seed: 12, player }); let n = 0;
    S.tension = 99; S.phase = "crisis"; startWar(S, "escalation");
    for (let i = 0; i < 4 && !S.gameOver; i++) { S.pendingEvent = null; if (i === 2) S.phase = "war"; endTurn(S); n += (S.fiscLog ?? []).filter((x) => x.t === S.turn && x.label.includes("準備金")).length; }
    assert.equal(n, player === "taiwan" ? 1 : 0, player);
  }
});
