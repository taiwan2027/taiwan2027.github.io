// 中國開局的劇本：會議室的兩個數字（真話、急迫感）、場次排程、日後回收，以及對面那十四年由誰當總統、在同一件事上怎麼選。
// 場次在 src/data/events/script_cn_*.js（欄位 cn）；兩岸共用年表在 src/data/shared.js。只用於中國玩家，不消耗亂數。
import { mem, country, addLog, applyEffects, quarterOf, TENSION_FLOOR } from "./state.js";
import { scheduleEvent, checkAll, EVENT_MAP } from "./events.js";
import { findMark, ledgerOf } from "./ledger.js";
import { recallTick } from "./oppstory.js";
import { rebuilding } from "./postwar.js";
import { subSeed } from "./rng.js";
import { SHARED, SHARED_MAP } from "../data/shared.js";
import { cnEvent } from "../data/events/cn_view.js";
import { initCast, castTick } from "./cast.js";
import { PARTIES } from "../data/politics.js";

const clampN = (v) => Math.max(0, Math.min(100, Math.round(v)));
/** 真話：會議室裡還有多少人敢把壞消息說完。急迫感：這張桌子有多想在今年就動手。 */
export const CN_START = { V: 55, W: 50 };
export const CN_KEYS = ["V", "W"];
/** 條件可以讀的會議室數字：hot 是急迫感連續幾季在 HOT 以上；low 是民心連續幾季在 LOW 以下。 */
export const CN_READ = [...CN_KEYS, "hot", "low"];
const newCn = (seed) => ({ mix: subSeed(seed, "cn"), ...CN_START, hot: 0, low: 0, later: [], recalled: [], tw: { party: "hc", no: 1, since: 2024, did: {} } });
export const initCn = (S, seed) => { S.cn = newCn(seed); initCast(S); };
/** 中國玩家的劇本狀態；舊存檔沒有這一欄，從現在補起，中間那幾次台灣大選也補開票。 */
export const cnOf = (S) => { if (S.player !== "china") return null; if (!S.cn?.tw) { S.cn = { ...newCn(S.rng), ...S.cn }; missedVotes(S); } return S.cn; };
export const cnValue = (S, k) => cnOf(S)?.[k];
export function applyCnKey(S, key, d) { const s = cnOf(S), k = key.slice(3); if (s && CN_KEYS.includes(k)) s[k] = clampN(s[k] + d); }

const roll = (S, label) => subSeed(cnOf(S).mix, label) / 2 ** 32;
const nowQ = (S) => S.year * 4 + quarterOf(S.month);
const yq = (t) => { const [y, q] = t.split("-").map(Number); return y * 4 + q; };
const pickBy = (weights, x) => { const list = Object.entries(weights); let r = x * list.reduce((a, [, w]) => a + w, 0); for (const [k, w] of list) { r -= w; if (r < 0) return k; } return list[list.length - 1][0]; };

