// 對岸對三黨的反應、強硬路線的代價（src/engine/stance.js）與年度民意調查（src/engine/yearlyPoll.js）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, eventText, continueAfterTerm, serialize, deserialize, actionStatus, performAction, latestPoll, yearlyRead, stanceView, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { stanceOf, stanceTick, stanceOn, waitMult, waitGate, provoked, signFrame, HARD, OUT_CAP, RULING, pressBonus } from "../src/engine/stance.js";
import { moodTick, moodOf, moodNote, talkCost, wary } from "../src/engine/yearlyPoll.js";
import { armsUpkeep, ARMS_FREE } from "../src/engine/turn.js";
import { startWar } from "../src/engine/wartime.js";
import { takeDue } from "../src/engine/events.js";
import { TALK_SCRIPT } from "../src/data/events/script_talk.js";
import { STANCE_REAL, IDENTITY_REAL } from "../src/data/yearlyPoll.js";

const game = (party = "hc", seed = 3) => createGame({ seed, player: "taiwan", party });
const sum = (v) => v.reduce((a, b) => a + b, 0);
/** 平靜地過幾年：只推民調，不推其他系統。 */
const years = (S, n, before = () => {}) => { for (let q = 0; q < n * 4; q++) { S.turn++; S.month += 3; if (S.month > 12) { S.month -= 12; S.year++; } before(S, q); moodTick(S); } return S.mood.years; };

test("促談六場：三個選項都能選到第一個，文字沒有空洞與佔位", () => {
  for (const e of TALK_SCRIPT) {
    assert.ok(e.choices.length >= 3, e.id); assert.ok(!e.choices[0].requires, `${e.id} 第一個選項必須永遠可選`);
    for (const c of e.choices) assert.ok((c.out || c.acts?.some((a) => a.type === "signFrame")) && !/undefined|NaN|——/.test(c.out + c.label), e.id);
    assert.ok(!e.scene, "會重複出現，不能標 scene");
  }
});

test("總統連續強硬：盟友承諾逐季下降並問一次怎麼收場；給一次台階就停", () => {
  const S = game(), hawk = { marks: ["provoke", "nail"] }; S.politics.presidentParty = "hc";
  for (let i = 0; i < HARD.ally - 1; i++) { stanceOn(S, hawk); stanceTick(S, false); }
  assert.match(stanceView(S).warn, /再 1 季/);
  const rel = S.countries.taiwan.relations.usa;
  for (let i = 0; i < 3; i++) { stanceOn(S, hawk); stanceTick(S, false); }
  assert.ok(S.countries.taiwan.relations.usa < rel); assert.match(stanceView(S).warn, /盟友的承諾每季下降/);
  assert.equal(S.countries.taiwan.mem.queue.filter((q) => q.event === "tk_exit").length, 1);
  stanceOn(S, { step: true }); stanceTick(S, false);
  const r2 = S.countries.taiwan.relations.usa; assert.equal(stanceView(S).warn, "");
  stanceTick(S, false); assert.equal(S.countries.taiwan.relations.usa, r2);
});

test("對岸越願意等，開戰倍數越低、門檻越高；在野能換到的耐心有上限", () => {
  const S = game("ca"), t = stanceOf(S);
  t.wait = -40; const [m, g] = [waitMult(S), waitGate(S)]; t.wait = 40; assert.ok(waitMult(S) < m && waitGate(S) > g);
  assert.equal(roleOf(S), "caucus"); t.wait = 0; t.tone = 100; S.caucus.influence = 100;
  for (let i = 0; i < 30; i++) { stanceOn(S, { step: true, cs: 9 }); stanceTick(S, false); }
  assert.ok(t.wait <= OUT_CAP, `${t.wait}`);
});

test("本黨的在野管道：藍、白在野時各自按得到自己的，別黨按不到", () => {
  const ca = game("ca"), xs = game("xs");
  assert.ok(actionStatus(ca, "cc_ca_channel").ok); assert.ok(!actionStatus(ca, "cc_xs_issue").ok);
  assert.ok(actionStatus(xs, "cc_xs_issue").ok); assert.ok(!actionStatus(xs, "cc_ca_channel").ok);
  const p = stanceOf(ca).push; assert.ok(performAction(ca, "cc_ca_channel").ok); assert.ok(stanceOf(ca).push > p);
});

