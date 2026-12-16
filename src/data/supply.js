// 補給與能源庫存（v0.9 階段 3）：能源、糧食、關鍵物資、海運量四種，0–100 的庫存指數。
// 平時每季：庫存 += 進口 × 流量 + 自產 − 消耗；流量看貿易連結、緊張度、貿易開放法律、制裁與海運量。
// 封鎖與戰爭期間不另外計算消耗：庫存跟著戰時量表的「補給」「航道」走（見 engine/supply.js），避免重複扣。
export const STOCKS = { energy: "能源", food: "糧食", materials: "關鍵物資", shipping: "海運量" };
export const STOCK_LOW = 25, STOCK_CRIT = 10;

/** imp：每季進口量（流量 1 時）；dom：自產；use：消耗。海運量不消耗，向目標值收斂。 */
export const SUPPLY_PARAMS = {
  taiwan: { start: { energy: 40, food: 60, materials: 55, shipping: 70 },
    energy: { imp: 11, dom: 0.4, use: 10 }, food: { imp: 4, dom: 2.3, use: 6 }, materials: { imp: 6.7, dom: 0, use: 6 }, shipBase: 40 },
  china: { start: { energy: 65, food: 70, materials: 70, shipping: 75 },
    energy: { imp: 4.2, dom: 4.2, use: 8 }, food: { imp: 1.6, dom: 3.6, use: 5 }, materials: { imp: 2.2, dom: 3, use: 5 }, shipBase: 45 },
};
