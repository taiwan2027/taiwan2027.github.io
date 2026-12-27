// 前後對得上：同一季不重演、月份與選舉對得上、數字和身分對得上、離開或換位子的人不會被叫錯、日後那一句的年數等於實際隔的時間。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { checkAll, takeDue, lately, scheduleEvent, eventFor, misfit } from "../src/engine/events.js";
import { autofillCabinet } from "../src/engine/statecraft.js";
import { mem, quarterOf } from "../src/engine/state.js";
import { castText } from "../src/engine/cast.js";
import { deepPages } from "../src/engine/register.js";
import { ledgerOf } from "../src/engine/ledger.js";
import { serialView } from "../src/engine/serial.js";
import { twEvent } from "../src/data/events/tw_more.js";
import { cnEvent } from "../src/data/events/cn_view.js";
import { rivalEvent } from "../src/data/events/rivals.js";
import { REPORTS } from "../src/data/events/reports.js";
import { SHARED } from "../src/data/shared.js";
import { OPP_MORE } from "../src/data/events/script_opp_more.js";
import { OPP_HOME } from "../src/data/events/script_opp_home.js";
import { OPP_CO } from "../src/data/events/script_opp_co.js";
import { OPP_WAR } from "../src/data/events/script_opp_war.js";
import { OPP_SCRIPT } from "../src/data/events/script_opp.js";
import { sideTick, sideBonus } from "../src/engine/sidelines.js";
import { chainText } from "../src/engine/chains.js";
import { addLater, recallTick, relineNow } from "../src/engine/oppstory.js";
import { LATER_HOT, NOW_HOT } from "../src/data/events/later_hot.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
const HOT = ["blockade", "war"];
function run(player, party, seed) {
  const S = createGame({ seed, player, ...(party && { party }) }), rnd = lcg(seed * 13 + 7), g = { player, party, seed, S, ev: [], q: [], side: [], logs: new Set() };
  for (let t = 0; t < 60; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    const from = country(S).budget, was = S.turn;
    if (!endTurn(S).ok) break;
    g.q.push({ turn: S.turn, year: S.year, month: S.month, phase: S.phase, truce: S.wartime?.truceAt ?? null });
    for (const x of serialView(S)) g.side.push({ turn: S.turn, year: S.year, month: S.month, text: x.text });
    for (let i = 0; S.pendingEvent && !S.gameOver && i < 12; i++) {
      const e = getPendingEvent(S), v = choiceViews(S, e).filter((x) => x.available), c = v[Math.floor(rnd() * v.length)];
      g.ev.push({ id: e.id, turn: S.turn, year: S.year, month: S.month, el: S.electionIn, role: roleOf(S), terms: S.politics?.president?.termsServed, title: e.title, text: eventText(S, e), counties: S.politics?.local?.held?.[party] });
      const r = resolveEvent(S, c.index); assert.ok(r.ok, `${e.id} ${r.reason}`); g.ev.at(-1).out = r.outcomeText ?? "";
    }
    if (S.turn > was && player === "taiwan") g.q.at(-1).gap = S.fiscLog.filter((x) => x.t === S.turn).reduce((a, x) => a + x.d, 0) - (country(S).budget - from); // 明細和實際差多少
    for (const l of S.log) g.logs.add(l);
  }
  return g;
}
const TW = ["hc", "ca", "xs"].flatMap((p) => Array.from({ length: 6 }, (_, i) => run("taiwan", p, 4100 + i * 37)));
const CN = Array.from({ length: 12 }, (_, i) => run("china", null, 4100 + i * 37));
const where = (g, e) => `${g.party ?? "中國"} 第 ${g.seed} 局 ${e.year} 年 ${e.month} 月 ${e.id}`;

test("同一季不會把同一件事演兩次（北礁那一次的準備除外）", () => {
  for (const g of [...TW, ...CN]) {
    const by = {};
    for (const e of g.ev) (by[e.turn] ??= []).push(e.id);
    for (const e of g.ev) if (!/^(sv_m3_01|opp_m3_reef)$/.test(e.id)) assert.equal(by[e.turn].filter((x) => x === e.id).length, 1, where(g, e));
  }
});

