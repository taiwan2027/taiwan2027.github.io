// 停火後的重建：把戰爭造成的缺口一季一季補回來。分三塊：經濟與家園、社會與民心、國軍。
// 平時就會慢慢恢復；總統的重建行動、在野黨團的監督與預算支持，會讓那一塊恢復得更快。依據見 docs/REALITY.md 第六節。
import { country, addLog, applyEffects } from "./state.js";
import { roleOf } from "./roles.js";
import { applyStock, supplyFromStocks } from "./supply.js";

export const REBUILD = {
  home: { label: "經濟與家園", base: 0.04, step: 0.02 },
  society: { label: "社會與民心", base: 0.05, step: 0.02 },
  army: { label: "國軍", base: 0.025, step: 0.02 }, // 沒有特別投入時，補回一半約要七年
};
export const REBUILD_MAX = 3;
/** 國際重建援助：停火後前三年，每季補一點財政；和美日的關係越差，拿到越少。 */
export const AID = { quarters: 12, max: 5 };
/** 重建的錢怎麼來：停火後「戰後重建」那一場決定。hint 選項上先寫出的差別、relief 公債利息打幾折（債權人同意展延）、budget 每季專款、debt 每季多借、aid 援助上限、wait 幾季後才到、push 直接投入哪幾塊。 */
export const PLANS = {
  none: { relief: 0.75 },
  act: { label: "重建特別條例", hint: "三年內每季財政↑3、債務↑1", relief: 0.5, budget: 3, debt: 1 },
  fast: { label: "先通水電", hint: "經濟與家園重建先加兩級", relief: 0.75, push: ["home", "home"] },
  fund: { label: "國際重建基金", hint: "半年後每季援助較多", relief: 0.5, aid: 8, quarters: 14, wait: 2 },
  lean: { label: "省著修", hint: "公債利息四年內減半", relief: 0.5 },
};
/** 利息展延幾季；期滿後，談過重組的債（先付一半的三種）仍打七五折，其餘恢復原價。 */
export const RELIEF_QUARTERS = 16;
/** 恢復正常的政府支持度：重建只能把低迷的民調帶回五成，再往上要靠政績。 */
export const APPROVAL_NORMAL = 50;
/** 港口與航運恢復後，能源、糧食與關鍵物資補回的目標。 */
const STOCK_GOAL = 55;

/** 戰前的樣子（進入封鎖或開戰前記下）。 */
export const preWar = (c) => ({ gdp: c.gdp, trade: c.trade, stability: c.stability, legitimacy: c.legitimacy, readiness: c.readiness,
  units: Object.fromEntries(c.units.map((u) => [u.id, { strength: u.strength, readiness: u.readiness }])) });

export const rebuilding = (S) => S.wartime?.truceAt != null && !!S.wartime.pre && !["blockade", "war"].includes(S.phase);
export function startRebuild(S) { S.wartime.truceAt = S.turn; S.wartime.report = S.wartime.shown = null; Object.assign(S.wartime, { fracture: null, sueReply: null, sueAt: null, terms: false, push: false }); /* 那一場仗還沒回的電話，不帶到下一場 */ if (S.cn) S.wartime.lossStreak = 0; country(S).mem.flags.truce = S.turn; S.wartime.rebuild ??= { home: 0, society: 0, army: 0 }; country(S).relief = PLANS[S.wartime.plan ?? "none"].relief; }
/** 選定重建財源。 */
export function setPlan(S, plan) {
  if (!rebuilding(S)) return "";
  S.wartime.plan = plan; country(S).relief = PLANS[plan].relief;
  for (const k of PLANS[plan].push ?? []) pushRebuild(S, k);
  return `重建財源：${PLANS[plan].label}，公債利息先付${PLANS[plan].relief === 0.5 ? "一半" : "四分之三"}，為期 ${RELIEF_QUARTERS / 4} 年`;
}
/** 某一塊的投入加一級（最多三級）。 */
export function pushRebuild(S, key) {
  if (!rebuilding(S)) return "";
  const r = S.wartime.rebuild, was = r[key];
  r[key] = Math.min(REBUILD_MAX, was + 1);
  return r[key] > was ? `${REBUILD[key].label}重建投入 ${r[key]}／${REBUILD_MAX}，之後每季恢復得更快` : `${REBUILD[key].label}重建投入已滿`;
}

