// 最大的那幾個決定（先開打、宣布獨立、接受統一、罷免總統、黨內清洗、施壓換人、宣布統一）做完以後：有下文，照法律走，不再演對不上的事。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, performAction, getPendingEvent, resolveEvent, choiceViews, eventText, independenceView, civicView, actionStatus, serialize, deserialize } from "../src/engine/index.js";
import { EVENT_MAP, checkCondition, misfit, fitsWar, noTable, scheduleEvent, eventFor } from "../src/engine/events.js";
import { recallBar, recallTally, recallOdds, fileRecall, advancePolitics } from "../src/engine/politics.js";
import { extremeBrief, extremeTick } from "../src/engine/extreme.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { nowAbs } from "../src/engine/constitution.js";
import { wartimeTick, startWar } from "../src/engine/wartime.js";
import { moodOf, moodTick, moodNote } from "../src/engine/yearlyPoll.js";
import { advanceWorld, advanceStory, briefView } from "../src/engine/world.js";
import { warChance, storyView } from "../src/engine/story.js";
import { stanceOf, stanceView, provoked } from "../src/engine/stance.js";
import { AFTER, EXT_ENDS, IND_STEPS } from "../src/data/extremes.js";
import { BRIEF_LINES } from "../src/data/briefs.js";
import { BIG_HEADS } from "../src/data/storyline.js";
import { AFTER_SCRIPT } from "../src/data/events/script_after.js";
import { SCRIPT_CN_AFTER } from "../src/data/events/script_cn_after.js";

const NEW = [...AFTER_SCRIPT, ...SCRIPT_CN_AFTER], len = (s) => [...s].length;
/** 修憲案、開票的場次照進度排，不在 AFTER 裡。 */
const ENGINE = ["x_ind_amend", "x_ind_short", "x_ind_yes", "x_ind_no", "opp_x_rc_pass", "opp_x_rc_lost", "tw_rc_kept"];
const queueOf = (S) => S.countries[S.player].mem.queue.map((q) => q.event);
/** 一季一季過，記下演過哪些新場次、在第幾季。 */
function play(S, n, seen = []) {
  const drain = () => { let k = 0; while (S.pendingEvent && !S.gameOver && k++ < 20) { const ev = getPendingEvent(S); if (NEW.some((e) => e.id === ev.id)) seen.push([ev.id, S.turn, eventText(S, ev)]); resolveEvent(S, choiceViews(S, ev).find((v) => v.available).index); } };
  drain();
  for (let i = 0; i < n && !S.gameOver; i++) { if (S.player === "taiwan" && cabinetMissing(S).length) autofillCabinet(S); endTurn(S); drain(); }
  return seen;
}
/** 你在野：自己幾席、另一個在野黨幾席、總統的民調、你的影響力。 */
function opp(mine, other, approval, { party = "ca", influence = 60, seed = 7 } = {}) {
  const S = createGame({ player: "taiwan", party, seed });
  play(S, 0);
  const g = S.politics.presidentParty, o = ["hc", "ca", "xs"].find((x) => x !== party && x !== g);
  S.politics.ly.seats = { [party]: mine, [o]: other, [g]: 113 - mine - other };
  S.politics.coalition = null; S.countries.taiwan.approval = approval; S.caucus.influence = influence; S.ap = 6;
  return S;
}

test("每一種結果接的場次都在，沒有人排的場次一場也沒有；內文、結果、日後都齊", () => {
  const used = new Set(ENGINE);
  for (const [id, ends] of Object.entries(AFTER)) for (const [end, list] of Object.entries(ends)) {
    assert.ok(EXT_ENDS[id].includes(end), `${id} ${end}`);
    for (const [ev, n] of list) { assert.ok(EVENT_MAP[ev], ev); assert.ok(n >= 1 && n <= 6, ev); used.add(ev); }
  }
  for (const id of ENGINE) assert.ok(EVENT_MAP[id], id);
  assert.equal(NEW.length, 28);
  for (const e of NEW) {
    assert.ok(used.has(e.id), `${e.id} 沒有人排它`);
    for (const t of [e.text, ...(e.textVariants ?? []).map((v) => v.text)]) assert.ok(len(t) <= 150, `${e.id} 內文 ${len(t)} 字`);
    assert.equal(e.choices.length, 3, e.id);
    for (const c of e.choices) {
      assert.ok(len(c.out) <= 90, `${e.id} ${c.label}`); assert.ok(c.later?.length, `${e.id} ${c.label} 沒有日後`); assert.ok(c.marks?.length, `${e.id} ${c.label} 沒有印記`);
      assert.ok(Object.values(c.effects).filter(Boolean).length + (c.acts?.length ? 1 : 0) >= 2, `${e.id} ${c.label} 的影響太少`);
      assert.ok(!/—/.test(c.out + c.label + c.later.map((l) => l.text).join("")), e.id);
    }
  }
  for (const id of ["x_fs_ask", "x_ind_calls", "x_ind_eight", "x_ind_year", "x_ind_alone", "x_ind_back", "x_uni_paper", "x_uni_us", "x_uni_echo"]) assert.ok(fitsWar(id), `${id} 打仗時也接得上`);
});

