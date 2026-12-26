// 背景國家模擬、每季「對岸國情簡報」與劇情主線（v0.5 P1）。
// 非玩家國家的數值每季隨機漂移並向起始值回歸；簡報從 data/briefs.js 依條件抽 1–3 句；
// 主線時間軸與多季故事線見 data/storyline.js。全部使用獨立亂數串流 S.sim.rng，不影響事件序列。
import { COUNTRIES } from "../data/countries.js";
import { BRIEF_LINES } from "../data/briefs.js";
import { TIMELINE, ARCS } from "../data/storyline.js";
import { STAT_LABELS, statLabel } from "../data/labels.js";
import { applyEffects, addLog, clamp, quarterOf } from "./state.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { intelMargin, confidenceOf, estimate } from "./intel.js";

export const RIVAL = { taiwan: "china", china: "taiwan", usa: "china", japan: "china" };
export const SIM_KEYS = ["gdp", "stability", "approval", "trade", "readiness"];
/** 每季最多推進幾條故事線（避免同季效果疊太多）。 */
export const MAX_ARC_SCENES = 1;

export const initSim = (seed) => ({ rng: subSeed(seed, "world"), brief: null, used: {}, arcs: {}, headlines: [] });
const sim = (S) => (S.sim ??= initSim(S.rng));
const rint = (S, a, b) => Math.floor(nextFloatOf(sim(S)) * (b - a + 1)) + a;

/** 非玩家國家每季漂移；之後產生簡報。 */
export function advanceWorld(S) {
  const prev = {};
  for (const [id, c] of Object.entries(S.countries)) {
    if (id === S.player) continue;
    prev[id] = Object.fromEntries(SIM_KEYS.map((k) => [k, c[k]]));
    for (const k of SIM_KEYS) {
      let d = rint(S, -3, 3) + Math.sign(COUNTRIES[id][k] - c[k]);
      if (S.tension > 70) d += k === "readiness" ? 1 : k === "gdp" || k === "trade" ? -1 : 0;
      if (S.world < 45 && k === "gdp") d -= 1;
      if (S.phase === "war" && S.player === "taiwan" && id === "china" && ["gdp", "stability", "approval"].includes(k)) d -= 1; // 長期戰爭侵蝕對岸內部（cnPressure 的來源）
      c[k] = clamp(c[k] + d);
    }
  }
  sim(S).brief = makeBrief(S, prev);
}

const hotOf = (S) => (S.phase === "war" ? "war" : S.phase === "blockade" ? "block" : null);
const CALM_AGAIN = 12; // 停火以後三年內，不提參訪、惠台這些太平日子的事
function fits(S, c, x) {
  const hot = hotOf(S);
  if (hot ? x.at !== hot && x.at !== "hot" : x.at) return false; // 圍海、打仗的時候只用寫給那個時候的句子
  if (x.q && !x.q.includes(quarterOf(S.month))) return false;
  if (x.calm && (S.tension >= 70 || (S.wartime?.truceAt != null && S.turn - S.wartime.truceAt < CALM_AGAIN))) return false;
  if (!x.when) return true;
  const v = x.when.key === "tension" ? S.tension : x.when.key === "relation" ? c.relations[S.player] ?? 50 : c[x.when.key];
  return "gte" in x.when ? v >= x.when.gte : v < x.when.lt;
}

/** 先用這一局還沒用過的句子，都用過了就用最久以前的。每抽一句只用一次亂數。 */
function pickLines(S, id, n) {
  const c = S.countries[id], used = (sim(S).used ??= {}), at = (x) => used[x.id] ?? -9, pool = (BRIEF_LINES[id] ?? []).filter((x) => fits(S, c, x)), out = [];
  while (out.length < n && pool.length) {
    const first = Math.min(...pool.map(at)), old = pool.filter((x) => at(x) <= first + 2), x = old[rint(S, 0, old.length - 1)];
    used[x.id] = S.turn;
    out.push(...pool.splice(pool.indexOf(x), 1));
  }
  return out;
}

function makeBrief(S, prev) {
  const rid = RIVAL[S.player], r = S.countries[rid], m = intelMargin(S);
  return {
    margin: m, confidence: confidenceOf(m), // 情報評估：數值為帶誤差的估計
    year: S.year, quarter: quarterOf(S.month), rival: rid, name: r.name,
    stats: SIM_KEYS.map((k) => { const est = estimate(S, r[k], m); return { key: k, label: STAT_LABELS[k], value: est, delta: est - estimate(S, prev[rid][k], m), margin: m }; }),
    items: pickLines(S, rid, rint(S, 1, 3)).map((x) => ({ kind: x.kind, text: x.text })),
    others: ["usa", "japan"].filter((id) => id !== S.player && id !== rid)
      .map((id) => ({ id, name: S.countries[id].name, text: pickLines(S, id, 1)[0]?.text ?? "本季無重大表態。" })),
  };
}

export const briefView = (S) => S.sim?.brief ?? null;

const qIndex = (y, q) => y * 4 + q;
const fxText = (S, fx) => Object.entries(fx).map(([k, d]) => `${k.startsWith("relations.") ? `對${S.countries[k.slice(10)]?.name ?? k.slice(10)}關係` : statLabel(S, k) ?? k} ${d > 0 ? "+" : ""}${d}`).join("、");

/** 本季頭條：主線時間軸節點＋推進故事線（每條一季一幕，每季最多 MAX_ARC_SCENES 條）。至少一則。 */
export function advanceStory(S) {
  const sm = sim(S), y = S.year, q = quarterOf(S.month), now = qIndex(y, q);
  const hot = hotOf(S), heads = TIMELINE.filter((m) => m.year === y && m.quarter === q).map((m) => (hot && m.hot) || m.headline);
  let moved = 0;
  for (const a of ARCS) {
    if (hot || moved >= MAX_ARC_SCENES) break; // 圍海、打仗的時候，平常日子的故事線先停在那一幕
    if (!a.countries.includes(S.player) || now < qIndex(a.start.year, a.start.quarter)) continue;
    const i = sm.arcs[a.id] ?? 0;
    if (i >= a.scenes.length) continue;
    const sc = a.scenes[i];
    const fx = Object.fromEntries(Object.entries(sc.effects).map(([k, d]) => [k === `relations.${S.player}` ? `relations.${RIVAL[S.player]}` : k, Math.sign(d) * Math.ceil(Math.abs(d) / 2)])); // 故事線是背景壓力：資料值減半套用
    applyEffects(S, fx);
    sm.arcs[a.id] = i + 1;
    moved++;
    heads.push(`【${a.title} ${i + 1}/${a.scenes.length}】${sc.headline}（${fxText(S, fx)}）`);
  }
  if (!heads.length) heads.push(sm.brief?.items[0] ? `${sm.brief.name}：${sm.brief.items[0].text}` : "本季無重大政治行事。");
  sm.headlines = heads;
  for (const h of heads) addLog(S, `本季頭條｜${h}`);
  return heads;
}
