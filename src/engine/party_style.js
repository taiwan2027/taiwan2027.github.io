// 執政風格：依「總統所屬政黨」改變行動清單、代價、事件權重與評分目標。
import { PARTY_STYLES } from "../data/party_styles.js";
import { PARTIES } from "../data/politics.js";
import { ACTIONS } from "../data/actions.js";

const match = (list = [], id) => list.some((p) => (p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p === id));
export const rulingParty = (S) => (S.player === "taiwan" ? S.politics?.presidentParty : null);
export const styleOf = (S) => PARTY_STYLES[rulingParty(S)] ?? null;
export const styleBlocked = (S, id) => match(styleOf(S)?.blocked, id);
export const styleCostly = (S, id) => match(styleOf(S)?.costly, id);
export const styleEventMult = (S, category) => styleOf(S)?.eventMods?.[category] ?? 1;
/** 行動或事件的 party 欄位：只給該黨執政時。 */
export const partyFits = (S, def) => !def.party || def.party === rulingParty(S);

/** 執政風格評分（0–100）：該黨重視的指標加權平均。 */
export function styleScore(S, c) {
  const w = styleOf(S)?.score;
  if (!w) return null;
  let sum = 0, tot = 0;
  for (const [k, wt] of Object.entries(w)) {
    const v = k === "tensionLow" ? 100 - S.tension : k.startsWith("relations.") ? c.relations[k.slice(10)] ?? 50 : c[k];
    sum += v * wt; tot += wt;
  }
  return Math.round(sum / tot);
}

/** 政黨交接簡報（畫面用）。 */
export function handoverBrief(S) {
  const st = styleOf(S);
  if (!st) return null;
  return { party: PARTIES[st.party].name, title: st.title, priorities: st.priorities, factionNote: st.factionNote, scoreText: st.scoreText,
    blocked: st.blocked.map((id) => ACTIONS.find((a) => a.id === id)?.label ?? id), costly: st.costly };
}

/** 新政黨執政：調整固有盟友關係、記錄並要求畫面跳出「政黨交接簡報」。 */
export function startHandover(S) {
  const st = styleOf(S);
  if (!st) return;
  const rel = S.countries.taiwan.relations;
  for (const [k, d] of Object.entries(st.allies)) if (rel[k] !== undefined) rel[k] = Math.max(0, Math.min(100, rel[k] + d));
  S.handover = st.party;
  S.log.unshift(`第 ${S.turn} 回合｜${st.title}上路。`);
  S.lastEvent = `${st.title}。施政優先：${st.priorities.join("、")}。評分重點：${st.scoreText}。`; // 起始簡報跟著執政黨改
}
