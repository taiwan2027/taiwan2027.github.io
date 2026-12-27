// 劇本增補篇：創黨主席的案子、對岸主位的健康與換人、財政兩場（docs/SCRIPT.md 增補篇）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, eventFor, keepersView, serialize, deserialize, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { drawTrial, verdictIs, VERDICTS } from "../src/engine/trial.js";
import { CASE_SCRIPT } from "../src/data/events/script_case.js";
import { SEAT_SCRIPT } from "../src/data/events/script_seat.js";
import { drawSeat, seatTick, seatWarMult, seatSue, SEAT_WAR } from "../src/engine/seat.js";
import { PURSE_SCRIPT } from "../src/data/events/script_purse.js";
import { TURNOUT_SCRIPT } from "../src/data/events/script_turnout.js";
import { turnoutEstimate, drawTurnout, swing, TURNOUT } from "../src/engine/turnout.js";
import { MARKS } from "../src/data/marks.js";
import { stamp } from "../src/engine/ledger.js";
import { takeDue, misfit } from "../src/engine/events.js";
import { eventPerson } from "../src/ui/portrait.js";
import { REPORTS, pickReport } from "../src/data/events/reports.js";
import { roleLabel } from "../src/engine/roles.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
const play = (S, rnd, turns, seen = []) => {
  for (let t = 0; t < turns; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    endTurn(S);
    for (let i = 0; S.pendingEvent && i < 12; i++) {
      const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available), c = vs[Math.floor(rnd() * vs.length)];
      seen.push({ id: ev.id, t: S.turn, q: S.year * 4 + Math.ceil(S.month / 3), role: roleOf(S), text: eventText(S, ev), n: vs.length, c: c.index });
      assert.ok(resolveEvent(S, c.index).ok, ev.id);
    }
  }
  return seen;
};
const RUNS = ["hc", "ca", "xs"].flatMap((party) => Array.from({ length: 14 }, (_, k) => { const S = createGame({ seed: k * 7919 + 3, player: "taiwan", party }); return { party, S, trial: { ...S.story.trial }, seen: play(S, lcg(k * 31 + 5), 60) }; }));
const REAL = /柯文哲|京華|習近平|民眾黨|國民黨|民進黨/;

const checkScript = (list) => {
  const all = JSON.stringify(list);
  assert.ok(!/—/.test(all) && !REAL.test(all) && !all.includes("用" + "印"));
  for (const e of list) for (const [i, c] of e.choices.entries()) {
    assert.ok(c.out && c.later?.length, `${e.id} 選項 ${i} 缺當下或日後`);
    assert.ok(Object.keys(c.effects).length >= 2, `${e.id} 選項 ${i} 效果太少`);
    for (const m of c.marks ?? []) assert.ok(MARKS[m.replace(/^-/, "")], m);
  }
};
const checkRuns = (re) => { for (const g of RUNS) { const at = new Set(); for (const e of g.seen.filter((x) => re.test(x.id))) { assert.ok(!at.has(e.id), `${e.id} 重複`); at.add(e.id); assert.ok(e.n >= 2, `${e.id} 只有 ${e.n} 個選項`); assert.ok(!/[{}]|undefined|NaN/.test(e.text), e.text.slice(0, 60)); } } };

test("創黨主席的案子：文字與選項完整，不提真人", () => { checkScript(CASE_SCRIPT); checkRuns(/^case_/); });

test("判決開局就抽好：三種各約三分之一，同一個種子不管怎麼選都一樣", () => {
  const n = {}; for (let i = 0; i < 1500; i++) { const r = drawTrial(i * 7919 + 1).result; n[r] = (n[r] ?? 0) + 1; }
  for (const k of VERDICTS) assert.ok(n[k] > 420 && n[k] < 580, JSON.stringify(n));
  for (const g of RUNS) assert.deepEqual(g.S.story.trial, g.trial);
  const S = createGame({ seed: 3, player: "taiwan" });
  assert.ok(!verdictIs(S, "known") && !verdictIs(S, g3(S)), "宣判以前看不出結果");
  function g3(X) { return X.story.trial.result; }
});

test("案子的先後：宣判後才有 case_4、5、6；求情信只給有罪確定時的總統", () => {
  let n4 = 0;
  for (const g of RUNS) for (const e of g.seen) {
    if (["case_4", "case_5", "case_6"].includes(e.id)) assert.ok(e.q >= g.trial.at, e.id);
    if (e.id === "case_5") { assert.equal(e.role, "president"); assert.notEqual(g.trial.result, "clear"); }
    if (e.id === "case_4") { n4++; assert.match(e.text, { clear: /無罪/, less: /較輕/, keep: /維持原判/ }[g.trial.result]); }
    if (/^case_[23]w?$/.test(e.id)) assert.equal(e.id.endsWith("w"), g.party === "xs", e.id);
  }
  assert.ok(n4 > RUNS.length / 2, `宣判只演了 ${n4} 局`);
});