// ───────── 對面那一邊 ─────────
/** 台灣大選：一月投票、五月二十日就職。局勢越緊，綠色越有利；同一黨做滿八年，換人的聲音就大。 */
export const TW_VOTES = [2028, 2032, 2036, 2040];
export function twWeights(S, year = S.year) {
  const t = cnOf(S).tw, heat = S.tension - 45, long = year - t.since >= 8, w = { hc: 0.46 + heat * 0.007, ca: 0.36 - heat * 0.006, xs: 0.17 };
  const L = ledgerOf(S), near = (k, n) => L.some((x) => S.turn - x.turn <= n && x.marks.includes(k));
  if (near("c_drill", 4)) w.hc += 0.08; // 選前演習：反而幫了主張強硬回應的那一邊
  if (near("c_people", 6)) w.ca += 0.05;
  if (t.lean && S.turn - t.lean.turn <= 16) w[t.lean.d > 0 ? "ca" : "hc"] += 0.14; // 全面施壓的結果，會留在對岸的選票裡
  w[t.party] += long ? -0.2 : 0.06;
  for (const k of Object.keys(w)) w[k] = Math.max(0.05, w[k]);
  return w;
}
/** 舊存檔錯過的大選：照同一套比重開票，只記誰當選，不動數值；一月剛投完的，留到五月就職。 */
function missedVotes(S) {
  const t = S.cn.tw, q = quarterOf(S.month);
  for (const y of TW_VOTES.filter((y) => y <= S.year)) {
    const won = pickBy(twWeights(S, y), roll(S, `vote${y}`)), again = won === t.party && y - (t.from ?? 2024) < 8;
    t.voted = y;
    if (y === S.year && q === 1) { t.won = won; t.again = again; return; }
    if (!again) { t.no++; t.from = y; }
    if (won !== t.party) { t.party = won; t.since = y; }
    t.last = won;
  }
}
/** 台灣就職那一季：對岸由誰執政，牽動海面、關係與這張桌子的急迫感。 */
const SWING = { hc: { tension: 6, "relations.taiwan": -7, "cn.W": 5 }, ca: { tension: -4, "relations.taiwan": 4, "cn.W": -3 }, xs: { tension: 1, "relations.taiwan": -2, "cn.W": 1 } };
function taiwanTick(S) {
  const t = cnOf(S).tw, q = quarterOf(S.month);
  if (q === 1 && TW_VOTES.includes(S.year) && t.voted !== S.year) {
    t.voted = S.year; t.won = pickBy(twWeights(S), roll(S, `vote${S.year}`)); t.again = t.won === t.party && S.year - (t.from ?? 2024) < 8;
  }
  if (q >= 2 && t.voted === S.year && t.won) { // 就職：同一人連任，或換人
    applyEffects(S, SWING[t.won]); // 對面換誰，不是這張桌子決定的；海面和桌上的人都會跟著動
    if (!t.again) { t.no++; t.from = S.year; }
    if (t.won !== t.party) { t.party = t.won; t.since = S.year; }
    t.last = t.won; t.won = null;
  }
}
/** 台北的總統怎麼稱呼：2027 年是沈慧如，連任就做到 2032 年；之後的人不寫名字。 */
export const taipei = (S) => { const t = cnOf(S)?.tw; return !t ? "台北" : t.no === 1 ? "沈慧如" : "台北的總統"; };
export const twParty = (S) => cnOf(S)?.tw.party;
export const twWinner = (S) => { const t = cnOf(S)?.tw; return t ? t.won ?? t.last ?? t.party : undefined; };
/** 共用年表上的那件事，台北怎麼選：看當時誰執政與開局種子，一局只決定一次。 */
export function twDid(S, key) {
  const s = cnOf(S), e = SHARED_MAP[key];
  if (!s || !e?.did) return null;
  return (s.tw.did[key] ??= pickBy(e.did[s.tw.party] ?? e.did.hc, roll(S, `did:${key}`)));
}

/** 對台關係能好到哪裡：碰到「承認前提」那一行就會停住。看對面誰執政、這張桌子有多急、門開著沒有；超過的部分每季往回退。 */
export const ROOF = { hc: 42, xs: 50, ca: 58 };
/** 圍上去、打起來的時候，對面沒有人想談；停火那一季從 start 算起，每季回來 step，大約七到八年才回得到平常的上限。 */
export const HARD = { blockade: 22, war: 8, start: 10, step: 1.5 };
export function taiwanRoof(S) {
  const s = cnOf(S), near = (k, n) => ledgerOf(S).some((x) => S.turn - x.turn <= n && x.marks.includes(k)), t = S.wartime?.truceAt;
  const calm = ROOF[s.tw.party] + (near("c_door", 6) ? 4 : 0) + (near("c_step", 6) ? 4 : 0) - (near("c_press", 4) ? 6 : 0) - (s.W >= HOT ? 8 : s.W >= PUSHY ? 4 : 0);
  return Math.min(calm, HARD[S.phase] ?? (t == null ? calm : Math.round(HARD.start + HARD.step * (S.turn - t))));
}
/** 民心連續這麼低，就不只是民心的事：第四季起，合法性每季往下掉；會議室裡先有人把數字晚交，後來有人上門來談（cx_low1、cx_low2）。 */
export const LOW = 20;
/** 家裡的日子：民心會慢慢靠回日子本身（經濟、手上還有沒有錢、地方欠了多少、話能不能說）；2030 年以後，人口與地方的帳一年比一年沉。 */
export function homeTick(S) {
  const s = cnOf(S), c = country(S), q = quarterOf(S.month), roof = taiwanRoof(S), r = c.relations.taiwan;
  if (r > roof) applyEffects(S, { "relations.taiwan": -Math.max(2, Math.ceil((r - roof) / 3)) });
  s.low = c.approval < LOW ? (s.low ?? 0) + 1 : 0;
  if (s.low >= 4) applyEffects(S, { legitimacy: -2 });
  if (["blockade", "war"].includes(S.phase)) return;
  const want = 28 + c.gdp * 0.4 + (c.budget >= 25 ? 5 : 0) + (s.V - 50) * 0.15 - (c.fisc?.localDebt ?? 0) * 0.12;
  if (c.approval > want + 4) applyEffects(S, { approval: -Math.min(4, Math.round((c.approval - want) / 8)) });
  const y = S.year, heavy = (y >= 2030 && q === 1) || (y >= 2033 && q === 3) || (y >= 2036 && q === 2); // 老得比富得快：一年一次，後來一年兩次、三次
  if ((c.fisc?.localDebt ?? 0) >= 85) applyEffects(S, { gdp: -1, stability: -1 }); // 縣裡發不出薪水的那幾年
  if (heavy) applyEffects(S, { gdp: -2, ...(y >= 2033 && { stability: -1 }), ...(y >= 2035 && { budget: -1 }) });
}

