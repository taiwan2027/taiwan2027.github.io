// 國策樹（v0.9 階段 2）：資料在 src/data/focus_trees.js。
// 狀態 S.focus = { done: [id…], active: [{ id, left, rushed }], slots }；每季推進，完成時套用效果、授予精神、解鎖行動。
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { requirePower } from "./roles.js";
import { grantSpirit } from "./spirits.js";
import { FOCUS_TREES, FOCUS_MAP, TREE_MAP, FOCUS_RUSH_PC, FOCUS_SLOTS_MAX } from "../data/focus_trees.js";

export const initFocus = (S) => { S.focus ??= { done: [], active: [], slots: 1 }; };
export const treesFor = (S) => FOCUS_TREES.filter((t) => t.country === S.player);
export const focusDone = (S, id) => !!S.focus?.done.includes(id);

/** 推動時間：非目前路線 +1；台灣執政黨風格合 −1、不合 +1；最少 1 季。 */
export function focusTurns(S, id) {
  const f = FOCUS_MAP[id], t = TREE_MAP[f.tree], party = S.player === "taiwan" ? S.politics?.presidentParty : null;
  return Math.max(1, f.turns + (S.doctrine?.id === t.id ? 0 : 1) + (party && t.fit.includes(party) ? -1 : 0) + (party && t.misfit.includes(party) ? 1 : 0));
}

/** ai＝true：在野時由執政黨（AI）推動，不檢查玩家的行政權。 */
export function focusStatus(S, id, ai = false) {
  const f = FOCUS_MAP[id], st = S.focus;
  if (!f || TREE_MAP[f.tree].country !== S.player) return fail("未知的國策。");
  if (!ai) { const pw = requirePower(S, "policy"); if (!pw.ok) return pw; }
  if (st.done.includes(id)) return fail("已完成。");
  if (st.active.some((a) => a.id === id)) return fail("推動中。");
  if (!f.pre.every((p) => st.done.includes(p))) return fail(`需要先完成「${f.pre.map((p) => FOCUS_MAP[p].name).join("、")}」。`);
  const x = (f.excl ?? []).find((e) => st.done.includes(e) || st.active.some((a) => a.id === e));
  if (x) return fail(`與「${FOCUS_MAP[x].name}」互斥。`);
  if (st.active.length >= st.slots) return fail(`推動槽已滿（${st.slots} 個）。`);
  return ok();
}

export function startFocus(S, id) {
  const r = focusStatus(S, id); if (!r.ok) return r;
  const n = focusTurns(S, id);
  S.focus.active.push({ id, left: n, rushed: false });
  addLog(S, `啟動國策「${FOCUS_MAP[id].name}」，預計 ${n} 季完成。`);
  return ok({ toast: `國策啟動：${FOCUS_MAP[id].name}` });
}

export function rushStatus(S, id) {
  const a = S.focus.active.find((x) => x.id === id), c = country(S);
  if (!a) return fail("不在推動中。");
  if (a.rushed) return fail("每項國策只能加速一次。");
  if (a.left <= 1) return fail("下季就會完成。");
  if (c.pc < FOCUS_RUSH_PC) return fail(`政治資本不足（需要 ${FOCUS_RUSH_PC}）。`);
  return ok();
}
export function rushFocus(S, id) {
  const r = rushStatus(S, id); if (!r.ok) return r;
  const a = S.focus.active.find((x) => x.id === id);
  country(S).pc -= FOCUS_RUSH_PC; a.left--; a.rushed = true;
  return ok({ toast: `加速：「${FOCUS_MAP[id].name}」剩 ${a.left} 季` });
}

/** 每季推進；完成的國策套用效果。 */
export function focusTick(S) {
  const st = S.focus; if (!st) return;
  for (const a of st.active) a.left--;
  for (const a of st.active.filter((x) => x.left <= 0)) {
    const f = FOCUS_MAP[a.id];
    st.done.push(a.id);
    applyEffects(S, f.effects ?? {});
    if (f.spirit) grantSpirit(country(S), f.spirit, S.turn);
    if (f.slots) st.slots = Math.min(FOCUS_SLOTS_MAX, st.slots + f.slots);
    addLog(S, `國策完成：「${f.name}」${f.spirit ? "，取得國家精神" : ""}${f.unlock ? "，解鎖新行動" : ""}。`);
    recordChoice(S, `完成國策「${f.name}」`);
  }
  st.active = st.active.filter((x) => x.left > 0);
}
