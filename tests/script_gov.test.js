// 劇本第 2、3 批：總統場次、北礁五問、求和電話、政權崩潰、最後一頁、結局登記簿（docs/SCRIPT.md）。
import { autofillCabinet } from "../src/engine/statecraft.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, serialize, deserialize, EVENT_MAP, roleOf, country, keepersView, lastPageView, writeLastPage, turnedPages } from "../src/engine/index.js";
import { startWar, wartimeTick } from "../src/engine/wartime.js";
import { reefState, REEF_KEYS, reefGuests } from "../src/engine/reef.js";
import { stamp } from "../src/engine/ledger.js";
import { MARKS } from "../src/data/marks.js";
import { EPILOGUE, KEEPERS } from "../src/data/register.js";
import { KEEPERS_CN } from "../src/data/register_cn.js";
import { EPILOGUE_CN } from "../src/data/register_cn.js";
import { GOV_SCRIPT } from "../src/data/events/script_gov.js";

const game = (seed = 5, party = "hc") => { const S = createGame({ seed, player: "taiwan", party }); S.pendingEvent = null; return S; };
const did = (S, id, c) => stamp(S, EVENT_MAP[id], c, "you");
const flags = (S) => country(S).mem.flags;
const run = (party, k) => {
  const S = createGame({ seed: k * 7919 + 1, player: "taiwan", party }), seen = {}; let r = k * 77 + 5;
  const rnd = () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
  let last = null, flips = 0;
  for (let t = 0; t < 60; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    endTurn(S); flips += turnedPages(S).length;
    for (let i = 0; S.pendingEvent && i < 9; i++) { const ev = getPendingEvent(S), v = choiceViews(S, ev).filter((x) => x.available); (seen[ev.id] ??= []).push({ t: S.turn, role: roleOf(S), text: eventText(S, ev) }); assert.ok(resolveEvent(S, v[Math.floor(rnd() * v.length)].index).ok); }
    const p = lastPageView(S); if (p) { last = p; writeLastPage(S, 0, "  我記得\n這一頁。  "); }
  }
  return { S, seen, last, flips, party };
};
const RUNS = ["hc", "ca", "xs"].flatMap((p) => Array.from({ length: 10 }, (_, k) => run(p, k)));

test("北礁之夜：前面的選擇決定手上有什麼，手上不到兩樣就不能奪回", () => {
  const S = game(), ev = EVENT_MAP.sv_m3_01;
  const back = () => choiceViews(S, ev).find((v) => /奪回|驅離|帶/.test(ev.choices[v.index].label) && JSON.stringify(ev.choices[v.index].requires ?? "").includes("reef"));
  assert.ok(back(), "找不到需要條件的奪回選項");
  assert.equal(back().available, reefState(S).hands >= 2);
  const before = reefState(S), T = game();
  did(T, "arc_lin_1", 1); did(T, "arc_lin_2", 0);
  assert.ok(before.see && !reefState(T).see, "得罪林若安就看不清楚");
  for (const f of Object.values(REEF_KEYS)) assert.equal(typeof f(before), "boolean");
  for (const X of [S, T]) assert.ok(!/undefined|NaN|[{}]/.test(eventText(X, ev)));
  assert.notEqual(eventText(S, ev), eventText(T, ev), "文字要跟著變");
});

test("北礁之夜：總統版與在野版都會演", () => {
  assert.ok(RUNS.some((g) => g.seen.sv_m3_01?.some((x) => x.role === "president")));
  assert.ok(RUNS.some((g) => g.seen.opp_m3_reef?.some((x) => x.role === "caucus")));
});