test("交出缺頁的局，收據簿最後是完整的", () => {
  const S = createGame({ seed: 3, player: "taiwan", party: "xs" });
  assert.ok(!eventText(S, EVENT_MAP.xs_arc_5).includes("少十一頁"));
  S.countries.taiwan.mem.seen.case_2w = { turn: 1, choice: 0 }; stamp(S, EVENT_MAP.case_2w, 0, "you");
  assert.ok(eventText(S, EVENT_MAP.xs_arc_5).includes("少十一頁"));
});

test("增補篇之前的舊存檔可以接著玩", () => {
  const S = createGame({ seed: 11, player: "taiwan", party: "xs" }), rnd = lcg(9);
  play(S, rnd, 12);
  const o = JSON.parse(serialize(S)); for (const k of ["trial", "seat", "mood"]) delete o.state.story[k];
  const X = deserialize(JSON.stringify(o)); play(X, rnd, 40);
  assert.ok(X.turn > S.turn && VERDICTS.includes(X.story.trial.result));
});

// ───────── 乙：對岸主位 ─────────
test("主位：文字與選項完整，不提真人、不寫主位的名字", () => { checkScript(SEAT_SCRIPT); checkRuns(/^(opp_)?cn_h/); });

test("主位的命運開局抽好：一半平安、四分之一缺席、四分之一換人", () => {
  const n = {}; for (let i = 0; i < 2000; i++) { const p = drawSeat(i * 7919 + 1).path; n[p] = (n[p] ?? 0) + 1; }
  assert.ok(Math.abs(n.well - 1000) < 90 && Math.abs(n.away - 500) < 80 && Math.abs(n.gone - 500) < 80, JSON.stringify(n));
});

test("主位的先後：平安的局不會換人，缺席與換人不會同一局演兩種結尾", () => {
  for (const g of RUNS) {
    const ids = new Set(g.seen.map((e) => e.id.replace(/^opp_/, "")).filter((x) => x.startsWith("cn_h"))), p = g.S.story.seat.path;
    if (p === "well") assert.ok([...ids].every((x) => x === "cn_h1"), [...ids].join());
    if (p === "away") assert.ok(!["cn_h3b", "cn_h4", "cn_h5"].some((x) => ids.has(x)), [...ids].join());
    if (p === "gone") assert.ok(!["cn_h3a", "cn_h6"].some((x) => ids.has(x)), [...ids].join());
  }
});

test("年紀不決定方向，只放大會議室的傾向：強硬更容易開戰，有台階更容易談，相當則誤判上升", () => {
  const S = createGame({ seed: 5, player: "taiwan" }), t = S.story.seat; Object.assign(t, { path: "away", state: "back", since: S.turn });
  S.story.W = 85; assert.equal(seatWarMult(S), SEAT_WAR.hawk); assert.ok(seatSue(S) < 0);
  S.story.W = 20; assert.equal(seatWarMult(S), SEAT_WAR.dove); assert.ok(seatSue(S) > 0);
  S.story.W = 48; const m = S.story.M; seatTick(S); assert.ok(S.story.M > m);
  t.state = "well"; assert.equal(seatWarMult(S), 1);
});

test("戰時換人提高停火的機會；中國玩家沒有這一條線", () => {
  const S = createGame({ seed: 5, player: "taiwan" }); Object.assign(S.story.seat, { path: "gone", state: "new", who: "trio", since: 0 });
  const before = seatSue(S); S.story.seat.warNew = true; assert.ok(seatSue(S) > before + 0.3);
  assert.equal(seatWarMult(createGame({ seed: 5, player: "china" })), 1);
});

// ───────── 丙：錢從哪裡來 ─────────
test("財政兩場：文字與選項完整；借的錢進同一本債務帳，賣的錢減股利，查稅兩季後入帳", () => {
  checkScript(PURSE_SCRIPT); checkRuns(/^purse_/);
  const run = (i) => { const S = createGame({ seed: 5, player: "taiwan" }), c = S.countries.taiwan; S.role = "president"; S.pendingEvent = "purse_1"; const a = { budget: c.budget, debt: c.debt, soe: c.fisc?.soe ?? 0 }; assert.ok(resolveEvent(S, i).ok); return { S, c, a }; };
  let { c, a } = run(0); assert.equal(c.debt - a.debt, 12); assert.ok(c.budget > a.budget);
  ({ c, a } = run(1)); assert.equal(c.debt, a.debt); assert.ok((c.fisc?.soe ?? 0) < a.soe);
  const { S } = run(2); assert.ok(S.story.later.some((l) => l.ev === "purse_1"));
  for (const g of RUNS) for (const e of g.seen.filter((x) => x.id === "purse_1")) assert.equal(e.role, "president");
});

