import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, performAction, actionStatus, fiscalFlow, serialize, deserialize, continueAsNewPresident, continueAfterTerm, scheduleEvent } from "../src/engine/index.js";
import { startWar, escalate } from "../src/engine/wartime.js";
import { briefView, advanceWorld, advanceStory, newsNow, SIM_KEYS } from "../src/engine/world.js";
import { ARCS, HOT_HEADS, HOT_NEXT, TIMELINE } from "../src/data/storyline.js";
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

test("這一季船才圍上來、才開打：簡報和頭條換成那個時候的，數值和亂數不動", () => {
  const AT = new Map(Object.values(BRIEF_LINES).flat().map((x) => [x.text, x.at])), lines = (S) => [...S.sim.brief.items, ...S.sim.brief.others].map((x) => x.text);
  for (const player of ["taiwan", "china"]) for (const [from, to, at] of [["crisis", "blockade", "block"], ["crisis", "war", "war"], ["blockade", "war", "war"]]) for (let seed = 1; seed <= 12; seed++) {
    const S = createGame({ seed, player }); Object.assign(S, { turn: 7, year: 2028, month: 10, tension: 80, phase: from });
    advanceWorld(S); advanceStory(S);
    const rng = S.sim.rng, stats = JSON.stringify(S.sim.brief.stats), n = S.sim.brief.items.length, name = `${player} ${from} → ${to}`;
    newsNow(S); assert.equal(S.sim.headlines.includes(HOT_HEADS[player][at]), false, `${name}：還沒有變`);
    S.phase = to; newsNow(S);
    assert.equal(S.sim.rng, rng, `${name} 亂數`); assert.equal(JSON.stringify(S.sim.brief.stats), stats); assert.equal(S.sim.brief.items.length, n);
    for (const t of lines(S)) assert.ok([at, "hot"].includes(AT.get(t)), `${name}：${t}`);
    assert.equal(S.sim.headlines[0], HOT_HEADS[player][at]); assert.ok(S.sim.headlines.every((h) => !TIMELINE.some((m) => m.headline === h && m.hot)), name);
    const once = JSON.stringify(S.sim); newsNow(S); assert.equal(JSON.stringify(S.sim), once, "同一季只換一次");
  }
  const S = createGame({ seed: 5 }); S.turn = 9; S.phase = "war"; advanceWorld(S); advanceStory(S); const was = JSON.stringify(S.sim); S.phase = "ceasefire"; newsNow(S); assert.equal(JSON.stringify(S.sim), was, "停下來的那一季不換");
});

/** 局勢換到下一個階段（和引擎記的一樣）。 */
const shift = (S, to) => { (S.phaseLog ??= []).push({ turn: S.turn, from: S.phase, to }); S.phase = to; S.phaseSince = S.turn; };
const season = (S) => { S.turn++; S.month = S.month === 10 ? 1 : S.month + 3; if (S.month === 1) S.year++; advanceWorld(S); advanceStory(S); newsNow(S); return S.sim.headlines; };

test("頭條：圍海、打仗的每一季先說這件事，不重複；停火以後的一年先說停火；船退了、沒有打起來也會說，只說一次", () => {
  const ALL = new Set(Object.values(HOT_NEXT).flatMap((v) => Object.values(v).flat()));
  for (const [player, v] of Object.entries(HOT_NEXT)) {
    for (const x of Object.values(v).flat()) assert.ok(x.length >= 8 && x.length <= 60 && !/習近平|賴清德|川普|拜登|民進黨|國民黨|民眾黨|—/.test(x), x);
    const S = createGame({ seed: 21, player }), first = (hs) => hs.filter((h) => ALL.has(h));
    S.phase = "crisis"; for (let i = 0; i < 3; i++) assert.deepEqual(first(season(S)), [], "還沒有圍上來");
    shift(S, "blockade"); newsNow(S); assert.equal(S.sim.headlines[0], HOT_HEADS[player].block);
    for (let i = 0; i < v.block.length; i++) assert.equal(season(S)[0], v.block[i]);
    assert.deepEqual(first(season(S)), [], "說完了就不再說");
    shift(S, "crisis"); newsNow(S); assert.equal(S.sim.headlines[0], v.lift, `${player} 船退了`);
    assert.deepEqual(first(season(S)), [], "只說一次");
    shift(S, "blockade"); assert.equal(season(S)[0], v.block[3], "第二次圍海，從後面接著說");
    shift(S, "crisis"); assert.equal(season(S)[0], v.lift, "你自己談成的，下一季說"); // 這一季結算以後才退的
    shift(S, "blockade"); season(S); shift(S, "war"); newsNow(S); assert.equal(S.sim.headlines[0], HOT_HEADS[player].war); assert.deepEqual(first(S.sim.headlines), [], "圍海那一則換掉");
    const said = []; for (let i = 0; i < 5; i++) said.push(season(S)[0]); assert.deepEqual(said, v.war.slice(0, 5));
    S.wartime = { truceAt: S.turn }; shift(S, "ceasefire");
    for (const x of v.truce) assert.equal(season(S)[0], x); assert.deepEqual(first(season(S)), []);
    shift(S, "war"); season(S); S.wartime.truceAt = S.turn; shift(S, "ceasefire"); newsNow(S); assert.equal(S.sim.headlines[0], v.truce[0], "季末結算就停火的，這一季先說"); assert.equal(first(S.sim.headlines).length, 1, "打仗那一則換掉");
    for (const x of [v.after, ...v.truce.slice(1)]) assert.deepEqual(first(season(S)), [x]);
  }
});