const atWar = (seed) => { const S = game(seed); S.tension = 95; S.phase = "crisis"; startWar(S, "escalation"); S.pendingEvent = null; country(S).mem.queue = []; S.turn = 30; return S; };
test("對岸先求和：總統先接到電話，選了才結束；掛掉電話就至少再打一季", () => {
  for (const [reply, over] of [["accept", true], ["release", true], ["refuse", false]]) {
    const S = atWar(3); Object.assign(S.wartime, { enemy: 0, enemyZero: 0, warTurns: 8 });
    assert.equal(wartimeTick(S), false); assert.ok(country(S).mem.queue.some((q) => q.event === "war_sue_call"));
    const ev = EVENT_MAP.war_sue_call, i = ev.choices.findIndex((c) => JSON.stringify(c.acts ?? []).includes(reply));
    assert.ok(i >= 0, reply);
    S.pendingEvent = "war_sue_call"; assert.ok(resolveEvent(S, i).ok);
    S.turn++; S.pendingEvent = null;
    assert.equal(wartimeTick(S), over, reply);
    if (over) assert.equal(S.gameOver.id, "war_rival_sues_for_peace");
  }
});

test("政權崩潰：先演「沒有人接電話」，下一季才結束，三種處理各有不同的結局文字", () => {
  const ev = EVENT_MAP.war_rival_fracture, texts = new Set();
  for (const i of ev.choices.keys()) {
    const S = atWar(7); S.wartime.fracture = S.turn; S.pendingEvent = ev.id;
    assert.ok(resolveEvent(S, i).ok);
    S.turn++; assert.equal(wartimeTick(S), true); assert.equal(S.gameOver.id, "war_regime_collapse_rival"); texts.add(S.gameOver.text);
  }
  assert.equal(texts.size, ev.choices.length);
});

test("最後一頁：只在 2040 年第 2 季出現一次，寫的字留到結局；不影響數值", () => {
  const done = RUNS.filter((g) => g.last);
  assert.ok(done.length >= 3, `${done.length}`);
  for (const g of done) { assert.equal(g.S.story.lastPage.text, "我記得 這一頁。"); assert.equal(lastPageView(g.S), null); if (g.S.gameOver?.register) assert.equal(g.S.gameOver.register.last.text, "我記得 這一頁。"); }
  const S = game(); did(S, "sv_m1_03", 0); assert.equal(lastPageView(S), null);
  S.year = 2040; S.month = 4; const before = serialize(S), v = lastPageView(S); assert.ok(v.pages.length);
  writeLastPage(S, 0, "x".repeat(200)); assert.equal(S.story.lastPage.text.length, 60);
  delete S.story.lastPage; assert.equal(serialize(S), before);
});

test("結局：有人翻開登記簿、念最深的三頁；沒有破折號或沒換掉的字；可存檔", () => {
  const ends = RUNS.filter((g) => g.S.gameOver && !g.S.gameOver.continuable);
  assert.ok(ends.length > 10);
  assert.ok(new Set(ends.map((g) => g.S.gameOver.register.who)).size >= 2, "不同結局由不同的人翻開");
  for (const { S } of ends) {
    const r = S.gameOver.register, t = JSON.stringify(r);
    assert.ok(r.who && r.scene && r.pages.length <= 3); assert.ok(!/undefined|NaN|\{[a-z]+\}|—/.test(t), t);
    assert.deepEqual(deserialize(serialize(S)).gameOver.register, r);
  }
});

test("每枚印記都有一句結語；六位主角各有一句話；舊存檔沒有登記簿也能看", () => {
  for (const k of Object.keys(MARKS)) assert.ok((k.startsWith("c_") ? EPILOGUE_CN : EPILOGUE)[k], k);
  assert.equal(KEEPERS.length, 6);
  const S = game(), a = keepersView(S); assert.equal(a.length, 6); assert.ok(a.every((x) => x.line));
  const m = Object.keys(KEEPERS[0].lines)[0], ev = Object.values(EVENT_MAP).find((e) => e.choices.some((c) => c.marks?.includes(m)));
  did(S, ev.id, ev.choices.findIndex((c) => c.marks?.includes(m)));
  assert.notEqual(keepersView(S)[0].line, a[0].line);
  const old = JSON.parse(serialize(S)); delete old.state.ledger; delete old.state.story.recalled;
  const L = deserialize(JSON.stringify(old)); assert.equal(keepersView(L).length, 6); assert.deepEqual(turnedPages(L), []);
});

