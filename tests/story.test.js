import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, choiceViews, getPendingEvent, country } from "../src/engine/index.js";
import { warChance, storyTick, storyView, levels, FIRST_WAR_Q, WAR_P, US_TYPES } from "../src/engine/story.js";
import { STORY_EVENTS } from "../src/data/events/story.js";
import { tensionFloor } from "../src/engine/state.js";

const tw = (seed = 1) => createGame({ seed, player: "taiwan" });
const at = (S, year, q) => { S.year = year; S.month = q * 3 - 2; };

test("台灣開局有主軸狀態；中國沒有", () => {
  const S = tw(1);
  assert.ok(S.story && S.story.act === 1 && Object.keys(US_TYPES).includes(S.story.us.type));
  assert.equal(createGame({ seed: 1, player: "china" }).story, undefined);
  assert.ok(storyView(S).actTitle);
});

test("戰爭窗口：2028 年第四季以前開戰機率為 0；窗口內壓力夠高才有機率；事前關窗後歸 0", () => {
  const S = tw(2), s = S.story;
  s.P = 95; s.W = 90; s.M = 60;
  at(S, 2028, 3);
  assert.equal(warChance(S, 2028 * 4 + 3), 0, "第一個窗口之前不會開戰");
  assert.ok(warChance(S, FIRST_WAR_Q) > 0, "窗口內、壓力高 → 有機率");
  s.P = WAR_P - 1;
  assert.equal(warChance(S, FIRST_WAR_Q), 0, "統一壓力不到門檻 → 不開戰");
  s.P = 95; s.windows.w2028 = { state: "closed" };
  assert.equal(warChance(S, FIRST_WAR_Q), 0, "已關窗 → 不開戰");
  s.W = 30; assert.equal(warChance(S, 2031 * 4 + 2), 0, "窗口外、急迫感不高 → 不開戰");
});

test("窗口開始時韌性、外部支持、兩岸溝通都夠高 → 事前關窗", () => {
  const S = tw(3), c = country(S);
  at(S, 2028, 4);
  Object.assign(c, { readiness: 95, gdp: 95 }); Object.assign(c.stocks, { energy: 95, food: 95 });
  c.relations.usa = 95; c.relations.japan = 95; c.allies.usa.commit = 95; S.story.us.deal = 0; S.story.us.room = 90;
  S.tension = 20; if (S.crossStrait) S.crossStrait.attitude = 90;
  const lv = levels(S);
  assert.ok(lv.R >= 62 && lv.S >= 62 && lv.C >= 55, JSON.stringify(lv));
  storyTick(S);
  assert.equal(S.story.windows.w2028?.state, "closed");
});

test("整局：主軸事件會出現、統一壓力會推進、緊張度下限跟著統一壓力升", () => {
  const S = tw(4), seen = new Set();
  S.politics.electionDelay = 999; // 不換人，看完整十年
  const floor0 = tensionFloor(S);
  for (let t = 0; t < 40 && !S.gameOver; t++) {
    assert.ok(endTurn(S).ok);
    for (let g = 0; S.pendingEvent && g < 8; g++) { seen.add(S.pendingEvent); const v = choiceViews(S, getPendingEvent(S)).filter((x) => x.available); assert.ok(resolveEvent(S, v[(t + g) % v.length].index).ok); }
  }
  assert.ok(seen.has("sv_m0_01"), "序章");
  assert.ok([...seen].filter((id) => id.startsWith("sv_")).length >= 10, "主軸事件夠多");
  assert.ok(S.story.P > 12, `統一壓力有推進：${S.story.P}`);
  assert.ok(tensionFloor(S) >= floor0);
});

test("主軸事件：每個選項至少兩項可見效果，台灣專屬、由引擎排程", () => {
  for (const ev of STORY_EVENTS) {
    assert.ok(ev.engineQueued && ev.weight === 0, ev.id);
    for (const ch of ev.choices) assert.ok(Object.keys(ch.effects ?? {}).length >= 2, `${ev.id}「${ch.label}」`);
  }
});

test("人物線：每位人物是支線上的 2–3 個節點，旗標會改寫後面的文字", async () => {
  const { SIDELINES } = await import("../src/data/sidelines.js");
  const { EVENT_MAP, eventText } = await import("../src/engine/events.js");
  const nodes = SIDELINES.flatMap((l) => l.nodes.map((n) => n.id));
  for (const who of ["hai", "lisa", "zhou", "lin", "huang", "chen"]) {
    const n = nodes.filter((id) => id?.startsWith(`arc_${who}_`)).length;
    assert.ok(n >= 2 && n <= 3, `${who} 出場 ${n} 次`);
  }
  for (const e of Object.values(EVENT_MAP).filter((x) => x.id.startsWith("arc_"))) for (const c of e.choices) assert.equal(c.trigger, undefined, `${e.id} 不再自行連載`);
  const S = tw(6);
  S.countries.taiwan.mem.flags.arc_reporter_trust = 1;
  assert.match(eventText(S, EVENT_MAP.arc_zhou_3), /林若安/);
});