// ───────── 丁：投票率 ─────────
test("投票率四場：文字與選項完整；大選前一季都估計一次", () => {
  checkScript(TURNOUT_SCRIPT);
  for (const g of RUNS) for (const e of g.seen.filter((x) => /^to_/.test(x.id))) { assert.ok(!/[{}]|undefined|NaN/.test(e.text)); assert.ok(e.n >= 2); if (e.id === "to_eve") { assert.match(e.text, /[5-8]\d%/); assert.equal((e.q - 1) % 16, 15, "只在大選前一季"); } }
  assert.ok(RUNS.filter((g) => g.seen.some((e) => e.id === "to_eve")).length > RUNS.length * 0.8);
});

test("投票率看前四季兩岸情勢：平靜偏低、摩擦偏高、緊張更高、日子亂掉反而掉下來", () => {
  const S = createGame({ seed: 5, player: "taiwan" }), at = (x, chaos = 0, kind) => { S.story.mood = [0, 1, 2, 3].map((i) => ({ x, chaos: i < chaos })); return turnoutEstimate(S, kind).pct; };
  const calm = at(32), rub = at(55), tense = at(80), broken = at(90, 3);
  assert.ok(calm >= 64 && calm <= 70 && rub >= 71 && rub <= 77 && tense >= 78 && tense <= 84 && broken >= 55 && broken <= 66, [calm, rub, tense, broken].join());
  assert.ok(at(55, 0, "local") < rub - 8);
});

test("過低與過高才影響得票，單一黨最多 ±3 個百分點；同一天的總統與立委選舉是同一個數字", () => {
  const S = createGame({ seed: 5, player: "taiwan" }), T = TURNOUT.pres;
  for (let p = 50; p <= 88; p++) { const { shift } = swing(S, p, T); assert.ok(Object.values(shift).every((d) => Math.abs(d) <= 3)); assert.equal(Object.values(shift).some((d) => d !== 0), p < T.low || p > T.high, `${p}%`); }
  S.countries.taiwan.approval = 60; assert.ok(swing(S, 85, T).shift.hc > 0, "怪對岸：強硬的一方加分");
  S.countries.taiwan.approval = 30; assert.ok(swing(S, 85, T).shift[S.politics.presidentParty] <= 0, "怪政府：執政的一方沒有加分");
  assert.equal(drawTurnout(S, "pres"), drawTurnout(S, "pres"));
});

// ───────── 重順劇本：時間與身分 ─────────
const queueOnly = (S, ...ids) => { S.countries.taiwan.mem.queue = ids.map((event) => ({ event, due: S.turn })); return takeDue(S)?.id ?? null; };
const at = (S, year, q) => { S.year = year; S.month = q * 3 - 2; S.turn = (year - 2027) * 4 + q; return S; };

test("重順劇本：開場先演就任場次；選舉過了，選前案件不再出現", () => {
  const S = at(createGame({ seed: 3, player: "taiwan", party: "hc" }), 2027, 2);
  assert.equal(queueOnly(S, "arc_lin_1", "arc_lisa_1", "sv_tutorial"), "sv_tutorial");
  assert.equal(queueOnly(at(S, 2031, 4), "sv_e03"), "sv_e03");
  assert.equal(queueOnly(at(S, 2032, 1), "sv_e03"), null);
  assert.equal(queueOnly(at(S, 2032, 1), "sv_e11"), null);
});

test("重順劇本：打仗時不演承平事件；本黨執政時不演把政府當對手的場次，標籤也不寫在野", () => {
  const S = at(createGame({ seed: 3, player: "taiwan", party: "hc" }), 2033, 1);
  S.phase = "war"; assert.equal(queueOnly(S, "sv_c03"), null);
  S.phase = "peace"; assert.equal(queueOnly(S, "sv_c03"), "sv_c03");
  const T = at(createGame({ seed: 3, player: "taiwan", party: "ca" }), 2033, 1);
  assert.equal(roleOf(T), "caucus"); assert.match(roleLabel(T), /在野/);
  T.politics.presidentParty = "hc"; assert.equal(queueOnly(T, "opp_media_war"), "opp_media_war");
  T.politics.presidentParty = "ca"; assert.equal(queueOnly(T, "opp_media_war"), null); assert.doesNotMatch(roleLabel(T), /在野/);
});