test("新場次：總統場次不給在野，一局只演一次，日後真的會翻頁，終幕打過與沒打過文字不同", () => {
  assert.ok(RUNS.reduce((n, g) => n + g.flips, 0) > 50);
  for (const g of RUNS) for (const e of GOV_SCRIPT) if (EVENT_MAP[e.id].scene) assert.ok((g.seen[e.id]?.length ?? 0) <= 1, e.id);
  for (const g of RUNS) for (const id of ["sv_speaker_visit", "sv_speaker_leak", "sv_speaker_ask", "sv_m3_evac", "war_sue_call"]) for (const x of g.seen[id] ?? []) assert.equal(x.role, "president", id);
  const S = game(), a = eventText(S, EVENT_MAP.sv_t_eve2035); flags(S).fought = 3;
  assert.notEqual(eventText(S, EVENT_MAP.sv_t_eve2035), a);
});

test("因果鏈：由固定的人帶進來；下次進來會說出上次的選擇；同季不從同鏈隨機抽兩件；中國玩家的文字不變", () => {
  const chained = Object.values(EVENT_MAP).filter((e) => e.chain);
  assert.equal(chained.length, 208);
  for (const e of chained) {
    assert.ok(e.chainOpen, e.id);
    for (const c of e.choices) { const l = c.later.find((x) => x.chain === e.chain); assert.ok(l.text.length > 3, `${e.id}「${c.label}」`); assert.ok(!/〔|〕|—|undefined|主線|隨機/.test(l.text + e.chainOpen), l.text); for (const m of c.marks ?? []) assert.ok(MARKS[m.replace(/^-/, "")], `${e.id} ${m}`); }
  }
  const S = game(), T = EVENT_MAP; autofillCabinet(S); // 位子都有人坐，財經首長才會自己進來
  S.pendingEvent = "export_boom"; assert.ok(eventText(S, T.export_boom).startsWith("財經首長帶著小帳本進來。")); assert.ok(resolveEvent(S, 0).ok); S.turn++; // 下一季：同一季剛決定的不算「上次」
  const text = eventText(S, T.inflation_pressure);
  assert.ok(!text.startsWith("財經首長帶著小帳本進來。"), "走進來的第一句不會每次一樣");
  assert.ok(text.includes(`上次〈${T.export_boom.title}〉，您選了『${T.export_boom.choices[0].label}』`), text);
  S.pendingEvent = "inflation_pressure"; assert.ok(resolveEvent(S, 0).ok);
  assert.ok(!S.story.later.some((l) => l.ev === "export_boom"), "說過就不再翻第二次");
  const C = createGame({ seed: 5, player: "china" }); assert.equal(eventText(C, T.export_boom), T.export_boom.text);
});

test("主線場次的觸發條件都到得了；在野黨勝選就職那一季，溫季真會把登記簿推過來", () => {
  const hit = new Set(RUNS.flatMap((g) => Object.keys(g.seen)));
  for (const id of ["trans_handover", "sv_m2_03", "sv_m3_03"]) assert.ok(hit.has(id), id);
  for (const e of Object.values(EVENT_MAP)) for (const c of e.story?.cond ?? []) assert.ok(!String(c.stat ?? "").includes("."), `${e.id} 的條件讀不到值`);
});

