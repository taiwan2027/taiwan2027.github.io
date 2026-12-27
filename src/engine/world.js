// 背景國家模擬、每季「對岸國情簡報」與劇情主線（v0.5 P1）。
// 非玩家國家的數值每季隨機漂移並向起始值回歸；簡報從 data/briefs.js 依條件抽 1–3 句；
// 主線時間軸與多季故事線見 data/storyline.js。全部使用獨立亂數串流 S.sim.rng，不影響事件序列。
import { COUNTRIES } from "../data/countries.js";
import { BRIEF_LINES } from "../data/briefs.js";
import { TIMELINE, ARCS, BIG_HEADS, HOT_HEADS, HOT_NEXT } from "../data/storyline.js";
import { STAT_LABELS, statLabel } from "../data/labels.js";
import { applyEffects, addLog, clamp, quarterOf } from "./state.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { intelMargin, confidenceOf, estimate } from "./intel.js";
import { extOf, newlyDeclared } from "./events.js";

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
const BIG_SEASONS = 3; // 最大的那幾個決定做完以後三季，各國先說那件事
const HOT = ["blockade", "war"];
/** 這一次圍上來、打起來以後過了幾季（0 是剛開始那一季）；圍海打仗都用得上的句子，從圍上來那一季算起。 */
const intoHot = (S, at) => S.turn - ((at === "hot" && S.phaseLog?.findLast((x) => HOT.includes(x.to) && !HOT.includes(x.from))?.turn) || S.phaseSince || S.turn);
/** 停火以後過了幾季。 */
const truceAge = (S) => (!hotOf(S) && S.wartime?.truceAt != null ? S.turn - S.wartime.truceAt : Infinity);
const bigAge = (S, id) => { const d = extOf(S, id); return d ? S.turn - d.turn : Infinity; };
/** 剛宣布獨立、宣布統一被拒、施壓沒有成：一年內兩岸沒有太平日子的事可以提。 */
const soured = (S) => newlyDeclared(S) || ["declare_unification", "cn_regime_pressure"].some((id) => extOf(S, id)?.end === "no" && bigAge(S, id) <= 4);
function fits(S, c, x) {
  const hot = hotOf(S);
  if (x.player && x.player !== S.player) return false;
  if (x.ext && !(bigAge(S, x.ext[0]) <= BIG_SEASONS && x.ext.includes(extOf(S, x.ext[0]).end, 1))) return false;
  if (x.truce && truceAge(S) !== x.truce) return false;
  if (x.at !== "any" && (hot ? x.at !== hot && x.at !== "hot" : x.at)) return false; // 圍海、打仗的時候只用寫給那個時候的句子
  if (x.into && !(intoHot(S, x.at) >= x.into[0] && intoHot(S, x.at) <= (x.into[1] ?? 99))) return false;
  if (x.q && !x.q.includes(quarterOf(S.month))) return false;
  if (x.calm && (S.tension >= 70 || soured(S) || (S.wartime?.truceAt != null && S.turn - S.wartime.truceAt < CALM_AGAIN))) return false;
  if (!x.when) return true;
  const v = x.when.key === "tension" ? S.tension : x.when.key === "relation" ? c.relations[S.player] ?? 50 : c[x.when.key];
  return "gte" in x.when ? v >= x.when.gte : v < x.when.lt;
}

/** 第一句先說剛做完的大決定、剛停下來的那場仗（一句只說一次）；其餘先用這一局還沒用過的句子，都用過了就用最久以前的。每抽一句只用一次亂數。 */
function pickLines(S, id, n, draw = rint) {
  const c = S.countries[id], used = (sim(S).used ??= {}), at = (x) => used[x.id] ?? -9, all = (BRIEF_LINES[id] ?? []).filter((x) => fits(S, c, x)), out = [];
  const big = all.filter((x) => x.truce || (x.ext && used[x.id] == null)), pool = all.filter((x) => !x.ext && !x.truce);
  while (out.length < n && pool.length) {
    const first = Math.min(...pool.map(at)), old = !out.length && big.length ? big : pool.filter((x) => at(x) <= first + 2), x = old[draw(S, 0, old.length - 1)];
    used[x.id] = S.turn;
    out.push(x);
    if (pool.includes(x)) pool.splice(pool.indexOf(x), 1);
  }
  return out;
}

const itemsOf = (S, n, draw) => pickLines(S, RIVAL[S.player], n, draw).map((x) => ({ kind: x.kind, text: x.text }));
const othersOf = (S, draw) => ["usa", "japan"].filter((id) => id !== S.player && id !== RIVAL[S.player])
  .map((id) => ({ id, name: S.countries[id].name, text: pickLines(S, id, 1, draw)[0]?.text ?? "本季無重大表態。" }));