test("年內剛演過、或已經排著的事，不會再排一次", () => {
  const S = createGame({ seed: 9, player: "taiwan", party: "ca" }); S.turn = 20;
  assert.equal(lately(S, "sv_d_bill"), false);
  mem(S).seen.sv_d_bill = { turn: 18, choice: 0 }; assert.equal(lately(S, "sv_d_bill"), true);
  mem(S).seen.sv_d_bill = { turn: 12, choice: 0 }; assert.equal(lately(S, "sv_d_bill"), false);
  scheduleEvent(S, "sv_d_bill", 0); assert.equal(lately(S, "sv_d_bill"), true);
});

test("六月的海峽論壇，邀請函不會拖到下半年才寄到", () => {
  const at = (month) => { const S = createGame({ seed: 12, player: "taiwan", party: "hc" }); S.month = month; S.turn = 6; mem(S).queue = [{ event: "sv_m1_06", due: 5, from: null }]; return takeDue(S)?.id ?? null; };
  assert.equal(at(4), "sv_m1_06"); assert.equal(at(7), null); assert.equal(at(10), null);
  for (const g of TW) for (const e of g.ev) if (e.id === "sv_m1_06") assert.ok(e.month <= 6, where(g, e));
});

test("天氣和節日跟著季節走：第一季沒有颱風和潰堤，冬天沒有四萬箱芒果，春天夏天不發年終、不過年", () => {
  const RULES = [[/颱風過後，芒果掉了|堤防要撐不住了|颱風與高戰備同一天/, [4, 7, 10]], [/帶著一箱芒果(?!乾)|四萬箱芒果。虧的是/, [4, 7]], [/少發三成/, [10, 1]], [/回家過年|風太大，等春天/, [10, 1]], [/石磊小學畢業/, [7]], [/春天到了/, [4]]];
  let hit = 0;
  for (const g of [...TW, ...CN]) for (const e of [...g.ev, ...g.side]) for (const [re, ok] of RULES) if (re.test(e.text)) { hit++; assert.ok(ok.includes(e.month), `${g.party ?? "中國"} 第 ${g.seed} 局 ${e.year} 年 ${e.month} 月：${e.text.slice(0, 50)}`); }
  assert.ok(hit >= 30, `${hit}`);
  const S = createGame({ seed: 14, player: "taiwan", party: "hc" }); Object.assign(S, { month: 1, turn: 9 }); mem(S).queue = [{ event: "mil_disaster_conflict", due: 9, from: null }]; assert.ok(!takeDue(S));
});

test("姚桂芬調走以後，不會再以縣長的身分來簽字、來還鑰匙", () => {
  const S = createGame({ seed: 14, player: "china" }), gone = (c) => { S.turn = 30; mem(S).seen.cp_yuan5 = { turn: 26, choice: c }; return S; };
  assert.equal(checkAll(gone(1), EVENT_MAP.cp_yuan4.cn.if), false);
  for (const id of ["cp_yuan3", "cp_yuan4"]) for (const c of EVENT_MAP[id].choices) for (const [pick, out] of [[0, false], [1, true], [2, true]]) {
    const said = c.later.filter((l) => !l.if || checkAll(gone(pick), l.if)); assert.equal(said.length, 1, `${id} ${c.label}`);
    if (out) assert.ok(!/她說|把鑰匙交上來|姚桂芬借的/.test(said[0].text), said[0].text);
  }
});

