import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, choiceViews, EVENT_MAP, continueAfterTerm } from "../src/engine/index.js";
import { rivalIntent } from "../src/engine/intel.js";
import { startWar, wartimeTick } from "../src/engine/wartime.js";

const withIntel = (v) => { const S = createGame({ seed: 7 }); country(S).intel.collection = v; return S; };

test("情報影響預覽精度：高＝精確、中＝範圍、低＝不明，並標示受情報影響", () => {
  const ev = EVENT_MAP.war_mediation;
  const hi = choiceViews(withIntel(95), ev)[0], mid = choiceViews(withIntel(50), ev)[0], lo = choiceViews(withIntel(0), ev)[0];
  assert.match(hi.preview, /緊張[^｜]*↓3/); assert.equal(hi.intelNote, "");
  assert.match(mid.preview, /↓1–5/); assert.match(mid.intelNote, /受情報影響/);
  assert.match(lo.preview, /不明/);
});

test("情報影響對方意圖：可信度低時看不到", () => {
  assert.match(rivalIntent(withIntel(0)), /不明/);
  assert.doesNotMatch(rivalIntent(withIntel(95)), /不明/);
});

test("戰時每季都有一個戰時決策，且不連續重複同一件", () => {
  const S = createGame({ seed: 91 });
  S.tension = 95; S.phase = "crisis"; startWar(S, "escalation");
  const picks = [];
  for (let i = 0; i < 8; i++) {
    const q = country(S).mem.queue; q.length = 0;
    S.wartime.will = 60; S.wartime.supply = 5; S.wartime.lanes = 60;
    wartimeTick(S);
    const ids = q.map((x) => x.event).filter((id) => EVENT_MAP[id]?.warPool || id === "war_quarterly_report");
    assert.equal(ids.length, 1, `第 ${i} 季`);
    picks.push(ids[0]);
    country(S).mem.seen[ids[0]] = { turn: S.turn };
    S.turn++; S.phase = "war";
  }
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1]);
  assert.ok(new Set(picks).size >= 5, picks.join());
});

test("每次選舉都送出結果簽呈（台灣：總統、立委、縣市；中國：黨內人事檢討）", async () => {
  const { endTurn, resolveEvent, continueAsNewPresident, continueAfterTerm } = await import("../src/engine/index.js");
  for (const [player, want] of [["taiwan", ["總統選舉結果", "立法委員選舉結果", "縣市首長選舉結果"]], ["china", ["黨內人事與路線檢討"]]]) {
    const seen = new Set();
    for (const seed of [5, 6, 7]) { // 幾個種子合計：單一局可能提早結束（戰敗），碰不到 2030 年的縣市選舉
    const S = createGame({ seed, player });
    for (let i = 0; i < 40; i++) {
      if (S.gameOver) { if (!continueAsNewPresident(S).ok && !(S.gameOver?.continuable && continueAfterTerm(S).ok)) break; } // 敗選就轉任黨團繼續
      endTurn(S);
      for (const r of S.results ?? []) { seen.add(r.title); assert.ok(r.rows.length && r.impact && r.next.length, r.title); }
      for (let g = 0; S.pendingEvent && g < 12; g++) resolveEvent(S, 0);
    }
    }
    for (const t of want) assert.ok(seen.has(t), `${player} 缺 ${t}：${[...seen]}`);
  }
});

test("v0.6 存檔（沒有兵力調度、兩岸態度、談判冷卻等欄位）讀入後可以繼續玩到結束", async () => {
  const { serialize, deserialize } = await import("../src/engine/save.js");
  const { endTurn, resolveEvent, continueAsNewPresident } = await import("../src/engine/index.js");
  const { startWar } = await import("../src/engine/wartime.js");
  const S0 = createGame({ seed: 77 });
  S0.tension = 95; S0.phase = "crisis"; startWar(S0, "escalation"); S0.pendingEvent = null;
  const old = JSON.parse(serialize(S0));
  delete old.state.crossStrait; delete old.state.results;
  for (const c of Object.values(old.state.countries)) { delete c.forces; c.units.forEach((u) => { u.task = "區域巡護"; }); }
  delete old.state.wartime.talksNext; old.state.wartime.postures = { A1: "hold" }; old.state.wartime.postured = false;
  const S = deserialize(JSON.stringify(old));
  for (let i = 0; i < 30; i++) {
    if (S.gameOver?.continuable) continueAfterTerm(S);
    if (S.gameOver) break;
    assert.ok(endTurn(S).ok || S.gameOver);
    for (let g = 0; S.pendingEvent && g < 8; g++) assert.ok(resolveEvent(S, choiceViews(S, getPendingEventOf(S)).find((v) => v.available).index).ok);
  }
});
import { getPendingEvent as getPendingEventOf } from "../src/engine/index.js";
