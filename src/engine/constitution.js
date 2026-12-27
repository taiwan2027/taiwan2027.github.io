// 憲政制度的「法定門檻」與純計算（不碰狀態，方便單元測試邊界值）。
// 依據（全國法規資料庫，查證日期 2026-12-15；細節見 docs/EVENTS.md）：
//   憲法增修條文（修正日期 94.06.10）第 1–4、12 條；立法院職權行使法（113.06.24 修正）；
//   憲法訴訟法（114.01.23 修正）第 30、75、76 條；公民投票法（114.12.03 修正）第 2、10、12、14–17、23、29–32 條；
//   總統副總統選舉罷免法（115.08.19 修正）第 70–77 條。
import { LY, PARTY_IDS } from "../data/politics.js";
import { gaussOf } from "./rng.js";

export const absMonth = (year, month) => year * 12 + (month - 1);
/** 「現在」取本季的最後一個月（回合 = 一季；S.month 是季初月份），所以本季內到期的日期都在本回合處理。 */
export const nowAbs = (S) => absMonth(S.year, S.month) + 2;
export const absToYM = (abs) => ({ year: Math.floor(abs / 12), month: (abs % 12) + 1 });

/** 「N 分之 M 以上」→ 最少人數（向上取整）。 */
export const atLeast = (total, num, den) => Math.ceil((total * num) / den - 1e-9);
/** 「超過二分之一」→ 最少人數。 */
export const moreThanHalf = (total) => Math.floor(total / 2) + 1;

export const THRESHOLDS = (total = LY.total) => ({
  total,
  /** 不信任案：全體 1/3 以上連署（增修條文第 3 條第 2 項第 3 款；職權行使法第 36 條）*/
  noConfidenceSigners: atLeast(total, 1, 3),
  /** 不信任案通過：全體 1/2 以上贊成（職權行使法第 39 條）*/
  noConfidencePass: atLeast(total, 1, 2),
  /** 覆議案維持原決議：超過全體 1/2（職權行使法第 34 條）*/
  reconsiderMaintain: moreThanHalf(total),
  /** 總統彈劾案：全體 1/2 以上提議、2/3 以上決議（增修條文第 4 條第 7 項；職權行使法第 44 條）*/
  impeachPropose: atLeast(total, 1, 2),
  impeachPass: atLeast(total, 2, 3),
  /** 總統罷免案：全體 1/4 以上提議、2/3 以上同意（增修條文第 2 條第 9 項；職權行使法第 44-1 條）*/
  recallPropose: atLeast(total, 1, 4),
  recallPass: atLeast(total, 2, 3),
  /** 修憲／領土變更案：1/4 提議、3/4 出席、出席 3/4 決議（增修條文第 12 條、第 4 條第 5 項）*/
  amendPropose: atLeast(total, 1, 4),
  amendQuorum: atLeast(total, 3, 4),
});
export const T = THRESHOLDS();

/** 修憲／領土變更案在立法院的表決：需出席達 3/4，且同意達出席者的 3/4。 */
export const amendmentVotePasses = (present, yes, total = LY.total) =>
  present >= atLeast(total, 3, 4) && yes >= atLeast(present, 3, 4);

/** 憲法法庭彈劾成立：大法官現有總額 2/3 以上同意（憲法訴訟法第 75 條；15 人 → 10 人）。 */
export const courtConvicts = (agree, justices = 15) => agree >= atLeast(justices, 2, 3);

/** 公投通過門檻（公民投票法第 29 條）：有效同意票多於不同意票，且同意票達投票權人總額 1/4 以上。 */
export const ordinaryReferendumPasses = (yes, no, electorate) => yes > no && yes >= atLeast(electorate, 1, 4);
/** 修憲／領土變更複決（增修條文第 12 條、第 4 條第 5 項）：有效同意票「過」選舉人總額之半數。 */
export const constitutionalReferendumPasses = (yes, electorate) => yes >= moreThanHalf(electorate);
export const referendumPasses = (cls, yes, no, electorate) =>
  cls === "constitutional" ? constitutionalReferendumPasses(yes, electorate) : ordinaryReferendumPasses(yes, no, electorate);

