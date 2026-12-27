// 那一頭：每季一、兩句，寫海峽另一頭的人這一季在做什麼，或他們怎麼看你上一季的決定。
// 內容在 src/data/serial.js。只給畫面看：不改任何數值，也不消耗遊戲的亂數。
import { mem, quarterOf } from "./state.js";
import { EVENT_MAP, checkAll, extOf, titleOf } from "./events.js";
import { rebuilding } from "./postwar.js";
import { subSeed } from "./rng.js";
import { SERIAL } from "../data/serial.js";
import { ACTIONS } from "../data/actions.js";

export const SERIAL_MAX = 2;
/** 停火後幾季之內，先說停火以後的事。 */
const AFTER_WINDOW = 10;
const yq = (t) => { const [y, q] = t.split("-").map(Number); return y * 4 + q; };
/** seen：看過的句子；now：這一季的（id，和它回應的那件事）；keys：上一季出現過的線。 */
export const serialOf = (S) => (S.serial ??= { mix: subSeed(S.sim?.rng ?? S.rng, "serial"), seen: {}, now: [], keys: [] });

/** 上一季處理完的事，和當時的選擇；在野時另外對到政府在那件事上的選擇。 */
function lastQuarter(S) {
  return Object.entries(mem(S).seen).filter(([, x]) => x.turn === S.turn - 1 && x.choice != null && !x.brief).flatMap(([id, x]) => {
    const src = EVENT_MAP[id]?.scene?.gov;
    return [{ id, from: id, pick: x.choice }, ...(src ? [{ id: src, from: id, pick: S.story?.gov?.[src] }] : [])];
  });
}

/** 上一季做的正是這個大決定，結果也對得上。 */
const bigNow = (S, x) => { const d = x.ext && extOf(S, x.ext); return !!d && d.turn === S.turn - 1 && x.end.includes(d.end) && checkAll(S, x.if); };

/** 這一季船才圍上來、才開打（自己先動手的，是上一季按下去的）：上一季那件平常日子的事，這時候傳過去已經沒有人在聽。 */
const HOT = ["blockade", "war"], PUSH = ["open_conflict", "declare_independence", "declare_unification"];
const turned = (S) => HOT.includes(S.phase) && !HOT.includes(S.phaseLog?.at(-1)?.from) && (S.phaseSince === S.turn || (S.phaseSince === S.turn - 1 && PUSH.some((id) => extOf(S, id)?.turn === S.phaseSince)));

/** 每季結算：挑出這一季的句子。先看上一季的決定有沒有傳到那一頭（最大的那幾個決定排第一），再接那邊的人的日子。 */
export function serialTick(S) {
  const rows = SERIAL[S.player], s = serialOf(S);
  if (!rows) return (s.now = []);
  const said = new Set(rows.filter((x) => x.told && s.seen[x.id]).map((x) => x.told));
  const now = S.year * 4 + quarterOf(S.month), order = (x) => subSeed(s.mix, x.id), free = rows.filter((x) => !s.seen[x.id] && !said.has(x.told) && !said.has(x.skip) && (!x.needs || said.has(x.needs)));
  const done = lastQuarter(S), out = [];
  const big = free.find((x) => bigNow(S, x)), echo = big ? { x: big, by: { from: big.ext } } : (turned(S) ? [] : free).filter((x) => x.ev).map((x) => ({ x, by: done.find((d) => x.ev.includes(d.id) && (x.pick == null || x.pick.includes(d.pick))) }))
    .filter(({ x, by }) => by && checkAll(S, x.if)).sort((p, q) => order(p.x) - order(q.x))[0];
  if (echo) out.push({ id: echo.x.id, by: echo.by.from });
  const fits = (x) => !x.ev && (!x.swap || S.cn?.tw.from === S.year && x.swap.includes(S.cn.tw.no)) && checkAll(S, x.if);
  const since = rebuilding(S) ? S.turn - S.wartime.truceAt : null;
  const line = (x) => !!x.from && yq(x.from) <= now && now <= yq(x.to);
  const into = S.phase === "war" ? S.turn - (S.wartime?.warStart ?? S.turn) : 0; // 開打以後過了幾季
  const pools = S.phase === "war" ? [(x) => x.war && into >= (x.min ?? 0) && into <= (x.max ?? 99)] : S.phase === "blockade" ? [(x) => x.block, line] : since != null && since <= AFTER_WINDOW ? [(x) => x.after && x.after[0] <= since && since <= (x.after[1] ?? AFTER_WINDOW), line] : [line];
  const list = pools.map((p) => free.filter((x) => p(x) && fits(x))).find((l) => l.length) ?? [];
  list.sort((p, q) => (s.keys.includes(p.key) ? 1 : 0) - (s.keys.includes(q.key) ? 1 : 0) || (p.to && q.to ? yq(p.to) - yq(q.to) : 0) || (p.after && q.after ? p.after[0] - q.after[0] : 0) || (p.max ?? 99) - (q.max ?? 99) || order(p) - order(q));
  const ending = (x) => x.to && yq(x.to) - now <= 1; // 快過期的，和開頭那一年：多放一句
  for (const x of list) {
    if (out.length >= SERIAL_MAX) break;
    const lines = out.filter((o) => !o.by).length;
    if (lines && !(ending(x) || S.year === 2027)) break;
    if (lines && out.some((o) => rows.find((r) => r.id === o.id).key === x.key)) continue;
    out.push({ id: x.id });
  }
  for (const o of out) s.seen[o.id] = S.turn;
  s.keys = out.map((o) => rows.find((r) => r.id === o.id).key).filter(Boolean);
  return (s.now = out);
}

/** 給畫面看：地方、內文，和它回應的是哪一件事。 */
export function serialView(S) {
  const rows = SERIAL[S.player] ?? [];
  return (S.serial?.now ?? []).map((o) => ({ row: rows.find((r) => r.id === o.id), by: o.by ? ACTIONS.find((a) => a.id === o.by)?.label ?? titleOf(S, o.by) : null })).filter((v) => v.row)
    .map(({ row, by }) => ({ at: row.at, text: row.text, by }));
}
