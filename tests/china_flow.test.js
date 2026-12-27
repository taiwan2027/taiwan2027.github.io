// 中國開局一整局走下來：圍海、開戰、停火、選舉與年度會議照先後發生；打仗、民心低都有後果；離開的人不再說話。
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, getPendingEvent, choiceViews, resolveEvent, performAction, country, serialize, deserialize } from "../src/engine/index.js";
import { EVENT_MAP, eventText } from "../src/engine/events.js";
import { mem, quarterOf } from "../src/engine/state.js";
import { cnEvent, cnMisfit, CN_MISFIT, CN_SKIP } from "../src/data/events/cn_view.js";
import { taiwanRoof, homeTick, ROOF, HARD, LOW, TW_VOTES, CN_START } from "../src/engine/cnstory.js";
import { startRebuild } from "../src/engine/postwar.js";
import { swaps, repron } from "../src/engine/cast.js";
import { checkStreakEndings } from "../src/engine/endings.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
const HOT = ["blockade", "war"], PUSH = ["cn_ex_joint", "cn_buy_seaair", "cn_drills", "cn_statement", "cn_squeeze", "campaign"], STOP = ["war_ceasefire_offer", "war_deescalate"];
/** hard：一路加壓的玩家；打起來兩年後開始想停。 */
function run(seed, hard) {
  const S = createGame({ seed, player: "china" }), rnd = lcg(seed * 17 + 3), ev = [], q = [];
  for (let t = 0; t < 56 && !S.gameOver; t++) {
    if (hard) for (const id of HOT.includes(S.phase) ? (S.wartime.warTurns ?? 0) > 6 ? STOP : ["cn_mobilize"] : S.wartime?.truceAt != null ? [] : PUSH) performAction(S, id);
    if (S.gameOver || !endTurn(S).ok) break;
    q.push({ turn: S.turn, year: S.year, q: quarterOf(S.month), phase: S.phase });
    for (let i = 0; S.pendingEvent && !S.gameOver && i < 12; i++) {
      const e = getPendingEvent(S), v = choiceViews(S, e).filter((x) => x.available), c = v[Math.floor(rnd() * v.length)];
      ev.push({ id: e.id, turn: S.turn, year: S.year, q: quarterOf(S.month), phase: S.phase, text: eventText(S, e), title: e.title, gone: swaps(S).map((x) => x.name), truce: S.wartime?.truceAt ?? null, start: S.wartime?.warStart ?? null });
      const r = resolveEvent(S, c.index); assert.ok(r.ok, `${e.id} ${r.reason}`); ev.at(-1).out = r.outcomeText ?? "";
    }
  }
  return { S, seed, ev, q };
}
const RUNS = [...Array.from({ length: 14 }, (_, i) => run(300 + i * 7, true)), ...Array.from({ length: 8 }, (_, i) => run(900 + i * 7, false))];
const nowIn = (g, turn) => g.ev.filter((e) => e.turn === turn);

test("圍上去、打起來的那一季，第一件事就是它；停火以後，第一件事是停火的第一個早上", () => {
  let n = { blockade: 0, war: 0, truce: 0 };
  for (const g of RUNS) {
    g.q.forEach((x, i) => {
      const was = g.q[i - 1]?.phase ?? "peace"; if (x.phase === was || !HOT.includes(x.phase)) return;
      const first = nowIn(g, x.turn)[0]; if (!first) return;
      if (x.phase === "war" && was !== "war") {
        n.war++; assert.equal(first.id, "war_outbreak", `第 ${g.seed} 局 ${x.year}Q${x.q}`);
        const six = g.ev.find((e) => e.id === "cw_first"); assert.ok(six && six.turn <= x.turn, `第 ${g.seed} 局：開戰第六天的戰報，不是開戰那一季送來的`);
      }
      if (x.phase === "blockade" && was !== "war") { n.blockade++; assert.equal(first.id, "war_blockade_begins", `第 ${g.seed} 局 ${x.year}Q${x.q}`); }
    });
    const back = g.ev.find((e) => e.id === "cr_first"); if (!back) continue;
    n.truce++; assert.equal(nowIn(g, back.turn)[0].id, "cr_first", `第 ${g.seed} 局`); assert.equal(back.turn - back.truce, 1, `第 ${g.seed} 局`);
  }
  assert.ok(n.war >= 5 && n.truce >= 3, JSON.stringify(n));
});

