// 民調系統。
// 每個國家有「真實民意」c.polls.truth（隱藏）與「民調顯示值」c.polls.shown（含抽樣誤差與非抽樣誤差）。
// 事件條件 { "poll": ... } 只讀顯示值；選舉與公投結果才讀真實值。
// 本模組使用 c.polls.rng（各國獨立串流），不消耗 S.rng。
import {
  POLL_DEFS, POLL_GROUPS, POLL_INIT, POLL_ISSUES, POLL_TIERS, ROUTINE_POLL, COMMISSIONED_NON_SAMPLING,
  POLL_HISTORY_CAP, START,
} from "../data/politics.js";
import { STANCE_START, STANCE_REAL } from "../data/yearlyPoll.js";
import { OPP_GROWTH } from "../data/goals.js";
import { gaussOf, subSeed } from "./rng.js";
import { country, addLog, ok, fail } from "./state.js";

const clampF = (v, lo = 0.5, hi = 99.5) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;

export const groupOf = (issue) => POLL_DEFS[issue]?.group ?? null;
export const issuesOf = (id) => POLL_ISSUES[id] ?? [];

export function initPolls(S, id, c) {
  c.polls = {
    rng: subSeed(S.rng, "polls:" + id),
    truth: { ...(POLL_INIT[id] ?? {}), ...(id === "taiwan" && S.player === "taiwan" ? STANCE_START : {}) }, // 台灣局的統獨從公開學術民調 2026 年 6 月的數字開始
    shown: {},      // issue → 最新一筆 { turn, year, month, value, margin, n, kind }
    history: {},    // issue → 依時間排序的陣列（UI 畫折線用）
    commissioned: {}, // 議題或群組 → 最近一次委託的回合（每回合每題最多一次）
  };
}

/** 真實值（隱藏）：政府支持率即國家數值 approval。 */
export function truthOf(c, issue) {
  return issue === "govApproval" ? c.approval : c.polls?.truth?.[issue];
}

/** 95% 信賴水準的誤差（百分點）＝ 抽樣誤差 ⊕ 非抽樣誤差。以觀測值 p̂ 計算，不洩漏真值。 */
export function marginOfError(valuePct, n, nonSampling = 0) {
  const p = Math.max(0.01, Math.min(0.99, valuePct / 100));
  return 1.96 * Math.hypot(Math.sqrt((p * (1 - p)) / n) * 100, nonSampling);
}

// ───────── 真實民意的漂移 ─────────
const drift = (c, key, anchor, rate, sd) => {
  const t = c.polls.truth;
  t[key] = clampF(t[key] + (anchor - t[key]) * rate + gaussOf(c.polls) * sd, 1, 99);
};

/** 每回合更新真實民意（只更新玩家目前控制的國家，與其他系統一致）。 */
export function advanceOpinion(S, c = country(S)) {
  const id = S.player, t = c.polls.truth, init = POLL_INIT[id] ?? {};
  const tension = S.tension - 45;
  if (id === "taiwan") {
    drift(c, "defenseSpending", init.defenseSpending + tension * 0.35, 0.06, 0.5);
    drift(c, "chinaDeter", init.chinaDeter + tension * 0.25 - (c.relations.china - 28) * 0.1, 0.06, 0.5);
    drift(c, "chinaEngage", init.chinaEngage - tension * 0.2 + (c.relations.china - 28) * 0.25, 0.06, 0.5);
    drift(c, "usaTrust", 0.85 * c.relations.usa + 5, 0.08, 0.4);
    // 國家定位傾向：緩慢回歸基準，事件造成的位移（opinion.*）要數十個月才會消退
    drift(c, "independence", S.mood?.ind ?? STANCE_START.independence, 0.025, 0.3);
    drift(c, "unification", S.mood?.uni ?? STANCE_START.unification, 0.025, 0.15);
    t.statusQuo = 100 - t.independence - t.unification;
    // 政黨支持度：執政黨隨政府表現，其餘依序補位；總和 100
    const pp = S.politics?.presidentParty ?? START.presidentParty;
    const govShare = 20 + 0.45 * c.approval;
    let target;
    if (pp === "xs") { const rest = (100 - govShare - 4) / 2; target = { xs: govShare, hc: rest, ca: rest, ot: 4 }; }
    else {
      const third = Math.max(5, Math.min(22, 9 + (50 - c.approval) * 0.12)), other = pp === "hc" ? "ca" : "hc";
      target = { [pp]: govShare, xs: third, ot: 4 };
      target[other] = Math.max(8, 100 - govShare - third - 4);
    }
    const cc = S.caucus, grow = OPP_GROWTH[cc?.party]; // 玩家在野：本黨支持度看黨團表現
    if (grow && cc.party !== pp) target[cc.party] = Math.max(3, target[cc.party] + grow.base - Math.max(0, 50 - c.approval) * grow.leak + cc.momentum * grow.momentum + (cc.influence - 40) * grow.influence);
    const lean = clampF((t.independence - STANCE_START.independence) * 0.1, -2, 2); // 統獨立場移動也會帶動政黨支持
    target.hc += lean; target.ca = Math.max(3, target.ca - lean);
    for (const p of ["hc", "ca", "xs", "ot"]) drift(c, "vote_" + p, target[p], 0.08, 0.35);
    normalizeGroup(t, POLL_GROUPS.vote);
  } else {
    if ("defenseSpending" in t) drift(c, "defenseSpending", init.defenseSpending + tension * 0.3, 0.06, 0.5);
    if ("chinaHard" in t) drift(c, "chinaHard", init.chinaHard + tension * 0.2 - (c.relations.china - 35) * 0.1, 0.06, 0.5);
    if ("taiwanSupport" in t) drift(c, "taiwanSupport", init.taiwanSupport + (c.relations.taiwan - 75) * 0.2, 0.06, 0.5);
  }
}