test("罷免總統：什麼時候不能提，都說得出原因", () => {
  const S = opp(80, 3, 25), p = S.politics;
  assert.equal(recallBar(S), null);
  const no = (why, set, back) => { set(); assert.match(recallBar(S) ?? "", why); assert.equal(actionStatus(S, "cc_topple").ok, false); back(); assert.equal(recallBar(S), null); };
  const start = p.president.termStart;
  no(/未滿一年.*還要 7 個月/, () => { p.president.termStart = nowAbs(S) - 5; }, () => { p.president.termStart = start; });
  no(/同一任不能再提/, () => { p.recallNo = start; }, () => { p.recallNo = null; });
  no(/解散/, () => { p.ly.status = "dissolved"; }, () => { p.ly.status = "sitting"; });
  no(/仗還在打/, () => { S.phase = "war"; }, () => { S.phase = "peace"; });
  no(/先等投票日/, () => { p.recall = { voteTurn: S.turn + 1 }; }, () => { p.recall = null; });
  const [y, m] = [S.year, S.month];
  no(/不到半年/, () => { S.year = 2027; S.month = 10; }, () => { S.year = y; S.month = m; });
});

test("立法院那一關：三分之二是 76 票；影響力不夠，那一天會有人沒到；另一個在野黨不一定跟著倒閣", () => {
  assert.equal(recallTally(opp(80, 3, 25)).away, 0);
  assert.equal(recallTally(opp(80, 3, 25, { influence: 20 })).away, 4);
  const at = (mine, a) => recallOdds(opp(mine, 0, a));
  assert.ok(at(70, 25).ly < 0.05 && at(76, 25).ly > 0.5 && at(82, 25).ly > 0.95, "票數");
  assert.ok(at(85, 20).chance > at(85, 30).chance && at(85, 30).chance > at(85, 45).chance, "民調越低越容易過");
  let S = opp(80, 0, 25), r = fileRecall(S);
  assert.equal(r.end, "filed"); assert.equal(S.politics.recall.voteTurn, S.turn + 2); assert.equal(S.politics.premier.vacant, true);
  S = opp(62, 0, 25); r = fileRecall(S);
  assert.equal(r.end, "half"); assert.equal(S.politics.recall ?? null, null); assert.equal(S.politics.premier.vacant, true);
  S = opp(45, 0, 25); r = fileRecall(S);
  assert.equal(r.end, "short"); assert.equal(S.politics.premier.vacant, false); assert.ok(S.politics.premier.ncBarUntil > nowAbs(S), "一年內不能再對同一位院長提");
  // 自己 50 席、另一個在野黨 12 席：罷免的票照加，倒閣要看他們跟不跟
  const both = () => { const x = opp(50, 12, 25); for (const id of ["hc", "ca", "xs"]) if (id !== x.politics.presidentParty) x.politics.stance ??= {}; return x; };
  const yes = recallTally(both()).votes;
  if (yes > 57) { assert.equal(fileRecall(both(), 0, 0.1).cab, true); assert.equal(fileRecall(both(), 0, 0.99).cab, false); }
});