test("台灣的大選不會因為圍海或打仗就不見：那一季一定有一場", () => {
  let hot = 0;
  for (const g of RUNS) for (const y of TW_VOTES) {
    const x = g.q.find((k) => k.year === y && k.q === 1); if (!x || !g.q.some((k) => k.turn > x.turn)) continue;
    assert.ok(nowIn(g, x.turn).some((e) => /^cx_vote|^cw_vote|^cr_vote/.test(e.id)) || g.ev.some((e) => /vote/.test(e.id) && Math.abs(e.turn - x.turn) <= 1), `第 ${g.seed} 局 ${y} 年一月沒有開票`);
    if (HOT.includes(x.phase)) hot++;
  }
  assert.ok(hot >= 2, `${hot}`);
});

test("年度會議一季最多問一件；圍海、打仗、停火以後都有自己的寫法", () => {
  for (const g of RUNS) { const n = {}; for (const e of g.ev) if (EVENT_MAP[e.id].category === "calendar") { n[e.turn] = (n[e.turn] ?? 0) + 1; assert.ok(n[e.turn] <= 1, `第 ${g.seed} 局 ${e.year}Q${e.q} 開了兩場年會`); } }
  const asked = Object.values(EVENT_MAP).filter((e) => e.schedule && !e.cn && !CN_SKIP.has(e.id) && (!e.countries || e.countries.includes("china"))).map(cnEvent).filter((e) => e.ask?.length);
  assert.ok(asked.length >= 5, `${asked.length}`);
  for (const e of asked) { const has = (f) => e.textVariants.some((v) => v.if.some(f)); assert.ok(has((c) => c.phase?.includes("blockade")) || e.hotBriefs?.length, `${e.id} 沒有圍海的寫法`); assert.ok(has((c) => c.since === "truce") || e.hotBriefs?.length, `${e.id} 沒有停火以後的寫法`); }
});