/** 總統罷免投票（增修條文第 2 條第 9 項）：選舉人總額過半數投票，且有效票過半數同意。 */
export const recallVotePasses = (turnoutVotes, yes, no, electorate) =>
  turnoutVotes >= moreThanHalf(electorate) && yes >= moreThanHalf(yes + no);

// ───────── 席次分配（對政黨板塊的示意）─────────
/** 最大餘數法。權重相同時依鍵的順序（確定性）。 */
export function largestRemainder(weights, seats) {
  const ids = Object.keys(weights), sum = ids.reduce((a, k) => a + weights[k], 0);
  const out = Object.fromEntries(ids.map((k) => [k, 0]));
  if (sum <= 0 || seats <= 0) return out;
  const quota = ids.map((k) => ({ k, q: (weights[k] / sum) * seats }));
  let left = seats;
  for (const e of quota) { out[e.k] = Math.floor(e.q); left -= out[e.k]; }
  quota.sort((a, b) => (b.q - Math.floor(b.q)) - (a.q - Math.floor(a.q)));
  for (let i = 0; left > 0; i = (i + 1) % quota.length, left--) out[quota[i].k]++;
  return out;
}

/**
 * 得票率 → 113 席：區域 73（單一選區，贏者通吃傾向 → 以 share^1.7 近似）、
 * 原住民 6、不分區 34（政黨票 5% 門檻、依得票比率；小黨合計 ot 不分配不分區席次）。
 * prev 是上一屆得票：區域與原住民選區有現任者與地方樁腳，只有一部分跟著這次的風向走；不分區完全照這次的政黨票。
 * here 是地方選區這次的票（兩岸與內政推過之後），沒有給就和政黨票一樣。回傳的 local 是區域票的得票率，給選舉結果看。
 */
export const LY_BASE = 0.42;
export function electSeats(shares, prev = null, here = shares) {
  const local = (p) => (here[p] ?? 0) * (prev ? 1 - LY_BASE : 1) + (prev?.[p] ?? 0) * (prev ? LY_BASE : 0);
  const w = (k) => Object.fromEntries(PARTY_IDS.map((p) => [p, Math.pow(Math.max(0, local(p)), k)]));
  const district = largestRemainder(w(1.7), LY.district);
  const indigenous = largestRemainder(w(1.3), LY.indigenous);
  const eligible = Object.fromEntries(PARTY_IDS.filter((p) => p !== "ot" && (shares[p] ?? 0) >= LY.partyListThresholdPct).map((p) => [p, shares[p]]));
  const list = largestRemainder(eligible, LY.partyList);
  const seats = {}, breakdown = {};
  for (const p of PARTY_IDS) {
    breakdown[p] = [district[p] ?? 0, indigenous[p] ?? 0, list[p] ?? 0];
    seats[p] = breakdown[p].reduce((a, b) => a + b, 0);
  }
  const all = PARTY_IDS.reduce((a, p) => a + Math.max(0, local(p)), 0);
  return { seats, breakdown, local: Object.fromEntries(PARTY_IDS.map((p) => [p, (Math.max(0, local(p)) * 100) / all])) };
}

export const seatsTotal = (seats) => PARTY_IDS.reduce((a, p) => a + (seats[p] ?? 0), 0);

// ───────── 表決模擬 ─────────
/**
 * 依各黨傾向（−1 反對 … +1 贊成）模擬一次記名表決。
 * 黨紀越嚴（cohesion 越高），越接近全體一致；小黨與無黨籍較鬆散。
 */
export function simulateVote(holder, seats, leaning, { noise = 0.04 } = {}) {
  const byParty = {};
  let yes = 0, total = 0;
  for (const p of PARTY_IDS) {
    const n = seats[p] ?? 0, coh = p === "ot" ? 0.6 : p === "xs" ? 0.85 : 0.95;
    const l = Math.max(-1, Math.min(1, leaning[p] ?? 0));
    const y = Math.max(0, Math.min(n, Math.round(n * (0.5 + 0.5 * l * coh) + gaussOf(holder) * noise * n)));
    byParty[p] = y; yes += y; total += n;
  }
  return { yes, no: total - yes, total, byParty };
}
