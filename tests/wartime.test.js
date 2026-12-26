import test from "node:test";
import { setForces } from "../src/engine/theater.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, country, performAction, actionStatus, endTurn, resolveEvent, getPendingEvent, choiceViews, serialize, deserialize, continueAsNewPresident, continueAfterTerm } from "../src/engine/index.js";
import { startWar, wartimeTick, warApBonus, wartimeView, PHASES } from "../src/engine/wartime.js";
import { extremeBrief } from "../src/engine/extreme.js";
import WAR from "../src/data/events/wartime.json" with { type: "json" };

const pick = (S, pred) => { for (let g = 0; S.pendingEvent && g < 8; g++) { const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available); resolveEvent(S, (vs.find((v) => pred(ev, v)) ?? vs[0]).index); } };
const step = (S, pred = () => false) => { if (S.gameOver?.continuable) continueAfterTerm(S); endTurn(S); pick(S, pred); };

test("階段：緊張度 ≥75 進入危機；回落到 <55 回到承平", () => {
  const S = createGame({ seed: 80 });
  S.tension = 80; wartimeTick(S);
  assert.equal(S.phase, "crisis");
  S.tension = 40; wartimeTick(S);
  assert.equal(S.phase, "peace");
});

test("開啟武裝衝突：門檻未達時不能按；達標後簽呈顯示 100%，執行進入戰爭並記錄關鍵選擇", () => {
  const S = createGame({ seed: 81 });
  assert.equal(actionStatus(S, "open_conflict").ok, false);
  S.tension = 80; S.phase = "crisis";
  const b = extremeBrief(S, "open_conflict");
  assert.ok(b.met && b.chance === 100);
  assert.ok(performAction(S, "open_conflict").ok);
  assert.equal(S.phase, "war"); assert.equal(S.wartime.by, "player");
  assert.ok(S.keyChoices.some((k) => k.text.includes("武裝衝突")));
});

test("戰時兵力調度：海上運補提高航道，固守防空減少意志損耗", () => {
  const A = createGame({ seed: 82 }), B = createGame({ seed: 82 });
  for (const S of [A, B]) { S.tension = 80; S.phase = "crisis"; startWar(S, "player"); S.pendingEvent = null; country(S).mem.queue = []; }
  assert.ok(setForces(A, { air: 0, sea: 0, reserve: 0, cyber: 0, deter: 0 }).ok);
  assert.ok(setForces(B, { air: 3, sea: 3, reserve: 0, cyber: 0, deter: 0 }, { air: "hold", sea: "supply" }).ok);
  wartimeTick(A); wartimeTick(B);
  assert.ok(B.wartime.will > A.wartime.will);
  assert.ok(B.wartime.lanes > A.wartime.lanes);
  assert.match(B.wartime.report, /海上運補|防空/);
});

test("停戰談判不洗版：提出後冷卻，條件不成立不出現", () => {
  const S = createGame({ seed: 84 });
  S.tension = 95; S.phase = "crisis"; startWar(S, "escalation");
  let offers = 0;
  for (let i = 0; i < 8; i++) { S.wartime.will = 50; const q = country(S).mem.queue; q.length = 0; wartimeTick(S); if (q.some((x) => x.event === "war_ceasefire_talks")) offers++; S.wartime.will = 50; S.wartime.supply = 9; S.wartime.enemy = 60; S.turn++; }
  assert.ok(offers >= 1 && offers <= 3, `offers ${offers}`);
});

test("戰時緊急命令與戒嚴各 +1 行動點；戒嚴需立法院表決", () => {
  const S = createGame({ seed: 83 });
  S.tension = 95; S.phase = "crisis"; startWar(S, "escalation"); S.ap = 6;
  assert.equal(warApBonus(S), 0);
  assert.ok(performAction(S, "war_decree_requisition").ok);
  assert.equal(warApBonus(S), 1);
  performAction(S, "war_martial");
  assert.equal(S.politics.lastVote.kind, "martial");
  assert.equal(warApBonus(S), S.wartime.martial ? 2 : 1);
});

test("戰時選舉：封鎖期間選舉前一季必定出現四選項事件；凍結選舉延後一年並重挫國際支持", () => {
  const S = createGame({ seed: 84 });
  S.tension = 95; S.phase = "blockade"; S.wartime = null; wartimeTick(S); S.phase = "blockade";
  let asked = false;
  for (let i = 0; i < 6 && !asked; i++) {
    S.tension = 95; S.phase = "blockade";
    endTurn(S);
    for (let g = 0; S.pendingEvent && g < 8; g++) {
      const ev = getPendingEvent(S);
      if (ev.id === "war_election_decision") { asked = true; assert.equal(ev.choices.length, 4); resolveEvent(S, 3); }
      else resolveEvent(S, choiceViews(S, ev).find((v) => v.available).index);
    }
  }
  assert.ok(asked, "2027Q4 前應被詢問 2028 年 1 月大選");
  assert.equal(S.politics.electionDelay, 12);
  assert.ok(S.keyChoices.some((k) => k.text.includes("凍結選舉")));
});

test("戰爭結局：持續拒絕停火、不設姿態 → 以四種結局之一收場，且附關鍵選擇回顧", () => {
  const ids = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    for (const player of ["taiwan", "china"]) {
      const S = createGame({ seed, player });
      S.tension = 95; S.phase = "crisis"; startWar(S, "player");
      const no = (ev, v) => /拒絕/.test(WAR.find((e) => e.id === ev.id)?.choices[v.index]?.label ?? ""); // 中國開局的說法不同，看原事件的同一個選項
      for (let i = 0; i < 30 && !S.gameOver; i++) { S.tension = 100; step(S, no); }
      if (S.gameOver && !S.gameOver.continuable) { ids.add(S.gameOver.id); assert.ok(S.gameOver.recapList.length > 0); }
    }
  }
  assert.ok(ids.size >= 2, [...ids].join(","));
  assert.ok([...ids].every((id) => /^war_|^cn_war_|annex/.test(id)), [...ids].join(","));
});

test("每個階段都有降級出口；停火 2 季後回到危機；存檔往返", () => {
  for (const id of ["war_crisis_onset", "war_blockade_begins", "war_blockade_talks", "war_outbreak", "war_ceasefire_talks"]) {
    const ev = WAR.find((e) => e.id === id);
    assert.ok(ev.choices.some((c) => (c.effects.tension ?? 0) < 0), id);
  }
  const S = createGame({ seed: 85 });
  S.tension = 95; S.phase = "crisis"; startWar(S, "player"); S.pendingEvent = null;
  resolveEvent; // noop
  S.phase = "ceasefire"; S.phaseSince = S.turn - 2; wartimeTick(S);
  assert.equal(S.phase, "crisis");
  assert.deepEqual(deserialize(serialize(S)), S);
  assert.ok(wartimeView(S).phaseLabel === PHASES.crisis);
});

test("戰時內容掃描：沒有地點、座標、目標或作戰時程", () => {
  const text = readFileSync(new URL("../src/data/events/wartime.json", import.meta.url), "utf8") + readFileSync(new URL("../src/engine/wartime.js", import.meta.url), "utf8");
  assert.ok(!/座標|經度|緯度|登陸|斬首|港口|機場|基地|海峽中線|D日|H時/.test(text));
});