test("北礁之夜：請東京核對與回覆杜蘭是真的選項，做完還要選第五題，也會影響能選什麼", () => {
  const night = (setup) => { const S = game(); S.turn = 16; S.year = 2030; setup(S); S.pendingEvent = "sv_m3_01"; return S; };
  const ev = EVENT_MAP.sv_m3_01, at = (p) => ev.choices.findIndex((c) => c.prep === p), shows = (S, p) => choiceViews(S, ev).some((v) => v.index === at(p));
  // 有交情：十分鐘有答案，手上不變
  const A = night((S) => { did(S, "sv_m2_06", 1); did(S, "sv_speaker_visit", 0); });
  const hands = reefState(A).hands;
  assert.ok(shows(A, "tokyo") && shows(A, "thank") && shows(A, "wait"));
  assert.ok(resolveEvent(A, at("tokyo")).ok); assert.equal(A.pendingEvent, "sv_m3_01");
  assert.equal(reefState(A).hands, hands); assert.match(eventText(A, ev), /十分鐘就有答案/); assert.ok(!shows(A, "tokyo") && !resolveEvent(A, at("tokyo")).ok);
  const truth = reefState(A).truth; resolveEvent(A, at("wait"));
  assert.ok(!shows(A, "thank") && !shows(A, "wait")); assert.equal(reefState(A).truth, truth, "那句話的真假不會因為你打了電話就變");
  assert.equal(A.story.later.filter((l) => l.ev === "sv_m3_01").length, 2);
  assert.deepEqual(reefGuests(A, false), ["dulan", "saeki"]);
  resolveEvent(A, 1); assert.notEqual(A.pendingEvent, "sv_m3_01"); assert.equal(country(A).mem.seen.sv_m3_01.choice, 1);
  for (const [c, y, on] of [[0, 2030, true], [0, 2034, false], [2, 2034, true], [2, 2035, false]]) { const X = night((S) => { did(S, "sv_speaker_visit", c); S.year = y; }); assert.equal(shows(X, "thank"), on, `${c} ${y}`); }
  const again = night((S) => { did(S, "sv_speaker_visit", 0); S.story.used = { sv_m3_01: 1 }; }); assert.ok(!shows(again, "thank") && !shows(again, "tokyo"), "重演時不再打電話"); assert.deepEqual(reefGuests(again, false), []);
  // 沒有交情、船還沒到：趕不上天亮，手上少一樣，奪回可能因此不能選
  const B = night((S) => { did(S, "sv_speaker_visit", 1); did(S, "arc_lin_1", 1); did(S, "arc_lin_2", 0); });
  assert.ok(!shows(B, "thank"), "改在第三地見面，她沒有來過台北");
  const b = reefState(B).hands; assert.equal(b, 2); resolveEvent(B, at("tokyo"));
  assert.equal(reefState(B).hands, 1); assert.equal(choiceViews(B, ev)[0].available, false); assert.doesNotMatch(eventText(B, ev), /排班|改的班/);
  assert.equal(B.story.later.filter((l) => l.ev === "sv_m3_01").length, 2);
});

test("六個人的一句話：圍著、打著的時候，不再說「有人可以休假了」這種平常日子的話；圍海、打仗的場次留下的照原來的", () => {
  for (const k of [...KEEPERS, ...KEEPERS_CN]) for (const [m, x] of [...Object.entries(k.hot ?? {}), ...Object.entries(k.war ?? {}), ...Object.entries(k.fought ?? {})]) { assert.ok(m === "first" || k.lines[m], `${k.id} ${m}`); assert.ok(x.length >= 8 && x.length <= 40 && !x.includes("—"), x); }
  const huang = KEEPERS.find((k) => k.id === "arc_huang"), S = game(), say = () => keepersView(S).find((k) => k.id === "arc_huang").line;
  const row = (turn, m, ev = "sv_e07") => ({ ev, c: 0, by: "you", turn, year: 2027, quarter: 1, marks: [m] });
  S.turn = 9; S.ledger = [row(3, "-crew")]; assert.equal(say(), huang.lines["-crew"]);
  S.phase = "blockade"; S.phaseSince = 8; assert.equal(say(), huang.hot["-crew"]); S.phase = "war"; assert.equal(say(), huang.hot["-crew"]);
  S.ledger = [row(3, "disperse")]; assert.equal(say(), huang.lines.disperse); S.wartime = { warStart: 8 }; assert.equal(say(), huang.fought.disperse); S.phase = "peace"; assert.equal(say(), huang.fought.disperse, "停火以後也不說「第一天打不完我們」"); S.wartime = null; S.phase = "blockade";
  S.ledger = [row(9, "-crew")]; assert.equal(say(), huang.hot["-crew"], "圍上來那一季，公聽會上答應的"); S.ledger = [row(9, "-crew", "war_frontline_morale")]; assert.equal(say(), huang.lines["-crew"], "打仗的時候自己排的班");
  S.turn = 11; assert.equal(say(), huang.lines["-crew"]); S.turn = 12; assert.equal(say(), huang.hot["-crew"], "過了三季，不再說「這一季有人可以休假了」"); S.turn = 9;
  S.phase = "peace"; S.phaseSince = 12; S.turn = 13; assert.equal(say(), huang.lines["-crew"]);
});