test("初選只在大選前一年的春天；任期滿了的總統，不會有人來挑戰他連任", () => {
  const at = (month, el, terms, late = 0) => {
    const S = createGame({ seed: 31, player: "taiwan", party: "hc" }); Object.assign(S, { year: 2031, month, turn: 17, electionIn: el }); S.politics.president.termsServed = terms;
    mem(S).queue = [{ event: "side_elec_primary", due: 17 - late, from: null }]; const e = takeDue(S); if (e?.id !== "side_elec_primary") return null; S.pendingEvent = e.id; return eventText(S, getPendingEvent(S));
  };
  assert.match(at(4, 3, 1), /挑戰你連任/); assert.ok(!/挑戰你連任/.test(at(4, 3, 2)) && at(4, 3, 2).includes("你做滿兩任"));
  assert.equal(at(7, 2, 1, 1), null, "春天沒有輪到，夏天就不演了");
  for (const g of TW) for (const e of g.ev) if (e.id === "side_elec_primary") assert.ok(quarterOf(e.month) === 2 && e.el === 3, where(g, e));
});

test("選舉那條線每一屆重來：演過的不再演第二次，交給政府處理過的，輪到你執政時還會來", () => {
  const at = (month, el, terms, seen) => {
    const S = createGame({ seed: 31, player: "taiwan", party: "hc" }), L = { id: "election", i: 5, next: 9, last: "side_elec_payoff", at: 9 };
    Object.assign(S, { year: 2031, month, turn: 17 + (month - 4) / 3 + 1, electionIn: el }); S.politics.president.termsServed = terms; S.story.sides = [L]; mem(S).queue = [];
    Object.assign(mem(S).seen, { side_elec_climax: { turn: 4, choice: 0 }, side_elec_payoff: { turn: 9, choice: 0 }, ...seen }); sideTick(S);
    return { L, S, queue: mem(S).queue.map((q) => q.event) };
  };
  const spring = at(4, 3, 2, {}); assert.deepEqual(spring.queue, ["side_elec_primary"]); assert.equal(sideBonus(spring.S, "vote"), 1); // 走過一輪的加成不會因為重來而歸零
  spring.S.turn++; spring.S.month = 7; spring.S.electionIn = 2; Object.assign(mem(spring.S).seen, { side_elec_primary: { turn: 18, choice: 0 } }); mem(spring.S).queue = []; sideTick(spring.S);
  assert.deepEqual(mem(spring.S).queue.map((q) => q.event), ["side_elec_draft"]);
  assert.deepEqual(at(7, 2, 2, {}).queue, [], "錯過春天，就等下一屆");
  assert.deepEqual(at(4, 3, 1, { side_elec_primary: { turn: 2, choice: 0 } }).queue, [], "初選演過，現任還能連任，支票也開過：這一屆沒有新的事");
  assert.deepEqual(at(4, 3, 1, { side_elec_primary: { turn: 2, choice: 1, brief: true } }).queue, ["side_elec_primary"]);
});

test("一局裡，兩件不同的事不會用同一個標題", () => {
  const by = {}; for (const e of Object.values(EVENT_MAP)) (by[e.title] ??= []).push(e.id);
  const other = /^(opp_|cx_|cp_|cw_|cb_|cr_)/; // 同一件事的在野版、對岸那一版
  const SAME = ["shipping_insurance_spike sup_shipping_risk", "sc_war_weary war_mobilization_fatigue", "case_2 case_2w", "case_3 case_3w", "to_after_high to_after_low", "arc_lisa_4 arc_lisa_5"]; // 同一件事的兩種寫法，一局只演一種
  const bad = Object.entries(by).map(([t, ids]) => [t, ids.filter((id) => !other.test(id)).sort()]).filter(([, ids]) => ids.length > 1 && !SAME.includes(ids.join(" ")));
  assert.deepEqual(bad, []);
  const S = createGame({ seed: 3, player: "taiwan", party: "hc" }); mem(S).seen.arc_lisa_4 = { turn: 20, choice: 0 };
  assert.equal(checkAll(S, EVENT_MAP.arc_lisa_5.scene.if), false, "韓森的回憶錄只出一次");
});

test("走進來的人說「上次」，說的是之前的事，不是這一季剛決定的那一件", () => {
  const S = createGame({ seed: 5, player: "taiwan", party: "hc" }), evs = Object.values(EVENT_MAP).filter((e) => e.chain === 1), [a, b] = evs; S.turn = 12; S.story.later = [{ chain: 1, ev: a.id, choice: 0, at: 12, due: 17, text: "帳對上了。", effects: {} }];
  assert.equal(chainText(S, b)[1], ""); S.story.later[0].at = 11; assert.match(chainText(S, b)[1], /上次〈/);
});

