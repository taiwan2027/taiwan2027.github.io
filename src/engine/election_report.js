// 選舉結果簽呈（v0.7）：每次選舉、罷免、公投、中國黨內人事檢討都送一份結果簽呈到畫面。
import { PARTIES, PARTY_IDS } from "../data/politics.js";
import { pollValue } from "./polls.js";

/** 排入一份結果簽呈：rows 為 [項目, 數值]；gap 為與民調落差；impact 為對你的影響；next 為下一步建議。 */
export function reportResult(S, r) {
  (S.results ??= []).push({ turn: S.turn, ...r });
}

const pct = (v) => `${Math.round(v * 10) / 10}%`;

/** 政黨得票率與民調的落差（只列落差最大的一黨）。 */
export function pollGap(S, shares, mine, what = "") {
  const pv = (id) => pollValue(S, "vote_" + id);
  if (typeof pv(mine) !== "number") return "";
  const d = Math.round((shares[mine] - pv(mine)) * 10) / 10;
  return `${PARTIES[mine].short}${what}實得 ${pct(shares[mine])}，民調 ${pct(pv(mine))}，${d >= 0 ? "優於" : "低於"}民調 ${Math.abs(d)} 個百分點`;
}

/** 有效票數（虛構）：選舉人約 1,960 萬，投票率依選舉類型與熱度浮動。 */
export const ELECTORATE = 19_600_000;
const wan = (n) => `${(n / 10000).toFixed(1)} 萬票`;
/** 立委選舉每人有兩張票：給了 local（區域票的得票率）就兩張都列，席次多的排前面；不然席次和得票對不起來，看的人不知道為什麼。票數只在最後一行寫總數，手機上一行放得下。 */
export const shareRows = (shares, seats, turnout, local = null) => {
  const valid = turnout ? ELECTORATE * turnout * 0.985 : 0; // 約 1.5% 廢票
  const rows = PARTY_IDS.filter((id) => shares[id] >= 1 || seats?.[id] || local?.[id] >= 1).sort((a, b) => (local ? seats[b] - seats[a] : 0) || shares[b] - shares[a])
    .map((id) => [PARTIES[id].short, `${local ? `政黨票 ${pct(shares[id])}｜區域票 ${pct(local[id])}` : valid ? `${wan(valid * shares[id] / 100)}（${pct(shares[id])}）` : pct(shares[id])}${seats ? `｜${seats[id]} 席` : ""}`]);
  if (turnout) rows.push(["投票率", `${pct(turnout * 100)}｜有效票 ${wan(valid)}`]);
  return rows;
};
/** 政黨票最多的黨，席次卻不是最多：說一句為什麼。 */
export function splitWhy(shares, seats) {
  const [a, b] = [shares, seats].map((o) => [...PARTY_IDS].sort((x, y) => o[y] - o[x])[0]);
  return a === b ? "" : `政黨票最多的是${PARTIES[a].short}，席次最多的卻是${PARTIES[b].short}：區域選區一區只選一個人，很多人把兩張票分開投。`;
}
