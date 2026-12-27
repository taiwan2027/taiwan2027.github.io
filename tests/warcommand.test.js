// v0.10 戰時指揮、戰況、勝負條件、遭攻擊回應與劇情鏈。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, performAction, actionStatus, choiceViews, resolveEvent } from "../src/engine/index.js";
import { startWar, wartimeTick } from "../src/engine/wartime.js";
import { setCommand, warConditions, superiority, freshLog, trendOf } from "../src/engine/warcommand.js";
import { EVENT_MAP } from "../src/engine/events.js";

const atWar = (seed, player = "taiwan") => { const S = createGame({ seed, player }); S.tension = 99; S.phase = "crisis"; startWar(S, "escalation"); return S; };
const avgWill = (cmd) => {
  let sum = 0;
  for (let seed = 1; seed <= 40; seed++) { const S = atWar(seed); setCommand(S, cmd); S.wartime.will = 60; wartimeTick(S); sum += S.wartime.will; }
  return sum / 40;
};

test("戰時指揮：全面戰備＋民生優先比常態戒備＋軍需優先更能保住民心；指令有檢查", () => {
  assert.ok(avgWill({ ready: 4, supplyPri: "civil", defense: "civil" }) > avgWill({ ready: 1, supplyPri: "military", defense: "ports" }) + 3);
  const S = atWar(3);
  assert.equal(setCommand(S, { ready: 9 }).ok, false);
  assert.equal(setCommand(createGame({ seed: 1 }), { ready: 2 }).ok, false, "平時不能下達戰時指令");
  const sup = superiority(S);
  assert.ok(["劣勢", "均勢", "優勢"].includes(sup.air) && ["劣勢", "均勢", "優勢"].includes(sup.sea));
});

test("戰況：每季有趨勢、損耗與戰爭日誌；條件表列出勝利、停火、調停、失敗與差距", () => {
  const S = atWar(5);
  wartimeTick(S); S.turn++; wartimeTick(S);
  const w = S.wartime;
  assert.equal(w.hist.length, 2); assert.ok(w.lastLoss && w.journal.length === 2 && w.journal[1].text.length > 20);
  const kinds = warConditions(S).map((r) => r.kind);
  for (const k of ["勝利", "停火談判", "國際調停", "失敗"]) assert.ok(kinds.includes(k), k);
  for (const r of warConditions(S)) assert.ok(r.label && r.now != null);
});

test("遭攻擊回應：8 個選項；反擊選項受反擊強度指令限制，擴大反擊會接上「國際要求克制」並可降級", () => {
  const S = atWar(7), ev = EVENT_MAP.war_under_attack;
  assert.equal(ev.choices.length, 8);
  setCommand(S, { retal: 0 });
  let v = choiceViews(S, ev);
  assert.equal(v[1].available, false); assert.equal(v[2].available, false); assert.equal(v[0].available, true);
  setCommand(S, { retal: 2 });
  v = choiceViews(S, ev);
  assert.ok(v[1].available && v[2].available);
  S.pendingEvent = "war_under_attack";
  const e0 = S.wartime.enemy;
  assert.ok(resolveEvent(S, 2).ok);
  assert.ok(S.wartime.enemy < e0);
  assert.ok(country(S).mem.queue.some((q) => q.event === "war_story_restraint_call"));
  S.pendingEvent = "war_story_restraint_call";
  resolveEvent(S, 1);
  assert.equal(S.wartime.retal, 0, "可以降回克制");
});

test("戰時行動：主動反擊、降級信號、提出停火、請求斡旋都可用且有代價", () => {
  const S = atWar(9); S.ap = 20;
  const e0 = S.wartime.enemy, i0 = S.wartime.intl;
  assert.ok(performAction(S, "war_counter").ok); assert.ok(S.wartime.enemy < e0 && S.wartime.intl < i0);
  assert.ok(performAction(S, "war_deescalate").ok); assert.ok(S.wartime.retal <= 1);
  assert.ok(performAction(S, "war_ceasefire_offer").ok); assert.ok(country(S).mem.queue.some((q) => q.event === "war_ceasefire_talks"));
  S.wartime.intl = 70;
  assert.ok(performAction(S, "war_mediation").ok); assert.ok(country(S).mem.queue.some((q) => q.event === "war_mediation_plan"));
  const C = atWar(9, "china"); C.ap = 20;
  assert.ok(actionStatus(C, "cn_war_counter").ok); assert.equal(actionStatus(C, "war_counter").ok, false);
});

test("武裝衝突中會遇到「我方遭到攻擊」；斡旋接受後進入停火，並接上「停火之後」", () => {
  let hit = 0;
  for (let seed = 1; seed <= 20; seed++) { const S = atWar(seed); country(S).mem.queue.length = 0; wartimeTick(S); if (country(S).mem.queue.some((q) => q.event === "war_under_attack")) hit++; }
  assert.ok(hit >= 5, `遭攻擊 ${hit}/20`);
  const S = atWar(11); S.pendingEvent = "war_mediation_plan";
  assert.ok(resolveEvent(S, 0).ok);
  assert.equal(S.phase, "ceasefire");
  assert.ok(country(S).mem.queue.some((q) => q.event === "war_story_aftermath"));
});

test("停火以後又圍上來：第一季不拿上一場仗的戰報和趨勢來用", () => {
  const S = atWar(5); for (let i = 0; i < 4; i++) { wartimeTick(S); S.turn++; } S.turn--;
  assert.ok(freshLog(S)); assert.equal(trendOf(S.wartime, "will").split("→").length, 4);
  S.phase = "ceasefire"; S.turn += 6; S.phase = "blockade"; S.phaseSince = S.turn;
  assert.equal(freshLog(S), null, "這一次還沒有結算過");
  S.turn++; S.tension = 90; wartimeTick(S); assert.match(freshLog(S).text, /^封鎖進入第 2 季/); assert.equal(trendOf(S.wartime, "will"), "", "只有一季，還看不出趨勢");
  S.turn++; S.tension = 90; wartimeTick(S); assert.equal(trendOf(S.wartime, "will").split("→").length, 2);
});