test("沒有縣市的黨，不會讀到「你們執政的縣市」", () => {
  const S = createGame({ seed: 5, player: "taiwan", party: "xs" }), OURS = /你們執政的|我們執政的|執政的縣市|執政縣市/;
  const lines = [...OPP_SCRIPT, ...OPP_MORE, ...OPP_HOME, ...OPP_CO, ...OPP_WAR].filter((e) => (!e.scene?.party || e.scene.party === "xs" || e.scene.party?.includes?.("xs")) && OURS.test(JSON.stringify([e.text, e.textVariants])));
  assert.ok(lines.length >= 3, `${lines.length}`);
  S.politics.local = { ...S.politics.local, held: { hc: 10, ca: 11, xs: 0, other: 1 } };
  for (const e of lines) assert.ok(!checkAll(S, e.scene?.if ?? []) || !OURS.test(eventText(S, e)), `${e.id}：${eventText(S, e).slice(0, 60)}`);
  for (const g of TW.filter((x) => x.party === "xs")) for (const e of g.ev) if (e.counties === 0 && EVENT_MAP[e.id].scene) assert.ok(!/你們執政的/.test(e.text), where(g, e));
});

test("日後那一句說「幾年後」，和實際隔的時間差不多；當下的結果不會跳到明年", () => {
  const N = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8 };
  for (const base of Object.values(EVENT_MAP)) for (const e of new Set([base, twEvent(base), cnEvent(base)])) for (const [i, c] of (e?.choices ?? []).entries()) {
    const now = [c.out, ...(c.outs ?? []), c.hot, ...(c.cases ?? []).map((x) => x.out), ...(c.random ?? []).map((x) => x.text)].flat(3).filter((o) => typeof o === "string");
    for (const o of now) assert.ok(!/(^|[。\n])(隔年|第[一二三四五]年(?!要)|([一二兩三]年|半年)(以)?後|過了半年|那一?年|年底(一問|有人))|(查|談|拖|協商|清|畫|審|修|搬)了(半年|[四五六七八九]個月|[一兩二三]年)/.test(o), `${e.id} 選項 ${i} 當下：${o}`);
    for (const l of c.later ?? []) {
      const m = (l.text ?? "").match(/^([一二兩三四五六七八])年(?:後|以後|過去)(?!才)/); if (!m || l.in == null) continue;
      assert.ok(Math.abs(l.in - N[m[1]] * 4) <= Math.max(2, N[m[1]]), `${e.id} 選項 ${i}：「${l.text}」隔了 ${l.in} 季`);
    }
  }
});

test("日後那一句是隔了一兩年才翻回來的：一開頭就要叫得出是誰，不能只寫「他」「她」；登記簿直接印的句子用「」", () => {
  const texts = (e) => (e?.choices ?? []).flatMap((c) => [c.lts, (c.later ?? []).map((l) => l.text), (c.cases ?? []).map((x) => x.echo)]).flat(4).filter((t) => typeof t === "string");
  for (const base of Object.values(EVENT_MAP)) for (const e of [...["hc", "ca", "xs"].map((p) => rivalEvent(twEvent(base), p)), cnEvent(base)]) for (const t of texts(e)) {
    assert.ok(!/^[「『]?[他她](?!們)/.test(t), `${base.id}：${t}`);
    assert.ok(!/『/.test(t) || /「[^」]*『/.test(t), `${base.id} 引號：${t}`);
  }
});

test("施政報告說「這一年海上很安靜」，那一年海上就真的沒有事", () => {
  const S = createGame({ seed: 23, player: "taiwan", party: "ca" }), pick = (seen) => { S.turn = 20; S.year = 2031; S.month = 10; S.tension = 30; S.history = [30, 30, 30, 30].map((tension) => ({ tension })); S.story.reports = REPORTS.filter((r) => r.key !== "calm").map((r) => ({ turn: 1, key: r.key })); mem(S).seen = seen; S.pendingEvent = "opp_gov_report"; return getPendingEvent(S).text; };
  assert.match(pick({}), /這一年海上很安靜/);
  assert.doesNotMatch(pick({ sv_m2_01: { turn: 18, choice: 0 } }), /這一年海上很安靜/);
});

