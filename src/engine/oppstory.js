// 劇本的排程：在野全本、兩黨支線、政府在你在野時做的決定、日後的回收。場次資料在 src/data/events/script_opp.js。
import { mem, addLog, applyEffects, quarterOf } from "./state.js";
import { scheduleEvent, checkAll, EVENT_MAP, eventFor, titleOf, outsideOnly } from "./events.js";
import { castText } from "./cast.js";
import { NOW_HOT } from "../data/events/later_hot.js";
import { eventAllowed, roleOf, ownGov } from "./roles.js";
import { stamp, ledgerOf, lastRow } from "./ledger.js";
import { runActs } from "./politics.js";
import { T } from "./constitution.js";
import { rebuilding } from "./postwar.js";
import { subSeed } from "./rng.js";

/** 在野時只在新聞裡演、由幕僚長問一句的四場。 */
export const UNANSWERED = ["sv_m1_01", "sv_m1_02", "sv_m1_03", "sv_m1_07"];
/** 劇本版優先：舊版事件在劇本版還會演、或 REPLACE_GAP 季內剛演過時不出場。 */
export const REPLACES = { opp_us_visit: ["opp_m1_lisa"], opp_cn_invite: ["opp_m1_forum", "ca_arc_2"], opp_own_scandal: ["opp_m2_lin"], opp_party_alliance: ["opp_e_unity"], opp_tension_stand: ["opp_m2_01"], opp_gov_offer: ["opp_coalition_offer"] };
export const REPLACE_GAP = 8;
/** 每季最多排進幾場：2027 年人物陸續登場，排滿。 */
const perQ = (S) => (S.year === 2027 ? 4 : 2);
/** 補充場次每季最多幾場：主線沒有戲的時候才輪得到第二場。 */
const FILL_MAX = 2;
const OFFER_GAP = 10; // 部長的椅子：拒絕或散夥後隔幾季再送來
/** 北京那一頭的場次（scene.bj）：每季最多一場；隔兩、三季沒有演過（每一局、每一年不同），就排在其他補充場次前面。 */
const BJ_GAP = 2;
const bjGap = (S) => BJ_GAP + (mixOf(S, `bj${S.year}`) < 0.5 ? 1 : 0);
/** 入閣以後的場次（scene.co）：隔兩季才演下一場，輪到的時候排在其他補充場次前面。 */
const CO_GAP = 2;

export const plain = (label) => label.replace(/\*$/, "").replace(/（需[^）]*）/g, "").replace(/（[^）]*越[^）]*）/g, "");
export const SCRIPT_FIRST = (id) => !!EVENT_MAP[id]?.scene;
const yq = (t) => { const [y, q] = t.split("-").map(Number); return y * 4 + q; };
const nowQ = (S) => S.year * 4 + quarterOf(S.month);

/** 你不是總統時，政府在這件事上選了什麼（同一件事只決定一次；again：對岸再次加壓，重新決定）。急迫感高時會選擇給台階。 */
export function govStance(S, id, again = false) {
  const gov = ((S.story ??= {}).gov ??= {}), ev = EVENT_MAP[id];
  if (gov[id] != null && !again) return { c: gov[id] };
  const step = ev.story && S.story.W >= 55 ? ev.choices.findIndex((c) => c.step) : -1;
  gov[id] = step >= 0 ? step : ev.choices[1] ? 1 : 0;
  stamp(S, ev, gov[id], "gov");
  return { c: gov[id] };
}
/** 場次裡的 {gov}：這件事政府怎麼決定。上一個政府決定的，照實說是上一個。 */
export const govLine = (S, ev) => {
  const id = ev.scene?.gov, c = S.story?.gov?.[id];
  if (c == null) return "";
  const was = lastRow(S, id, "gov"), label = plain(EVENT_MAP[id].choices[c].label);
  return was && was.turn < (S.caucus?.govSince ?? 0) ? `上一個政府決定：${label}。換了人，沒有改。` : `政府已經決定：${label}。`;
};
/** 開局就在野的局，2027 年的總統是沈慧如；綠色敗選後，藍色的新總統也是她。 */
export const presName = (S) => {
  const p = S.politics, g = S.goals;
  if (!p || !g) return "總統";
  return (g.party === "hc" ? p.presidentParty === "ca" && S.year < 2036 && !p.ousted?.includes("ca") : p.president.personNo === 1) ? "沈慧如總統" : "總統";
};
export const seatLine = (S) => { const r = S.story?.seatNews; return !r ? "" : r.d > 0 ? `席次多了 ${r.d} 席，一共 ${r.n} 席。` : r.d < 0 ? `席次少了 ${-r.d} 席，剩下 ${r.n} 席。` : `席次沒有變，還是 ${r.n} 席。`; };