test("頭條：在野的時候，停火和解圍是政府談成的，那一季的頭條就先說，下一季換另一則", () => {
  const v = HOT_NEXT.taiwan, start = (id) => {
    const S = createGame({ seed: 6, party: "ca" }); clear(S);
    S.phase = "crisis"; if (id === "war_ceasefire_talks") startWar(S, "escalation"); else escalate(S, "blockade", "測試");
    S.countries.taiwan.mem.queue = []; S.tension = 95; if (S.phase === "war") S.wartime.will = 5; // 民心撐不住：政府一定接受
    scheduleEvent(S, id, 1); return S;
  }, play = (S) => { clear(S); assert.ok(endTurn(S).ok); return S.sim.headlines; };
  const a = start("war_ceasefire_talks"); assert.equal(play(a)[0], v.truce[0]); assert.equal(a.phase, "ceasefire"); assert.equal(play(a)[0], v.after); assert.equal(play(a)[0], v.truce[1]);
  const b = start("war_blockade_talks"); assert.equal(play(b)[0], v.lift); assert.equal(b.phase, "crisis"); assert.equal(play(b).includes(v.lift), false);
});

test("國情簡報：停火以後的四季，各國每一季先說停火那一句；開始那幾季和過了一陣子的句子不會倒過來", () => {
  const ROW = new Map(Object.values(BRIEF_LINES).flat().map((x) => [x.text, x])), rows = (S) => [...S.sim.brief.items, ...S.sim.brief.others].map((x) => ROW.get(x.text));
  for (const player of ["taiwan", "china"]) for (let seed = 1; seed <= 6; seed++) {
    const S = createGame({ seed, player }); S.phase = "crisis"; season(S); shift(S, "blockade");
    for (let i = 0; i < 14; i++) {
      if (i === 4) shift(S, "war");
      season(S);
      for (const x of rows(S).filter((r) => r.into)) { const n = S.turn - (x.at === "hot" ? S.phaseLog[0].turn : S.phaseSince); assert.ok(n >= x.into[0] && n <= (x.into[1] ?? 99), `第 ${n} 季說了 ${x.id}`); }
    }
    S.wartime = { truceAt: S.turn }; shift(S, "ceasefire");
    for (let n = 1; n <= 6; n++) {
      season(S); const [a, ...rest] = rows(S), said = [a, ...rest.slice(-2)];
      if (n <= 4) assert.deepEqual(said.map((x) => x.truce), [n, n, n], `${player} 停火第 ${n} 季`); else assert.ok(rows(S).every((x) => !x.truce));
    }
  }
});

test("年表上的事：打過仗、停火不到三年，縣市長選舉不說「排在兩岸前面」", () => {
  const S = createGame({ seed: 4 }); Object.assign(S, { year: 2030, month: 10, turn: 16, wartime: { truceAt: 12 } });
  advanceWorld(S); assert.ok(advanceStory(S).some((h) => h.includes("哪一條路先修")));
  S.wartime.truceAt = 3; assert.ok(advanceStory(S).some((h) => h.includes("排在兩岸前面")));
});