test("罷免總統：立法院過了，下一季宣傳，再下一季全民投票；過了換副總統，同一任沒有過就不能再提", () => {
  const ends = new Set();
  for (let seed = 1; seed <= 24 && ends.size < 2; seed++) {
    const S = opp(82, 0, 28, { seed }), party = S.politics.presidentParty, no = S.politics.president.personNo;
    assert.match(extremeBrief(S, "cc_topple").say, /立法院約 \d+%，全民投票約 \d+%/);
    const r = performAction(S, "cc_topple");
    assert.ok(r.ok, r.message); assert.equal(S.extreme.did.cc_topple.end, "filed");
    assert.ok(checkCondition(S, { ext: "cc_topple", end: "filed", within: 3 })); assert.ok(civicView(S).recall);
    const at = S.turn, seen = play(S, 2);
    if (S.phase === "war") continue;
    assert.deepEqual(seen[0].slice(0, 2), ["opp_x_rc_days", at + 1]); assert.match(seen[0][2], /罷免案 \d+ 票成立/);
    const end = S.extreme.did.cc_topple.end, last = seen.find(([id]) => id === (end === "ok" ? "opp_x_rc_pass" : "opp_x_rc_lost"));
    assert.ok(["ok", "no"].includes(end), end); assert.ok(last, `${seed} ${end} ${seen.map((x) => x[0])}`); assert.equal(last[1], at + 2);
    assert.match(last[2], /投票率 \d+\.\d%，同意 \d+ 萬票/); assert.doesNotMatch(last[2], /undefined|NaN|\{/);
    assert.equal(S.politics.presidentParty, party, "副總統也是同一個黨");
    assert.equal(S.politics.president.personNo, end === "ok" ? no + 1 : no);
    assert.match(recallBar(S), end === "ok" ? /未滿一年|不到半年/ : /同一任不能再提|不到半年/);
    ends.add(end);
  }
  assert.equal(ends.size, 2, "兩種結果都遇得到");
});

test("罷免的宣傳期：叫人出門，投票率就高一點；打仗的時候開不了投票所，往後延", () => {
  const vote = (push) => { const S = opp(82, 0, 30); S.politics.recall = { voteTurn: S.turn, push }; advancePolitics(S); return S.politics.recallResult.turnout; };
  assert.ok(vote({ turnout: 0.05 }) > vote({}) + 0.03);
  const S = opp(82, 0, 25); S.politics.recall = { voteTurn: S.turn }; S.phase = "war"; advancePolitics(S);
  assert.ok(S.politics.recall, "還沒有投"); assert.ok(S.log.some((l) => l.includes("投票日往後延")) || S.politics.chronicle.some((x) => x.text.includes("投票日往後延")));
  S.phase = "ceasefire"; advancePolitics(S); assert.equal(S.politics.recall, null); assert.ok(S.politics.recallResult);
});

test("你是總統：罷免沒有過，下一場是走廊上的紙箱；過了就去職", () => {
  let kept = 0, out = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const S = createGame({ player: "taiwan", party: "hc", seed }); play(S, 1);
    S.politics.recall = { voteTurn: S.turn + 1 }; S.countries.taiwan.approval = seed % 2 ? 55 : 12;
    const seen = play(S, 1);
    if (S.gameOver) out++; else if (seen.some(([id]) => id === "tw_rc_kept")) { kept++; assert.match(seen.find(([id]) => id === "tw_rc_kept")[2], /要你走的有 \d+ 萬人/); }
  }
  assert.ok(kept >= 4 && out >= 4, `${kept} ${out}`);
});

test("條件 ext：做過沒有、哪一種結果、過了多久；舊存檔只記得宣布獨立", () => {
  const S = createGame({ player: "taiwan", party: "hc", seed: 3 });
  assert.equal(checkCondition(S, { ext: "declare_independence" }), false);
  S.extreme = { did: { declare_independence: { turn: S.turn, end: "no" } } };
  assert.ok(checkCondition(S, { ext: "declare_independence" })); assert.ok(checkCondition(S, { ext: "declare_independence", end: "no", within: 3 })); assert.ok(!checkCondition(S, { ext: "declare_independence", end: "ok" }));
  S.turn += 3; assert.ok(!checkCondition(S, { ext: "declare_independence", within: 6 })); assert.ok(checkCondition(S, { ext: "declare_independence", within: 9 }));
  S.extreme = { independence: { turn: S.turn } }; assert.ok(checkCondition(S, { ext: "declare_independence", end: "ok" }));
});

test("宣布獨立以後：對岸論壇、惠台名單、官方的桌子都不再來；沒有成功的那一次，兩年內不來", () => {
  const S = createGame({ player: "taiwan", party: "hc", seed: 3 });
  for (const id of ["sv_e01", "sv_e10", "sv_e12", "sv_m1_06", "sv_m1_07", "cs_official_contact", "tk_table"]) {
    S.extreme = null; assert.ok(!noTable(S, id), id);
    S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } } }; assert.ok(noTable(S, id) && misfit(S, id), id);
    S.extreme = { did: { declare_independence: { turn: S.turn - 9, end: "no" } } }; assert.ok(!noTable(S, id), id);
    S.extreme.did.declare_independence.turn = S.turn - 8; assert.ok(noTable(S, id), id);
  }
  S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } }, independence: { turn: S.turn } }; S.ap = 6;
  assert.match(actionStatus(S, "declare_independence").message, /已經宣布過了/);
});