test("圍海、打仗、剛停火的時候，不演對不上的場次；「兩會前一天」只在第一季", () => {
  const S = at(createGame({ seed: 3, player: "taiwan", party: "hc" }), 2033, 1);
  assert.equal(queueOnly(S, "sv_c02"), "sv_c02");
  S.countries.taiwan.mem.queue = [{ event: "sv_c02", due: S.turn }]; at(S, 2033, 2); assert.equal(takeDue(S), null, "四月就不演了");
  const CALM = ["sv_c03", "party_crisis_blame", "sv_m1_04", "sv_m1_06", "sv_m1_07", "sv_m1_l1", "cn_h4", "opp_cn_h4", "km_a1", "km_b1", "km_b2", "opp_km_a1"];
  for (const id of CALM) { S.phase = "peace"; assert.equal(!!misfit(S, id), false, id); for (S.phase of ["blockade", "war"]) assert.equal(misfit(S, id), true, `${id} ${S.phase}`); }
  for (const id of ["km_a2", "km_a3"]) assert.equal(!!misfit(S, id), false, id);
  S.phase = "peace"; S.wartime = { truceAt: S.turn - 3 }; for (const id of ["sv_e01", "sv_e02", "sv_e03", "sv_e04"]) assert.equal(misfit(S, id), true, `${id} 停火還不到一年`);
  S.wartime.truceAt = S.turn - 4; assert.equal(!!misfit(S, "sv_e02"), false);
  S.wartime = null; S.phaseLog = [{ turn: S.turn - 1, from: "blockade", to: "crisis" }]; assert.equal(misfit(S, "sv_e02"), true, "船上一季才走"); S.phaseLog[0].turn--; assert.equal(!!misfit(S, "sv_e02"), false);
});

test("重順劇本：台灣玩家看到的文字沒有沒換掉的佔位字", () => {
  for (const party of ["hc", "ca", "xs"]) { const S = createGame({ seed: 5, player: "taiwan", party });
    for (const ev of Object.values(EVENT_MAP).filter((e) => !e.countries || e.countries.includes("taiwan"))) assert.doesNotMatch(eventText(S, ev), /\{[a-z]\w*\}|undefined|NaN/, ev.id); }
});

test("黨內對手：綠是陳立衡，藍、白是自己黨的人；事件、頭像、六位主角都換掉，選項與數值不變", () => {
  const numbers = (e) => JSON.stringify((e.choices ?? []).map((c) => [c.effects, c.setFlags, c.marks, c.later?.map((l) => [l.after, l.effects])]));
  for (const [party, name] of [["hc", "陳立衡"], ["ca", "葉書庭"], ["xs", "簡若彤"]]) {
    const S = createGame({ seed: 3, player: "taiwan", party });
    for (const id of Object.keys(EVENT_MAP)) {
      const e = eventFor(S, EVENT_MAP[id]);
      if (party === "hc") { if (e.layer) assert.equal(numbers(e), numbers(EVENT_MAP[id]), `${id} 換文字時動到數值`); else assert.equal(e, EVENT_MAP[id]); continue; } // 綠色只換文字層（tw_more.js），不換人
      assert.ok(!JSON.stringify(e).includes("陳立衡"), `${party} ${id} 還有陳立衡`);
      assert.equal(numbers(e), numbers(EVENT_MAP[id]), `${party} ${id} 數值變了`);
      if (/^arc_chen/.test(id)) assert.ok(!/(?<!其)他(?!們)/.test(JSON.stringify([e.title, e.text, e.textVariants, e.recall, e.choices.map((c) => [c.label, c.out, c.later])])), `${party} ${id} 代名詞沒換`);
    }
    S.pendingEvent = "arc_chen_1";
    assert.ok(eventText(S, getPendingEvent(S)).includes(name));
    assert.equal(eventPerson(getPendingEvent(S), S).name, name);
    assert.equal(keepersView(S).find((k) => k.id === "arc_chen").who?.name ?? "陳立衡", name);
  }
});

test("施政報告：至少八種、每種的當下與日後都不同；同一局不會連續兩次一樣；戰時與新政府各有自己的版本", () => {
  assert.ok(REPORTS.length >= 8);
  const texts = REPORTS.flatMap((r) => [r.text, ...r.c.flat()]);
  assert.equal(new Set(texts).size, texts.length);
  assert.equal(pickReport({ phase: "war", year: 2030, sinceGov: 2, tension: 90, budget: 20, approval: 40 }, []), "war");
  assert.equal(pickReport({ phase: "peace", year: 2028, sinceGov: 2, tension: 50, budget: 50, approval: 50 }, []), "newgov");
  const keys = new Set();
  for (const r of RUNS) {
    const got = r.S.story.reports ?? [], shown = r.seen.filter((x) => x.id === "opp_gov_report");
    assert.equal(got.length, shown.length);
    got.forEach((x, i) => { keys.add(x.key); assert.notEqual(x.key, got[i - 1]?.key); assert.ok(shown[i].text.includes(REPORTS.find((y) => y.key === x.key).text.slice(0, 20))); });
  }
  assert.ok(keys.size >= 8, [...keys].join());
});
