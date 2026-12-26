import { ACTIONS } from "../data/actions.js";
import { ACTIONS_CN } from "../data/actions_cn.js";
import { rebuilding, pushRebuild } from "./postwar.js";
import { country, easeSpend, bookBudget, addLog, applyEffects, applyUnitEffects, ok, fail } from "./state.js";
import { holdElection } from "./turn.js";
import { roleCheck, afterAction, negotiateCoalition, billOpen } from "./parliament.js";
import { applyIntelFx } from "./intel.js";
import { runExtreme } from "./extreme.js";
import { isBoosted, isCostly, boostFx } from "./doctrine.js";
import { modBoosted } from "./spirits.js";
import { ADVISOR_MAP } from "../data/advisors.js";
import { FOCUS_MAP } from "../data/focus_trees.js";
import { wartimeAction } from "./wartime.js";
import { requirePower } from "./roles.js";
import { goalsOnAction } from "./goals.js";
import { stanceOn } from "./stance.js";
import { styleOf, styleBlocked, styleCostly, partyFits } from "./party_style.js";
import { issueEmergencyDecree } from "./politics.js";

const ACTION_MAP = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
/** 同一顆按鈕在北京的說法（src/data/actions_cn.js）；其他國家照原樣。 */
const CN_MAP = Object.fromEntries(ACTIONS.filter((a) => !a.countries || a.countries.includes("china")).map((a) => { const { later, ...x } = ACTIONS_CN[a.id] ?? {}; return [a.id, { ...a, ...x, hint: (x.hint ?? a.hint)?.replace(/支持率/g, "民心"), ...(x.effects && { unitEffects: undefined }), ...(later && { delayed: { ...a.delayed, log: later } }) }]; }));
export const actionFor = (S, def) => (S?.player === "china" && def && CN_MAP[def.id]) || def;

/** 行動點數成本；路線讓某些行動更難做（+1）。S 可省略（只看基本成本）。 */
export const actionCost = (def, S) => (def.cost ?? 1) + (S && isCostly(S, def.id) ? 1 : 0) + (S && styleCostly(S, def.id) ? 1 : 0);
/** 財政門檻：有 minBudget 用 minBudget，否則以這個行動的財政支出額為門檻。 */
export const budgetNeed = (def, S) => {
  const cost = Math.max(0, -(def.effects?.budget ?? 0)), now = S ? spendOf(S, def) : cost;
  return def.minBudget == null || def.minBudget === cost ? now : def.minBudget;
};
/** 這個行動現在實際要花多少財政。 */
export const spendOf = (S, def) => Math.max(0, -(easeSpend(S, def.effects)?.budget ?? 0));
/** 按鈕上的說明：把財政支出寫成現在實際的數字。 */
export function hintOf(S, def) {
  const n = spendOf(S, def), h = def.hint ?? "";
  if (!n || S.player !== "taiwan") return h;
  return /財政 −\d+|先花 \d+/.test(h) ? h.replace(/(財政 −|先花 )\d+/, `$1${n}`) : `${h.replace(/、?財政↓/, "")}｜財政 −${n}`;
}
/** 同一行動在同月或上個月用過 → 效果減半（支出不減）。 */
export const isDiminished = (S, id) => S.actionUse?.[id] >= S.turn - 1;
const half = (d) => Math.sign(d) * Math.ceil(Math.abs(d) / 2);
const halveFx = (fx = {}) => Object.fromEntries(Object.entries(fx).map(([k, d]) => [k, k === "budget" && d < 0 ? d : half(d)]));

/** 行動現在能不能執行；畫面用它決定按鈕是否停用。 */
export function actionStatus(S, idOrDef) {
  const def = actionFor(S, typeof idOrDef === "string" ? ACTION_MAP[idOrDef] : idOrDef);
  if (!def) return fail(`未知的行動：${idOrDef}`);
  const c = country(S);
  if (S.gameOver) return fail("遊戲已結束。");
  if (def.countries && !def.countries.includes(S.player)) return fail("此行動不適用於你的國家。");
  if (def.own && def.own !== S.caucus?.party) return fail("此行動只有特定政黨在野時可用。");
  if (!partyFits(S, def)) return fail("此行動只有特定政黨執政時可用。");
  if (styleBlocked(S, def.id)) return fail(`${styleOf(S).title}：這條路線與本黨立場衝突，無法推動。`);
  const rc = roleCheck(S, def);
  if (!rc.ok) return rc;
  if (S.ap < actionCost(def, S)) return fail(`本季行動點數不足（需要 ${actionCost(def, S)} 點，剩 ${S.ap} 點），還差 ${actionCost(def, S) - S.ap} 點。`);
  if ((S.cooldowns[def.id] ?? 0) > S.turn) return fail(`冷卻中：第 ${S.cooldowns[def.id]} 回合起可再使用。`);
  if (c.budget < budgetNeed(def, S)) return fail(`財政能力不足，還差 ${Math.ceil(budgetNeed(def, S) - c.budget)}。`);
  if (def.needPhase && !def.needPhase.includes(S.phase ?? "peace")) return fail(`只有在${def.needPhaseText ?? "特定局勢階段"}才能執行。`);
  if (def.rebuild && !rebuilding(S)) return fail("停火之後才能執行。");
  if (def.decree && S.politics?.emergency) return fail("已有生效中的緊急命令。");
  if (def.special === "fin_special_tax") { const b = billOpen(S); if (!b.ok) return b; }
  if (def.fiscCap) for (const [k, v] of Object.entries(def.fiscCap)) if ((c.fisc?.[k] ?? 0) * Math.sign(v) >= Math.abs(v)) return fail("已達調整上限。");
  if (def.needFocus && !S.focus?.done.includes(def.needFocus)) return fail(`需要先完成國策「${FOCUS_MAP[def.needFocus]?.name ?? def.needFocus}」。`);
  if (def.needAdvisor && !Object.values(c.cabinet ?? {}).includes(def.needAdvisor)) return fail(`需要先任命${ADVISOR_MAP[def.needAdvisor]?.name ?? "特定閣員"}。`);
  for (const n of def.needAlly ?? []) { const v = c.allies?.[n.ally]?.[n.key] ?? 0; if (n.gte != null && v < n.gte) return fail(n.text); if (n.lt != null && v >= n.lt) return fail(n.text); }
  if (def.id.startsWith("buy_") && S.player === "taiwan" && c.allies?.usa.arms === 0) return fail("美方軍售審批凍結中，無法推進軍購。");
  if (def.needTension && S.tension < def.needTension) return fail(`緊張度需達 ${def.needTension}。`);
  if (def.relation && c.relations[def.relation.target] === undefined) return fail("無法對自己的國家執行此行動。");
  if (def.needRelation && (c.relations[def.needRelation.target] ?? 0) < def.needRelation.gte) return fail(`雙邊關係不足（需 ≥ ${def.needRelation.gte}）。`);
  return ok();
}