test("嚴可欣坐上主位：不會再來申請退休，桌子對面也換了人談", () => {
  const S = createGame({ seed: 21, player: "taiwan", party: "hc" }); S.year = 2038; S.tension = 30;
  assert.equal(checkAll(S, EVENT_MAP.bj_yan.scene.if), true);
  S.story.seat = { ...S.story.seat, state: "new", who: "yan" };
  assert.equal(checkAll(S, EVENT_MAP.bj_yan.scene.if), false);
  assert.match(castText(S, "對岸管對台的嚴可欣坐在對面。她把杯子移開。", "tk_table"), /接替嚴可欣的人坐在對面。他把杯子/);
  assert.match(castText(S, "對岸管對台的嚴可欣打來。", "sv_us_mid"), /對岸主位上的嚴可欣/);
});

test("結局翻開的三頁，是三件不同的事", () => {
  let full = 0;
  for (const g of TW) {
    const p = deepPages(g.S, 3), all = new Set(ledgerOf(g.S).filter((x) => x.by === "you" && x.marks.length).map((x) => x.ev));
    if (p.length === 3 && all.size >= 12) { full++; assert.equal(new Set(p.map((x) => x.ev)).size, 3, `${g.party} ${g.seed}：${p.map((x) => x.ev).join("、")}`); }
  }
  assert.ok(full >= 10, `${full}`);
});

test("日誌只留看得懂的：沒有人提過的事，不留一個沒頭沒尾的標題；開戰那一季收起來的事併成一行", () => {
  for (const g of [...TW, ...CN]) {
    const L = [...g.logs].map((l) => (typeof l === "string" ? l : l.text ?? ""));
    assert.ok(!L.some((l) => /時機已過|沒有另外開會決定|這件事先放下/.test(l)), `${g.party} ${g.seed}`);
    const put = (l) => /打起來了，桌上的事先收起來|仗還在打，先放著的事/.test(l), aside = L.filter(put), turns = aside.map((l) => l.match(/^第 (\d+) 回合/)?.[1]);
    assert.ok(new Set(turns).size >= aside.length / 5, `${g.party} ${g.seed} 收起來的事洗掉了日誌`); // 同一行會跟著加長，最後只留一行
    const now = g.S.log.filter(put).map((l) => l.match(/^第 (\d+) 回合/)?.[1]); assert.equal(new Set(now).size, now.length);
  }
});

test("財政明細每一季都記完整，連遊戲在中途結束的那一季也一樣", () => {
  let last = 0;
  for (const g of TW) for (const q of g.q) if (q.gap != null) { assert.equal(q.gap, 0, `${g.party} 第 ${g.seed} 局 ${q.year} 年 ${q.month} 月差 ${q.gap}`); if (g.S.gameOver && q === g.q.at(-1)) last++; }
  assert.ok(last >= 6, `${last}`); // 有夠多局是中途結束的，才算查到了
});

test("中國開局：每一季都看得到老百姓那一邊；同一季最多一場老百姓、兩場會議室（2027 年三場）", () => {
  let calm = 0, folk = 0;
  for (const g of CN) for (const q of g.q) {
    const own = g.ev.filter((e) => e.turn === q.turn && EVENT_MAP[e.id].cn && !EVENT_MAP[e.id].cn.extra && !EVENT_MAP[e.id].cn.fixed && !EVENT_MAP[e.id].cn.queued), people = own.filter((e) => EVENT_MAP[e.id].cn.people);
    assert.ok(people.length <= 1, `第 ${g.seed} 局 ${q.year} 年 ${q.month} 月：${people.map((e) => e.id)}`);
    assert.ok(own.length - people.length <= (q.year === 2027 ? 3 : 2), `第 ${g.seed} 局 ${q.year} 年 ${q.month} 月：${own.map((e) => e.id)}`);
    if (HOT.includes(q.phase) || q.truce != null || q.year < 2028 || q.year > 2039) continue;
    calm++; folk += people.length;
  }
  assert.ok(calm >= 60 && folk / calm >= 0.7, `${folk}/${calm}`);
});