test("宣布獨立以後的兩年：第四季立法院表決，公告半年後全民複決，滿兩年看站不站得穩", () => {
  const make = (seats) => { const S = createGame({ player: "taiwan", party: "hc", seed: 5 }); play(S, 6); S.politics.coalition = null; S.politics.ly.status = "sitting"; S.politics.ly.seats = { hc: seats, ca: 113 - seats - 5, xs: 5 }; S.phase = "crisis"; S.tension = 50; S.countries.taiwan.relations.usa = 75; S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } }, independence: { turn: S.turn, party: "hc" } }; S.countries.taiwan.mem.queue = []; return S; };
  let S = make(60), ind = S.extreme.independence;
  S.turn += IND_STEPS.bill - 1; extremeTick(S); assert.equal(ind.bill, undefined, "還沒有到");
  S.turn++; extremeTick(S); assert.equal(ind.bill.pass, false); assert.ok(queueOf(S).includes("x_ind_short"));
  assert.match(eventText(S, EVENT_MAP.x_ind_short), /那天來了 60 個，差 25 個/);
  S.turn += IND_STEPS.vote; extremeTick(S); assert.equal(ind.vote, undefined, "立法院沒有過，就沒有複決");
  assert.equal(independenceView(S).checks.length, 3);
  S = make(86); ind = S.extreme.independence; S.turn += IND_STEPS.bill; S.phase = "war"; extremeTick(S); assert.equal(ind.bill, undefined, "打仗時不排");
  S.phase = "crisis"; extremeTick(S); assert.equal(ind.bill.pass, true); assert.match(eventText(S, EVENT_MAP.x_ind_amend), /86 席同意/);
  S.turn += IND_STEPS.vote; extremeTick(S); assert.ok(ind.vote.turnout > 0.3); const id = ind.vote.pass ? "x_ind_yes" : "x_ind_no"; assert.ok(queueOf(S).includes(id));
  assert.match(eventText(S, EVENT_MAP[id]), /投票率 \d+\.\d%，同意 \d+ 萬票/); assert.doesNotMatch(eventText(S, EVENT_MAP[id]), /\{|undefined/);
  S.turn = ind.turn + IND_STEPS.hold; S.tension = 50; S.countries.taiwan.relations.usa = 75; const back = deserialize(serialize(S)); extremeTick(back);
  assert.equal(back.gameOver?.title, "獨立地位確立"); assert.match(back.gameOver.text ?? JSON.stringify(back.gameOver), /九百七十五萬票/);
  S.countries.taiwan.relations.usa = 40; extremeTick(S); assert.ok(!S.gameOver); assert.ok(S.log.some((l) => /還不能算站穩：對美關係 40/.test(l)));
  S.politics.presidentParty = "ca"; extremeTick(S); assert.ok(ind.over); assert.equal(independenceView(S), null);
});

test("台灣先開打：第一夜不會說「不是我們」；下一季韓森來問誰先的", () => {
  let n = 0;
  for (let seed = 1; seed <= 40 && n < 3; seed++) {
    const S = createGame({ player: "taiwan", party: "hc", seed }); play(S, 1);
    if (S.gameOver || S.phase === "war") continue;
    S.phase = "crisis"; S.tension = 80; S.ap = 6; const r = performAction(S, "open_conflict"); if (!r.ok) continue;
    assert.equal(S.extreme.did.open_conflict.end, "first");
    const t = eventText(S, eventFor(S, EVENT_MAP.war_outbreak)); assert.match(t, /四點十分/); assert.doesNotMatch(t, /不是我們/);
    const at = S.turn, seen = play(S, 2), ask = seen.find(([id]) => id === "x_fs_ask");
    if ((S.gameOver || S.phase !== "war") && !ask) continue; // 仗已經停了，或這一局先結束
    assert.ok(ask, `${seed}`); assert.ok(ask[1] - at <= 2); n++;
  }
  assert.ok(n >= 3);
  const S = createGame({ player: "taiwan", party: "hc", seed: 2 }); S.phase = "war"; assert.match(eventText(S, eventFor(S, EVENT_MAP.war_outbreak)), /不是我們/);
});