function makeBrief(S, prev) {
  const rid = RIVAL[S.player], r = S.countries[rid], m = intelMargin(S);
  return {
    hot: hotOf(S), // 寫這一份的時候，是平常、圍海還是打仗
    margin: m, confidence: confidenceOf(m), // 情報評估：數值為帶誤差的估計
    year: S.year, quarter: quarterOf(S.month), rival: rid, name: r.name,
    stats: SIM_KEYS.map((k) => { const est = estimate(S, r[k], m); return { key: k, label: STAT_LABELS[k], value: est, delta: est - estimate(S, prev[rid][k], m), margin: m }; }),
    items: itemsOf(S, rint(S, 1, 3)),
    others: othersOf(S),
  };
}

export const briefView = (S) => S.sim?.brief ?? null;

const qIndex = (y, q) => y * 4 + q;
const fxText = (S, fx) => Object.entries(fx).map(([k, d]) => `${k.startsWith("relations.") ? `對${S.countries[k.slice(10)]?.name ?? k.slice(10)}關係` : statLabel(S, k) ?? k} ${d > 0 ? "+" : ""}${d}`).join("、");

/** 上一季做了最大的那幾個決定：這一季的頭條先說它。 */
function bigHead(S) {
  for (const [id, ends] of Object.entries(BIG_HEADS[S.player] ?? {})) if (bigAge(S, id) === 1) return ends[extOf(S, id).end];
  return null;
}

const NEXT = new Set(Object.values(HOT_NEXT).flatMap((v) => Object.values(v).flat()));
/** 圍了、打了一季以後，和停火以後的一年：每一季先說的那一則。 */
function nextHead(S) {
  const t = HOT_NEXT[S.player], hot = hotOf(S), n = hot ? S.turn - (S.phaseSince ?? S.turn) : truceAge(S);
  if (!t || !(n >= 1)) return null;
  if (!hot) return (n === 1 && sim(S).truce === S.wartime.truceAt ? t.after : t.truce[n - 1]) ?? null;
  const again = Math.max(0, (S.phaseLog ?? []).filter((x) => x.to === S.phase).length - 1), list = t[hot]; // 第幾次圍、第幾次打
  return n > list.length ? null : list[(n - 1 + again * 3) % list.length];
}
/** 這一季（或上一季結算以後）船退了、沒有打起來：說一次。 */
function liftHead(S) {
  const at = S.phaseLog?.findLast((x) => x.from === "blockade" && x.to !== "war")?.turn;
  if (at == null || hotOf(S) || S.turn - at > 1 || sim(S).lift === at) return null;
  sim(S).lift = at;
  return HOT_NEXT[S.player]?.lift ?? null;
}

/** 停火是政府談成的（在野的時候，排事件時就決定了）：這一季就先說，下一季換另一則。 */
function truceHead(S) {
  if (hotOf(S) || S.wartime?.truceAt !== S.turn || sim(S).truce === S.turn) return null;
  sim(S).truce = S.turn;
  return HOT_NEXT[S.player]?.truce[0] ?? null;
}

/** 本季頭條：剛做完的大決定＋圍海、打仗、停火的消息＋主線時間軸節點＋推進故事線（每條一季一幕，每季最多 MAX_ARC_SCENES 條）。至少一則。 */
export function advanceStory(S) {
  const sm = sim(S), y = S.year, q = quarterOf(S.month), now = qIndex(y, q);
  const hot = hotOf(S), heads = TIMELINE.filter((m) => m.year === y && m.quarter === q).map((m) => (hot ? m.hot : S.wartime?.truceAt != null && S.turn - S.wartime.truceAt < CALM_AGAIN && m.truce) || m.headline);
  heads.unshift(...[bigHead(S), liftHead(S) ?? nextHead(S)].filter(Boolean));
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

/** 簡報和頭條寫好以後，這一季船才圍上來、或才開打：句子換成那個時候的，頭條先說這件事；船才退的、才停火的，頭條先說這個。挑句子不動 S.sim 的亂數。 */
export function newsNow(S) {
  const sm = sim(S), b = sm.brief, hot = hotOf(S);
  const plain = b && `${b.name}：${b.items[0]?.text}`, rest = (h) => h !== plain && !NEXT.has(h), gone = b && (truceHead(S) ?? liftHead(S));
  if (gone) { sm.headlines = [gone, ...sm.headlines.filter(rest)]; addLog(S, `本季頭條｜${gone}`); }
  if (!b || !hot || b.hot === hot || b.hot === "war") return;
  let k = 0; const draw = (T, lo, hi) => lo + (subSeed(sm.rng, `news${k++}`) % (hi - lo + 1));
  const turned = new Map(TIMELINE.flatMap((m) => [[m.headline, m.hot], [m.truce, m.hot]]));
  Object.assign(b, { hot, items: itemsOf(S, b.items.length, draw), others: othersOf(S, draw) });
  const head = HOT_HEADS[S.player]?.[hot];
  sm.headlines = [...(head ? [head] : []), ...sm.headlines.filter(rest).map((h) => turned.get(h) ?? h)];
  if (head) addLog(S, `本季頭條｜${head}`);
}
