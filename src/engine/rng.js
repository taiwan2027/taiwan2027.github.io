// 可存檔的種子亂數（mulberry32）。狀態只是一個 uint32，
// 因此同一個種子 + 同一串操作 = 完全相同的結果，存檔讀回後也能接續。

/** 以 holder.rng 為狀態的亂數。事件系統用 S.rng；民調／憲政／公投各用自己獨立的串流，互不干擾。 */
export function nextFloatOf(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const nextFloat = (S) => nextFloatOf(S);

/** 標準常態亂數（Box–Muller）。 */
export function gaussOf(holder) {
  const u = Math.max(nextFloatOf(holder), 1e-12), v = nextFloatOf(holder);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const randInt = (S, a, b) => Math.floor(nextFloat(S) * (b - a + 1)) + a;
export const pick = (S, arr) => arr[randInt(S, 0, arr.length - 1)];

/** 由主種子與字串導出子串流種子（不消耗主串流，既有存檔的事件序列因此不變）。 */
export function subSeed(seed, label) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < label.length; i++) h = Math.imul(h ^ label.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}