/** 日後：排進回收清單。 */
export function addLater(S, l, ev, choice) {
  const box = S.player === "taiwan" ? S.story : S.cn;
  if (!box) return;
  (box.later ??= []).push({ ...structuredClone(l), ev, choice, at: S.turn, due: S.turn + l.in });
}
/** 平常日子做的決定，翻回來的時候正在圍海或打仗：會說得像沒事一樣的那幾句，換成當時的說法。 */
function lineNow(S, l) {
  const t = !l.hot && ["blockade", "war"].includes(S.phase) ? NOW_HOT[l.ev]?.[l.choice] : null;
  return castText(S, (typeof t === "string" ? t : t?.[l.text]) ?? l.text, l.ev);
}
export function recallTick(S, box = S.story, lead = "登記簿翻回") {
  const keep = [];
  for (const l of box.later ?? []) {
    if (l.due > S.turn) { keep.push(l); continue; }
    if (l.when && !checkAll(S, l.when)) { if (S.turn - l.at < l.until) keep.push(l); continue; } // 時機還沒到：再等
    if (l.if && !checkAll(S, l.if)) continue;
    applyEffects(S, l.effects); runActs(S, l.acts);
    const r = ledgerOf(S).findLast((x) => x.ev === l.ev && x.turn === l.at), text = lineNow(S, l);
    (box.recalled ??= []).push({ turn: S.turn, ev: l.ev, choice: l.choice, at: l.at, text, ...(l.hot && { hot: true }) });
    addLog(S, `${lead}${r ? ` ${r.year} 年第 ${r.quarter} 季` : ""}〈${S.player === "china" ? titleOf(S, l.ev, r) : eventFor(S, EVENT_MAP[l.ev]).title}〉：${text}`);
  }
  box.later = keep;
}
/** 這一季船才圍上來（或開打）：同一季剛翻回來的那幾句，也換成現在的說法，日誌裡排到那則消息後面。 */
export function relineNow(S) {
  for (const r of [...(S.story?.recalled ?? []), ...(S.cn?.recalled ?? [])]) {
    if (r.turn !== S.turn) continue;
    const text = lineNow(S, r), i = S.log.findIndex((x) => x.endsWith(`：${r.text}`));
    if (text === r.text) continue;
    if (i >= 0) S.log.unshift(S.log.splice(i, 1)[0].replace(r.text, () => text));
    r.text = text;
  }
}