test("兩岸各寫一場的事，兩邊都演得到", () => {
  const cn = new Set(CN.flatMap((g) => g.ev.map((e) => e.id))), tw = new Set(TW.flatMap((g) => g.ev.map((e) => e.id)));
  const peace = SHARED.filter((x) => x.cn.some((id) => EVENT_MAP[id]?.cn && !EVENT_MAP[id].cn.war && !EVENT_MAP[id].cn.block && !EVENT_MAP[id].cn.postwar));
  const miss = (side, set) => peace.filter((x) => !x[side].some((id) => set.has(id))).map((x) => x.name);
  assert.ok(miss("cn", cn).length <= peace.length * 0.2, `中國開局沒有演到：${miss("cn", cn).join("、")}`);
  assert.ok(miss("tw", tw).length <= peace.length * 0.2, `台灣開局沒有演到：${miss("tw", tw).join("、")}`);
});

const deep = (t) => { let d = 0; for (const ch of t) { if (ch === "「" && ++d > 1) return true; if (ch === "」") d = Math.max(0, d - 1); } return false; };
const strings = (x, f) => { if (typeof x === "string") f(x); else if (x && typeof x === "object") for (const y of Object.values(x)) strings(y, f); };
test("引號裡再引用別人的話，用『』；兩段結果接在一起，句號後面不空格", () => {
  for (const e of Object.values(EVENT_MAP)) for (const view of e.cn ? [e] : [e, twEvent(e), cnEvent(e)]) strings(view, (t) => assert.ok(!deep(t), `${e.id}：${t}`));
  for (const g of [...TW, ...CN]) for (const e of g.ev) { for (const t of [e.text, e.title, e.out]) assert.ok(!deep(t ?? ""), `${where(g, e)}：${t}`); assert.doesNotMatch(e.out, /[。！？」』）] /, where(g, e)); }
});

test("打過仗以後，這些場次換一種說法，不會像沒有打過", () => {
  const say = (player, id, fought) => { const S = createGame({ seed: 3, player }); S.turn = 20; if (fought) Object.assign(mem(S).flags, { fought: 8, truce: 12 }); return eventText(S, eventFor(S, EVENT_MAP[id])); };
  for (const [player, ids] of [["taiwan", ["side_mil_hankuang", "tw_ref_init_defense", "conscription_debate", "tw_emergency_option", "purse_2", "bj_aunt", "bj_deck", "bj_machine"]], ["china", ["cx_press", "cx_poll", "cx_machine", "cp_aunt", "cp_feng6", "main_c2_open", "all_jp_debate"]]])
    for (const id of ids) { const now = say(player, id, true); assert.notEqual(now, say(player, id, false), id); assert.match(now, /停火以後|打仗|打過|再打|那時候|上一次|下一次|真的關過/, id); }
});

