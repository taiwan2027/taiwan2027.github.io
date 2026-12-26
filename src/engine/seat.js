// 對岸主位的年紀、身體與換人（docs/SCRIPT.md 增補篇乙）。只在台灣玩家的局運作；玩家看不到這裡的數值，只看得到跡象。
// 年紀不決定方向，只讓會議室原本的傾向變快：強硬派佔上風且少台階 → 更想打；給過台階 → 更想談；兩邊相當 → 更容易誤判。
import { subSeed, nextFloatOf } from "./rng.js";
import { quarterOf, addLog } from "./state.js";
import { scheduleEvent } from "./events.js";
import { roleOf } from "./roles.js";
import { ledgerOf, findMark } from "./ledger.js";
import { govStance } from "./oppstory.js";

const FIRST = 2028 * 4 + 2, SPAN = 24, SHORT = 8; // 出事的季：2028 年第二季到 2034 年第一季；露面以後還會急幾季
export const SEAT_CUT = 0.55; // 會議室傾向的分界（±）
/** 開戰機率的倍數：hawk／even／dove 是他覺得時間不多時的會議室，qin／trio／yan 是換上來的人（fresh：頭兩季先忙著站穩）。 */
export const SEAT_WAR = { hawk: 1.6, even: 1.15, dove: 0.5, qin: 1.45, trio: 1.05, yan: 0.5, fresh: 0.8 };
/** 對岸開口求和的傾向（加在 sueChance 的指數上）；inWar 是打仗打到一半換人的加成。 */
export const SEAT_SUE = { hawk: -0.4, even: 0, dove: 0.4, qin: -0.4, trio: 0, yan: 0.4, inWar: 0.5 };
export const SIGN = { hawk: "最近幾次演習的代號，開始用他年輕時待過的地名。", dove: "官方電視台重播了很多年前的那一次握手，一個星期播了四次。", even: "同一天，兩份公報說同一件事，用了不同的字。" };
/** 他回來以後的跡象（和失蹤那時候的不同句）。 */
export const SIGN_BACK = { hawk: "他身後那面牆上的地圖換過了，比例尺大了一級。", dove: "他身後那面牆上掛的是一幅山水，很多年前那次見面也掛過。", even: "他身後那面牆是空的，只有兩個釘子的痕跡。" };
export const SEAT_NAME = { qin: "秦衛東", yan: "嚴可欣", trio: "三個人輪流" };