const seats = (S) => S.politics.ly.seats[S.goals?.party] ?? 0;
/** 這一場還可能演嗎（不看幕次與當季條件）。 */
function alive(S, e) {
  const c = e.scene, m = mem(S);
  if (m.seen[e.id] || c.queued || c.offer) return false;
  if (c.shared && S.story.sides?.some((L) => L.id === c.shared)) return false; // 這條支線抽到了：由支線排入
  if (c.party && S.goals?.party !== c.party) return false;
  if (c.start && !S.goals?.chair) return false;
  if (c.to && nowQ(S) > yq(c.to)) return false;
  return !c.gov || !m.seen[c.gov] || !!m.seen[c.gov].brief; // 你當總統時已經自己決定過同一件事：不再演在野版
}
/** 補充場次分兩種處境：真正在野（預設）、自己人當總統（own）、兩種都演（both）。 */
const sideOk = (S, c) => { const side = c.side ?? (c.fill ? "opp" : "both"); return side === "both" || (side === "own") === ownGov(S); };
/** 補充場次的先後：續集與有時限的先演，其餘每一局順序不同（由開局種子算出，不消耗亂數）。 */
const mixOf = (S, id) => subSeed((S.story.mix ??= Math.floor(S.story.rng ?? 1)) >>> 0, id) / 2 ** 32;
const hurry = (S, c) => !!c.after || (c.to && yq(c.to) - nowQ(S) <= 3) || !!c.if?.some((x) => ["electionIn", "month"].includes(x.stat));
/** 停火之後的場次有自己的時候：滿幾季才演，過了那一陣子就不演了（until，預設再兩年）。 */
const inWindow = (S, c) => { const n = rebuilding(S) ? S.turn - S.wartime.truceAt : -1; return n >= c.postwar && n <= (c.until ?? c.postwar + 8); };
/** 船圍在外面的時候，平常的補充場次先放下，解圍以後再演；圍海的場次只在圍海時演。 */
const away = (S, c) => !c.queued && (S.phase === "blockade" ? !!c.fill && !c.block && !c.any : !!c.block);
/** 這一季可以演嗎。 */
function ready(S, e, atWar) {
  const c = e.scene, s = S.story, m = mem(S);
  if (!alive(S, e) || !eventAllowed(S, e) || outsideOnly(S, e.id) || m.queue.some((q) => q.event === e.id)) return false;
  if (c.from && nowQ(S) < yq(c.from)) return false;
  if (c.seats && seats(S) < c.seats) return false;
  if (c.if && !checkAll(S, c.if)) return false;
  if (c.after && m.seen[c.after]?.turn === undefined) return false;
  if (c.sameGov && S.politics.past?.some((x) => x.turn >= m.seen[c.after].turn)) return false; // 前一場的執政黨已經下台：這一場不演
  if (c.sameCo && m.seen[c.after].turn < (S.politics.coalition?.since ?? 0)) return false; // 前一場是上一次入閣的事：這一次不接
  if (!sideOk(S, c)) return false;
  if (c.postwar && !inWindow(S, c)) return false;
  if (c.war) return S.phase === "war" && (S.wartime?.warTurns ?? 0) >= c.wt && (!c.talks || m.queue.some((q) => q.event === "war_ceasefire_talks") || S.wartime.warTurns >= c.wt + 3);
  if (c.block) return S.phase === "blockade";
  if (away(S, c)) return false;
  if (c.after && c.gap && S.turn - m.seen[c.after].turn < c.gap) return false;
  // 打過仗以後 atWar 一直是 true：停火後先演重建，一年半後才回到平時的補充場次；不受戰爭影響的場次（truce）停火半年後就能演
  if (atWar && !c.any && !((c.fill || c.truce) && rebuilding(S) && S.turn - S.wartime.truceAt >= (c.postwar ?? (c.truce ? 2 : 6)))) return false;
  if (c.resolved) return s.resolved && (!c.after || S.turn - m.seen[c.after].turn >= 2);
  if (c.act && !(c.by && nowQ(S) >= yq(c.by)) && (e.id === "opp_m1_99" ? s.maxAct < c.act : s.act !== c.act)) return false;
  if (c.fixed || c.now || !c.act) return true;
  const since = S.turn - (s.actSince ?? 0);
  if (c.gov && s.gov?.[c.gov] != null) return true;
  return since >= (c.late ?? 2); // 對應的那件事一直沒有抽到：進入這一幕一陣子後照樣演，政府在這時決定
}
export const canOffer = (S) => {
  const p = S.politics, g = S.goals, last = Math.max(mem(S).seen.opp_coalition_offer?.turn ?? -99, S.story?.coEnd ?? -99);
  return roleOf(S) === "caucus" && !ownGov(S) && !!g && !p.coalition && !p.recall && !p.president.pending && p.ly.status === "sitting" && g.breakups < 3 && S.turn >= 3 && S.turn - last >= OFFER_GAP
    && Object.values(p.ly.seats).every((n) => n < T.reconsiderMaintain) && (S.electionIn ?? 9) > 2;
};

