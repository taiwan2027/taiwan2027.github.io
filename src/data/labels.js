// 顯示用文字。引擎與驗證器也用這裡的鍵當作「合法數值清單」。
export const STAT_LABELS = {
  gdp: "經濟韌性",
  budget: "財政能力",
  stability: "社會穩定",
  approval: "政府支持率",
  legitimacy: "合法性",
  trade: "貿易連結",
  readiness: "整體戰備",
  tension: "緊張程度",
  world: "全球景氣",
  debt: "政府債務",
  revenue: "經常收入",
  pc: "政治資本",
  // 財政調整（src/engine/fiscal.js）
  "fisc.incomeTax": "所得稅率級距", "fisc.vat": "營業稅率級距", "fisc.base": "稅基", "fisc.tariff": "關稅級距",
  "fisc.soe": "國企盈餘", "fisc.land": "土地收入", "fisc.aid": "外部援助（季）", "fisc.swap": "互換協議（季）",
  "fisc.special": "特別稅（季）", "fisc.localDebt": "地方債務",
  // 補給與能源庫存（src/engine/supply.js）
  "stock.energy": "能源庫存", "stock.food": "糧食庫存", "stock.materials": "關鍵物資庫存", "stock.shipping": "海運量",
  // 外交承諾與陣營（src/engine/alliance.js）
  "ally.usa.commit": "美國承諾強度", "ally.usa.treaty": "對美條約等級", "ally.usa.arms": "美國軍售審批", "ally.usa.sanction": "美國制裁", "ally.usa.pressure": "美國國內壓力",
  "ally.japan.commit": "日本承諾強度", "ally.japan.treaty": "對日安全安排", "ally.japan.arms": "日本裝備合作", "ally.japan.sanction": "日本制裁", "ally.japan.pressure": "日本國內壓力",
};

/** 北京那張桌子的說法：民心是報上來的，財政是中央的。沒有寫的照 STAT_LABELS。 */
const STAT_CN = { budget: "中央財政", approval: "民心", legitimacy: "政權合法性", trade: "對外貿易" };
export const statLabel = (S, k) => (S.player === "china" ? STAT_CN[k] : null) ?? STAT_LABELS[k];

export const CATEGORY_LABELS = {
  military: "軍事與戰備",
  economy: "經濟",
  politics: "內政",
  security: "安全",
  diplomacy: "外交",
  country: "國別",
  crisis: "危機",
  institution: "國際機構",
  calendar: "年度會議",
  tech: "科技與AI",
  focus: "長期計畫",
  constitution: "憲政",
  referendum: "公民投票",
  polling: "民調",
  party: "政黨與黨政",
  influence: "影響力作戰",
};