// ───────── 兩個數字 ─────────
/** 急迫感到這裡，下面的船和飛機會自己多走一步；到 HOT，會議室開始要一個日子。 */
export const PUSHY = 65, HOT = 78;
/** 海面最安靜能到哪裡：巡邏、演訓與宣傳各有自己的預算和班表，沒有人下令也會照常。桌上越急，底線越高。 */
export const restFloor = (S) => Math.round(14 + cnOf(S).W * 0.24 + (cnOf(S).tw.party === "hc" ? 3 : 0));
function driftTick(S) {
  const s = cnOf(S), c = country(S);
  // 沒有人特別去問，真話就慢慢變少：聽得到越多，得罪的人也越多，退得越快；完全沒有真話時，總會有一個人先開口
  s.V = clampN(s.V + (s.V > 50 ? -Math.max(1, (s.V - 50) * 0.14) : s.V < 30 ? 1 : S.turn % 2 ? 0 : -1));
  if (["blockade", "war"].includes(S.phase)) return;
  let d = 1; // 建軍百年、目標年：時間往前走，椅子上的人越來越不耐煩
  if (S.year >= 2033 && S.year <= 2036) d++;
  if (c.gdp < 35 || c.approval < 35) d++; // 家裡的日子不好過，就有人想往外看
  if (findMark(S, "c_date")) d++;
  if (findMark(S, "c_nodate")) d--;
  if (c.legitimacy >= 65 && c.gdp >= 55) d--; // 日子過得去，催的人少一點
  if (s.W < 45) d += Math.round((45 - s.W) / 9); // 目標寫在每一份文件的第一頁，不會自己不見
  if (S.year >= 2030 && S.tension < 28) d++; // 海面太安靜，就有人說是我們在讓
  s.W = clampN(s.W + d);
  s.hot = s.W >= HOT ? s.hot + 1 : 0;
  if (s.W >= PUSHY && S.tension < 80) applyEffects(S, { tension: s.W >= HOT ? 2 : 1 });
  const floor = restFloor(S);
  if (S.tension < floor) applyEffects(S, { tension: Math.min(4, Math.ceil((floor - S.tension) / 4)) });
}