/** 開局抽好：一半平安、四分之一缺席後回來、四分之一換人。 */
export function drawSeat(seed) {
  const r = { rng: subSeed(seed, "seat") }, f = () => nextFloatOf(r), x = f();
  return { path: x < 0.5 ? "well" : x < 0.75 ? "away" : "gone", at: FIRST + Math.floor(f() * SPAN), rumor: f() < 0.5, roll: f(), war: 2 + Math.floor(f() * 4), state: "well", who: null, since: null };
}
const nowQ = (S) => S.year * 4 + quarterOf(S.month);
/** 會議室現在偏哪一邊：急迫感與被你擋下的帳推向強硬，你給過的台階與溝通推向和緩。 */
export function leanValue(S) {
  const steps = ledgerOf(S).filter((x) => x.marks.includes("steps")).length;
  return (S.story.W - 48) / 12 + (findMark(S, "blame") ? 0.5 : 0) - Math.min(4, steps) * 0.3 - ((S.crossStrait?.attitude ?? 50) - 50) / 30;
}
export const leanOf = (S) => { const x = leanValue(S); return x > SEAT_CUT ? "hawk" : x < -SEAT_CUT ? "dove" : "even"; };
const short = (S) => { const t = S.story.seat; return t.state === "absent" || (t.state === "back" && S.turn - t.since < SHORT); };
/** 條件 seat：well／absent／back／new、hawk／even／dove、qin／yan／trio、warNew（打仗時換人）。 */
export function seatIs(S, k) {
  const t = S.story?.seat;
  if (!t) return false;
  if (["hawk", "even", "dove"].includes(k)) return leanOf(S) === k;
  return k === "warNew" ? !!t.warNew : t.state === k || t.who === k;
}
const age = (S) => (S.year - 2027) * 0.01;
export function seatWarMult(S) {
  const t = S.story?.seat;
  if (!t) return 1;
  if (t.state === "new") return SEAT_WAR[t.who] * (S.turn - t.since < 2 ? SEAT_WAR.fresh : 1);
  const l = leanOf(S);
  return short(S) ? SEAT_WAR[l] : l === "hawk" ? 1 + age(S) : l === "dove" ? 1 - age(S) : 1;
}
export function seatSue(S) {
  const t = S.story?.seat;
  if (!t) return 0;
  return t.state === "new" ? SEAT_SUE[t.who] + (t.warNew ? SEAT_SUE.inWar : 0) : short(S) ? SEAT_SUE[leanOf(S)] : 0;
}
export const signText = (S, back = false) => (S.story?.seat ? (back ? SIGN_BACK : SIGN)[leanOf(S)] : "");
function send(S, id) {
  const role = roleOf(S);
  if (role === "president") scheduleEvent(S, id, 0);
  else if (role === "caucus") { govStance(S, id); scheduleEvent(S, `opp_${id}`, 0); }
}
function change(S, t) {
  const p = { hawk: [0.65, 0.75], even: [0.25, 0.5], dove: [0.1, 0.75] }[leanOf(S)]; // [秦衛東, 加上嚴可欣]，其餘三人輪流
  t.who = t.roll < p[0] ? "qin" : t.roll < p[1] ? "yan" : "trio"; t.state = "new"; t.since = S.turn;
  addLog(S, `對岸主位換人：官方公告只有兩行，說原來的那一位「因健康原因」。${t.who === "trio" ? "現在主位由三個人輪流坐" : `現在坐在主位上的是${{ qin: "管軍隊的", yan: "管對台的" }[t.who]}${SEAT_NAME[t.who]}`}。`);
}
/** 每季（storyTick 呼叫，在開戰判定之前）。 */
export function seatTick(S) {
  const s = S.story, t = (s.seat ??= drawSeat(s.rng)), qi = nowQ(S), war = S.phase === "war";
  if (t.path === "well") { if (t.rumor && qi === t.at && !war) send(S, "cn_h1"); return; }
  if (war && t.state === "well") t.at = Math.min(t.at, qi + (t.warned ? 0 : t.war)), t.warned = true; // 打仗的壓力讓那一天提早
  if (t.state === "well" && qi >= t.at) {
    if (war) {
      if (t.path === "gone") { change(S, t); t.warNew = true; S.wartime.enemy = Math.max(1, S.wartime.enemy - 4); send(S, "cn_h5"); }
      else { t.state = "back"; t.since = S.turn; send(S, "cn_h6"); }
      return;
    }
    t.state = "absent"; t.since = S.turn;
    addLog(S, `對岸主位近來沒有公開行程，官方不作說明。${SIGN[leanOf(S)]}`);
    send(S, "cn_h1"); send(S, "cn_h2");
  } else if (t.state === "absent" && S.turn > t.since) {
    if (t.path === "gone") { change(S, t); if (war) t.warNew = true; send(S, war ? "cn_h5" : "cn_h3b"); }
    else { t.state = "back"; t.since = S.turn; if (!war) send(S, "cn_h3a"); }
  } else if (t.state === "new" && !war && !t.warNew && S.turn === t.since + 2) send(S, "cn_h4");
  if (war) return;
  if (short(S)) { const l = leanOf(S); if (l === "even") s.M = Math.min(100, s.M + 3); else s.W = Math.max(0, Math.min(100, s.W + (l === "hawk" ? 2 : -2))); }
}