test("中國開局：清洗、施壓、宣布統一，成了和沒有成都有下文", () => {
  for (const [id, want] of [["cn_purge", { ok: "cx_pg_seats", no: "cx_pg_lost" }], ["cn_regime_pressure", { ok: "cx_rp_hush", no: "cx_rp_list" }], ["declare_unification", { no: "cx_un_stamp" }]]) {
    const got = new Set();
    for (let seed = 1; seed <= 60 && got.size < Object.keys(want).length; seed++) {
      const S = createGame({ player: "china", seed }); play(S, 2); if (S.gameOver || S.phase === "war") continue;
      S.ap = 6; S.pc = 99; const c = S.countries.china; if (id === "cn_purge" && seed % 2) c.legitimacy = c.stability = c.approval = 70;
      if (id === "cn_regime_pressure") { S.tension = 70; S.countries.taiwan.approval = 30; (S.infil ??= {}).level = 60; }
      const r = performAction(S, id); if (!r.ok || S.gameOver) continue;
      const end = S.extreme.did[id].end; if (!want[end]) continue;
      const at = S.turn, seen = play(S, 3); if (S.gameOver) continue;
      const hit = seen.find(([x]) => x === want[end]); assert.ok(hit, `${id} ${end} ${seed}`); assert.ok(hit[1] - at <= 3); got.add(end);
    }
    assert.equal(got.size, Object.keys(want).length, `${id} ${[...got]}`);
  }
});

test("同一局演過的下文不會再演一次；排不到的那一種結果也不會排", () => {
  const S = createGame({ player: "taiwan", party: "ca", seed: 9 }); play(S, 0);
  scheduleEvent(S, "opp_x_rc_floor", 0); S.politics.rcVote = { turn: S.turn, yes: 40, no: 60, nc: 40, cab: false }; const seen = play(S, 1);
  assert.ok(seen.some(([id]) => id === "opp_x_rc_floor"));
  S.politics.ly.seats = { hc: 60, ca: 40, xs: 13 }; S.politics.coalition = null; S.ap = 6;
  if (recallBar(S) == null) { const r = performAction(S, "cc_topple"); assert.ok(r.ok, r.message); assert.ok(!queueOf(S).includes("opp_x_rc_floor")); }
});

test("宣布獨立以後的一年：緊張度降下來，也還是危機；滿一年、或把宣布收回來，才回到承平", () => {
  const make = (end) => { const S = createGame({ player: "taiwan", party: "hc", seed: 5 }); play(S, 4); S.phase = "crisis"; S.tension = 40; S.extreme = end ? { did: { declare_independence: { turn: S.turn, end } } } : {}; return S; };
  for (const end of ["ok", "no"]) {
    const S = make(end), at = S.turn;
    S.turn = at + 4; wartimeTick(S); assert.equal(S.phase, "crisis", end);
    S.turn = at + 5; wartimeTick(S); assert.equal(S.phase, "peace", end);
  }
  const back = make("no"); back.turn++; back.countries.taiwan.mem.seen.x_ind_alone = { turn: back.turn, choice: 0 }; wartimeTick(back); assert.equal(back.phase, "peace", "收回來了");
  const none = make(null); none.turn++; wartimeTick(none); assert.equal(none.phase, "peace", "沒有宣布過");
});

test("宣布獨立以後的第一次年度民意調查：大事寫的是它，受訪的人反問「現狀」是哪一個；隔年就不再問", () => {
  let n = 0;
  for (let seed = 1; seed <= 120 && n < 3; seed++) {
    const S = createGame({ player: "taiwan", party: "hc", seed }); play(S, 2 + (seed % 4)); if (S.gameOver) continue;
    const c = S.countries.taiwan; c.relations.usa = 88; c.relations.japan = 82; c.readiness = 82; c.cap.airDefense = 4; S.phase = "peace"; S.tension = 40; S.ap = 6; S.politics.coalition = null; S.politics.ly.seats = { hc: 90, ca: 18, xs: 5 };
    const r = performAction(S, "declare_independence"); assert.ok(r.ok, r.message); if (S.extreme.did.declare_independence.end !== "ok") continue;
    const had = S.mood.years.length; for (let i = 0; i < 4 && S.mood.years.length === had && !S.gameOver; i++) play(S, 1);
    if (S.gameOver) continue;
    const row = S.mood.years.at(-1), said = () => S.log.filter((l) => /年度民意調查/.test(l)).filter((l) => /現狀，是宣布以前的，還是以後的/.test(l)).length;
    assert.equal(S.mood.years.length, had + 1); assert.ok(row.ev.includes("宣布獨立"), `${seed} ${row.ev}`); assert.equal(row.now, 1); assert.equal(said(), 1);
    play(S, 4); if (S.gameOver) continue;
    assert.equal(S.mood.years.length, had + 2); assert.ok(!S.mood.years.at(-1).ev.includes("宣布獨立")); assert.equal(S.mood.years.at(-1).now, undefined); n++;
  }
  assert.ok(n >= 3, `${n}`);
});

