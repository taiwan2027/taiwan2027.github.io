// 中國開局的畫面用語：同一格資料，坐在北京那張桌子上怎麼稱呼。沒有寫的，照原來的說法。
const CN = {
  sub: "會議室・季度議程　",
  stat: { gdp: "經濟韌性", budget: "中央財政", stability: "社會穩定", approval: "民心（報上來的）", legitimacy: "政權合法性", trade: "對外貿易", readiness: "整體戰備" },
  approval: "民心",
  tabs: { overview: "總覽", domestic: "內政", foreign: "外交與對台", military: "軍事", intel: "情報", politics: "黨務" },
  page: { policy: "黨務與路線", cabinet: "法律與部門主管", focus: "國策", polls: "民情", extreme: "非常手段" },
  group: { society: "社會與輿論", supply: "糧食與能源", allies: "大國與周邊", alliance: "美日的承諾與制裁", cs_dialogue: "兩岸往來", cs_pressure: "對台施壓", crisis_comm: "熱線與降溫", mil_procure: "③ 裝備與交付", infil: "對台影響力", pol_party: "黨務與路線" },
  tag: { election: "人事", review: "距離年底的民主生活會" },
  law: "一次調一級，之後要等 4 季才能再調。",
  cabTitle: "部門主管",
  cabFree: "第一季換人不花政治資本。換掉以後，會議室裡就由新的人說話。",
  cabHint: "換人要花政治資本。換掉以後，會議室裡就由新的人說話。和路線不合的人不會辭職，只會愈來愈少開口。人物皆為虛構。",
  poll: "民情摸底", pollNote: "每季的數字是各地報上來的。會議室越聽不到真話，它就越好看。派人去問要花錢，問到的才是原來的樣子。圖上陰影是誤差範圍，圓點是派人去問的。",
  tiers: { quick: "電話抽問", standard: "派人下去問", large: "換一批人再問一次" },
  issue: { govApproval: "民心", defenseSpending: "贊成多花錢在國防" },
  modal: { cab: "桌邊", one: "主管", seal: "圈閱", memo: "請示件｜由你圈閱" },
  noParty: "每年年底的民主生活會會送來一份結果；重大的政治選項見「非常手段」。",
};
const TW = {
  stat: { gdp: "經濟韌性", budget: "財政能力", stability: "社會穩定", approval: "政府支持率（民調）", legitimacy: "民主合法性", trade: "貿易連結", readiness: "整體戰備" },
};
/** 這一邊的畫面用語：kind 是哪一類，key 是哪一格（不給就回傳整類）；沒有寫就回傳 undefined。 */
export const uiWord = (S, kind, key) => { const x = (S.player === "china" ? CN : TW)[kind]; return key == null ? x : x?.[key]; };
export const cnUi = (S) => (S.player === "china" ? CN : null);
