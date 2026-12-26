// 六大支線 v2 的排程：開局抽三條，每條照節點順序排進事件佇列，進度回頭加到主軸值。資料見 src/data/sidelines.js。
import { SIDELINES, SIDE_PICK, SIDE_GAP, SIDE_STEP, SIDE_MAX, SIDE_ECHO, INTEL_M_AT } from "../data/sidelines.js";
import { mem, addLog, quote } from "./state.js";
import { checkAll, scheduleEvent, EVENT_MAP, eventFor } from "./events.js";
import { eventAllowed } from "./roles.js";
import { govStance } from "./oppstory.js";
import { polFields } from "./politics.js";

export const LINE_MAP = Object.fromEntries(SIDELINES.map((l) => [l.id, l]));

/** 開局抽 SIDE_PICK 條支線，第一個節點錯開一季。rnd：回傳 0–1 的亂數函式。 */
export function initSides(rnd) {
  const ids = SIDELINES.map((l) => l.id), out = [];
  while (out.length < SIDE_PICK) out.push(ids.splice(Math.floor(rnd() * ids.length), 1)[0]);
  return out.map((id, k) => ({ id, i: 0, next: 1 + k, last: null, at: 0 }));
}

/** 每季（非戰時）：時機到了就把下一個節點排進佇列；被動節點等對應事件發生。
 *  不是總統時（在野、當選人），行政部門的節點由政府處理，只寫進情報摘要（政府取中間選項、效果不算在你身上）。 */
export function sideTick(S) {
  const c = { el: S.electionIn ?? 4, ly: polFields(S).lyMonthsToElection, rerun: (S.politics.president.termsServed ?? 1) < 2 }, { seen, queue, lapsed = {} } = mem(S);
  for (const L of S.story?.sides ?? []) {
    if (queue.some((q) => q.event === L.last)) continue; // 前一段還排著，後一段先不排
    const { nodes, cycle } = LINE_MAP[L.id], own = (n) => !!seen[n.id] && !seen[n.id].brief; // 你親手處理過（政府處理的不算）
    if (cycle && c.el === 3 && L.i >= nodes.length && nodes.some((n) => n.when && !own(n))) { L.best = nodes.length; L.i = 0; } // 下一屆大選前一年的春天，從初選重來
    const last = L.best && nodes.findLast((n) => n.when), stale = last && S.turn - (seen[last.id]?.turn ?? -99) > SIDE_ECHO; // 第二屆起：選前那張支票是上一屆的，就沒有這一屆的帳單
    while (nodes[L.i] && (nodes[L.i].skip?.(c) || L.best && (nodes[L.i].when ? own(nodes[L.i]) : stale))) L.i++; // 這一屆用不到的那一段（現任還能連任時，沒有人要徵召別人），直接到下一段
    const n = nodes[L.i];
    if (!n || S.turn < L.next) continue;
    if (n.passive) { if (!n.passive.some((id) => seen[id]?.turn >= L.at || lapsed[id] >= L.at)) continue; }
    else {
      if (n.when && !n.when(c)) continue;
      const id = n.alt && checkAll(S, n.alt.if) ? n.alt.id : n.id;
      const ev = EVENT_MAP[id];
      if (eventAllowed(S, ev)) scheduleEvent(S, id, 0, L.last); // 前一段還沒演完時，takeDue 會讓這一段先等
      else briefNode(S, ev);
      L.last = id;
    }
    L.i++; L.at = S.turn; L.next = S.turn + (n.gap ?? SIDE_GAP);
  }
}

/** 由政府處理的支線節點：記成看過（取中間選項），只寫情報摘要。 */
export function briefNode(S, ev) {
  ev = eventFor(S, ev, S.politics?.presidentParty); // 政府處理的是執政黨自己的家務事
  const c = ev.choices[govStance(S, ev.id).c]; // 同一件事政府只決定一次（在野版的場次可能已經演過）
  mem(S).seen[ev.id] = { turn: S.turn, choice: ev.choices.indexOf(c), brief: true };
  addLog(S, `情報摘要｜${ev.title}：${/^side_(party|elec_(primary|draft))/.test(ev.id) ? "執政黨" : "政府"}選擇${quote(c.label)}。`); // 提名和黨務是黨決定的，不是政府
}

/** 支線進度換算的主軸加成：key 為 R、S、U、vote（每 SIDE_STEP 個節點 +1，最多 SIDE_MAX）。 */
export const sideBonus = (S, key) => (S.story?.sides ?? []).filter((L) => LINE_MAP[L.id].bonus === key).reduce((a, L) => a + Math.min(SIDE_MAX, Math.floor(Math.max(L.best ?? 0, L.i) / SIDE_STEP)), 0);

/** 情報線走到一定進度：誤判風險每季多降 1。 */
export const intelSteady = (S) => (S.story?.sides ?? []).some((L) => L.id === "intel" && L.i >= INTEL_M_AT);