test("做過大決定以後，舊的場次換了說法；後來又打過仗的，照打過仗的說法", () => {
  const text = (S, id) => eventText(S, eventFor(S, EVENT_MAP[id]));
  const T = createGame({ player: "taiwan", party: "hc", seed: 3 }); T.turn = 9;
  const plain = { apec: text(T, "tw_apec_chinese_taipei"), wha: text(T, "side_dip_wha") };
  T.extreme = { did: { declare_independence: { turn: 7, end: "ok" } } };
  assert.match(text(T, "tw_apec_chinese_taipei"), /自己打自己的臉/); assert.match(text(T, "side_dip_wha"), /兩千三百萬人/);
  T.turn = 13; assert.match(text(T, "tw_apec_chinese_taipei"), /字朝著自己/);
  T.turn = 9; T.extreme.did.declare_independence.end = "no"; T.countries.taiwan.mem.seen.x_ind_alone = { turn: 8, choice: 0 };
  assert.equal(text(T, "tw_apec_chinese_taipei"), plain.apec, "宣布收回來了，名牌的事照舊"); assert.equal(text(T, "side_dip_wha"), plain.wha);
  const C = createGame({ player: "china", seed: 3 }), say = { cx_press: /宣布過完成了/, cx_timer: /直接宣布完成/, cx_road: /那一次不算/, cx_pre40: /登的是「完成」/, cx_date1: /船夠不夠/, war_blockade_begins: /為什麼還要圍/, cn_taiwan_work_conference: /還要不要開/, cn_two_sessions: /印了兩版/ };
  C.turn = 13; C.year = 2030; for (const [id, re] of Object.entries(say)) assert.doesNotMatch(text(C, id), re, id);
  C.extreme = { did: { declare_unification: { turn: 12, end: "no" } } }; for (const [id, re] of Object.entries(say)) assert.match(text(C, id), re, id);
  C.countries.china.mem.flags.fought = 12; for (const id of ["cx_press", "cx_pre40", "cx_date1"]) assert.doesNotMatch(text(C, id), say[id], id);
  C.extreme = { did: { cn_purge: { turn: 10, end: "ok" } } }; assert.match(text(C, "main_c1_ok"), /三張椅子沒有人坐/);
  C.extreme.did.cn_purge.end = "no"; assert.match(text(C, "main_c1_ok"), /沒有人肯第一個站起來/);
  const free = (x) => EVENT_MAP.cx_list.cn.if.every((k) => checkCondition(C, k)); assert.ok(!free()); C.turn = 15; assert.ok(free(), "清洗滿一年以後，才有第二份名單");
});

/** 每一種「做完還會接著玩」的大決定：誰做的、哪一個、哪一種結果。 */
const PLAYED = Object.entries(EXT_ENDS).flatMap(([id, ends]) => ends.filter((end) => !(["accept_unification", "declare_unification"].includes(id) && end === "ok"))
  .flatMap((end) => (id === "open_conflict" ? ["taiwan", "china"] : [id.startsWith("cn_") || id === "declare_unification" ? "china" : "taiwan"]).map((player) => [player, id, end])));

