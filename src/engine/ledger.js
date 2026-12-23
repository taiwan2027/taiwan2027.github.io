// 決策登記簿：每個決定一行（哪一季、哪件事、選了什麼、誰蓋的章、留下哪些印記）。之後的場次讀它來回收。只用於台灣玩家。
import { MARKS } from "../data/marks.js";
import { quarterOf } from "./state.js";
import { EVENT_MAP } from "./events.js";
import { roleOf } from "./roles.js";

export const marksOf = (ev, i) => ev?.choices[i]?.marks ?? [];
const row = (S, ev, c, by, turn = S.turn, marks = marksOf(EVENT_MAP[ev], c)) => {
  const q = S.year * 4 + quarterOf(S.month) - 1 - (S.turn - turn); // turn 那一季的年與季
  return { turn, year: Math.floor(q / 4), quarter: (q % 4) + 1, ev, c, by, marks };
};
/** 登記簿；舊存檔沒有這一欄，從已發生的事件補回來。 */
export const ledgerOf = (S) => (S.ledger ??= Object.entries(S.countries[S.player].mem?.seen ?? {}).filter(([id, x]) => x.choice != null && Number.isFinite(x.turn) && EVENT_MAP[id])
  .map(([id, x]) => row(S, id, x.choice, x.brief ? "gov" : "you", x.turn)).sort((a, b) => a.turn - b.turn));
export function stamp(S, ev, choice, by, extra = []) {
  if (S.player !== "taiwan") return;
  ledgerOf(S).push({ ...row(S, ev.id, choice, by, S.turn, [...marksOf(ev, choice), ...extra]), ...(by === "you" && { role: roleOf(S) }) });
}
/** 印記最後一次出現在哪一行；同組的以最後一次為準；by 省略時不分是誰蓋的。 */
export function findMark(S, key, by) {
  if (S.player !== "taiwan") return null;
  const g = MARKS[key]?.group, L = ledgerOf(S);
  for (let i = L.length - 1; i >= 0; i--) {
    if (by && L[i].by !== by) continue;
    if (L[i].marks.includes(key)) return L[i];
    if (L[i].marks.includes(`-${key}`) || (g && L[i].marks.some((k) => MARKS[k]?.group === g))) return null; // 撤銷，或被同組後來的印記取代
  }
  return null;
}
export const lastRow = (S, ev, by) => ledgerOf(S).findLast((x) => x.ev === ev && (!by || x.by === by)) ?? null;
