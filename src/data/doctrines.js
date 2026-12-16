// 開局國家路線（v0.5 P3）。選定角色後再選一條路線：決定外交／軍事／經濟三個領域的傾向、起始數值與關係，
// 並強化某些行動（效果 ×1.5）、讓某些行動更難做（多花 1 點行動點），也會改變事件出現的機率與政黨態度。
// 路線可以中途調整，但要付出合法性與時間成本（兩次調整至少間隔 2 季）。路線為遊戲抽象，不代表任何真實政府的政策。
// boost／costly 支援結尾 * 的前綴比對（例如 "cs_*"）。eventMods：事件分類 → 權重倍數。partyBias：政黨 → 對政府態度的加減（−0.3…0.3）。
export const DOCTRINES = [
  {
    id: "tw_us_defense", country: "taiwan", title: "緊密親美防衛",
    desc: "與美日深化安全合作、加速軍購與聯合訓練，換取更明確的支持；代價是兩岸關係緊繃。",
    tags: { diplomacy: "親美日", military: "加速軍購", economy: "供應鏈對齊盟友" },
    start: { "relations.usa": 8, "relations.japan": 5, "relations.china": -6, readiness: 4, trade: -2, tension: 3 },
    boost: ["buy_*", "ex_annual", "intel_alliance", "dip_usa", "dip_japan"], costly: ["cs_*"],
    eventMods: { security: 1.2, diplomacy: 1.1 }, partyBias: { hc: 0.15, ca: -0.2 },
  },
  {
    id: "tw_deterrence", country: "taiwan", title: "自主與嚇阻並重",
    desc: "以不對稱戰力、後備與全社會韌性為主，自己扛起嚇阻；財政壓力較大，盟友關係維持現狀。",
    tags: { diplomacy: "維持現狀", military: "不對稱與後備", economy: "國防優先、財政吃緊" },
    start: { readiness: 5, stability: 2, budget: -6, "relations.usa": 2 },
    boost: ["buy_asym", "buy_logistics", "ex_reserve", "ex_civil", "reserve", "intel_cyber"], costly: ["buy_seaair", "bonds"],
    eventMods: { security: 1.1, economy: 1.1 }, partyBias: { hc: 0.1, xs: 0.1, ca: -0.05 },
  },
  {
    id: "tw_pragmatic", country: "taiwan", title: "務實交流與風險管理",
    desc: "維持溝通管道、管理危機風險，用交流降低誤判；盟友會擔心你的立場，國防投入相對保守。",
    tags: { diplomacy: "兩岸溝通與危機管理", military: "防衛為主、避免刺激", economy: "穩定兩岸經貿" },
    start: { "relations.china": 6, tension: -4, trade: 3, "relations.usa": -3, readiness: -2 },
    boost: ["cs_*", "deescalate", "consult"], costly: ["buy_seaair", "ex_annual"],
    eventMods: { crisis: 0.85, security: 0.9 }, partyBias: { ca: 0.2, xs: 0.05, hc: -0.15 },
  },
  {
    id: "tw_economy_first", country: "taiwan", title: "經濟優先與降低對抗",
    desc: "以產業、財政與民生為優先，降低對抗姿態；經濟較好，但戰備與嚇阻較弱。",
    tags: { diplomacy: "多元經貿", military: "維持基本戰備", economy: "產業與財政優先" },
    start: { gdp: 5, trade: 4, budget: 5, readiness: -4, tension: -2 },
    boost: ["invest_promo", "tax_reform", "asset_activation", "industry", "dip_trade", "spending_review"], costly: ["buy_*", "ex_*"],
    eventMods: { economy: 1.2, tech: 1.1 }, partyBias: { xs: 0.15, ca: 0.1, hc: -0.1 },
  },
  {
    id: "cn_growth_order", country: "china", title: "穩增長與內部整頓",
    desc: "把重心放在經濟、地方債與內部治理；對台以穩為主，外部壓力暫時降低。",
    tags: { diplomacy: "穩定周邊", military: "常態整備", economy: "穩增長、化解風險" },
    start: { gdp: 4, stability: 4, tension: -2, budget: 3 },
    boost: ["infrastructure", "industry", "welfare", "spending_review", "debt_repay", "cn_incentives"], costly: ["cn_ex_joint", "cn_squeeze", "cn_drills"],
    eventMods: { economy: 1.2, country: 1.1 }, partyBias: {},
  },
  {
    id: "cn_hardline", country: "china", title: "對外強硬施壓",
    desc: "以軍演、經濟與外交施壓爭取籌碼；能快速累積壓力，但國際孤立與經濟成本也跟著上升。",
    tags: { diplomacy: "強硬施壓", military: "高強度演訓與擴軍", economy: "承受外部成本" },
    start: { readiness: 5, tension: 6, "relations.usa": -6, "relations.japan": -4, trade: -3 },
    boost: ["cn_ex_joint", "cn_drills", "cn_squeeze", "cn_trade_pressure", "cn_buy_*"], costly: ["cn_talks_offer", "cn_hotline", "deescalate"],
    eventMods: { crisis: 1.3, security: 1.2 }, partyBias: {},
  },
  {
    id: "cn_tech", country: "china", title: "科技自立與供應鏈",
    desc: "集中資源突破關鍵技術、重整供應鏈；短期財政吃緊，長期降低被卡脖子的風險。",
    tags: { diplomacy: "避免全面對抗", military: "資安與電子戰", economy: "科技自立" },
    start: { budget: -5, gdp: -1, readiness: 2, trade: -2, "relations.usa": -2 },
    boost: ["industry", "invest_promo", "intel_cyber", "buy_cyber", "cn_intel_collection"], costly: ["dip_trade", "cn_squeeze"],
    eventMods: { tech: 1.4 }, partyBias: {},
  },
  {
    id: "cn_pragmatic_trade", country: "china", title: "務實緩和與經貿",
    desc: "以經貿合作與對話緩和局勢，換取外部環境穩定；黨內強硬派會質疑你的立場。",
    tags: { diplomacy: "對話與緩和", military: "低調整備", economy: "擴大經貿" },
    start: { "relations.usa": 5, "relations.taiwan": 5, trade: 5, tension: -4, legitimacy: -2 },
    boost: ["cn_talks_offer", "cn_hotline", "cn_incentives", "dip_trade", "deescalate"], costly: ["cn_drills", "cn_squeeze", "cn_ex_joint"],
    eventMods: { diplomacy: 1.2, crisis: 0.85 }, partyBias: {},
  },
];

export const DOCTRINE_MAP = Object.fromEntries(DOCTRINES.map((d) => [d.id, d]));
export const DOCTRINE_DOMAINS = { diplomacy: "外交", military: "軍事", economy: "經濟" };
export const doctrinesFor = (country) => DOCTRINES.filter((d) => d.country === country);