test("大決定以後的三季：國情簡報先說那件事，一句只說一次，用的亂數和平常一樣多；頭條只說一季", () => {
  const BIG = new Map(Object.entries(BRIEF_LINES).flatMap(([who, list]) => list.filter((x) => x.ext).map((x) => [x.text, { who, ...x }])));
  for (const [player, id, end] of PLAYED) {
    const name = `${player} ${id} ${end}`, make = () => { const S = createGame({ player, seed: 11 }); S.turn = 9; S.phase = id === "open_conflict" ? "war" : "crisis"; S.tension = 60; return S; };
    const S = make(), twin = make(), said = []; S.extreme = { did: { [id]: { turn: 9, end } } };
    for (let i = 1; i <= 4; i++) {
      for (const g of [S, twin]) { g.turn++; advanceWorld(g); advanceStory(g); }
      assert.equal(S.sim.rng, twin.sim.rng, `${name} 亂數`);
      const b = briefView(S), now = [...b.items, ...b.others].map((x) => x.text).filter((x) => BIG.has(x));
      for (const x of now) assert.ok(BIG.get(x).ext[0] === id && BIG.get(x).ext.includes(end, 1), `${name} 說成別的事：${x}`);
      for (const x of b.items.slice(1)) assert.ok(!BIG.has(x.text), `${name} 一季說了兩句`);
      if (i === 1) { assert.ok(BIG.has(b.items[0].text), `${name} 第一句沒有說`); if (!["half", "short"].includes(end)) assert.equal(now.length, 3, `${name} 美國和日本沒有說`); }
      if (i === 4) assert.equal(now.length, 0, `${name} 第四季還在說`);
      said.push(...now);
      const head = BIG_HEADS[player][id][end];
      if (id !== "cc_topple" || !["ok", "no"].includes(end)) { assert.ok(head, name); assert.equal(S.sim.headlines[0] === head, i === 1, `${name} 第 ${i} 季的頭條`); }
      assert.ok(!twin.sim.headlines.includes(head) && ![...briefView(twin).items, ...briefView(twin).others].some((x) => BIG.has(x.text)), `${name} 沒有做過也說了`);
    }
    assert.equal(new Set(said).size, said.length, `${name} 重複`);
  }
});

test("做了翻臉的大決定，態度跟著變差；宣布獨立以後的一年，簡報不提惠台和參訪", () => {
  for (const [player, id] of [["taiwan", "declare_independence"], ["taiwan", "open_conflict"], ["china", "open_conflict"], ["china", "cn_regime_pressure"], ["china", "declare_unification"]]) {
    const S = createGame({ player, party: "hc", seed: 3 }); play(S, 1);
    S.crossStrait = { attitude: 70, response: "", turn: 0 }; S.phase = "crisis"; S.tension = 80; S.ap = 6;
    const r = performAction(S, id); assert.ok(r.ok, `${id} ${r.message}`); if (S.gameOver) continue;
    assert.ok(S.crossStrait.attitude <= 35, `${player} ${id} ${S.crossStrait.attitude}`);
  }
  const calm = new Set(Object.values(BRIEF_LINES).flat().filter((x) => x.calm).map((x) => x.text)), S = createGame({ player: "taiwan", party: "hc", seed: 8 });
  let n = 0; const look = () => { S.turn++; S.phase = "crisis"; S.tension = 40; advanceWorld(S); return [...S.sim.brief.items, ...S.sim.brief.others].filter((x) => calm.has(x.text)).length; };
  S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } } };
  for (let i = 0; i < 4; i++) assert.equal(look(), 0);
  for (let i = 0; i < 24; i++) n += look();
  assert.ok(n > 0, "滿一年以後才又有");
});

test("年度民意調查寫過的大事不寫第二次，選舉還是記得那一年圍過海；那一季稍晚才發生的，寫進下一次", () => {
  const S = createGame({ player: "taiwan", party: "hc", seed: 4 }); Object.assign(S, { turn: 6, year: 2028, month: 7, phase: "crisis" });
  Object.assign(moodOf(S), { phase: "crisis", ev: [{ t: 5, title: "對岸封鎖", w: 60 }] });
  moodTick(S); assert.deepEqual(S.mood.years.at(-1).ev, ["對岸封鎖"]);
  assert.ok(S.mood.ev.some((x) => x.t === 5 && x.title === "對岸封鎖"), "第四季的縣市長、一月的總統選舉還要看（politics.js 的 cross）");
  moodNote(S, "海纜斷了，是誰？", 9);
  Object.assign(S, { turn: 10, year: 2029 }); moodTick(S); assert.deepEqual(S.mood.years.at(-1).ev, ["海纜斷了，是誰？"]);
});

/** 台灣執政、玩過一季、承平、壓力很低。 */
const quiet = (seed) => { const S = createGame({ player: "taiwan", party: "hc", seed }); play(S, 1); Object.assign(S, { phase: "peace", tension: 40, ap: 6 }); Object.assign(S.story, { P: 12, W: 40, windows: {} }); return S; };
const OUT = 2031 * 4 + 2, EARLY = 2028 * 4 + 1; // 窗口外的一季；第一個窗口以前的一季