// ───────── 場次 ─────────
/** 每季最多排進幾場：會議室兩場、老百姓一場；2027 年下半會議室有三件躲不掉的事，多一場。 */
const perQ = (S) => (S.year === 2027 && nowQ(S) > yq("2027-2") ? 4 : 3);
const MAX_Q = 4; // 和 events.js 的 maxEventsPerTurn 一樣：一季最多四件
const mixOf = (S, id) => roll(S, id);
const picked = (c, m) => c.pick == null || [c.pick].flat().includes(m.seen[c.after]?.choice);
/** 停火之後的場次：過了幾季就不再演（until，預設再兩年）。 */
const untilOf = (c) => c.until ?? c.postwar + 8;
/** 這一場現在能不能演。 */
export function cnReady(S, e) {
  const c = e.cn, m = mem(S), now = nowQ(S);
  if (m.seen[e.id] || c.queued || c.with || m.queue.some((q) => q.event === e.id)) return false; // with：跟著另一場同一季演，不自己出場
  if (c.from && now < yq(c.from)) return false;
  if (c.to && now > yq(c.to)) return false;
  if (c.after && (m.seen[c.after]?.choice == null || S.turn - m.seen[c.after].turn < (c.gap ?? 2) || !picked(c, m))) return false;
  if (c.if && !checkAll(S, c.if)) return false;
  if (c.luck != null && roll(S, `luck:${e.id}`) >= c.luck) return false; // 只在這個比例的開局出現
  const war = S.phase === "war", back = rebuilding(S);
  if (c.war) return war && (S.wartime?.warTurns ?? 0) >= (c.wt ?? 0);
  if (c.block) return S.phase === "blockade";
  if (c.postwar) return back && S.turn - S.wartime.truceAt >= c.postwar && untilOf(c) >= S.turn - S.wartime.truceAt;
  if (war || S.phase === "blockade") return !!c.any;
  if (back && !c.any) return S.turn - S.wartime.truceAt >= (c.truce ?? 5); // truce：停火後幾季就可以演；大選、黨代表大會不會因為打過仗就不辦
  return true;
}
const BOTH = new Set(SHARED.flatMap((x) => x.cn));
/** 同一類裡誰先：兩岸各寫一場的事先演；一年只有一季能演的，那一季先演。不然排在很長的清單裡，幾乎輪不到。 */
const nudge = (e) => (BOTH.has(e.id) ? 0.3 : 0) + (e.cn.if?.some((x) => x.stat === "month" && x.eq) ? 0.3 : 0);
/** 先後：時間寫死的 → 停火後接著戰時那一場的 → 續集與快過期的 → 主線 → 其餘（每一局順序不同，由開局種子算出）。 */
const orderOf = (S, e) => { const c = e.cn; return c.fixed ? 0 : c.postwar && c.after && rebuilding(S) ? 1 : c.after || (c.to && yq(c.to) - nowQ(S) <= 2) ? 1 + mixOf(S, e.id) * 0.9 : c.postwar && rebuilding(S) ? 2 - 0.05 * Math.max(0, 12 - untilOf(c) + S.turn - S.wartime.truceAt) : c.fill ? 4 + mixOf(S, e.id) * 0.9 : 2 + mixOf(S, e.id) * 0.9 - nudge(e); };
/** 這一季躲不掉的：章節的開場與收尾、戰時的決定，和寫了新戲、只能在當季開的年度會議。場次把位子讓出來，四月的會才不會開到七月。 */
let MEETS;
const fixedNow = (S) => mem(S).queue.filter((q) => q.due <= S.turn && /^(main_c\d_|cn_ladder_decision$|war_|cn_war_)/.test(q.event)).length
  + ((MEETS ??= Object.values(EVENT_MAP).filter((e) => e.schedule && cnEvent(e).ask?.length)).filter((e) => quarterOf(e.schedule.month) === quarterOf(S.month) && cnEvent(e).ask.includes(S.year)).length);
let SCENES;
/** 排這一季的場次：老百姓那一邊最多一場，會議室那一邊最多兩場（2027 年三場），兩條線都看得到。要等圍海、開戰、停火都算完才排，免得仗打起來了，還在演圍海的那一場。 */
export function cnSceneTick(S) {
  if (!cnOf(S) || S.gameOver) return;
  const m = mem(S), list = (SCENES ??= Object.values(EVENT_MAP).filter((e) => e.cn)).filter((e) => cnReady(S, e)).sort((a, b) => orderOf(S, a) - orderOf(S, b));
  const waiting = m.queue.filter((q) => EVENT_MAP[q.event]?.cn && q.due <= S.turn).map((q) => EVENT_MAP[q.event].cn); // 上一季排了、還沒演到的，也算在這一季裡
  let room = Math.min(perQ(S), MAX_Q - fixedNow(S)) - waiting.length;
  for (const e of list.filter((x) => x.cn.extra)) scheduleEvent(S, e.id, 0); // 另外多一場，不佔名額
  const n = { people: waiting.filter((c) => c.people).length, room: waiting.filter((c) => !c.people).length }, most = S.year === 2027 ? 3 : 2;
  for (const e of list.filter((x) => x.cn.top)) { scheduleEvent(S, e.id, 0); room--; n.room++; if (e.cn.arc) n[e.cn.arc] = 1; } // 開戰第六天、停火的第一個早上：這一季再滿也要演，晚一季就說不通，別的往後挪
  for (const e of list.filter((x) => !x.cn.extra && !x.cn.top)) {
    if (room <= 0) break;
    const next = SCENES.filter((x) => x.cn.with === e.id && !m.seen[x.id]); // 同一個晚上的下一幕，不隔一季：兩場的位子都要有
    if (next.length >= room) continue;
    if (e.cn.people ? n.people >= 1 : !e.cn.fixed && n.room + next.length >= (S.year > 2027 && orderOf(S, e) >= 2 ? 1 : most)) continue; // 不急的那幾場一季一場，留一些給後面幾年
    if (e.cn.arc) { if (n[e.cn.arc]) continue; n[e.cn.arc] = 1; } // 同一條線一季只演一幕
    if (e.cn.people) n.people++; else n.room += 1 + next.length;
    for (const x of [e, ...next]) { scheduleEvent(S, x.id, 0); room--; }
  }
}

