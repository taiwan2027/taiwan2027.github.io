// v0.9 階段 4：外交承諾與陣營。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, actionStatus, performAction } from "../src/engine/index.js";
import { allianceTick, allianceView } from "../src/engine/alliance.js";
import { modBoosted } from "../src/engine/spirits.js";
import { EVENTS } from "../src/data/events/index.js";

test("開局有美日兩國的承諾、條約、軍售、制裁與國內壓力；每季 AI 國策會更新", () => {
  const S = createGame({ seed: 1, player: "taiwan" }), c = country(S);
  assert.deepEqual(Object.keys(c.allies), ["usa", "japan"]);
  allianceTick(S, c);
  assert.ok(c.allies.usa.focus && c.allies.japan.focus);
  assert.equal(allianceView(S).length, 2);
});

test("台灣：關係好承諾上升；承諾太低出現被拋棄的焦慮；承諾高又高緊張被要求克制", () => {
  const S = createGame({ seed: 2, player: "taiwan" }), c = country(S);
  c.relations.usa = 95; const c0 = c.allies.usa.commit;
  for (let i = 0; i < 4; i++) { c.relations.usa = 95; allianceTick(S, c); }
  assert.ok(c.allies.usa.commit > c0);
  c.allies.usa.commit = 10; c.allies.japan.commit = 10; allianceTick(S, c);
  assert.ok(c.spirits.some((s) => s.id === "abandonment_fear"));
  c.allies.usa.commit = 90; S.tension = 85; allianceTick(S, c);
  assert.ok(c.mem.queue.some((q) => q.event === "all_restraint"));
});

test("危機時依承諾與條約決定是否出手，並影響戰時量表", () => {
  let direct = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const S = createGame({ seed, player: "taiwan" }), c = country(S);
    c.allies.usa.commit = 95; c.allies.usa.treaty = 3; c.allies.usa.pressure = 20;
    S.phase = "blockade"; S.wartime = { startTurn: 1, lanes: 40, intl: 50, enemy: 70, supply: 6 };
    allianceTick(S, c);
    if (c.allies.usa.support.kind === "direct") { direct++; assert.ok(S.wartime.lanes > 40); }
  }
  assert.ok(direct >= 15, `直接介入 ${direct}/30`);
});

test("中國：高緊張時制裁升級並帶來制裁精神；可談判解除制裁", () => {
  const S = createGame({ seed: 3, player: "china" }), c = country(S);
  S.tension = 85;
  for (let i = 0; i < 4; i++) allianceTick(S, c);
  assert.ok(c.allies.usa.sanction >= 2);
  assert.ok(c.spirits.some((s) => s.id === "sanctions_bite"));
  S.ap = 6; const s0 = c.allies.usa.sanction;
  assert.ok(performAction(S, "all_cn_sanction_talks").ok && c.allies.usa.sanction === s0 - 1);
});

test("軍售審批：凍結時台灣不能軍購；快速通道強化軍購；安保升級需要承諾 ≥60", () => {
  const S = createGame({ seed: 4, player: "taiwan" }), c = country(S);
  c.allies.usa.arms = 0;
  assert.match(actionStatus(S, "buy_asym").message ?? "", /凍結/);
  c.allies.usa.arms = 3;
  assert.ok(modBoosted(c, "buy_asym"));
  c.allies.usa.commit = 50;
  assert.equal(actionStatus(S, "all_tw_treaty").ok, false);
  c.allies.usa.commit = 70;
  assert.ok(actionStatus(S, "all_tw_treaty").ok);
  assert.ok(EVENTS.filter((e) => e.id.startsWith("all_")).length >= 8);
});
