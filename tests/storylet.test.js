import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../src/engine/index.js";
import { EVENT_MAP, eligibleEvents, storyletCause, eventHeadline, pickStorylet } from "../src/engine/events.js";
import { mem } from "../src/engine/state.js";
import { EVENTS } from "../src/data/events/index.js";
import { STORYLET_LINKS, STORYLET_THEMES, FLAG_SOURCES } from "../src/data/storylets.js";

test("劇情片段：前因清單裡的事件與旗標都存在", () => {
  const flags = new Set(Object.keys(FLAG_SOURCES));
  for (const e of EVENTS) for (const c of e.choices) for (const f of [...(c.setFlags ?? []), ...(c.random ?? []).flatMap((o) => o.setFlags ?? [])]) flags.add(f);
  for (const [id, refs] of Object.entries(STORYLET_LINKS)) {
    assert.ok(EVENT_MAP[id], `未知事件 ${id}`);
    for (const r of refs) assert.ok(r.startsWith("flag:") ? flags.has(r.slice(5)) : EVENT_MAP[r], `${id} 的前因 ${r} 不存在`);
  }
  for (const g of STORYLET_THEMES) for (const id of g) assert.ok(EVENT_MAP[id], `未知事件 ${id}`);
});

test("劇情片段：前因兩年內發生過才算接續，標題標出「因為」", () => {
  const S = createGame({ seed: 3, player: "taiwan" });
  const ev = EVENT_MAP.fin_rating_downgrade;
  assert.equal(storyletCause(S, ev), null);
  mem(S).seen.fiscal_pressure = { turn: S.turn, choice: 0 };
  assert.equal(storyletCause(S, ev).title, EVENT_MAP.fiscal_pressure.title);
  assert.match(eventHeadline(S, ev), /因為：財政吃緊/);
  S.turn += 9;
  assert.equal(storyletCause(S, ev), null);
});

const POOL = ["airspace_incident", "trade_slowdown", "export_boom", "inflation_pressure"].map((id) => EVENT_MAP[id]);
test("劇情片段：有接續劇情時優先抽到它（固定種子可重現）", () => {
  const pick = () => {
    const S = createGame({ seed: 11, player: "taiwan" });
    mem(S).seen.regional_military_activity = { turn: S.turn, choice: 0 };
    return pickStorylet(S, POOL)?.id;
  };
  const a = pick();
  assert.equal(a, pick());
  let hits = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const S = createGame({ seed, player: "taiwan" });
    mem(S).seen.regional_military_activity = { turn: S.turn, choice: 0 };
    if (pickStorylet(S, POOL)?.id === "airspace_incident") hits++;
  }
  assert.ok(hits >= 25, `接續事件只被抽到 ${hits}/40 次`);
});

test("劇情片段：同主題近似事件兩年內不接連出現", () => {
  const S = createGame({ seed: 3, player: "taiwan" });
  S.tension = 70;
  mem(S).seen.undersea_cable_damage = { turn: S.turn, choice: 0 };
  assert.ok(!eligibleEvents(S).some((e) => e.id === "cs_cable_incident"));
});
