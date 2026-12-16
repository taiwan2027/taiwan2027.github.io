// 劇情鉤子（手寫）：把區域特性（profiles.js）與軍事存在（forces.js）接到劇情的「構想清單」。
// 這裡只是資料與設計建議，不是事件本身。事件系統（src/engine/**、src/data/events/**）由另一個工作階段維護，
// 要實作時請由事件系統端決定如何讀取：例如以 REGION_TAGS 判斷「某國是否擁有 semiconductor 標籤的區域」，
// 或讓「區域層級數值」（支持度、供應鏈節點）掛在 region.id 上。
//
// 每個鉤子：
//   id        鉤子代號（可當事件 id 前綴）
//   title     中文標題
//   regions   牽涉的區域 id
//   tags      牽涉的標籤（見 profiles.js 的 TAG_LABELS）
//   countries 牽涉的遊戲國家
//   idea      劇情構想（情境層級，不涉及作戰細節）
//   stats     可能影響的國家數值（與 docs/EVENTS.md 的鍵一致）
//   needs     實作前需要的資料或引擎支援
export const STORY_HOOKS = [
  { id: "hualien_quake_recovery", title: "東部災後復原與對外交通", regions: ["TW-HUA", "TW-TTT", "TW-ILA"], tags: ["quake_risk", "disaster_prone", "remote", "tourism"],
    countries: ["taiwan", "japan", "usa"], idea: "2024 年 0403 強震後蘇花路廊中斷、觀光人次大跌。劇情可讓災害再度發生，玩家要在重建預算、觀光補貼與國際人道協助之間取捨；日本與美國的救災協助也會改變雙邊關係。", stats: ["budget", "stability", "approval", "relations.japan", "relations.usa"], needs: ["區域層級的災損／復原值（掛在 TW-HUA 等 id）"] },
  { id: "semiconductor_belt", title: "半導體廊帶與供應鏈集中風險", regions: ["TW-HSZ", "TW-HSQ", "TW-MIA", "TW-TXG", "TW-CYQ", "TW-TNN", "TW-KHH", "JP-43"], tags: ["semiconductor", "tech_hub"],
    countries: ["taiwan", "china", "usa", "japan"], idea: "新竹、中部、南部三大科學園區與熊本（JASM）形成跨國供應鏈。地方水電、地震或出口管制衝擊會各自影響不同廊帶；日本熊本廠的進度則與台日關係連動，但縣內採購多來自縣外。", stats: ["gdp", "trade", "relations.japan", "world"], needs: ["區域層級的產能或供應鏈節點狀態"] },
  { id: "energy_gateways", title: "能源進口樞紐與庫存壓力", regions: ["TW-KEE", "TW-TXG", "TW-YUN", "TW-KHH", "TW-PIF"], tags: ["energy_hub", "lng", "nuclear", "offshore_wind"],
    countries: ["taiwan", "japan", "usa"], idea: "台灣約 96% 能源仰賴進口，公開估計天然氣庫存只夠十餘天。劇情可讓不同接收站與電廠所在縣市承受不同壓力，並讓離岸風電、核能重啟成為地方政治議題。", stats: ["gdp", "stability", "approval", "tension"], needs: ["能源庫存與接收站節點數值"] },
  { id: "outlying_islands_integration", title: "離島與融合示範區的拉扯", regions: ["TW-KIN", "TW-LIE", "TW-PEN", "CN-FJ"], tags: ["frontline_island", "integration_zone", "depopulating"],
    countries: ["taiwan", "china"], idea: "福建被定位為兩岸融合發展示範區，廈金、福馬生活圈的優惠與交流會影響金門、連江地方民意；中央與地方之間在觀光、通勤、民生物資與安全之間取捨。", stats: ["approval", "stability", "tension", "legitimacy"], needs: ["區域層級支持度（偏藍離島 vs 中央政府）"] },
  { id: "okinawa_base_burden", title: "沖繩基地負擔與日美同盟", regions: ["JP-47", "JP-14", "JP-02", "JP-42", "JP-35"], tags: ["base_politics", "us_forces_host"],
    countries: ["japan", "usa"], idea: "沖繩占全國美軍專用設施面積的 70.3%，縣政長年爭議。縣長選舉、事故或環境議題可能讓東京在同盟承諾與地方抗議之間取捨，並影響日美關係與日本政府支持率。", stats: ["approval", "legitimacy", "relations.usa", "stability"], needs: ["區域層級地方支持度"] },
  { id: "sakishima_civil_protection", title: "先島諸島居民的避難與生活物資", regions: ["JP-47"], tags: ["frontline_island", "outlying_island", "typhoon_path"],
    countries: ["japan"], idea: "宮古、石垣、與那國的居民人數有限、對外交通靠海空。劇情可從颱風或區域緊張出發，處理避難演練、物資儲備與觀光客疏散，屬於民防與生活韌性議題。", stats: ["stability", "budget", "approval"], needs: ["區域層級的物資與疏散能力數值"] },
  { id: "north_luzon_edca", title: "北呂宋 EDCA 地點與地方反彈", regions: ["PH-CAG", "PH-ISA", "PH-BTN"], tags: ["edca_site", "base_politics", "typhoon_path"],
    countries: ["usa", "japan"], idea: "卡加延、伊莎貝拉為美菲 EDCA 新增地點所在省，卡加延省長公開擔憂成為攻擊目標；巴丹群島離蘭嶼不到 150 公里。劇情可呈現中央外交承諾與地方安全疑慮之間的張力。", stats: ["relations.usa", "approval", "tension"], needs: ["菲律賓目前沒有可玩資料，需先加入國家與地方支持度"] },
  { id: "rare_earth_leverage", title: "稀土與關鍵礦產出口管理", regions: ["CN-NM", "CN-JX", "CN-FJ", "CN-HN", "CN-SC"], tags: ["rare_earth"],
    countries: ["china", "usa", "japan"], idea: "內蒙古為輕稀土主產地，贛州、龍岩等為重稀土重點。可與現有 cn_rare_earth_leverage 事件結合，讓不同產區的政策與環保議題影響出口管理的選項。", stats: ["trade", "gdp", "relations.usa", "relations.japan"], needs: ["區域層級的產能或政策旗標"] },
  { id: "coastal_ports_shipping", title: "沿海港口、保險與航運", regions: ["CN-ZJ", "CN-SH", "CN-GD", "CN-SD", "TW-KHH", "TW-KEE", "TW-TXG", "JP-40", "JP-23"], tags: ["port", "trade_gateway"],
    countries: ["taiwan", "china", "japan", "usa"], idea: "寧波舟山、上海、深圳、高雄、基隆與名古屋等港口形成海運網路。航運保險飆升、航道壅塞或檢查制度（與 ladder 事件連動）會使不同港口承受不同壓力。", stats: ["trade", "gdp", "world"], needs: ["港口節點吞吐量／壅塞值"] },
  { id: "grain_belt_food", title: "糧食產區與供給韌性", regions: ["CN-HL", "CN-HA", "CN-JL", "TW-YUN", "TW-CHA", "PH-NUE", "JP-15"], tags: ["grain", "agriculture"],
    countries: ["china", "taiwan", "japan"], idea: "黑龍江、河南、吉林、新怡詩夏與台灣中南部是糧食與農業供給節點。天候、運輸中斷或出口限制會讓糧價與民生穩定連動。", stats: ["stability", "approval", "trade", "world"], needs: ["糧食庫存／產量數值"] },
  { id: "aging_and_depopulation", title: "高齡化與離島人口外流", regions: ["TW-TPE", "TW-KIN", "TW-LIE", "TW-YUN", "JP-32", "JP-31", "JP-05"], tags: ["aging", "depopulating"],
    countries: ["taiwan", "japan"], idea: "台灣已有 14 個縣市進入超高齡社會，金門、連江人口減少幅度最大。劇情可處理醫療、離島交通補貼與災害時的脆弱人口，成為社會穩定與民主治理的長期議題。", stats: ["stability", "budget", "approval"], needs: ["區域層級人口結構數值"] },
  { id: "theater_commands_signals", title: "戰區與艦隊動態的外部解讀（抽象）", regions: ["CN-JS", "CN-ZJ", "CN-FJ", "CN-GD", "CN-SD"], tags: ["theater_east", "theater_south", "theater_north", "fleet_hq"],
    countries: ["taiwan", "japan", "usa"], idea: "年度演訓、轄區換防與例行公告被各國研判為訊號。可讓玩家在「過度解讀」與「冷處理」之間選擇，影響緊張度與雙邊關係；內容只處理政治訊號，不涉及作戰細節。", stats: ["tension", "relations.usa", "relations.japan"], needs: ["與 calendar 事件整合"] },
];
