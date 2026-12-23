// 國家精神與「修正來源」彙總（v0.9）：精神、法律級別、在任閣員都用同一組欄位（tick、every4、eventMods、boost、income、upkeep）。
// 這個檔只依賴資料，不 import state.js，避免循環引用（state.js 的 applyEffects 會呼叫這裡）。
import { SPIRITS, MAX_SPIRITS } from "../data/spirits.js";
import { LAWS } from "../data/laws.js";
import { ADVISORS, ADVISOR_MAP } from "../data/advisors.js";

/** 一個國家目前所有的修正來源（精神、法律、閣員），每個帶 label 方便顯示。 */
export function modSources(c) {
  const out = [];
  for (const s of c.spirits ?? []) if (SPIRITS[s.id]) out.push({ kind: "精神", label: SPIRITS[s.id].name, ...SPIRITS[s.id] });
  for (const [k, lv] of Object.entries(c.laws ?? {})) { const d = LAWS[k]?.levels[lv]; if (d) out.push({ kind: "法律", ...d, label: `${LAWS[k].name}：${d.name}` }); }
  for (const id of Object.values(c.cabinet ?? {})) if (id && ADVISOR_MAP[id]) out.push({ kind: "閣員", label: ADVISOR_MAP[id].name, ...ADVISOR_MAP[id] });
  out.push(...allianceMods(c));
  return out;
}

/** 陣營的修正來源（台灣視角）：軍售快速通道強化軍購、安保合作框架強化聯合訓練與情報合作。 */
function allianceMods(c) {
  const u = c.allies?.usa; if (!u || c.allyView !== "taiwan") return [];
  const out = [];
  if (u.arms >= 3) out.push({ kind: "陣營", label: "軍售快速通道", boost: ["buy_*"] });
  if (u.treaty >= 2) out.push({ kind: "陣營", label: "安保合作框架", boost: ["intel_alliance", "ex_annual"], eventMods: { crisis: 0.9 } });
  return out;
}

const match = (list = [], id) => list.some((p) => (p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p === id));
export const modBoosted = (c, id) => modSources(c).some((m) => match(m.boost, id));
export const modEventMult = (c, category) => modSources(c).reduce((a, m) => a * (m.eventMods?.[category] ?? 1), 1);
/** 收入／固定支出的百分比修正（加總，夾在 −40%…+40%）。 */
export const modPct = (c, key) => Math.max(-40, Math.min(40, modSources(c).reduce((a, m) => a + (m[key] ?? 0), 0)));
/** 本季的持續效果（tick 每季；every4 在回合數為 4 的倍數時）。 */
export function modTickFx(c, turn) {
  const fx = {};
  for (const m of modSources(c)) for (const part of [m.tick, turn % 4 === 0 ? m.every4 : null]) for (const [k, d] of Object.entries(part ?? {})) fx[k] = (fx[k] ?? 0) + d;
  return fx;
}

/** 授予精神：已有則刷新期限；滿 8 個時擠掉最早到期的限期精神，全是永久精神就不授予。回傳是否成功。 */
export function grantSpirit(c, id, turn, turns = SPIRITS[id]?.turns) {
  if (!SPIRITS[id]) return false;
  const list = (c.spirits ??= []), until = turns ? turn + turns : null, cur = list.find((s) => s.id === id);
  if (cur) { cur.until = until && cur.until ? Math.max(cur.until, until) : until; return true; }
  if (list.length >= MAX_SPIRITS) {
    const timed = list.filter((s) => s.until).sort((a, b) => a.until - b.until)[0];
    if (!timed) return false;
    list.splice(list.indexOf(timed), 1);
  }
  list.push({ id, until, since: turn });
  return true;
}
export const removeSpirit = (c, id) => { c.spirits = (c.spirits ?? []).filter((s) => s.id !== id); };
export const hasSpirit = (c, id) => (c.spirits ?? []).some((s) => s.id === id);
/** 到期的精神移除，回傳到期的名稱。 */
export function expireSpirits(c, turn) {
  const gone = (c.spirits ?? []).filter((s) => s.until && s.until <= turn);
  c.spirits = (c.spirits ?? []).filter((s) => !gone.includes(s));
  return gone.map((s) => SPIRITS[s.id].name);
}

/** 閣員離任：記下是誰，補缺時不能馬上請回同一個人（appointStatus）。 */
export function vacate(c, slot) {
  (c.cabOut ??= {})[slot] = c.cabinet[slot];
  c.cabinet[slot] = null;
}
/** 事件效果鍵 "cabinet.fire"：撤換最近一位立場衝突（內部討論外流）的閣員。 */
export function fireLeaker(c) {
  if (c.leaker && c.cabinet?.[c.leaker]) vacate(c, c.leaker);
  c.leaker = null;
}
/** 黨推薦的人選：同職位、不是現任，忠誠度最高者（黨要的是聽話的人）。 */
const partyPick = (country, slot, cur) => ADVISORS.filter((a) => a.country === country && a.slot === slot && a.id !== cur).sort((x, y) => y.loyalty - x.loyalty || x.ability - y.ability)[0];
/** 事件效果鍵 "cabinet.replace"：把被點名的閣員（c.leaker）換成黨推薦的人選，不花政治資本。回傳記錄文字。 */
export function replaceLeaker(c, country) {
  const slot = c.leaker, old = ADVISOR_MAP[c.cabinet?.[slot]], pick = slot && partyPick(country, slot, c.cabinet[slot]);
  c.leaker = null;
  if (!pick) return "";
  c.cabinet[slot] = pick.id; (c.cabMood ??= {})[pick.id] = 60;
  return `${old ? `${old.name}去職，` : ""}由黨推薦的${pick.name}接任。`;
}
/** 事件效果鍵 "cabinet.reshuffle"：內閣改組，信任度最低的兩位閣員換成黨推薦的人選。 */
export function reshuffle(c, country) {
  const list = Object.entries(c.cabinet ?? {}).filter(([, id]) => id).sort(([, a], [, b]) => (c.cabMood?.[a] ?? 60) - (c.cabMood?.[b] ?? 60)).slice(0, 2);
  return list.map(([slot]) => { c.leaker = slot; return replaceLeaker(c, country); }).filter(Boolean).join("");
}

/** 政治資本上限（statecraft.js 的每季累積與事件效果都夾在這裡）。 */
export const PC_MAX = 30;

export const SPIRIT_START = {
  taiwan: ["tw_chip_hub", "tw_polarized", "tw_import_energy"],
  china: ["cn_party_lead", "cn_property_drag", "cn_ageing"],
};