test("圍海、打仗時做的決定，日後那一句接著當時的結果；平常做的決定翻回來時正在打仗，不會說得像沒事一樣", () => {
  for (const [id, e] of Object.entries(EVENT_MAP)) if (!e.cn && (!e.countries || e.countries.includes("taiwan"))) twEvent(e).choices.forEach((c, i) => { if (c.hot && c.later?.length) assert.ok(LATER_HOT[id]?.[i], `${id} 選項 ${i} 有戰時的結果，later_hot.js 還沒有寫日後那一句（平常那句接得上就寫 KEEP）`); });
  for (const box of [LATER_HOT, NOW_HOT]) for (const [id, m] of Object.entries(box)) for (const [i, x] of Object.entries(m)) {
    const c = EVENT_MAP[id]?.choices[i], t = typeof x === "object" && !Array.isArray(x) ? Object.keys(x) : [];
    assert.ok(c && (c.later?.length || c.cases?.some((k) => k.later?.length)), `${id} 選項 ${i} 沒有日後那一句`);
    for (const k of t) assert.ok(JSON.stringify(c).includes(k), `${id} 選項 ${i} 找不到：${k}`);
    strings(x, (s) => { assert.ok(s.length <= 60 && !/^[「『]?[他她](?!們)|[—–\s]/.test(s) && !deep(s) && /[。！？」]$/.test(s), `${id}：${s}`); });
  }
  const S = createGame({ seed: 3, player: "taiwan", party: "hc" }), last = () => S.story.recalled.at(-1).text; S.story.later = []; S.turn = 20;
  const come = (phase, l, ev, i) => { S.phase = phase; addLater(S, { in: 0, text: "平常那一句。", ...l }, ev, i); recallTick(S); return last(); };
  assert.equal(come("peace", {}, "bj_market", 2), "平常那一句。"); assert.equal(come("blockade", {}, "bj_market", 2), NOW_HOT.bj_market[2]); assert.equal(come("war", { hot: true }, "bj_market", 2), "平常那一句。"); assert.equal(come("war", {}, "bj_market", 0), "平常那一句。");
  assert.equal(come("peace", {}, "bj_market", 2), "平常那一句。"); S.log.unshift("第 20 回合｜對岸宣布封鎖。"); S.phase = "blockade"; relineNow(S); // 這一季才圍上來：剛翻回來的那句跟著換，排到那則消息後面
  assert.equal(last(), NOW_HOT.bj_market[2]); assert.ok(S.log[0].endsWith(NOW_HOT.bj_market[2])); assert.ok(!S.log[1].includes("平常那一句"));
  for (const [phase, want] of [["war", LATER_HOT.party_defense_budget[0]], ["peace", twEvent(EVENT_MAP.party_defense_budget).choices[0].later[0].text]]) { S.phase = phase; S.pendingEvent = "party_defense_budget"; assert.ok(resolveEvent(S, 0).ok); assert.equal(S.story.later.at(-1).text, want); mem(S).times = {}; mem(S).took = {}; }
});

test("首長的位子還空著，就由幕僚長進來說；演習的檢討報告由國防首長自己帶來", () => {
  const S = createGame({ seed: 3, player: "taiwan", party: "hc" }), lead = (id) => eventText(S, eventFor(S, EVENT_MAP[id])).split("\n")[0]; autofillCabinet(S);
  assert.match(lead("side_mil_hankuang_review"), /^國防首長/); assert.match(lead("tw_post_election_cabinet"), /^幕僚長/);
  const by = Object.values(EVENT_MAP).filter((e) => e.chain && /^財經首長/.test(lead(e.id))); assert.ok(by.length >= 3, `${by.length}`);
  Object.assign(country(S).cabinet, { defense: null, finance: null });
  for (const id of ["side_mil_hankuang_review", ...by.map((e) => e.id)]) assert.match(lead(id), /^幕僚長/, id);
});

test("公民團體要送的那一題還在跑，或兩年內剛投過，就不會再來送一次", () => {
  const S = createGame({ seed: 3, player: "taiwan", party: "hc" }), id = "tw_ref_init_defense", t = EVENT_MAP[id].choices.flatMap((c) => c.acts ?? []).find((a) => a.type === "citizenInitiative").template;
  assert.equal(!!misfit(S, id), false);
  S.politics.referendum.proposals.push({ template: t, stage: "signature" }); assert.equal(misfit(S, id), true, "還在連署");
  S.politics.referendum.proposals = []; S.politics.referendum.locks.push({ template: t, untilAbs: 1e6 }); assert.equal(misfit(S, id), true, "兩年內投過");
});

test("對岸的用詞：解放軍說軍士，不說士官", () => {
  const dir = new URL("../src/data/events/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => /^(script_cn_|cn_view)/.test(x))) assert.ok(!/士官/.test(readFileSync(new URL(f, dir), "utf8")), f);
});
