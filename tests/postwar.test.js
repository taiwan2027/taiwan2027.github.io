// 停火後的重建（src/engine/postwar.js）與在野的停火場次。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, performAction, actionStatus, EVENT_MAP } from "../src/engine/index.js";
import { startWar, warPhaseAct } from "../src/engine/wartime.js";
import { postwarTick, rebuildView, rebuilding, REBUILD_MAX } from "../src/engine/postwar.js";
import { runActs } from "../src/engine/politics.js";
import { OPP_MORE } from "../src/data/events/script_opp_more.js";
import { OPP_WAR } from "../src/data/events/script_opp_war.js";
import { OPP_HOME } from "../src/data/events/script_opp_home.js";
import { OPP_CO } from "../src/data/events/script_opp_co.js";
import { fiscalFlow } from "../src/engine/turn.js";

/** 打過仗、剛停火的局：把損失直接寫進去。 */
function truce(party = "hc") {
  const S = createGame({ seed: 5, player: "taiwan", party }), c = country(S);
  startWar(S, "escalation");
  Object.assign(c, { gdp: 20, trade: 20, stability: 25, approval: 20, budget: 60 });
  for (const u of c.units) Object.assign(u, { strength: 35, readiness: 25 });
  warPhaseAct(S, "ceasefire");
  return S;
}
const run = (S, n) => { for (let i = 0; i < n; i++) { S.turn++; country(S).budget = 60; postwarTick(S); } return country(S); };

test("停火後民調、社會與部隊會慢慢恢復，但不會超過戰前", () => {
  const S = truce(), pre = S.wartime.pre, c = run(S, 8);
  assert.ok(c.stability > 35 && c.gdp > 28 && c.approval > 28, JSON.stringify([c.stability, c.gdp, c.approval]));
  assert.ok(c.units.every((u) => u.strength > 38 && u.strength < pre.units[u.id].strength), "兩年還補不滿");
  run(S, 200);
  assert.ok(c.stability <= pre.stability && c.gdp <= pre.gdp && c.approval <= 50);
  for (const u of c.units) assert.ok(u.strength <= pre.units[u.id].strength);
});

test("投入重建比放著不管快；停火前不能做，每塊最多三級", () => {
  const P = createGame({ seed: 5, player: "taiwan", party: "hc" });
  assert.equal(actionStatus(P, "pw_army").ok, false);
  const a = truce(), b = truce();
  for (const id of ["pw_society", "pw_army", "pw_home"]) { a.ap = 9; assert.ok(performAction(a, id).ok, id); }
  assert.deepEqual(a.wartime.rebuild, { home: 1, society: 1, army: 1 });
  runActs(a, Array.from({ length: 5 }, () => ({ type: "rebuild", key: "army" })));
  assert.equal(a.wartime.rebuild.army, REBUILD_MAX);
  const x = run(a, 6), y = run(b, 6);
  assert.ok(x.units[0].strength > y.units[0].strength + 4 && x.stability > y.stability);
  assert.equal(rebuildView(a).length, 3);
});

test("再次開戰就停止重建", () => {
  const S = truce(); startWar(S, "escalation");
  assert.equal(rebuilding(S), false); assert.equal(rebuildView(S), null);
});

test("在野停火場次：至少有一個選項推進重建，每一場都有代價", () => {
  const all = [...OPP_MORE, ...OPP_WAR, ...OPP_HOME, ...OPP_CO], pw = all.filter((e) => e.scene.postwar && !e.scene.if);
  assert.ok(pw.length >= 11);
  for (const e of pw) assert.ok(EVENT_MAP[e.id] && (e.choices.some((c) => (c.acts ?? []).some((x) => x.type === "rebuild"))), e.id);
  for (const e of all) for (const c of e.choices) assert.ok(Object.entries(c.effects).some(([k, d]) => (k === "tension" ? d > 0 : d < 0)) || c.acts.some((a) => a.influence < 0 || a.momentum < 0 || a.unity < 0), `${e.id}／${c.label} 沒有代價`);
});

test("重建的錢：利息先付一部分，四年後恢復；四種財源各有不同", () => {
  const S = truce(), c = country(S); c.debt = 80;
  const full = (() => { const r = c.relief; delete c.relief; const x = fiscalFlow(c).interest; c.relief = r; return x; })();
  assert.ok(fiscalFlow(c).interest < full, "停火後利息先少付");
  const money = (plan) => { const X = truce(); country(X).debt = 80; runActs(X, [{ type: "rebuildPlan", plan }]); let sum = 0; for (let i = 0; i < 12; i++) { X.turn++; const b = (country(X).budget = 40); postwarTick(X); sum += country(X).budget - b; } return { sum, interest: fiscalFlow(country(X)).interest, debt: country(X).debt, home: X.wartime.rebuild.home }; };
  const m = Object.fromEntries(["act", "fast", "fund", "lean"].map((k) => [k, money(k)]));
  assert.ok(m.act.sum > m.fast.sum && m.fund.sum > m.fast.sum && m.act.debt > 80 && m.fund.debt === 80, JSON.stringify(m));
  assert.ok(m.fast.home > m.lean.home && m.lean.interest < m.fast.interest);
  run(S, 17); assert.equal(c.relief, undefined);
  assert.equal(fiscalFlow({ ...c, debt: 80 }).interest >= full - 2, true);
});