function normalizeGroup(obj, keys) {
  const sum = keys.reduce((a, k) => a + obj[k], 0);
  for (const k of keys) obj[k] = (obj[k] * 100) / sum;
}

// ───────── 抽樣與紀錄 ─────────
/** 對真值抽一次樣：回傳含抽樣誤差與非抽樣誤差的觀測值（百分比）。 */
export function samplePercent(c, truth, n, nonSampling) {
  const p = truth / 100;
  const se = Math.sqrt((p * (1 - p)) / n) * 100;
  return clampF(truth + gaussOf(c.polls) * Math.hypot(se, nonSampling));
}

function record(S, c, issue, value, n, kind, nonSampling) {
  const entry = { turn: S.turn, year: S.year, month: S.month, value: round1(value), margin: round1(marginOfError(value, n, nonSampling)), n, kind };
  const h = (c.polls.history[issue] ??= []);
  // 同一回合同一題：以較精確（樣本較大）的一筆為準
  if (h.length && h.at(-1).turn === S.turn) {
    if (entry.n >= h.at(-1).n) h[h.length - 1] = entry;
  } else h.push(entry);
  if (h.length > POLL_HISTORY_CAP) h.splice(0, h.length - POLL_HISTORY_CAP);
  c.polls.shown[issue] = h.at(-1);
  return entry;
}

/** 對一題（或整個群組）抽樣並記錄。群組內各項抽樣後重新正規化，使加總為 100。 */
function pollIssues(S, c, issues, n, kind, nonSampling) {
  const raw = Object.fromEntries(issues.map((i) => [i, samplePercent(c, truthOf(c, i), n, nonSampling)]));
  if (kind === "routine" && S.cn && c === country(S) && "govApproval" in raw) raw.govApproval = clampF(raw.govApproval + Math.max(0, 55 - S.cn.V) * 0.3); // 北京：會議室越聽不到真話，報上來的民心越好看；派人去問才是原來的數字
  const g = groupOf(issues[0]);
  if (g && issues.length > 1) {
    const sum = Object.values(raw).reduce((a, b) => a + b, 0);
    for (const i of issues) raw[i] = (raw[i] * 100) / sum;
  }
  return Object.fromEntries(issues.map((i) => [i, record(S, c, i, raw[i], n, kind, nonSampling)]));
}

/** 每回合的例行民調（免費、n=500）。 */
export function runRoutinePolls(S, c = country(S)) {
  const id = Object.keys(S.countries).find((k) => S.countries[k] === c);
  const done = new Set();
  for (const issue of issuesOf(id)) {
    const g = groupOf(issue);
    if (g === "stance" && c.polls.shown[issue] && S.player === "taiwan") continue; // 統獨只看每年第三季的年度民意調查（src/engine/yearlyPoll.js）
    if (g) { if (done.has(g)) continue; done.add(g); pollIssues(S, c, POLL_GROUPS[g], ROUTINE_POLL.n, "routine", ROUTINE_POLL.nonSampling); }
    else pollIssues(S, c, [issue], ROUTINE_POLL.n, "routine", ROUTINE_POLL.nonSampling);
  }
}