/** 每季：對面的選舉、日後回收、兩個數字。這一季的場次另外排（cnSceneTick）。 */
export function cnTick(S) {
  const s = cnOf(S);
  if (!s) return;
  if (S.wartime?.warStart) mem(S).flags.fought = S.wartime.warStart; // 打第二次就從第二次算起
  taiwanTick(S);
  castTick(S);
  recallTick(S, s, "會議紀錄翻回");
  homeTick(S);
  driftTick(S);
}

/** 戰時：平常聽得到多少真話，開打以後就能打多準。55 分是一倍，每差 10 分差 6%。 */
export const truthMult = (S) => 1 + ((cnOf(S)?.V ?? CN_START.V) - CN_START.V) * 0.006;

/** 急迫感在急什麼：平常急著要一個日子；圍上去以後急著上岸；打起來以後急著往前；停火以後急著再來一次。 */
const RUSH = {
  peace: ["想在今年動手的急迫感", "有人開始要一個日子", "下面的船會自己多走一步", "有人催，還壓得住", "今年沒有人催你"],
  blockade: ["想從圍改成打的急迫感", "有人說，圍著不如上岸", "前面的船會自己再靠近一點", "有人催，還壓得住", "圍著就好，沒有人催你往前"],
  war: ["想打得更快的急迫感", "有人每天問，為什麼還沒有到台北", "前面的人會自己多走一步", "有人催，還壓得住", "沒有人催你再往前"],
  truce: ["想再動手一次的急迫感", "有人開始要第二個日子", "下面的船會自己多走一步", "有人催，還壓得住", "今年沒有人想再來一次"],
};
/** 給畫面看的兩個數字與說明。 */
export function cnView(S) {
  const s = cnOf(S);
  if (!s) return null;
  const say = (v, rows) => rows.find(([min]) => v >= min)[1], rush = RUSH[S.phase] ?? RUSH[S.wartime?.truceAt != null ? "truce" : "peace"];
  return { V: s.V, W: s.W,
    vText: say(s.V, [[70, "壞消息當天就送到你桌上"], [50, "有人會說，先看你的臉色"], [35, "報告越來越好看"], [0, "沒有人再跟你說不好聽的話"]]),
    wLabel: rush[0], wText: say(s.W, [HOT, PUSHY, 45, 0].map((min, i) => [min, rush[i + 1]])),
    twText: `${taiwanLine(S)}`, floor: TENSION_FLOOR };
}
/** 對面現在由誰執政，和對台關係眼下最多能好到哪裡（碰到「承認前提」那一行就停住）。 */
function taiwanLine(S) {
  const t = cnOf(S).tw, next = TW_VOTES.find((y) => y > S.year || (y === S.year && t.voted !== y)), r = country(S).relations.taiwan, roof = taiwanRoof(S);
  const who = t.won && t.won !== t.party ? `${PARTIES[t.won].name}剛選上，五月就職` : `${PARTIES[t.party].name}執政${t.no === 1 ? "，總統沈慧如" : ""}`;
  return `${who}${next ? `；下次大選 ${next} 年 1 月` : ""}。對台關係 ${r}，${r > roof ? `比眼下撐得住的 ${roof} 高，之後每季會退一點` : `眼下最多談到 ${roof} 左右`}。`;
}
