// 國家路線（v0.5 P3）：開局選定，影響起始數值、行動強弱與代價、事件權重、政黨態度；可付代價調整。
import { DOCTRINE_MAP } from "../data/doctrines.js";
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { requirePower } from "./roles.js";

export const DOCTRINE_COOLDOWN = 2, DOCTRINE_CHANGE_AP = 2;
export const doctrineOf = (S) => (S.doctrine ? DOCTRINE_MAP[S.doctrine.id] : null);
const match = (list = [], id) => list.some((p) => (p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p === id));
export const isBoosted = (S, id) => match(doctrineOf(S)?.boost, id);
export const isCostly = (S, id) => match(doctrineOf(S)?.costly, id);
export const doctrineEventMult = (S, category) => doctrineOf(S)?.eventMods?.[category] ?? 1;
export const doctrinePartyBias = (S, party) => doctrineOf(S)?.partyBias?.[party] ?? 0;

/** 強化：正向（非財政）效果 ×1.5（無條件進位）。 */
export const boostFx = (fx = {}) => Object.fromEntries(Object.entries(fx).map(([k, d]) => [k, d > 0 && k !== "budget" && k !== "tension" ? Math.ceil(d * 1.5) : d]));

/** 開局選定路線（只能做一次）。 */
export function chooseDoctrine(S, id) {
  const d = DOCTRINE_MAP[id];
  if (!d || d.country !== S.player) return fail("這條路線不適用於你的國家。");
  if (S.doctrine) return fail("已經選定路線；要調整請用「調整國家路線」。");
  applyEffects(S, d.start);
  S.doctrine = { id, since: S.turn, changes: 0 };
  recordChoice(S, `開局路線：${d.title}`);
  addLog(S, `確立國家路線：${d.title}。`);
  return ok();
}

/** 中途調整：至少間隔 2 季、花 2 點行動點、合法性 −3 與穩定 −1，新路線的起始效果只生效一半。 */
export function changeDoctrine(S, id) {
  const pw = requirePower(S, "policy");
  if (!pw.ok) return pw;
  const d = DOCTRINE_MAP[id];
  if (!d || d.country !== S.player) return fail("這條路線不適用於你的國家。");
  if (!S.doctrine) return chooseDoctrine(S, id);
  if (S.doctrine.id === id) return fail("目前已是這條路線。");
  if (S.turn - S.doctrine.since < DOCTRINE_COOLDOWN) return fail(`路線剛調整過，至少要 ${DOCTRINE_COOLDOWN} 季後才能再調整。`);
  if (S.ap < DOCTRINE_CHANGE_AP) return fail(`行動點數不足（需要 ${DOCTRINE_CHANGE_AP} 點）。`);
  S.ap -= DOCTRINE_CHANGE_AP;
  const prev = DOCTRINE_MAP[S.doctrine.id];
  applyEffects(S, { legitimacy: -3, stability: -1, ...Object.fromEntries(Object.entries(d.start).map(([k, v]) => [k, Math.trunc(v / 2) + (k === "legitimacy" ? -3 : k === "stability" ? -1 : 0)])) });
  S.doctrine = { id, since: S.turn, changes: S.doctrine.changes + 1 };
  recordChoice(S, `路線調整：${prev.title} → ${d.title}`);
  addLog(S, `國家路線由「${prev.title}」調整為「${d.title}」；政策轉向引發外界對施政一致性的質疑。`);
  return ok({ toast: `已調整為「${d.title}」。` });
}