export function advancePolls(S) {
  const c = country(S);
  advanceOpinion(S, c);
  runRoutinePolls(S, c);
}

export const GROUP_LABELS = { vote: "政黨支持度" };

/**
 * 玩家委託民調：花財政能力換取較小的誤差。同一議題（群組）每回合最多一次。
 * issue 可以是單一議題，或群組名稱（"stance"＝獨立／維持現狀／統一，"vote"＝政黨支持）：
 * 群組一次調查、只花一次費用，三項結果重新正規化為合計 100，並回傳與調查前顯示值的變化。
 */
export function commissionPoll(S, issue, tier = "standard") {
  const c = country(S), t = POLL_TIERS[tier];
  const isGroup = issue in POLL_GROUPS;
  if (issue === "stance" || groupOf(issue) === "stance") return fail("統獨立場改看每年第三季的年度民意調查，不另外委託。");
  const g = isGroup ? issue : groupOf(issue), key = g ?? issue;
  const issues = g ? POLL_GROUPS[g] : [issue];
  if ((!isGroup && !POLL_DEFS[issue]) || !t) return fail("無效的民調議題或規格。");
  if (!issues.every((i) => issuesOf(S.player).includes(i))) return fail("此國家沒有這個民調議題。");
  if (c.polls.commissioned[key] === S.turn) return fail("本回合已委託過這項民調，下回合再調查。");
  if (c.budget < t.cost) return fail(`財政能力不足，無法委託民調，還差 ${Math.ceil(t.cost - c.budget)}。`);
  const before = Object.fromEntries(issues.map((i) => [i, c.polls.shown[i]?.value ?? null]));
  c.budget -= t.cost;
  c.polls.commissioned[key] = S.turn;
  const res = pollIssues(S, c, issues, t.n, "commissioned", COMMISSIONED_NON_SAMPLING);
  const results = Object.fromEntries(issues.map((i) => [i, { ...res[i], label: POLL_DEFS[i].label, change: before[i] == null ? null : round1(res[i].value - before[i]) }]));
  const line = issues.map((i) => `${POLL_DEFS[i].label} ${res[i].value}%（±${res[i].margin}）`).join("、");
  if (S.player === "china") { // 派人去問：報上來的和問到的差多少，一眼就看得出來
    const name = issue === "govApproval" ? "民心" : "贊成多花錢在國防的人", r = res[issue], was = before[issue], gap = was == null ? 0 : Math.round(was - r.value);
    const say = `派人去問${name}：${r.value}%（±${r.margin}）。${was == null ? "" : `報上來的是 ${was}%${gap >= 6 ? "，差了一大截" : ""}。`}`;
    addLog(S, say);
    return ok({ toast: say, result: r, results });
  }
  addLog(S, `委託「${t.label}」${isGroup ? `｜${GROUP_LABELS[g]}` : ""}：${line}，n=${res[issues[0]].n}。`);
  const e = res[isGroup ? issues[0] : issue];
  return ok({ toast: isGroup ? `${GROUP_LABELS[g]}：${line}` : `${POLL_DEFS[issue].label}：${e.value}%（±${e.margin}，n=${e.n}）`, result: e, results });
}

// ───────── 讀取（事件條件、UI）─────────
/** 最近一筆「民調顯示值」；沒有此議題回傳 null（事件條件因此不成立）。 */
export function pollValue(S, issue) {
  const e = country(S).polls?.shown?.[issue];
  return e ? e.value : null;
}
export const pollEntry = (S, issue) => country(S).polls?.shown?.[issue] ?? null;
export const pollSeries = (S, issue) => country(S).polls?.history?.[issue] ?? [];

/** 近 k 筆的趨勢（百分點／月，最小平方斜率）；資料不足回傳 0。 */
export function pollTrend(S, issue, k = 6) {
  const h = pollSeries(S, issue).slice(-k);
  if (h.length < 3) return 0;
  const n = h.length, mx = (n - 1) / 2, my = h.reduce((a, e) => a + e.value, 0) / n;
  let num = 0, den = 0;
  h.forEach((e, i) => { num += (i - mx) * (e.value - my); den += (i - mx) ** 2; });
  return den ? num / den : 0;
}

/** 回傳給 UI 的議題清單。 */
export function pollView(S) {
  return issuesOf(S.player).map((issue) => {
    const e = pollEntry(S, issue);
    return { issue, label: POLL_DEFS[issue].label, group: groupOf(issue), entry: e, series: pollSeries(S, issue), trend: pollTrend(S, issue) };
  });
}