test("軍備維護費：一般存量不收，囤高才收並寫進財政明細", () => {
  const S = game(), c = S.countries.taiwan, k = Object.keys(c.cap)[0];
  assert.equal(armsUpkeep(c), 0); c.cap[k] = (c.capBase[k] ?? 0) + ARMS_FREE; assert.equal(armsUpkeep(c), 0);
  c.cap[k] += 3; assert.ok(armsUpkeep(c) >= 2); endTurn(S);
  assert.ok(S.fiscLog.some((x) => /軍備維護費/.test(x.label) && x.d < 0));
});

test("開戰責任：長期強硬升級的仗才算挑起；對岸主動加壓開打的不算", () => {
  const a = game(); startWar(a, "escalation"); assert.ok(!a.wartime.provoked);
  const b = game(); for (let i = 0; i < 5; i++) { stanceOn(b, { marks: ["provoke", "provoke"] }); stanceTick(b, false); }
  assert.ok(provoked(b)); startWar(b, "escalation"); assert.ok(b.wartime.provoked);
});

test("簽統一框架：民意不到就被退回，付出民調與團結，也引起反彈", () => {
  let back = 0;
  for (let seed = 1; seed <= 40; seed++) { const S = game("hc", seed), a = S.countries.taiwan.approval, i = S.countries.taiwan.polls.truth.independence; moodOf(S); signFrame(S); if (!S.gameOver) { back++; assert.ok(S.countries.taiwan.approval < a && S.countries.taiwan.polls.truth.independence > i); } }
  assert.ok(back >= 28, `${back}/40`);
});

// ───────── 年度民意調查 ─────────
test("年度民意調查的歷史數字：每一年加總 99.9–100.1；2026 年 6 月與公布的一致", () => {
  for (const [y, v] of [...Object.entries(STANCE_REAL), ...Object.entries(IDENTITY_REAL)]) assert.ok(Math.abs(sum(v) - 100) < 0.15, `${y} ${sum(v)}`);
  assert.deepEqual(STANCE_REAL[2026], [1.3, 6.3, 25.5, 34.4, 21.7, 4.5, 6.4]); assert.deepEqual(IDENTITY_REAL[2026], [63.1, 30.7, 2.5, 3.7]);
});

test("每年第三季剛好一次，執政和在野都有，不花行動點；加總 100，存讀檔不變", () => {
  for (const party of ["hc", "ca", "xs"]) {
    const S = game(party, 11), pages = [];
    for (let i = 0; i < 12; i++) {
      if (S.gameOver && !(S.gameOver.continuable && continueAfterTerm(S).ok)) break;
      endTurn(S); if (S.yearlyPage) { pages.push(S.yearlyPage); assert.equal(Math.ceil(S.month / 3), 3); assert.equal(S.yearlyPage, S.year); }
      for (let g = 0; S.pendingEvent && g < 12; g++) { const e = getPendingEvent(S); assert.ok(eventText(S, e)); resolveEvent(S, choiceViews(S, e).find((v) => v.available).index); }
    }
    assert.deepEqual(pages, [2027, 2028, 2029].slice(0, pages.length)); assert.ok(pages.length >= 2);
    for (const r of S.mood.years) for (const k of ["st", "id", "pa"]) assert.ok(Math.abs(sum(r[k]) - 100) < 0.5, k);
    assert.deepEqual(deserialize(serialize(S)), S);
  }
});

test("平靜年小動、兩岸風險大升時大動並說明原因；最大宗始終是維持現狀", () => {
  const mv = (r, p) => Math.abs(r.st[4] + r.st[5] - p.st[4] - p.st[5]);
  let calm = 0, crisis = 0, n = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const a = game("hc", seed); a.tension = 45; const ca = years(a, 4); for (let i = 1; i < ca.length; i++) { calm += mv(ca[i], ca[i - 1]); n++; assert.ok(mv(ca[i], ca[i - 1]) < 6); }
    const b = game("hc", seed); b.tension = 45; const cb = years(b, 4, (S, q) => { if (q === 8) { S.phase = "blockade"; S.tension = 85; } });
    const hit = cb.findIndex((r, i) => i && r.st[4] + r.st[5] - cb[i - 1].st[4] - cb[i - 1].st[5] > 3); assert.ok(hit > 0, `種子 ${seed} 封鎖後沒有大動`); crisis += mv(cb[hit], cb[hit - 1]);
    assert.ok(cb.some((r) => r.big && r.ev.includes("對岸封鎖"))); assert.match(yearlyRead(b, cb.find((r) => r.ev.includes("對岸封鎖") && r.big)), /對岸封鎖/);
    for (const r of [...ca, ...cb]) assert.ok(r.st[2] + r.st[3] > r.st[4] + r.st[5] && r.st[2] + r.st[3] > r.st[0] + r.st[1]);
  }
  assert.ok(crisis / 20 > (calm / n) * 2.5, `${calm / n} ${crisis / 20}`);
});