let SCENES;
/** 每季：回收到期的日後，再排這一季的場次。 */
export function scriptTick(S, atWar) {
  if (S.wartime?.warStart) mem(S).flags.fought ??= S.wartime.warStart; // 打過仗的局，終幕換一種演法
  recallTick(S);
  sceneTick(S, atWar);
  const s = S.story;
  if (s.coalitionOn && !S.politics.coalition) s.coEnd = S.turn;
  s.coalitionOn = !!S.politics.coalition;
  s.coMax = Math.max(s.coMax ?? 0, S.goals?.co?.q ?? 0);
}
/** 排這一季的場次。這一季船才圍上來的，圍上來以後再排一次（turn.js）：排好的平常場次先收回去。 */
export function sceneTick(S, atWar) {
  const s = S.story, m = mem(S);
  m.queue = m.queue.filter((q) => !(EVENT_MAP[q.event]?.scene && away(S, EVENT_MAP[q.event].scene)));
  const list = (SCENES ??= Object.values(EVENT_MAP).filter((e) => e.scene)).filter((e) => ready(S, e, atWar) && !(e.scene.co && S.turn - (s.coAt ?? -9) < CO_GAP));
  const fresh = (e) => { const r = e.scene.gov && lastRow(S, e.scene.gov, "gov"); return !!r && S.turn - r.turn <= 2; };
  const bjDue = S.turn - (s.bjAt ?? 0) >= bjGap(S);
  const left = (c) => (c.until ?? c.postwar + 8) - (S.turn - S.wartime.truceAt); // 停火之後的場次：快過期的先演
  const order = (e) => (e.scene.fill ? (e.scene.co || e.scene.bj && bjDue ? 3 : e.scene.postwar ? 4 - 0.05 * Math.max(0, 10 - left(e.scene)) : hurry(S, e.scene) ? 4 : 5) + mixOf(S, e.id) * (e.scene.postwar && !e.scene.bj ? 0.01 : 0.9) : e.scene.fixed || e.scene.first ? 0 : fresh(e) ? 1 : e.scene.both ? 2 : 3);
  list.sort((a, b) => order(a) - order(b));
  if (!atWar && canOffer(S) && !m.queue.some((q) => q.event === "opp_coalition_offer")) list.splice(list.findIndex((e) => order(e) > 0) >>> 0, 0, EVENT_MAP.opp_coalition_offer);
  const waiting = m.queue.filter((q) => EVENT_MAP[q.event]?.scene && q.due <= S.turn).length;
  const room = roleOf(S) === "president" ? 1 : 9; // 總統這邊：沒抽到支線的人物場次一季最多多一場
  let extra = list.some((e) => e.scene.fixed) ? 1 : 0;
  let filled = 0;
  let bj = 0, co = 0;
  const pick = list.filter((e) => (!e.scene.bj || ++bj === 1) && (!e.scene.co || ++co === 1)); // 北京那一頭、入閣以後：每季最多各一場
  for (const e of pick.slice(0, Math.max(0, perQ(S) - waiting))) {
    if (e.scene.fill && ++filled > FILL_MAX) continue;
    if (!e.scene.fixed && !e.scene.now && ++extra > room) continue;
    if (e.scene.gov) govStance(S, e.scene.gov);
    if (e.scene.bj) s.bjAt = S.turn;
    if (e.scene.co) s.coAt = S.turn;
    scheduleEvent(S, e.id, 0);
  }
}

/** 舊版事件先讓位給劇本版。 */
export function replaced(S, id) {
  const by = REPLACES[id];
  if (!by || S.player !== "taiwan" || !S.story || roleOf(S) !== "caucus") return false;
  return by.some((k) => { const t = mem(S).seen[k]?.turn; return t != null ? S.turn - t < REPLACE_GAP : k === "opp_coalition_offer" ? canOffer(S) : alive(S, EVENT_MAP[k]); });
}
