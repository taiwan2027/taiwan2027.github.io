// 身分與權限檢查（v0.6）：行動、部隊任務、憲政面板動作與事件都經過這裡。
import { ROLES, POWERS } from "../data/roles.js";
import { ok, fail } from "./state.js";

export const roleOf = (S) => (S.player === "taiwan" ? S.role ?? "president" : "leader");
export const can = (S, power) => ROLES[roleOf(S)].powers.includes(power);
/** 你帶黨團，總統是同黨的人（任滿交棒之後）：不是在野。 */
export const ownGov = (S) => roleOf(S) === "caucus" && !!S.goals && S.politics?.presidentParty === S.goals.party;
/** 你的黨有人坐在別人的內閣裡：不是總統的黨，也不算在野。 */
export const partnerOf = (S) => roleOf(S) === "caucus" && !!S.politics?.coalition?.partners.includes(S.caucus?.party);
export const chairLabel = (S) => (partnerOf(S) ? "黨主席（聯合政府）" : "黨主席（在野）");
export const roleLabel = (S) => (ownGov(S) ? "立法院黨團領袖（執政黨）" : roleOf(S) === "caucus" && S.goals?.chair ? chairLabel(S) : ROLES[roleOf(S)].label);

/** 行動 → 權限。 */
export function powerOf(def) {
  if (def.power) return def.power;
  const id = def.id;
  if (id.startsWith("cc_")) return "legislative";
  if (id.startsWith("party_")) return "party";
  if (def.media) return "media";
  if (id.startsWith("buy_") || id.startsWith("cn_buy_")) return "procurement";
  if (def.decree || id.startsWith("war_") || id === "cn_state_of_war" || id === "cn_mobilize") return "emergency";
  if (id.startsWith("intel_") || id.startsWith("infil_") || id === "cn_intel_collection") return "intel";
  if (["declare_independence", "accept_unification", "declare_unification"].includes(id)) return "sovereignty";
  if (def.special === "coalition") return "appoint";
  if (def.tab === "military") return "military";
  if (def.tab === "diplomacy") return "foreign";
  return "policy";
}

/** 事件 → 分類（與 ROLES.events 比對）。party／polling 分類沿用，transition／opposition 用 audience 欄位。 */
export const eventAudience = (ev) => ev.audience ?? (ev.category === "party" || ev.category === "polling" ? ev.category : "executive");
export function eventAllowed(S, ev) {
  const allowed = ROLES[roleOf(S)].events;
  if (ev.roles) return ev.roles.includes(roleOf(S));
  return allowed === "all" ? !["transition", "opposition"].includes(eventAudience(ev)) : allowed.includes(eventAudience(ev));
}

export function requirePower(S, power) {
  if (can(S, power)) return ok();
  const r = ROLES[roleOf(S)];
  return fail(`${r.label}沒有「${POWERS[power]}」的權限。${r.note ?? ""}`);
}
