import test from "node:test";
import { setForces } from "../src/engine/theater.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, country, performAction, actionStatus, endTurn, resolveEvent, getPendingEvent, choiceViews, serialize, deserialize, continueAsNewPresident, continueAfterTerm } from "../src/engine/index.js";
import { startWar, wartimeTick, warApBonus, wartimeView, warPhaseAct, PHASES } from "../src/engine/wartime.js";
import { takeDue, eventFor, eventText, EVENT_MAP } from "../src/engine/events.js";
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

test("宣布獨立、宣布統一不成：和平常的封鎖走同一道門，四個量表當季就有、季數重算、下一季先演圍上來的那一場", () => {
  for (const [player, id] of [["taiwan", "declare_independence"], ["china", "declare_unification"]]) {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const S = createGame({ seed, player }); S.turn = 9; S.pendingEvent = null; country(S).mem.queue = [];
      assert.ok(performAction(S, id).ok, id);
      if (S.phase !== "blockade") continue;
      n++;
      const v = wartimeView(S);
      assert.ok(v.active && [v.lanes, v.supply, v.intl, v.will].every(Number.isFinite), `${id} 當季的四個量表`);
      assert.equal(S.phaseSince, 9);
      assert.equal(S.phaseLog.at(-1).to, "blockade");
      const seen = []; endTurn(S);
      for (let g = 0; S.pendingEvent && g < 8; g++) { seen.push(S.pendingEvent); resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((x) => x.available).index); }
      assert.ok(seen.includes("war_blockade_begins") && !seen.includes("war_blockade_talks"), `${id} ${seed}：${seen}`);
    }
    assert.ok(n >= 6, `${id} 只有 ${n} 局進入封鎖`);
  }
});

test("已經打起來才宣布：不管成不成，仗都不會因此退回封鎖或危機", () => {
  const done = { taiwan: new Set(), china: new Set() };
  for (let seed = 1; seed <= 80; seed++) for (const [player, id] of [["taiwan", "declare_independence"], ["china", "declare_unification"]]) {
    const S = createGame({ seed, player }); S.phase = "crisis"; startWar(S, "escalation"); S.pendingEvent = null;
    const since = S.phaseSince, r = performAction(S, id);
    assert.ok(r.ok, r.message);
    if (S.gameOver) continue; // 宣布統一成功：這一局就結束
    done[player].add(!!S.extreme.independence);
    assert.equal(S.phase, "war", `${id} ${seed}`); assert.equal(S.phaseSince, since);
    assert.doesNotMatch(`${r.toast}${S.log[0]}`, /封鎖性措施|封鎖對峙|進入危機/);
  }
  assert.deepEqual([[...done.taiwan].sort(), [...done.china]], [[false, true], [false]]); // 台灣宣布成功、不成功都要試到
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

test("談成了就不再問：同一季不演談判、求和的電話、沒有人接電話；還沒回的電話不帶到下一場仗", () => {
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ player, party: "hc", seed: 3 }), due = (...ids) => { country(S).mem.queue = ids.map((event) => ({ event, due: S.turn })); return takeDue(S)?.id ?? null; };
    startWar(S, "escalation"); assert.equal(due("war_ceasefire_talks"), "war_ceasefire_talks"); assert.equal(due("war_blockade_talks"), null, "打起來以後，不再談怎麼解圍"); assert.equal(due("war_story_aftermath"), null, "又打起來了，不說「槍聲停了」");
    if (player === "china") { assert.equal(due("war_ceasefire_talks", "war_sanctions"), "war_sanctions", "先凍住錢，再談停火"); warPhaseAct(S, "ceasefire"); assert.equal(due("war_ceasefire_talks"), null); continue; }
    S.wartime.sueReply = "refuse"; assert.equal(due("war_ceasefire_talks"), "war_ceasefire_talks"); S.wartime.sueReply = "accept"; assert.equal(due("war_ceasefire_talks", "war_mediation_plan"), null, "電話裡已經答應了");
    S.wartime.sueReply = null; S.wartime.fracture = S.turn; assert.equal(due("war_ceasefire_talks", "war_rival_fracture"), "war_rival_fracture", "沒有人接電話，也就沒有人來談");
    Object.assign(S.wartime, { sueReply: "accept", sueAt: S.turn, terms: true, push: true }); warPhaseAct(S, "ceasefire");
    for (const id of ["war_ceasefire_talks", "war_sue_call", "war_rival_fracture", "war_opp_joint"]) assert.equal(due(id), null, id);
    startWar(S, "escalation"); assert.ok(["fracture", "sueReply", "sueAt", "terms", "push"].every((k) => !S.wartime[k]));
  }
});

test("打起來的頭兩季，國會不會說「仗打久了」；停火那一季，不會說「停火還不到兩年」", () => {
  const S = createGame({ player: "taiwan", party: "ca", seed: 3 }), say = (id) => eventText(S, eventFor(S, EVENT_MAP[id]));
  startWar(S, "escalation"); S.wartime.warTurns = 1; assert.match(say("war_l_domestic_split"), /^葉書庭[^]*打起來還不到半年/); S.wartime.warTurns = 3; assert.match(say("war_l_domestic_split"), /仗打久了/);
  S.turn = 33; assert.match(say("sv_t_2035"), /停電/); warPhaseAct(S, "ceasefire"); assert.match(say("sv_t_2035"), /停火是這一季才談成的/);
  S.turn = 36; assert.match(say("sv_t_2035"), /停火還不到一年/); S.turn = 39; assert.match(say("sv_t_2035"), /停火還不到兩年/); S.turn = 40; country(S).mem.flags.fought = 1; assert.match(say("sv_t_2035"), /第一批新房子/);
});

test("戰時內容掃描：沒有地點、座標、目標或作戰時程", () => {
  const text = readFileSync(new URL("../src/data/events/wartime.json", import.meta.url), "utf8") + readFileSync(new URL("../src/engine/wartime.js", import.meta.url), "utf8");
  assert.ok(!/座標|經度|緯度|登陸|斬首|港口|機場|基地|海峽中線|D日|H時/.test(text));
});