test("宣布獨立以後不必等窗口：壓力和急迫感往上跳，每一季都可能開戰，前半年最高；收回宣布或換了政府就不算", () => {
  const ends = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const S = quiet(seed); assert.equal(warChance(S, OUT), 0); assert.equal(storyView(S).ind, null); assert.ok(!provoked(S));
    const r = performAction(S, "declare_independence"); assert.ok(r.ok, r.message); ends.add(S.extreme.did.declare_independence.end);
    assert.ok(S.story.P >= 37 && S.story.W >= 65, `${S.story.P} ${S.story.W}`); assert.ok(provoked(S) && stanceOf(S).wait <= -30 && stanceOf(S).tone <= -60);
    const now = warChance(S, OUT); assert.ok(now > 0.05 && now < 0.6, `${now}`); assert.ok(warChance(S, EARLY) > 0); assert.ok(storyView(S).ind.chance > 0);
  }
  assert.ok(ends.has("no"));
  const S = quiet(5); S.story.P = 40; const say = (end, turns) => { S.extreme = { did: { declare_independence: { turn: S.turn - turns, end } }, ...(end === "ok" && { independence: { turn: S.turn - turns, party: "hc" } }) }; return warChance(S, OUT); };
  S.turn = 20; const half = say("ok", 1), year = say("ok", 4), late = say("ok", 9);
  assert.ok(half > year && year > 0 && late > 0, "滿兩年還沒有站穩，一樣算");
  S.extreme.independence.over = S.turn; assert.equal(warChance(S, OUT), 0, "換了別的黨執政");
  assert.ok(say("no", 1) > 0); assert.equal(say("no", 5), 0); say("no", 1); S.countries.taiwan.mem.seen.x_ind_alone = { turn: S.turn, choice: 0 }; assert.equal(warChance(S, OUT), 0, "宣布收回來了");
});

test("宣布獨立引起的仗、台灣先動手的仗，盟友都說得出來；提議接受統一以後，對岸看你偏和緩", () => {
  const S = quiet(7); S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } }, independence: { turn: S.turn, party: "hc" } }; stanceOf(S).hot = S.turn;
  startWar(S, "escalation"); assert.ok(S.wartime.provoked); assert.ok(S.log.some((l) => /是宣布獨立引起的/.test(l)));
  const T = quiet(8); T.phase = "crisis"; T.tension = 80; assert.ok(performAction(T, "open_conflict").ok); assert.ok(T.wartime.provoked); assert.ok(T.log.some((l) => /是台灣先動的手/.test(l)));
  let n = 0; for (let seed = 1; seed <= 12 && !n; seed++) { const U = createGame({ player: "taiwan", party: "hc", seed }); play(U, 1); U.goals.party = "ca"; U.politics.presidentParty = "ca"; U.ap = 6; if (!performAction(U, "accept_unification").ok || U.gameOver) continue; n++; assert.match(stanceView(U).toneText, /偏和緩/); }
  assert.ok(n, "要有一局演到");
});

test("主軸那一格：打起來就叫「戰爭」，打仗和停火以後不寫開戰機率；船圍上來不叫灰色地帶", () => {
  const S = quiet(6), v = () => storyView(S);
  S.story.act = 1; assert.match(v().actTitle, /灰色地帶/); S.phase = "blockade"; assert.equal(v().actTitle, "船圍上來了"); assert.match(stanceView(S).ruling, /圍在外面/);
  S.phase = "crisis"; S.extreme = { did: { declare_independence: { turn: S.turn, end: "ok" } }, independence: { turn: S.turn, party: "hc" } };
  assert.equal(stanceView(S).toneText, "你宣布了獨立"); assert.match(stanceView(S).ruling, /不談了/); assert.ok(v().ind);
  startWar(S, "escalation"); assert.match(v().actTitle, /第四幕：戰爭/);
  for (const [phase, re] of [["war", /已經開戰/], ["ceasefire", /停火以後不再看窗口/], ["blockade", /又圍上來/], ["peace", /停火以後不再看窗口/]]) {
    S.phase = phase; assert.match(v().note, re); assert.ok(!v().warWin && !v().nextWindow && !v().ind, phase); assert.equal(stanceView(S), null);
  }
});