/** 中國開局：停火以後，兩邊都在補。航道重新開、倉庫慢慢滿、兩邊的人慢慢回到平常的樣子；隔得越久，下一場仗越像從頭開始。每季補回一成，前一場打了幾季的疲勞也一季一季退掉。 */
const EASE = 0.1;
function easeWar(S, w) {
  const c = country(S), to = { lanes: Math.round(c.stocks?.shipping ?? 70), supply: supplyFromStocks(c), intl: 40, will: 65, enemy: 70 };
  for (const [k, v] of Object.entries(to)) { const d = (v - w[k]) * EASE; w[k] = k === "supply" ? Math.round((w[k] + d) * 10) / 10 : Math.round(w[k] + (d > 0 ? Math.ceil(d) : Math.floor(d))); }
  w.rest = Math.min(w.warTurns ?? 0, (w.rest ?? 0) + 1);
  if (w.pushes) w.pushes--;
}

const gapStep = (now, target, rate) => (target > now ? Math.ceil((target - now) * rate) : 0);

/** 每季：依投入程度補回戰爭缺口。局勢又升高到危機時，速度減半。 */
export function postwarTick(S) {
  if (!rebuilding(S)) return;
  const c = country(S), w = S.wartime, r = w.rebuild, since = S.turn - w.truceAt, slow = S.phase === "crisis" ? 0.5 : 1;
  if (since < 1) return;
  if (S.cn) easeWar(S, w);
  if (S.player === "taiwan" && roleOf(S) !== "president" && since % 4 === 0) { // 你不是總統：政府每年自己補最落後的一塊
    const k = Object.keys(r).sort((a, b) => r[a] - r[b])[0];
    if (r[k] < REBUILD_MAX) { r[k]++; addLog(S, `政府重建進度：${REBUILD[k].label}的投入提高一級。`); }
  }
  const rate = (k) => (REBUILD[k].base + REBUILD[k].step * r[k]) * slow, p = w.pre;
  const fx = { gdp: gapStep(c.gdp, p.gdp, rate("home")), trade: gapStep(c.trade, p.trade, rate("home")),
    stability: gapStep(c.stability, p.stability, rate("society")), legitimacy: gapStep(c.legitimacy, p.legitimacy, rate("society")), approval: gapStep(c.approval, APPROVAL_NORMAL, rate("society")),
    readiness: gapStep(c.readiness, p.readiness, rate("army")) };
  const plan = PLANS[w.plan ?? "none"], on = since <= (plan.quarters ?? AID.quarters);
  if (since > RELIEF_QUARTERS) { if (plan.relief < 0.75) c.relief = 0.75; else delete c.relief; }
  if (S.player === "taiwan" && on && since > (plan.wait ?? 0)) fx.budget = Math.round(((plan.aid ?? AID.max) * (c.relations.usa + c.relations.japan)) / 200) + (plan.budget ?? 0);
  if (plan.debt && on) fx.debt = plan.debt;
  applyEffects(S, fx);
  if (c.stocks) for (const k of ["energy", "food", "materials"]) applyStock(c, k, Math.max(0, STOCK_GOAL - c.stocks[k]) * rate("home") * 2); // 港口修好，船就進得來
  for (const u of c.units) { const t = p.units[u.id]; if (t) { u.strength += gapStep(u.strength, t.strength, rate("army")); u.readiness += gapStep(u.readiness, t.readiness, rate("army") * 3); } } // 恢復訓練比補兵快
}

/** 畫面用：重建財源一句話。 */
export function planLine(S) {
  if (!rebuilding(S)) return "";
  const plan = PLANS[S.wartime.plan ?? "none"], left = RELIEF_QUARTERS - (S.turn - S.wartime.truceAt);
  return `${plan.label ? `財源：${plan.label}。` : ""}${left > 0 ? `公債利息先付${plan.relief === 0.5 ? "一半" : "四分之三"}，還有 ${left} 季。` : ""}`;
}

/** 畫面用：三塊各恢復到戰前的幾成。 */
export function rebuildView(S) {
  if (!rebuilding(S)) return null;
  const c = country(S), p = S.wartime.pre, avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, part = (now, was) => Math.min(1, now / Math.max(1, was));
  const pct = { home: avg([part(c.gdp, p.gdp), part(c.trade, p.trade)]), society: avg([part(c.stability, p.stability), part(c.approval, APPROVAL_NORMAL)]),
    army: avg(c.units.filter((u) => p.units[u.id]).flatMap((u) => [part(u.strength, p.units[u.id].strength), part(u.readiness, p.units[u.id].readiness)])) };
  return Object.keys(REBUILD).map((k) => ({ key: k, label: REBUILD[k].label, pct: Math.round(pct[k] * 100), level: S.wartime.rebuild[k] }));
}
