// 投票率（docs/SCRIPT.md 增補篇丁）：看選舉前四季兩岸發生了什麼。過低與過高都會影響各黨得票與當選後的處境。只給台灣玩家的局用。
import { quarterOf } from "./state.js";
import { gaussOf } from "./rng.js";
import { roleOf } from "./roles.js";
import { scheduleEvent } from "./events.js";
import { PARTIES } from "../data/politics.js";

/** 基準、過低與過高的門檻（%）。解散後的改選沒有自己的熱度，基準低一些。 */
export const TURNOUT = { pres: { base: 73, low: 66, high: 78 }, local: { base: 62, low: 55, high: 68 }, snap: { base: 64, low: 57, high: 70 } };
const EFFECT = 2.2, FULL = 7, CAP = 3; // 離門檻 FULL 個百分點時效果全滿；單一黨最多 ±CAP
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const recent = (S, k, n) => { const t = S.countries.taiwan.mem.flags[k]; return t != null && S.turn - t <= n; };

/** 每季記一次氣氛，只留最近四季。 */
export function moodTick(S) {
  const c = S.countries.taiwan, k = c.stocks ?? {}, f = S.phase ?? "peace";
  const chaos = ["blockade", "war"].includes(f) || (k.energy ?? 50) < 15 || (k.food ?? 50) < 15 || c.stability < 22;
  (S.story.mood ??= []).push({ x: S.tension + (f === "crisis" ? 10 : 0) + ((S.story.act ?? 1) >= 3 ? 5 : 0), chaos });
  if (S.story.mood.length > 4) S.story.mood.shift();
  if (quarterOf(S.month) === 4 && S.year % 4 === 3 && ["president", "caucus"].includes(roleOf(S)) && !S.politics.president.pending) scheduleEvent(S, "to_eve", 0);
}
/** 情勢 → 比基準高或低多少：平靜偏低、有摩擦偏高、很緊張很高。 */
const lift = (x) => (x < 42 ? Math.max(-8, (x - 42) * 0.36) : Math.min(10, (x - 42) * 0.3));

/** 不含隨機的估計：{ pct, why: [[原因, 百分點]] }。 */
export function turnoutEstimate(S, kind = "pres") {
  const T = TURNOUT[kind], m = S.story?.mood?.length ? S.story.mood : [{ x: S.tension, chaos: false }], n = m.filter((q) => q.chaos).length, why = [];
  const x = m.reduce((a, q) => a + q.x, 0) / m.length, up = lift(x), add = (t, d) => { if (Math.abs(d) >= 0.5) why.push([t, Math.round(d * 10) / 10]); };
  add(up < -2 ? "這一年兩岸平靜，很多人覺得誰當選都差不多" : up > 5 ? "這一年兩岸很緊張，隊伍從學校排到馬路上" : up > 0 ? "這一年有摩擦，大家覺得這一票有差" : "這一年和平常差不多", up);
  if (n) add("日子亂掉了，有人不敢出門，有人已經搬走", -(up > 0 ? up : 0) - 3 - n * 2.5);
  if ((S.politics.unity ?? 60) < 35) add("自己人對黨推出來的人不滿意", -1.5);
  if (S.story?.coEnd != null && S.turn - S.story.coEnd <= 4) add("聯合政府剛破局，有些人不想再選一次", -1.5);
  if (kind === "pres" && recent(S, "case_home", 6)) add("孟景川的支持者有一半沒有出門", -2);
  if (kind === "pres" && ["sv_e08", "opp_e_audio"].some((id) => { const r = S.countries.taiwan.mem.seen[id]; return r && r.choice === 1 && S.turn - r.turn <= 2; })) add("選前的假錄音沒有人說清楚", -1.5);
  if (kind === "pres") for (const [f, t, d] of [["to_push", "你催票，講的是兩岸", 3], ["to_life", "你催票，講的是生活", 1.5], ["to_hold", "你只穩住自己人，沒有催別人", -3], ["to_safe", "投票日的交通和安全有人保證", n ? 2 + n * 1.5 : 0.5]]) if (recent(S, f, 2)) add(t, d);
  return { pct: clamp(T.base + why.reduce((a, w) => a + w[1], 0), 50, 87), why };
}
/** 開票：同一天的總統與立委選舉用同一個投票率。回傳 { kind, pct, low, high, base, why, shift, note }。 */
export function drawTurnout(S, kind) {
  const cur = S.story.turnout;
  if (cur?.turn === S.turn && cur.kind === kind) return cur;
  const T = TURNOUT[kind], e = turnoutEstimate(S, kind), noise = gaussOf(S.politics) * 1.5, pct = Math.round(clamp(e.pct + noise, 50, 88) * 10) / 10;
  return (S.story.turnout = { turn: S.turn, kind, pct, ...T, why: e.why, ...swing(S, pct, T) });
}
/** 過低與過高各幫了誰（百分點，±CAP 以內）。 */
export function swing(S, pct, T) {
  const shift = { hc: 0, ca: 0, xs: 0 }, p = S.politics, pp = p.presidentParty, held = p.local?.held ?? {};
  const big = (held.hc ?? 0) === (held.ca ?? 0) ? pp === "hc" ? "ca" : "hc" : (held.hc ?? 0) > (held.ca ?? 0) ? "hc" : "ca"; // 縣市多的那一黨
  if (pct < T.low) {
    const k = Math.min(1, (T.low - pct) / FULL) * EFFECT;
    shift[big] += k; shift.xs -= k * 0.8;
    return { shift: cap(shift), note: `組織票的分量變大，地方樁腳多的${PARTIES[big].short}佔便宜；靠年輕人和中間選民的黨吃虧。` };
  }
  if (pct > T.high) {
    const k = Math.min(1, (pct - T.high) / FULL) * EFFECT, rival = S.countries.taiwan.approval >= 45, to = rival ? "hc" : pp === "hc" ? "ca" : "hc";
    shift[to] += k; shift.xs -= k * 0.8;
    return { shift: cap(shift), note: `選舉變成只比兩岸，選民集中到前兩名。多數人怪${rival ? "對岸，強硬的一方" : "政府沒管好，在野的一方"}加分（${PARTIES[to].short}）。` };
  }
  return { shift, note: "在平常的範圍裡，沒有特別幫到誰。" };
}
const cap = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, (Math.round(clamp(v, -CAP, CAP) * 10) || 0) / 10]));
export const turnoutText = (S) => `${Math.round(turnoutEstimate(S).pct)}%`;