/** 執行玩家行動。回傳 { ok, message?, toast? }；不碰任何 DOM。 */
export function performAction(S, id, opts = {}) {
  const from = country(S).budget, r = runAction(S, id, opts);
  if (r.ok) bookBudget(S, actionFor(S, ACTION_MAP[id]).label, from);
  return r;
}
function runAction(S, id, opts) {
  const def = actionFor(S, ACTION_MAP[id]);
  const st = actionStatus(S, def ?? id);
  if (!st.ok) return st;
  const c = country(S);

  if (def.special === "coalition") {
    S.ap -= actionCost(def, S);
    if (def.cooldown) S.cooldowns[id] = S.turn + def.cooldown;
    return negotiateCoalition(S, opts);
  }
  if (def.special === "extreme") {
    S.ap -= actionCost(def, S);
    if (def.cooldown) S.cooldowns[id] = S.turn + def.cooldown;
    return runExtreme(S, id);
  }
  if (def.special === "election") {
    S.ap -= actionCost(def, S);
    const r = holdElection(S, true);
    return ok({ toast: r.message });
  }

  const dim = isDiminished(S, id);
  const boost = isBoosted(S, id) || modBoosted(c, id);
  const fx = (x) => { const y = boost ? boostFx(x) : x; return dim ? halveFx(y) : y; };
  S.ap -= actionCost(def, S);
  S.actionUse[id] = S.turn;
  goalsOnAction(S, id); stanceOn(S, def);
  if (def.cooldown) S.cooldowns[id] = S.turn + def.cooldown;

  applyEffects(S, fx(easeSpend(S, def.effects)));
  if (def.cs) { const cs = S.crossStrait ??= { attitude: 50, response: "", turn: 0 }; cs.attitude = Math.max(0, Math.min(100, cs.attitude + Math.trunc(def.cs / ((dim ? 2 : 1) * (def.cs > 0 && cs.attitude >= 75 ? 2 : 1))))); } // 兩岸行動也改變對岸態度
  if (def.delayed) (S.delayed ??= []).push({ due: S.turn + def.delayed.turns, effects: fx(def.delayed.effects), log: def.delayed.log, label: def.label });

  if (def.unitEffects) {
    if (def.unitEffects.all) c.units.forEach((u) => applyUnitEffects(u, fx(def.unitEffects.all)));
    for (const [type, ufx] of Object.entries(def.unitEffects.byType ?? {})) {
      const u = c.units.find((x) => x.type === type);
      if (u) applyUnitEffects(u, fx(ufx));
    }
  }

  const decree = def.decree ? issueEmergencyDecree(S, def.decree) : null;
  const extra = [afterAction(S, def, dim), def.rebuild ? pushRebuild(S, def.rebuild) : "", applyIntelFx(S, def), def.special?.startsWith("war_") || def.special?.startsWith("cn_") ? wartimeAction(S, def) : "", decree && !decree.ok ? decree.message : ""].filter(Boolean).join("；");
  let log = def.log;
  if (def.logs) { const used = (S.cn ??= {}).acts ??= {}; log = def.logs[(used[id] ?? 0) % def.logs.length]; used[id] = (used[id] ?? 0) + 1; }
  const tail = (dim ? "（短期內重複推動，效果減半）" : "") + (extra ? `（${extra}）` : "");
  if (def.relation) {
    const { target, d } = def.relation;
    c.relations[target] = Math.max(0, Math.min(100, c.relations[target] + (dim ? half(d) : d)));
    addLog(S, log.replace("{target}", S.countries[target].name) + tail);
  } else {
    addLog(S, log + tail);
  }
  return ok(dim || extra ? { toast: extra || "短期內重複推動，效果減半。" } : {});
}

