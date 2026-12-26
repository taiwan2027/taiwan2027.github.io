import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../src/engine/index.js";
import { EVENT_MAP, eventHeadline } from "../src/engine/events.js";
import { mem } from "../src/engine/state.js";
import { openBeats } from "../src/engine/narrative.js";
import { THREADS } from "../src/data/narrative.js";

const open = (S, th) => openBeats(S).find((x) => x.thread.id === th)?.beat.id ?? null;

test("劇情線：節點事件都存在", () => {
  for (const th of THREADS) for (const b of th.beats) for (const id of b.events) assert.ok(EVENT_MAP[id], `${th.id}.${b.id} 的 ${id} 不存在`);
});

test("劇情線：危機升級照順序走，不跳級、不倒退重演", () => {
  const S = createGame({ seed: 3, player: "taiwan" });
  S.tension = 55; S.turn = 20;
  const see = (id) => { mem(S).seen[id] = { turn: S.turn, choice: 0 }; };
  assert.equal(open(S, "ladder"), "gray"); // 沒有灰色地帶就不會直接進到軍演
  see("gray_zone_pressure");
  assert.equal(open(S, "ladder"), "lawfare");
  see("ship_detained");
  assert.equal(open(S, "ladder"), "drill");
  see("regional_military_activity");
  assert.equal(open(S, "ladder"), "shock");
  see("shipping_insurance_spike");
  assert.equal(open(S, "ladder"), "allies");
  S.turn += 9; // 兩年後灰色地帶「過期」，但已走到後段的階梯不倒退回第一步
  see("allied_consultation"); see("ship_detained"); see("regional_military_activity"); see("shipping_insurance_spike");
  assert.notEqual(open(S, "ladder"), "gray");
});

test("劇情線：大選倒數半年的事件標出時機與前一步", () => {
  const S = createGame({ seed: 3, player: "taiwan" });
  S.electionIn = 2;
  mem(S).seen.pre_election_pressure = { turn: S.turn - 1, choice: 0 };
  assert.equal(open(S, "election"), "interfere");
  assert.match(eventHeadline(S, EVENT_MAP.inf_election_interference), /因為：大選倒數半年（前一步：選前壓力）/);
});

test("支線 v2：每條 5–6 節點、高潮是兩難（三個選項各付不同代價）、節點都有研究依據、高潮旗標對得上", async () => {
  const { SIDELINES } = await import("../src/data/sidelines.js");
  const { SIDE_HOLD } = await import("../src/data/narrative.js");
  const { EVENTS } = await import("../src/data/events/index.js");
  assert.equal(SIDELINES.length, 6);
  const kind = (k) => (["budget", "gdp", "trade"].includes(k) ? "資源" : /^(relations\.usa|relations\.japan|ally\.)/.test(k) ? "盟友" : /^vote\./.test(k) ? "支持者" : k === "story.M" ? "誤判" : null);
  for (const l of SIDELINES) {
    assert.ok(l.nodes.length >= 5 && l.nodes.length <= 6, `${l.id} 節點數 ${l.nodes.length}`);
    for (const n of l.nodes) { assert.ok(n.basis?.length > 10, `${l.id} 節點缺研究依據`); for (const id of [n.id, n.alt?.id, ...(n.passive ?? [])].filter(Boolean)) assert.ok(EVENT_MAP[id], `${l.id}：${id} 不存在`); }
    const top = l.nodes.find((n) => n.beat === "高潮");
    assert.ok(top, `${l.id} 沒有高潮`);
    const costs = EVENT_MAP[top.id].choices.map((c) => new Set(Object.entries(c.effects).filter(([k, d]) => kind(k) && (k === "story.M" ? d > 0 : d < 0)).map(([k]) => kind(k))));
    assert.ok(costs.every((c) => c.size), `${l.id} 高潮每個選項都要付資源、盟友信任、支持者或誤判風險的代價`);
    assert.ok(new Set(costs.map((c) => [...c].sort().join())).size === 3, `${l.id} 高潮三個選項的代價要不同`);
    const last = l.nodes[l.nodes.length - 1], ev = EVENT_MAP[last.id];
    assert.ok((ev.textVariants ?? []).some((v) => v.if.some((c) => c.chose === top.id || c.flag)), `${l.id} 的「合」要回收高潮的選擇`);
  }
  const kinds = new Set(EVENTS.filter((e) => e.story).map((e) => e.story.kind));
  const setFlags = new Set(EVENTS.flatMap((e) => e.choices.flatMap((c) => c.setFlags ?? [])));
  for (const [f, ks] of Object.entries(SIDE_HOLD)) { assert.ok(setFlags.has(f), `沒有選項設 ${f}`); for (const k of ks) assert.ok(kinds.has(k), `未知加壓手段 ${k}`); }
});

test("支線 v2：每局抽三條、照順序排入、沒抽到的線（含人物）不出現；進度加到主軸", async () => {
  const { sideTick, sideBonus } = await import("../src/engine/sidelines.js");
  const { SIDE_GAP, SIDE_STEP } = await import("../src/data/sidelines.js");
  const { levels } = await import("../src/engine/story.js");
  const S = createGame({ seed: 3, player: "taiwan" });
  assert.equal(S.story.sides.length, 3);
  assert.equal(new Set(S.story.sides.map((x) => x.id)).size, 3);
  S.story.sides = [{ id: "military", i: 0, next: 0, last: null, at: 0 }];
  const r0 = levels(S).R;
  sideTick(S);
  assert.deepEqual(mem(S).queue.map((q) => q.event), ["side_mil_reserve_drill"]);
  sideTick(S); assert.equal(mem(S).queue.length, 1, "要隔幾季才推下一個節點");
  S.turn += SIDE_GAP; sideTick(S);
  assert.equal(mem(S).queue.length, 1, "前一段還排著，後一段先不排");
  const play = () => { const q = mem(S).queue.shift(); mem(S).seen[q.event] = { turn: S.turn, choice: 0 }; }; // 演完排著的那一段
  play(); sideTick(S);
  assert.equal(mem(S).queue[0].event, "arc_huang_1");
  assert.equal(mem(S).queue[0].from, "side_mil_reserve_drill", "電報會寫「因為：前一個節點」");
  for (let k = 2; k < SIDE_STEP; k++) { play(); S.turn += SIDE_GAP; sideTick(S); }
  assert.equal(sideBonus(S, "R"), 1); assert.equal(levels(S).R, r0 + 1);
  assert.equal(EVENT_MAP.arc_lisa_1.weight, 0, "人物段落不會自己隨機登場");
  play(); S.role = "caucus"; S.turn += SIDE_GAP; const before = mem(S).queue.length; sideTick(S); // 在野：行政節點由政府處理，只留摘要
  const id = S.story.sides[0].last;
  assert.equal(mem(S).queue.length, before); assert.ok(mem(S).seen[id]?.brief, `${id} 應寫成情報摘要`);
});

test("危機升級優先：兩年內沒有灰色地帶／海警執法，軍演不會隨機出現；有了才會", async () => {
  const { eligibleEvents } = await import("../src/engine/events.js");
  const S = createGame({ seed: 5, player: "taiwan" });
  S.tension = 60; S.turn = 30;
  const has = () => eligibleEvents(S).some((e) => e.id === "regional_military_activity");
  assert.equal(has(), false);
  mem(S).seen.gray_zone_pressure = { turn: 18, choice: 0 }; // 12 季前：太久
  assert.equal(has(), false);
  mem(S).seen.gray_zone_pressure = { turn: 26, choice: 0 };
  assert.equal(has(), true);
});
