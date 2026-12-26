// 中國開局的結局：內文照這一局發生過的事挑（src/data/cn_endings.js），尾聲最多三句。不消耗亂數、不改數值。
import { mem, country } from "./state.js";
import { castText } from "./cast.js";
import { subSeed } from "./rng.js";
import { CN_ENDINGS, CN_AFTER } from "../data/cn_endings.js";

/** 結局內文讀得到的事。 */
export function endFacts(S) {
  const c = country(S), m = mem(S), w = S.wartime;
  return { V: S.cn?.V ?? 50, W: S.cn?.W ?? 50, debt: c.fisc?.localDebt ?? 20, r: c.relations.taiwan ?? 0, year: S.year,
    mine: !!w?.mine, quarters: Math.max(1, w?.warTurns ?? 0), war: S.phase === "war", fought: !!w?.warStart,
    flag: (k) => m.flags[k] != null, seen: (id) => !!m.seen[id], did: (id, i) => m.seen[id]?.choice === i };
}
export const cnText = (S, key) => castText(S, CN_ENDINGS[key](endFacts(S)).join("\n\n"));
/** 尾聲：不同題目各一句，最多三句；順序由開局種子決定，每一局不一樣。 */
export function cnAfter(S, id) {
  if (S.player !== "china") return "";
  const f = endFacts(S), used = new Set(), out = [], h = (k) => subSeed(S.cn?.mix ?? 1, `after:${k}`);
  for (const [x] of CN_AFTER.map((x, i) => [x, x.first ? -1 : h(i)]).sort((a, b) => a[1] - b[1])) {
    if (out.length >= 3) break;
    if (used.has(x.t) || (x.rest && id !== "frozen_stalemate") || !x.ok(f)) continue;
    used.add(x.t); out.push(Array.isArray(x.text) ? x.text[h(x.t) % x.text.length] : x.text);
  }
  return out.join("");
}