test("年度民調說明那一年的兩件大事：停火和停火談判是同一件，只寫一次", () => {
  const S = game("hc", 5); years(S, 1, (S, q) => { if (q === 1) { moodNote(S, "停火", 20); moodNote(S, "停火談判：第四天", 12, "war_ceasefire_talks"); moodNote(S, "大停電", 6, "sup_energy_crisis"); } });
  assert.deepEqual(S.mood.years.at(-1).ev, ["停火", "大停電"]);
  const T = game("hc", 5); years(T, 1, (S, q) => { if (q === 1) { moodNote(S, "停火談判：第四天", 12, "war_ceasefire_talks"); moodNote(S, "大停電", 6, "sup_energy_crisis"); } });
  assert.deepEqual(T.mood.years.at(-1).ev, ["停火談判：第四天", "大停電"], "沒有寫到停火，就照原來的");
});

test("衝擊過後部分回復，留下一部分；民意越不想談，答應談的代價越高", () => {
  let up = 0, back = 0, kept = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const S = game("hc", seed); S.tension = 45; moodOf(S); const t = S.countries.taiwan.polls.truth, t0 = t.independence;
    years(S, 1, () => { S.phase = "blockade"; S.tension = 85; }); const peak = t.independence; const m = S.mood;
    assert.ok(m.ind > t0 && m.ind < peak); up += peak - t0; kept += m.ind - t0; back++;
  }
  assert.ok(kept / up > 0.2 && kept / up < 0.6 && back === 20);
  const S = game(); assert.equal(talkCost(S), 2); assert.ok(Math.abs(wary(S) - 60.6) < 0.01);
  years(S, 1); latestPoll(S).st = [0.5, 2, 15, 38, 30, 10, 4.5]; assert.ok(talkCost(S) >= 4);
  const a = S.countries.taiwan.approval; stanceOn(S, EVENT_MAP.tk_table.choices[1], EVENT_MAP.tk_table); assert.equal(S.countries.taiwan.approval, a - talkCost(S));
});

test("中國玩家沒有年度民意調查；沒有 mood 的舊存檔讀入後照樣能玩", () => {
  const C = createGame({ seed: 4, player: "china" }); for (let i = 0; i < 4; i++) { endTurn(C); assert.equal(C.yearlyPage, null); for (let g = 0; C.pendingEvent && g < 9; g++) resolveEvent(C, 0); }
  assert.ok(!C.mood);
  const S = game("hc", 8); delete S.mood; delete S.story.st; delete S.yearlyPage; const old = deserialize(serialize(S));
  for (let i = 0; i < 4 && !old.gameOver; i++) { endTurn(old); for (let g = 0; old.pendingEvent && g < 12; g++) resolveEvent(old, 0); }
  assert.ok(old.mood.years.length >= 1);
});

test("坐下來談：排好之後開戰，就不會在戰時跳出來", () => {
  const S = createGame({ seed: 3, player: "taiwan", party: "ca" });
  S.countries.taiwan.mem.queue = [{ event: "tk_list", due: S.turn }];
  S.phase = "war";
  assert.notEqual(takeDue(S)?.id, "tk_list");
  S.countries.taiwan.mem.queue = [{ event: "tk_list", due: S.turn }];
  S.phase = "peace";
  assert.equal(takeDue(S)?.id, "tk_list");
});

test("在野黨什麼都沒做也有基本作用：影響力 0 時，藍、白在野仍讓政府較少失手，影響力越高越明顯", () => {
  for (const party of ["ca", "xs"]) {
    const S = createGame({ seed: 5, player: "taiwan", party }), at = (n) => { S.caucus.influence = n; return pressBonus(S); }; stanceOf(S);
    const alone = RULING[S.politics.presidentParty].press;
    assert.ok(alone - at(0) >= 0.2, `${party} ${alone - at(0)}`);
    assert.ok(at(100) <= at(0));
  }
});
