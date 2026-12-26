// v0.5 情報與反情報（國家層級抽象）：四項能力量表、每季預算分配、情報迷霧、事件鏈、影響力布局。
// 內容界線：只模擬「能力高低 → 誤差、曝光機率、政治後果」，不描述任何蒐集手法或技術操作；案件一律虛構。
// 亂數使用 S.sim 串流（與背景國家模擬共用），不影響事件主亂數。
import { country, addLog, applyEffects, recordChoice, ok, fail } from "./state.js";
import { nextFloatOf } from "./rng.js";
import { RIVAL } from "./world.js";
import { requirePower } from "./roles.js";

export const INTEL_KEYS = ["collection", "counter", "cyber", "vetting"];
export const INTEL_LABELS = { collection: "情報蒐集", counter: "反情報", cyber: "網路防護", vetting: "人員安全審查" };
export const INTEL_START = {
  taiwan: { collection: 45, counter: 45, cyber: 50, vetting: 40 },
  china: { collection: 60, counter: 65, cyber: 60, vetting: 60 },
  usa: { collection: 80, counter: 70, cyber: 75, vetting: 70 },
  japan: { collection: 55, counter: 50, cyber: 55, vetting: 50 },
};
/** 每項每季投入 0–3 點財政；合計上限。 */
export const ALLOC_MAX = 3, ALLOC_TOTAL_MAX = 8;
export const DEFAULT_ALLOC = { collection: 1, counter: 1, cyber: 1, vetting: 1 };

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (S) => nextFloatOf(S.sim);

export function initIntel(S) {
  for (const [id, c] of Object.entries(S.countries)) c.intel = { ...INTEL_START[id] };
  S.intelAlloc = { ...DEFAULT_ALLOC };
  S.infil = { level: 0, exposure: 0 };     // 玩家（中國）對對岸的影響力布局
  S.rivalInfil = 20;                       // 對岸（AI）對玩家的影響力布局（抽象等級）
}

/** 估計誤差（±）：情報蒐集越高越小；中國開局，會議室越聽不到真話，看對岸越不準。 */
export const intelMargin = (S) => clampN(Math.round(14 - (country(S).intel?.collection ?? 45) / 8 + (S.player === "china" ? Math.max(0, 50 - (S.cn?.V ?? 50)) / 8 : 0)), 2, 14);
export const confidenceOf = (m) => (m <= 4 ? "高" : m <= 8 ? "中" : "低");

/** 帶誤差的估計值（每季固定，存在簡報裡）。 */
export const estimate = (S, v, m) => clampN(Math.round(v + (rnd(S) * 2 - 1) * m * 0.7), 0, 100);

/** 每季財政成本：前 2 點已含在固定支出，之後每 2 點 = 1 點財政。 */
export const intelCost = (a) => Math.ceil(Math.max(0, INTEL_KEYS.reduce((x, k) => x + (a[k] ?? 0), 0) - 2) / 2);

export function setIntelAlloc(S, alloc) {
  const pw = requirePower(S, "intel");
  if (!pw.ok) return pw;
  const a = Object.fromEntries(INTEL_KEYS.map((k) => [k, clampN(Math.round(alloc[k] ?? 0), 0, ALLOC_MAX)]));
  if (INTEL_KEYS.reduce((x, k) => x + a[k], 0) > ALLOC_TOTAL_MAX) return fail(`每季情報預算合計最多 ${ALLOC_TOTAL_MAX} 點。`);
  S.intelAlloc = a;
  return ok({ toast: "已調整下一季的情報預算分配。" });
}

/** 行動上的直接能力變化（actions 的 intel 欄位）與影響力布局（special: infil_build / infil_withdraw）。 */
export function applyIntelFx(S, def) {
  const c = country(S);
  for (const [k, d] of Object.entries(def.intel ?? {})) if (k in c.intel) c.intel[k] = clampN(c.intel[k] + d, 0, 100);
  if (def.special === "infil_build") {
    const target = S.countries[RIVAL[S.player]];
    S.infil.level = clampN(S.infil.level + 8, 0, 100);
    S.infil.exposure = clampN(S.infil.exposure + 4 + (target.intel?.counter ?? 50) / 20, 0, 100);
    return `影響力等級 ${S.infil.level}／曝光風險 ${Math.round(S.infil.exposure)}`;
  }
  if (def.special === "infil_withdraw") {
    S.infil.level = clampN(S.infil.level - 20, 0, 100);
    S.infil.exposure = clampN(S.infil.exposure - 20, 0, 100);
    return `影響力等級 ${S.infil.level}`;
  }
  return "";
}

const queue = (S, id) => { const m = country(S).mem; if (!m.queue.some((q) => q.event === id)) m.queue.push({ event: id, due: S.turn + 1 }); }; // 下一季處理，不擠掉本季的行事曆事件
const seenRecently = (S, id, turns) => (country(S).mem.seen[id]?.turn ?? -99) >= S.turn - turns;

