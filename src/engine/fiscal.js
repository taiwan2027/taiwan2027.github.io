// 財政：多來源收入、風險量表（債務率、信用評等、地方債務、稅負感、來源依賴度）與每季推進。
// 收入基準與 v0.5 相同：(gdp×0.06 + trade×0.04)×2，拆成各稅目；政策調整（c.fisc）再加減。
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 每個國家的財政起始設定。中國有國企利潤與土地出讓的體制性非稅收入，但伴隨地方債務。 */
export const FISC_START = {
  taiwan: { incomeTax: 0, vat: 0, base: 0, tariff: 0, soe: 0, land: 0, aid: 0, swap: 0, special: 0, localDebt: 0, soeBase: 1, landBase: 0 },
  china: { incomeTax: 0, vat: 0, base: 0, tariff: 0, soe: 0, land: 0, aid: 0, swap: 0, special: 0, localDebt: 20, soeBase: 3, landBase: 4, autoTransfer: 1 },
};
/** 各調整量的上下限：任何單一來源都不能無限加碼。 */
export const FISC_LIMITS = {
  incomeTax: [-2, 3], vat: [-2, 3], base: [0, 3], tariff: [0, 3], soe: [-3, 2], land: [-3, 2],
  aid: [0, 6], swap: [0, 8], special: [0, 8], localDebt: [0, 100], soeBase: [0, 5], landBase: [0, 5],
};
const STEP = 0.2; // 稅率每調一級 = 該稅目 ±20%
const RATINGS = [["AA", 0.045], ["A", 0.05], ["BBB", 0.06], ["BB", 0.07]];

export const fiscOf = (c) => c.fisc ?? {};

/** 信用評等：看債務率與財政餘裕；貨幣互換協議在效期內降低借款成本。 */
export function ratingOf(c) {
  const f = fiscOf(c), ratio = debtRatio(c);
  let i = ratio < 30 ? 0 : ratio < 60 ? 1 : ratio < 100 ? 2 : 3;
  if (c.budget <= 5) i = Math.min(3, i + 1);
  const [grade, rate] = RATINGS[i];
  return { grade, rate: Math.max(0.03, rate - (f.swap > 0 ? 0.01 : 0)), index: i };
}
export const debtRatio = (c) => Math.round(((c.debt ?? 0) / Math.max(10, c.gdp ?? 50)) * 100);

/** 稅負感：稅率調升、查稅與特別稅都會累加；過高時拖累支持率與投資。 */
export const taxBurden = (c) => { const f = fiscOf(c); return Math.max(0, (f.incomeTax ?? 0) + (f.vat ?? 0) + (f.base ?? 0) * 0.5 + (f.special > 0 ? 1.5 : 0)); };

/** 收入分項（每季）。回傳 [類別, 名稱, 金額] 列與合計。 */
export function revenueRows(c) {
  const f = fiscOf(c), g = c.gdp ?? 0, t = c.trade ?? 0, m = 2, baseMul = 1 + (f.base ?? 0) * 0.08;
  const rows = [
    ["稅收", "所得稅", g * 0.06 * m * (1 + (f.incomeTax ?? 0) * STEP) * baseMul / 2],
    ["稅收", "營業與消費稅", g * 0.06 * m * (1 + (f.vat ?? 0) * STEP) * baseMul / 2],
    ["稅收", "關稅與貿易", t * 0.025 * m * (1 + (f.tariff ?? 0) * 0.3)],
    ["非稅", "國企與基金盈餘", t * 0.015 * m + (f.soeBase ?? 0) + (f.soe ?? 0)],
    ["非稅", "土地與資產", (f.landBase ?? 0) + (f.land ?? 0)],
    ["外部", "盟友援助與軍售抵減", f.aid ?? 0],
    ["特別", "特別稅", f.special > 0 ? 3 : 0],
    ["政策", "經常收入（稅改、招商等）", c.revenue ?? 0],
  ];
  return rows.map(([k, n, v]) => [k, n, Math.max(0, v)]);
}

/** 最大單一非基本來源占收入比重（%）：過度依賴時容易出現脆弱性事件。 */
export function dependency(c) {
  const rows = revenueRows(c), total = rows.reduce((a, r) => a + r[2], 0) || 1;
  const risky = rows.filter(([k, n]) => k !== "稅收" || n === "關稅與貿易");
  const top = risky.reduce((a, r) => (r[2] > a[2] ? r : a), ["", "", 0]);
  return { name: top[1], pct: Math.round((top[2] / total) * 100) };
}

/** 財政量表（畫面與事件條件共用）。aid、tariff、soe、land 是玩家調過的幅度：關稅加了才有人反制，電價漲了才有人上街。 */
export function fiscView(c) {
  const r = ratingOf(c), dep = dependency(c), { aid = 0, tariff = 0, soe = 0, land = 0 } = fiscOf(c);
  return { aid, tariff, soe, land, debt: c.debt ?? 0, ratio: debtRatio(c), rating: r.grade, ratingIndex: r.index, rate: r.rate, burden: Math.round(taxBurden(c) * 10) / 10,
    localDebt: fiscOf(c).localDebt ?? 0, dependency: dep.pct, depName: dep.name, swap: fiscOf(c).swap ?? 0, special: fiscOf(c).special ?? 0 };
}

/** 套用 fisc.<鍵> 效果，夾在上下限內。 */
export function applyFisc(c, key, d) {
  c.fisc ??= {};
  const [lo, hi] = FISC_LIMITS[key] ?? [-99, 99];
  c.fisc[key] = clampN((c.fisc[key] ?? 0) + d, lo, hi);
}

/** 每季推進：土地出讓基數每 10 季下滑一級（中國）；援助與互換、特別稅倒數；地方債務自然累積；稅負感過高拖累支持率與經濟。回傳要套用的效果與紀錄。 */
export function fiscalTick(c, turn = 1) {
  const f = (c.fisc ??= {}), fx = {}, notes = [];
  if (f.landBase > 0 && turn % 10 === 0) { f.landBase -= 1; notes.push("土地出讓收入的長期基數下滑（房地產週期轉弱）。"); }
  if (f.aid > 0) f.aid -= 1;
  if (f.swap > 0) f.swap -= 1;
  if (f.special > 0 && --f.special === 0) notes.push("特別稅期滿停徵。");
  if (f.localDebt > 0) f.localDebt = clampN(f.localDebt + (f.localDebt >= 60 ? 2 : 1), 0, 100); // 地方融資平台利滾利
  // 中國的體制性墊付：財政見底時以地方融資平台補缺口，代價是地方債務與利息累積
  if (f.autoTransfer && c.budget <= 14 && f.localDebt < 95) { fx.budget = 9; f.localDebt = clampN(f.localDebt + 6, 0, 100); notes.push("財政吃緊，以地方融資墊付缺口：財政 +9、地方債務 +6。"); }
  const b = taxBurden(c);
  if (b >= 3) fx.approval = -1;
  if (b >= 5) fx.gdp = -1;
  return { fx, notes };
}

/** 地方債務的利息負擔（中國）。 */
export const localInterest = (c) => Math.round((fiscOf(c).localDebt ?? 0) * 0.03);
