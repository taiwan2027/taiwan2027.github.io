// 選舉結果簽呈（v0.7）：每次選舉、罷免、公投、中國黨內人事檢討都送一份結果簽呈到畫面。
import { PARTIES, PARTY_IDS } from "../data/politics.js";
import { pollValue } from "./polls.js";

/** 排入一份結果簽呈：rows 為 [項目, 數值]；gap 為與民調落差；impact 為對你的影響；next 為下一步建議。 */
export function reportResult(S, r) {
  (S.results ??= []).push({ turn: S.turn, ...r });
}

const pct = (v) => `${Math.round(v * 10) / 10}%`;

/** 政黨得票率與民調的落差（只列落差最大的一黨）。 */
export function pollGap(S, shares, mine) {
  const pv = (id) => pollValue(S, "vote_" + id);
  if (typeof pv(mine) !== "number") return "";
  const d = Math.round((shares[mine] - pv(mine)) * 10) / 10;
  return `${PARTIES[mine].short}實得 ${pct(shares[mine])}，民調 ${pct(pv(mine))}，${d >= 0 ? "優於" : "低於"}民調 ${Math.abs(d)} 個百分點`;
}

export const shareRows = (shares, seats) =>
  PARTY_IDS.filter((id) => shares[id] >= 1 || seats?.[id]).map((id) => [PARTIES[id].short, `${pct(shares[id])}${seats ? `｜${seats[id]} 席` : ""}`]);