/** 每季：預算、能力向投入收斂、副作用、事件排入、影響力布局的效果與曝光。 */
export function intelTick(S) {
  const c = country(S), a = S.intelAlloc ?? DEFAULT_ALLOC, rival = RIVAL[S.player];
  const cost = intelCost(a);
  const paid = c.budget >= cost;
  if (paid) applyEffects(S, { budget: -cost });
  for (const k of INTEL_KEYS) {
    const target = 25 + (paid ? a[k] : 0) * 20;
    c.intel[k] = clampN(Math.round(c.intel[k] + (target - c.intel[k]) / 3), 0, 100);
  }
  // 代價：審查與反情報投入過高 → 公民自由與合法性成本；蒐集投入高 → 對岸關係受損
  if (a.vetting >= 2) applyEffects(S, { legitimacy: -1 });
  if (a.counter >= 3) applyEffects(S, { stability: 1, legitimacy: -1 });
  if (a.collection >= 2) applyEffects(S, { [`relations.${rival}`]: -1 });

  // 事件（每季最多一件）
  const tw = S.player === "taiwan", m = intelMargin(S);
  const candidates = [];
  if (S.tension >= 45) candidates.push(["intel_false_alarm", m / 60]);
  if (tw) {
    S.rivalInfil = clampN(S.rivalInfil + 2 - c.intel.counter / 40, 0, 100);
    candidates.push(["intel_spy_case", (c.intel.counter / 100) * (S.rivalInfil / 100) * 0.6]);
    candidates.push(["intel_leak", ((100 - c.intel.cyber) / 100) * 0.08]);
    if (c.intel.vetting < 40) candidates.push(["intel_ally_hesitation", 0.1]);
    if (a.vetting >= 3 || a.counter >= 3) candidates.push(["intel_wrongful_case", 0.15]);
    if (seenRecently(S, "intel_spy_case", 1)) candidates.push(["intel_blame_game", 0.5]);
    if (c.intel.counter >= 70) candidates.push(["intel_law_dispute", 0.08]);
  } else candidates.push(["cn_intel_spy_case", (c.intel.counter / 100) * 0.12]);
  // 情報可信度影響劇情：高 → 提前預警（多一個降溫對策）；低 → 誤判
  const calmish = ["peace", "crisis"].includes(S.phase ?? "peace");
  // 機率隨蒐集能量連續變化：投入越多越常提前預警，投入越少越常誤判（預設投入約各 7%）
  const col = c.intel.collection;
  if (col >= 45 && calmish && S.tension >= 35) candidates.unshift(["intel_early_warning", (col - 35) / 150]);
  if (col <= 50 && S.tension >= 35) candidates.unshift(["intel_misjudgment", (60 - col) / 150]);
  for (const [id, p] of candidates) if (!seenRecently(S, id, 4) && rnd(S) < p) { queue(S, id); break; }

  // 中國玩家的影響力布局：等級 ≥ 40 逐季改變對岸態度；曝光機率隨對岸反情報與累積曝光風險上升
  if (!tw && S.infil.level > 0) {
    const t = S.countries.taiwan;
    if (S.infil.level >= 40) { c.relations.taiwan = clampN(c.relations.taiwan + 1, 0, 100); t.legitimacy = clampN(t.legitimacy - 1, 0, 100); }
    const risk = (S.infil.exposure / 100) * ((t.intel?.counter ?? 45) / 100 + 0.2);
    if (rnd(S) < risk * 0.5) {
      S.infil.level = Math.round(S.infil.level / 2); S.infil.exposure = 0;
      applyEffects(S, { "relations.taiwan": -8, world: -2 });
      queue(S, "infil_exposed");
      addLog(S, "影響力布局遭對岸揭露，相關往來被迫中止。");
      recordChoice(S, "影響力布局遭揭露");
    }
  }
}

export function intelView(S) {
  const c = country(S), m = intelMargin(S);
  return {
    gauges: INTEL_KEYS.map((k) => ({ key: k, label: INTEL_LABELS[k], value: c.intel?.[k] ?? 0, alloc: S.intelAlloc?.[k] ?? 0 })),
    margin: m, confidence: confidenceOf(m), infil: S.player === "china" ? S.infil : null,
    rivalInfil: S.player === "taiwan" ? S.rivalInfil : null,
  };
}

/** 中國開局看到的「台北想做什麼」：平時依誰執政而不同。 */
const TAIPEI_CALM = { hc: "維持現狀，先找美日背書，再談交流的條件", ca: "恢復直航和對話，但不碰統一的時間表", xs: "先談小三通和海上救難，兩邊都不想得罪" };
const taipeiIntent = (S, ph, t) => ph === "war" ? "守住補給線，等外援，也在找停火的說法" : ph === "blockade" ? "靠存糧和護航撐下去，把每一天拍給全世界看"
  : t >= 70 ? "提早召集後備，要美國和日本把話說清楚" : t >= 50 ? "加買防空和無人機，海巡多派一倍的船" : TAIPEI_CALM[S.cn?.tw?.party] ?? "維持現狀，不先升高";
/** 對方意圖（國情簡報用）：情報可信度低時看不到。 */
export function rivalIntent(S) {
  const conf = confidenceOf(intelMargin(S)), t = S.tension, ph = S.phase ?? "peace";
  if (conf === "低") return "不明（情報可信度低）";
  const text = S.player === "china" ? taipeiIntent(S, ph, t) : ph === "war" ? "持續作戰，同時尋找談判籌碼" : ph === "blockade" ? "以封鎖施壓換取讓步" : t >= 70 ? "準備升高軍事施壓（封鎖演練級別）"
    : t >= 50 ? "加強灰色地帶與經濟施壓" : t >= 35 ? "維持施壓、避免升級" : "以交流與經濟誘因為主";
  return conf === "中" ? `可能${text}` : text;
}
