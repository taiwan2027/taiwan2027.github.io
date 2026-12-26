// 介面分類表：分頁 → 群組。每個行動以 actions.js 的 group 欄位對應到這裡的一個群組。
// 行動的 tab 欄位是引擎用的職權領域（roles.js powerOf），與介面分頁不同。
export const UI_TABS = [
  ["overview", "總覽"], ["domestic", "內政"], ["foreign", "外交與兩岸"],
  ["military", "軍事"], ["intel", "情報"], ["politics", "政治"],
];

// 政治分頁的子頁
export const POLITICS_PAGES = [
  ["policy", "施政與黨務"], ["cabinet", "法律與閣員"], ["focus", "國策"], ["congress", "國會與憲政"], ["polls", "選舉與民調"], ["caucus", "黨團"], ["extreme", "非常手段"],
];

export const GROUPS = [
  { id: "rebuild", tab: "domestic", label: "戰後重建" },
  { id: "gov_policy", tab: "domestic", label: "施政" },
  { id: "fiscal", tab: "domestic", label: "財政" },
  { id: "society", tab: "domestic", label: "社會與媒體" },
  { id: "supply", tab: "domestic", label: "補給與能源" },
  { id: "allies", tab: "foreign", label: "大國與盟友" },
  { id: "alliance", tab: "foreign", label: "承諾與陣營" },
  { id: "cs_dialogue", tab: "foreign", label: "兩岸對話" },
  { id: "cs_pressure", tab: "foreign", label: "對岸施壓與回應" },
  { id: "crisis_comm", tab: "foreign", label: "危機溝通" },
  { id: "mil_force", tab: "military", label: "① 戰力總覽" },
  { id: "mil_procure", tab: "military", label: "③ 軍購與交貨" },
  { id: "mil_drill", tab: "military", label: "④ 演習" },
  { id: "mil_war", tab: "military", label: "⑤ 戰時", phases: ["blockade", "war"] },
  { id: "intel_ops", tab: "intel", label: "情報行動" },
  { id: "infil", tab: "intel", label: "影響力布局" },
  { id: "pol_party", tab: "politics", page: "policy", label: "施政與黨務" },
  { id: "pol_congress", tab: "politics", page: "congress", label: "國會行動" },
  { id: "pol_caucus", tab: "politics", page: "caucus", label: "黨團", roles: ["caucus"] },
  { id: "pol_extreme", tab: "politics", page: "extreme", label: "非常手段" },
];

export const GROUP_MAP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