test("局勢對不上的舊事件不出場；停火後的場次只在該演的那幾季；舊的戰報不會留到停火以後", () => {
  for (const [k, set] of Object.entries(CN_MISFIT)) for (const id of set) assert.ok(EVENT_MAP[id], `${k} 指到不存在的 ${id}`);
  assert.ok(cnMisfit("allied_consultation", "war") && cnMisfit("allied_consultation", "blockade") && !cnMisfit("allied_consultation", "peace"), "打仗時不說中美難得這麼穩"); assert.ok(cnMisfit("cn_blockade_drill", "peace", null, 20) && !cnMisfit("cn_blockade_drill", "peace"), "真的圍過，就不用再練怎麼圍");
  for (const g of RUNS) for (const e of g.ev) {
    const c = EVENT_MAP[e.id].cn;
    const at = Math.max(e.start ?? -1, e.truce ?? -1);
    if (!c && !EVENT_MAP[e.id].warPool) assert.ok(!cnMisfit(e.id, e.phase, at < 0 ? null : e.turn - at), `${e.id} 在 ${e.phase}`);
    if (c?.block) assert.equal(e.phase, "blockade", e.id);
    if (c?.war) assert.equal(e.phase, "war", e.id);
    if (c?.postwar) { const d = e.turn - e.truce; assert.ok(d >= c.postwar && d <= (c.until ?? c.postwar + 8) + 2, `${e.id} 在停火後第 ${d} 季`); }
    assert.doesNotMatch(e.text + e.out + e.title, /undefined|NaN|\{[a-z]/i, e.id);
  }
  const S = createGame({ seed: 4, player: "china" }); S.phase = "war"; S.wartime = { report: "前線又退了兩公里", lossStreak: 3, warTurns: 5, warStart: 1, pre: {} }; S.phase = "ceasefire"; startRebuild(S);
  assert.equal(S.wartime.report, null); assert.equal(S.wartime.lossStreak, 0);
});

test("同一局裡幾乎沒有一模一樣的一段字", () => {
  let n = 0, same = 0; for (const g of RUNS) { const seen = new Set(); for (const e of g.ev) { n++; if (seen.has(e.id + e.text)) same++; seen.add(e.id + e.text); } }
  assert.ok(n > 2500, `${n}`); assert.ok(same / n < 0.005, `${same}／${n}`);
});

test("離開會議室的人不再說話，換手以後的代名詞也跟著換", () => {
  let n = 0;
  for (const g of RUNS) for (const e of g.ev) for (const name of e.gone) { n++; assert.ok(!new RegExp(`${name}(說|：|問|把|翻|站|坐|拿)`).test(e.text), `${e.id} ${e.year}：${name} 已經離開，${e.text.slice(0, 60)}`); }
  assert.ok(n > 500, `${n}`);
  const x = { as: "岳志遠", was: "她", he: "他" }, say = (t) => repron(t, x).text;
  assert.equal(say("岳志遠把文件闔上。她沒有說話。"), "岳志遠把文件闔上。他沒有說話。");
  assert.equal(say("岳志遠問，曾月娥今天怎麼沒有來。她的車壞了。"), "岳志遠問，曾月娥今天怎麼沒有來。她的車壞了。", "後面那個「她」是別人");
  assert.equal(say("岳志遠看著他們走出去，她把窗戶關上。"), "岳志遠看著他們走出去，他把窗戶關上。");
});

test("被會議室裡的人換下來：仗還在打、船還圍著的時候，結局寫得出外面正在發生的事", () => {
  for (const [phase, id, sea] of [["peace", "cn_leadership_change", /保持不變/], ["blockade", "cn_leadership_change", /往回走/], ["war", "cn_war_leadership_change", /原地不動/]]) for (const why of ["cn_oust_ill", "cn_oust_elders", "cn_oust_self", null]) {
    const S = createGame({ player: "china", seed: 9 }); S.phase = phase;
    Object.assign(mem(S).flags, { cn_oust: 1, ...(why && { [why]: 1 }) });
    const g = checkStreakEndings(S);
    assert.equal(g.id, id); assert.match(g.text, sea); assert.match(g.text, /保持不變/);
  }
});

test("民心一直在底：第四季起合法性往下掉；打仗、圍海時，對台關係談不上去，停火後一季一點回來", () => {
  const S = createGame({ seed: 6, player: "china" }), c = country(S); c.approval = LOW - 5; c.gdp = 10; c.budget = 10; S.phase = "war"; S.wartime = { warTurns: 1 };
  const at = c.legitimacy; for (let i = 0; i < 3; i++) homeTick(S); assert.equal(c.legitimacy, at, "前三季還沒有");
  homeTick(S); assert.ok(c.legitimacy < at); assert.equal(S.cn.low, 4);
  c.approval = 60; homeTick(S); assert.equal(S.cn.low, 0, "民心回來就重新算");
  assert.equal(taiwanRoof(S), HARD.war); S.phase = "blockade"; assert.equal(taiwanRoof(S), HARD.blockade);
  S.phase = "ceasefire"; S.turn = 20; S.wartime.truceAt = 20; const a = taiwanRoof(S); S.turn = 28; const b = taiwanRoof(S); S.turn = 80; const z = taiwanRoof(S);
  assert.ok(a < b && b < z && a <= HARD.start && z <= Math.max(...Object.values(ROOF)) + 8, [a, b, z].join());
});

test("上一版的中國存檔：沒有會議室那一欄也接得下去，錯過的台灣大選補開票", () => {
  for (const [year, q, no] of [[2028, 1, 1], [2032, 3, 1], [2036, 2, 2], [2040, 4, 2]]) for (let seed = 1; seed <= 6; seed++) {
    const old = createGame({ seed, player: "china" }); Object.assign(old, { year, month: q * 3 - 2, turn: (year - 2027) * 4 + q }); delete old.cn;
    const X = deserialize(serialize(old)), t = X.cn.tw;
    assert.equal(X.cn.V, CN_START.V); assert.equal(t.voted, year); assert.ok(t.no >= no, `${year} 年了，台北還是同一個人`);
    assert.equal(!!t.won, q === 1, "一月剛投完的，留到五月就職");
    performAction(X, "cn_drills"); // 還沒走完一季就先按行動，也不會把這一欄弄壞
    for (let i = 0; i < 6 && !X.gameOver && endTurn(X).ok; i++) for (let k = 0; X.pendingEvent && !X.gameOver && k < 12; k++) { const e = getPendingEvent(X); assert.ok(resolveEvent(X, choiceViews(X, e).find((v) => v.available).index).ok, e.id); }
    if (q === 1 && !X.gameOver) assert.equal(X.cn.tw.won, null, "五月已經就職");
  }
});
