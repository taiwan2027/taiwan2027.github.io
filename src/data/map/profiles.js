// 區域特性資料（手寫）：每個區域的產業、地理、社會、政治傾向與軍事存在概況。
// 以 region.id（見 regions.js）為鍵，讓引擎與事件日後可以「讀取區域特性來影響劇情」。
//
// 欄位
//   traits  一到數句的特性描述（繁體中文）
//   tags    受控詞彙（見 TAG_LABELS），事件條件、權重可以用標籤查詢
//   lean    （僅台灣）政治傾向的概略描述，非精確得票
//   mil     軍事存在的「區域層級概略等級」：army/navy/air = 該國自身軍隊，us = 美軍；0 無或極少、1 少、2 中、3 高
//           note 只寫公開資料可見的區域性質（如「艦隊指揮機構所在省」），不含設施座標、單位編制、兵力數量或弱點
//   src     對應 SOURCES 的鍵；沒有 src 的內容來自撰寫者的一般知識，尚未逐條查證，發行前請核對
//
// 邊界：與遊戲其他部分一致，軍事部分一律抽象、區域層級，不描述部署細節、路線、時程或攻擊面。
// 軍事存在等級是依公開報導做的「概略分級」，不是兵力統計。

export const SOURCES = {
  tw_elect: { title: "中央社：2024 選舉結果一次看", url: "https://www.cna.com.tw/news/aipl/202401135011.aspx" },
  tw_pop: { title: "鏡週刊：台灣各縣市人口與高齡化排名", url: "https://city.gvm.com.tw/article/123373" },
  tw_aging: { title: "聯合報：台灣邁入超高齡社會", url: "https://udn.com/news/story/7266/9254576" },
  tw_energy: { title: "Taiwan Security Monitor：能源設施與進口依賴", url: "https://tsm.schar.gmu.edu/?p=889" },
  tw_lng: { title: "ASPI Strategist：台灣能源安全", url: "https://www.aspistrategist.org.au/taiwan-lacks-clarity-on-energy-security/" },
  tw_keelung: { title: "中央社：基隆港第四接收站", url: "https://www.cna.com.tw/news/aloc/202311130293.aspx" },
  tw_tsmc_tainan: { title: "台積公司：晶圓十八廠座落南科", url: "https://pr.tsmc.com/chinese/news/1951" },
  tw_parks: { title: "數位時代：台灣科學園區", url: "https://www.bnext.com.tw/article/83700/taiwan-science-park" },
  tw_tongluo: { title: "中央社：台積電銅鑼先進封裝廠", url: "https://www.cna.com.tw/news/afe/202307250384.aspx" },
  tw_taichung: { title: "臺中市產業發展概況", url: "https://www.dbas.taichung.gov.tw/media/624587/109-016-臺中市產業發展概況.pdf" },
  tw_hualien: { title: "報導者：0403 強震後的花蓮", url: "https://www.twreporter.org/topics/taiwan-0403earthquake-hualien" },
  tw_ncdr: { title: "國家災害防救科技中心：0403 花蓮地震", url: "https://ncdr.nat.gov.tw/UploadFile/Newsletter/3ffcfef6d1934494be50e8688d03bb21.pdf" },
  tw_forces: { title: "鏡週刊：國軍陸海空軍在哪些縣市有基地", url: "https://city.gvm.com.tw/article/87477" },
  cn_gdp: { title: "36氪：2025 年 GDP 十強省份", url: "https://www.36kr.com/p/3657408364946310" },
  cn_ree: { title: "我們的中國故事：中國稀土分布", url: "https://www.ourchinastory.com/zh/15291" },
  cn_fujian: { title: "人民日報：福建兩岸融合發展示範區", url: "https://paper.people.com.cn/rmrb/html/2023-09/18/nw.D110000renmrb_20230918_4-01.htm" },
  cn_theater: { title: "中央社：中部戰區轄 7 省市", url: "https://www.cna.com.tw/news/acn/201609150208.aspx" },
  jp_okinawa: { title: "沖繩縣：美軍基地統計資料（2026）", url: "https://www.pref.okinawa.lg.jp/_res/projects/default_project/_page_/001/040/380/04_20260331_qap6p7.pdf" },
  jp_jasm: { title: "熊本縣：半導體產業資料", url: "https://www.pref.kumamoto.jp/uploaded/attachment/225945.pdf" },
  ph_edca: { title: "The Diplomat：新增四處 EDCA 地點", url: "https://thediplomat.com/2023/04/philippine-us-reveal-sites-of-four-additional-edca-facilities" },
  ph_edca2: { title: "Philstar：新 EDCA 地點在卡加延、伊莎貝拉、巴拉望", url: "https://www.philstar.com/headlines/2023/04/03/2256598/palace-four-new-edca-sites-will-be-cagayan-isabela-palawan" },
};

export const TAG_LABELS = {
  capital: "首都／政治中心", finance: "金融", services: "服務業", aging: "高齡化", depopulating: "人口外流",
  growth: "人口成長", populous: "人口稠密", semiconductor: "半導體", electronics: "電子／資通訊", machinery: "機械製造",
  manufacturing: "製造業", petrochemical: "石化", steel: "鋼鐵", shipbuilding: "造船", autos: "汽車",
  port: "大型港口", airport: "航空門戶", energy_hub: "能源樞紐", coal: "煤炭", offshore_wind: "離岸風電",
  hydro_power: "水力發電", agriculture: "農業", grain: "糧食產區", fishery: "漁業", tourism: "觀光",
  rare_earth: "稀土／關鍵礦產", trade_gateway: "對外貿易門戶", free_trade: "自由貿易區", disaster_prone: "天然災害高風險",
  indigenous: "原住民聚居", outlying_island: "離島", frontline_island: "前線離島", mountain: "山區",
  taiwan_biz: "台商／台資聚落", integration_zone: "對台融合示範", migrant_workers: "外籍移工聚集",
  us_forces_host: "美軍駐紮地", edca_site: "美菲 EDCA 協議地點", fleet_hq: "艦隊指揮機構所在", theater_east: "東部戰區轄區",
  theater_south: "南部戰區轄區", theater_north: "北部戰區轄區", theater_central: "中部戰區轄區", theater_west: "西部戰區轄區",
  base_politics: "基地負擔政治", quake_risk: "地震風險", typhoon_path: "颱風路徑", border_trade: "邊境貿易",
  heavy_industry: "重工業", data_center: "資料中心／大數據", special_admin: "特別行政區", remote: "偏遠、基礎建設薄弱",
  nuclear: "核能設施", lng: "天然氣接收", tech_hub: "科技研發聚落", culture: "文化／教育重鎮", independence_politics: "地方政治特殊",
};

export const MIL_LEVELS = ["無或極少", "少", "中", "高"];

const R = {};
const p = (id, traits, tags, extra = {}) => { R[id] = { traits, tags, ...extra }; };
const m = (army, navy, air, extra = {}) => ({ army, navy, air, us: 0, ...extra });

// ───────────── 台灣（22 縣市） ─────────────
p("TW-TPE", ["首都，政治、金融與總部經濟中心；老年人口占比為全台最高", "2024 總統選舉中民眾黨候選人在此得票 23.8%，是三黨角力的城市"], ["capital", "finance", "services", "aging", "culture"], { lean: "藍綠白三方競爭", mil: m(1, 1, 1, { note: "國防指揮機構所在" }), src: ["tw_pop", "tw_elect"] });
p("TW-TPQ", ["人口與戶數最多的直轄市，衛星城市與製造、港口並存", "2024 總統選舉中民進黨候選人在此得票數全台最多（約 94.9 萬票）"], ["populous", "manufacturing", "port"], { lean: "藍綠拉鋸", mil: m(1, 0, 0), src: ["tw_elect"] });
p("TW-TAO", ["國際機場所在的航空門戶，工業區密集、外籍移工聚集", "人口持續正成長，客家與原住民人口比例高"], ["airport", "manufacturing", "migrant_workers", "growth"], { mil: m(2, 0, 2, { note: "陸軍與空軍設施較集中" }), src: ["tw_pop"] });
p("TW-HSZ", ["竹科所在，台灣半導體與電子產業最密集的核心之一"], ["semiconductor", "electronics", "tech_hub", "culture"], { mil: m(0, 0, 2, { note: "空軍設施所在" }), src: ["tw_parks"] });
p("TW-HSQ", ["竹科周邊，年輕家庭多，老年人口占比為全台最低", "人口正成長，客家文化濃厚"], ["semiconductor", "electronics", "tech_hub", "growth"], { mil: m(1, 0, 1), src: ["tw_pop", "tw_parks"] });
p("TW-MIA", ["山地丘陵占全縣 80% 以上，草莓與杭菊重要產區，休閒農業與客家文化", "銅鑼園區規劃台積電先進封裝廠；2024 總統選舉屬國民黨穩定票倉"], ["agriculture", "tourism", "mountain", "semiconductor"], { lean: "偏藍", mil: m(1, 0, 0), src: ["tw_taichung", "tw_tongluo", "tw_elect"] });
p("TW-TXG", ["中部經濟核心，精密機械聚落（工具機、零組件、自行車、航太）", "中部科學園區，台積電 Fab 25 等先進製程與封裝；人口正成長", "港口與火力電廠為中部電力與物流樞紐"], ["machinery", "semiconductor", "port", "energy_hub", "growth", "tech_hub"], { mil: m(2, 0, 2, { note: "陸軍與空軍設施較集中" }), src: ["tw_taichung", "tw_parks", "tw_pop"] });
p("TW-CHA", ["農業與金屬加工並重，外海為台灣離岸風電主要開發海域", "人口密度高、工廠散布於農村，為台灣的「製造農業縣」"], ["agriculture", "manufacturing", "offshore_wind", "steel"], { mil: m(1, 0, 0), src: ["tw_lng"] });
p("TW-NAN", ["台灣唯一不靠海的縣，山區與水庫、觀光（日月潭）與原住民文化", "921 地震的重災區，地質與災防是長年議題"], ["mountain", "tourism", "indigenous", "quake_risk", "agriculture"], { mil: m(1, 0, 0) });
p("TW-YUN", ["農業大縣（稻米、蔬果、畜牧），人口外流與高齡化明顯", "麥寮工業區為台塑石化與電廠所在，是石化與電力重要節點"], ["agriculture", "petrochemical", "energy_hub", "depopulating", "aging"], { mil: m(1, 0, 0), src: ["tw_lng"] });
p("TW-CYI", ["中南部小型都會，教育與服務業為主，政治傾向受地方經營影響大"], ["services", "culture"], { mil: m(1, 0, 1) });
p("TW-CYQ", ["農漁業縣，山區與阿里山觀光；台積電嘉義先進封裝廠推進中"], ["agriculture", "fishery", "tourism", "mountain", "semiconductor"], { mil: m(1, 0, 2, { note: "空軍設施所在" }), src: ["tw_parks"] });
p("TW-TNN", ["南科所在，台積電晶圓十八廠等先進製程，南部半導體核心", "古都、文化觀光與農漁業；2024 總統選舉為民進黨得票率最高的縣市（50.95%）"], ["semiconductor", "tech_hub", "tourism", "agriculture", "fishery"], { lean: "偏綠", mil: m(1, 1, 2, { note: "空軍設施所在" }), src: ["tw_tsmc_tainan", "tw_parks", "tw_elect"] });
p("TW-KHH", ["台灣最大港口與重工業城市：鋼鐵、石化、造船、煉油", "台積電 Fab 22 等晶圓廠落腳，半導體與傳統重工並存", "海軍主要軍港所在；南部傳統綠營地區"], ["port", "heavy_industry", "steel", "petrochemical", "shipbuilding", "semiconductor", "fleet_hq", "energy_hub"], { mil: m(2, 3, 1, { note: "海軍主要軍港與教育機構所在" }), src: ["tw_parks", "tw_forces"] });
p("TW-PIF", ["農漁業縣（漁港、熱帶水果），南端恆春半島為國家公園與觀光區", "核能電廠所在縣（已停機、待除役）；颱風路徑常經過"], ["agriculture", "fishery", "tourism", "nuclear", "typhoon_path", "indigenous"], { mil: m(2, 0, 2, { note: "陸軍與空軍設施較集中" }), src: ["tw_forces"] });
p("TW-ILA", ["東北角農業與觀光縣，雪山隧道縮短與臺北的距離", "蘇澳港與漁港，海軍設施所在；民進黨傳統強區"], ["agriculture", "tourism", "fishery", "port"], { mil: m(1, 2, 0, { note: "海軍設施所在" }), src: ["tw_forces"] });
p("TW-HUA", ["觀光與水泥、非金屬礦產業為主，原住民人口全台最多（約 9.5 萬）", "2024-04-03 規模 7.2 強震造成 18 死、蘇花公路中斷，觀光人次大跌；之後颱風再度重創山區道路", "國民黨穩定票倉；東部對外交通脆弱，是災防與韌性議題的代表"], ["tourism", "indigenous", "quake_risk", "disaster_prone", "remote", "mountain"], { lean: "偏藍", mil: m(1, 0, 3, { note: "空軍主要設施所在" }), src: ["tw_hualien", "tw_ncdr", "tw_pop", "tw_elect", "tw_forces"] });
p("TW-TTT", ["原住民人口全台第三（約 7.9 萬），農業（釋迦、茶）與觀光為主", "蘭嶼屬臺東縣，距菲律賓巴丹群島不到 150 公里；東部對外交通脆弱", "國民黨穩定票倉"], ["indigenous", "agriculture", "tourism", "remote", "outlying_island", "disaster_prone"], { lean: "偏藍", mil: m(1, 0, 2, { note: "空軍設施所在" }), src: ["tw_pop", "tw_elect", "tw_forces"] });
p("TW-PEN", ["台灣海峽中的離島縣，觀光、漁業為主，風大、海上交通是生活命脈", "戰略位置在海峽中間，但居民人口少、基礎建設有限"], ["outlying_island", "tourism", "fishery", "remote"], { mil: m(3, 2, 1, { note: "離島防衛重點之一" }), src: ["tw_forces"] });
p("TW-KIN", ["最靠近中國大陸的離島縣，與廈門隔海相望；小三通、觀光、高粱酒", "戰地歷史濃厚；國民黨穩定票倉；2025 年人口減少幅度為全台最大（約 2.9%）"], ["frontline_island", "outlying_island", "tourism", "depopulating", "integration_zone"], { lean: "偏藍", mil: m(3, 1, 0, { note: "前線離島防衛重點" }), src: ["tw_pop", "tw_elect", "cn_fujian"] });
p("TW-LIE", ["馬祖列島（南竿、北竿、莒光、東引），全台人口最少，戶量最高", "與福州相望；國民黨穩定票倉；2025 年人口減少約 2.6%"], ["frontline_island", "outlying_island", "tourism", "depopulating", "remote", "integration_zone"], { lean: "偏藍", mil: m(3, 1, 0, { note: "前線離島防衛重點" }), src: ["tw_pop", "tw_elect", "cn_fujian"] });
p("TW-KEE", ["北部主要港口，基隆港旁的天然氣接收站（協和電廠）是北部電力與進口能源節點", "港務、軍港與雨都，傾向偏藍"], ["port", "energy_hub", "lng", "services"], { mil: m(1, 2, 0, { note: "海軍設施所在" }), src: ["tw_keelung", "tw_forces"] });

// ───────────── 中國 ─────────────
const east = ["theater_east"], south = ["theater_south"], north = ["theater_north"], central = ["theater_central"], west = ["theater_west"];
const cmil = (a, n, f, note) => ({ army: a, navy: n, air: f, us: 0, note });
p("CN-GD", ["全國 GDP 第一（約 14.6 兆人民幣），連續 37 年居首，製造與出口大省", "深圳、廣州為科技與電子供應鏈核心，台商與外貿重鎮；毗鄰香港、澳門"], ["manufacturing", "electronics", "trade_gateway", "port", "taiwan_biz", "fleet_hq", ...south], { mil: cmil(2, 3, 2, "南海艦隊指揮機構所在省"), src: ["cn_gdp", "cn_theater"] });
p("CN-JS", ["GDP 第二（約 14.2 兆），製造業強省；蘇州、昆山一帶為台商與電子產業聚落", "2025 年社會消費品零售總額首度超越廣東"], ["manufacturing", "electronics", "taiwan_biz", "port", ...east], { mil: cmil(2, 2, 2, "東部戰區指揮機構所在省"), src: ["cn_gdp"] });
p("CN-SD", ["GDP 第三、首度突破 10 兆，北方第一經濟大省", "傳統重工業、化工與農業大省；青島為北方主要港口與海軍基地城市"], ["manufacturing", "heavy_industry", "port", "agriculture", "rare_earth", "fleet_hq", ...north], { mil: cmil(2, 3, 2, "北海艦隊指揮機構所在省"), src: ["cn_gdp", "cn_ree"] });
p("CN-ZJ", ["GDP 第四（約 9.45 兆），民營經濟發達，寧波舟山港為全球貨物吞吐量最大的港口之一", "義烏小商品與跨境電商，是外貿與供應鏈的重要節點"], ["port", "trade_gateway", "manufacturing", "fleet_hq", ...east], { mil: cmil(2, 3, 2, "東海艦隊指揮機構所在省"), src: ["cn_gdp", "cn_theater"] });
p("CN-FJ", ["GDP 約 6.02 兆，與台灣一海之隔，歷史、語言與商貿連結深", "2023 年中央文件將福建定位為「兩岸融合發展示範區」，支持廈門與金門、福州與馬祖深化融合，平潭為對台窗口", "龍岩為重稀土產區之一；沿海港口與台商眾多"], ["integration_zone", "taiwan_biz", "port", "rare_earth", "trade_gateway", ...east], { mil: cmil(3, 2, 3, "對台前沿省份"), src: ["cn_gdp", "cn_fujian", "cn_ree"] });
p("CN-SH", ["金融、航運與貿易中心，長三角龍頭；洋山港為重要樞紐", "台商與外資集中"], ["finance", "port", "trade_gateway", "taiwan_biz", "capital", ...east], { mil: cmil(1, 2, 1, "東部戰區轄區"), src: ["cn_gdp"] });
p("CN-AH", ["半導體與新能源車近年成長快（2025 年上半年 GDP 一度超過湖南）", "內陸承接沿海製造外溢"], ["manufacturing", "semiconductor", "autos", ...east], { mil: cmil(2, 0, 1, "東部戰區轄區"), src: ["cn_gdp", "cn_theater"] });
p("CN-JX", ["贛州為重稀土主要產區之一，是關鍵礦產供應鏈與出口管制議題的核心"], ["rare_earth", "manufacturing", "agriculture", ...east], { mil: cmil(1, 0, 1, "東部戰區轄區"), src: ["cn_ree"] });
p("CN-HI", ["自由貿易港與熱帶旅遊省份，GDP 低於 1 兆；南海方向的海上門戶"], ["free_trade", "tourism", "fishery", "port", ...south], { mil: cmil(1, 3, 2, "南部戰區轄區，南方海上方向"), src: ["cn_gdp"] });
p("CN-GX", ["面向東協的邊境與港口省份，邊貿與糖、水果、礦產"], ["border_trade", "port", "agriculture", "rare_earth", ...south], { mil: cmil(2, 1, 1, "南部戰區轄區"), src: ["cn_ree"] });
p("CN-HN", ["工程機械與製造大省（GDP 全國前十），重稀土分布省份之一"], ["manufacturing", "machinery", "rare_earth", ...south], { mil: cmil(2, 0, 1, "南部戰區轄區"), src: ["cn_gdp", "cn_ree"] });
p("CN-HB", ["武漢為光電、汽車與科研重鎮，長江中游樞紐（GDP 全國前十）"], ["manufacturing", "autos", "electronics", "culture", ...central], { mil: cmil(2, 0, 1, "中部戰區轄區"), src: ["cn_gdp", "cn_theater"] });
p("CN-HA", ["人口與糧食大省；工業戰略性新興產業占規模以上工業 26.1%，引進比亞迪等龍頭企業", "鄭州為重要交通與物流樞紐"], ["grain", "agriculture", "manufacturing", "autos", ...central], { mil: cmil(2, 0, 1, "中部戰區轄區"), src: ["cn_gdp", "cn_theater"] });
p("CN-HE", ["環繞北京、天津的鋼鐵與重工業大省"], ["steel", "heavy_industry", "agriculture", ...central], { mil: cmil(2, 0, 1, "中部戰區轄區"), src: ["cn_theater"] });
p("CN-BJ", ["首都與政治決策中心，高校與科研集中"], ["capital", "culture", "finance", ...central], { mil: cmil(2, 0, 1, "中部戰區轄區"), src: ["cn_theater"] });
p("CN-TJ", ["北方重要港口與製造業城市，京津冀海上門戶"], ["port", "manufacturing", ...central], { mil: cmil(1, 1, 1, "中部戰區轄區"), src: ["cn_theater"] });
p("CN-SX", ["煤炭與能源大省，轉型壓力大"], ["coal", "energy_hub", "heavy_industry", ...central], { mil: cmil(1, 0, 1, "中部戰區轄區"), src: ["cn_theater"] });
p("CN-SN", ["能源化工、航太與科研（西安）；煤炭與天然氣產區"], ["coal", "energy_hub", "culture", ...central], { mil: cmil(1, 0, 1, "中部戰區轄區"), src: ["cn_theater"] });
p("CN-NM", ["白雲鄂博為輕稀土主要產地，稀土儲量約占全國八成以上；煤炭與風光電基地"], ["rare_earth", "coal", "energy_hub", "agriculture", ...north], { mil: cmil(1, 0, 1, "北部戰區為主"), src: ["cn_ree"] });
p("CN-LN", ["東北重工業與港口（大連），造船與裝備製造基礎"], ["heavy_industry", "shipbuilding", "port", ...north], { mil: cmil(2, 2, 1, "北部戰區指揮機構所在省"), src: ["cn_theater"] });
p("CN-JL", ["汽車與糧食產區，東北亞邊貿"], ["autos", "grain", "border_trade", ...north], { mil: cmil(2, 0, 1, "北部戰區轄區") });
p("CN-HL", ["黑土地糧食基地，能源與邊貿（對俄）"], ["grain", "agriculture", "border_trade", "energy_hub", ...north], { mil: cmil(2, 0, 1, "北部戰區轄區") });
p("CN-SC", ["人口與 GDP 大省（全國前五），電子資訊、水電與農業，西南樞紐"], ["manufacturing", "electronics", "hydro_power", "agriculture", "rare_earth", ...west], { mil: cmil(2, 0, 2, "西部戰區指揮機構所在省"), src: ["cn_gdp", "cn_ree"] });
p("CN-CQ", ["西南直轄市，汽車與電子製造，長江上游航運樞紐"], ["manufacturing", "autos", "electronics", "port", ...west], { mil: cmil(1, 0, 1, "西部戰區轄區") });
p("CN-GZ", ["大數據與資料中心基地，水電、礦產與稀土分布省份之一"], ["data_center", "hydro_power", "mountain", "rare_earth", ...south], { mil: cmil(1, 0, 1, "南部戰區轄區"), src: ["cn_ree"] });
p("CN-YN", ["面向東南亞的邊境省份，水電、礦產與邊貿，稀土分布省份之一"], ["border_trade", "hydro_power", "rare_earth", "mountain", ...south], { mil: cmil(2, 0, 1, "南部戰區轄區"), src: ["cn_ree"] });
p("CN-GS", ["西北風光電基地與重工業，黃河上游水資源"], ["energy_hub", "heavy_industry", "remote", ...west], { mil: cmil(1, 0, 1, "西部戰區轄區") });
p("CN-NX", ["煤化工與風光電基地，面積小的西北自治區"], ["coal", "energy_hub", ...west], { mil: cmil(1, 0, 0, "西部戰區轄區") });
p("CN-QH", ["三江源與鹽湖資源（鋰等），高原與水源涵養區"], ["remote", "rare_earth", "hydro_power", ...west], { mil: cmil(1, 0, 0, "西部戰區轄區") });
p("CN-XJ", ["面積最大的省級區，能源（油氣、煤）與棉花產區，對中亞的陸路門戶"], ["energy_hub", "agriculture", "border_trade", "remote", ...west], { mil: cmil(2, 0, 2, "西部戰區轄區") });
p("CN-XZ", ["高原與水源地，交通與基礎建設發展中，邊境地區"], ["remote", "hydro_power", "mountain", ...west], { mil: cmil(2, 0, 1, "西部戰區轄區") });
p("CN-HK", ["國際金融與航運中心，特別行政區；轉口貿易、台港商貿連結"], ["finance", "port", "trade_gateway", "special_admin"], { mil: cmil(1, 1, 0, "特別行政區，另有駐軍") });

// ───────────── 日本 ─────────────
const jmil = (a, n, f, us, note) => ({ army: a, navy: n, air: f, us, note });
p("JP-47", ["沖繩：全國面積僅 0.6%，卻集中約 70.3% 的美軍專用設施面積（沖繩縣 2025 年統計），基地負擔是縣政長年核心議題", "觀光為產業支柱；先島諸島（宮古、石垣、與那國）離台灣最近，居民避難與生活物資供給是防衛討論重點", "颱風頻繁；與台灣在地理與經貿上連結緊密"], ["us_forces_host", "base_politics", "tourism", "frontline_island", "outlying_island", "typhoon_path", "remote"], { mil: jmil(2, 2, 2, 3, "日本自衛隊與美軍皆有高度存在"), src: ["jp_okinawa"] });
p("JP-46", ["九州南端，含奄美等南西諸島，農畜產與航太（種子島）", "自衛隊海空設施所在，火山與颱風災害風險高"], ["agriculture", "outlying_island", "disaster_prone", "typhoon_path"], { mil: jmil(1, 2, 2, 0, "自衛隊海空設施所在") });
p("JP-43", ["「矽島九州」的核心：台積電 JASM 熊本第一廠已於 2024 年底量產，第二廠規劃中", "半導體供應鏈（原材料、設備）聚集，帶動地方經濟，但多數採購仍來自縣外", "2016 年熊本地震的記憶使災防敏感度高"], ["semiconductor", "tech_hub", "quake_risk", "agriculture"], { mil: jmil(2, 0, 0, 0, "陸上自衛隊駐地"), src: ["jp_jasm"] });
p("JP-40", ["九州最大都市福岡，亞洲門戶與創業城市，台日經貿往來緊密", "台灣經濟部曾表示考慮在福岡設立協助台企進駐九州的新公司"], ["services", "trade_gateway", "port", "airport", "taiwan_biz"], { mil: jmil(1, 1, 2, 0, "自衛隊設施所在"), src: ["jp_jasm"] });
p("JP-42", ["造船與離島縣，佐世保為重要海軍港口城市（美軍與海上自衛隊）", "離對馬、五島等外海島嶼多，漁業與觀光"], ["shipbuilding", "port", "us_forces_host", "outlying_island", "fishery", "base_politics"], { mil: jmil(1, 2, 1, 2, "海軍設施所在，含美軍"), src: [] });
p("JP-35", ["本州最西端，岩國有美海兵隊與海上自衛隊共用的航空設施；化工與重工業地帶"], ["us_forces_host", "petrochemical", "heavy_industry", "port", "base_politics"], { mil: jmil(1, 2, 2, 2, "自衛隊與美軍設施所在") });
p("JP-34", ["呉為海上自衛隊的重要基地城市；汽車（馬自達）與造船產業"], ["autos", "shipbuilding", "port", "culture"], { mil: jmil(1, 3, 0, 0, "海上自衛隊設施所在") });
p("JP-45", ["農畜產與觀光為主；空自設施所在，太平洋沿岸南海海溝地震風險"], ["agriculture", "tourism", "quake_risk", "typhoon_path"], { mil: jmil(0, 0, 2, 0, "航空自衛隊設施所在") });
p("JP-44", ["溫泉觀光與鋼鐵、化工；九州東北部"], ["tourism", "steel", "manufacturing"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-41", ["農業與陶瓷、九州北部；半導體供應鏈外溢地帶"], ["agriculture", "manufacturing", "semiconductor"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-33", ["瀨戶內重工業與農產，水島臨海工業區"], ["heavy_industry", "petrochemical", "port"], { mil: jmil(0, 0, 0, 0, "") });
p("JP-32", ["日本海側，人口外流與高齡化顯著的農漁縣"], ["agriculture", "fishery", "depopulating", "aging"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-31", ["人口最少的縣，日本海側農漁與觀光（砂丘）"], ["agriculture", "fishery", "depopulating", "aging"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-38", ["瀨戶內與四國西部，柑橘、造船與毛巾製造"], ["agriculture", "shipbuilding", "manufacturing"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-39", ["太平洋側農漁縣，南海海溝巨大地震與海嘯風險高"], ["agriculture", "fishery", "quake_risk", "typhoon_path", "disaster_prone"], { mil: jmil(0, 0, 0, 0, "") });
p("JP-36", ["四國東部，製造與農業，山區多"], ["agriculture", "manufacturing", "quake_risk"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-37", ["面積最小的縣，瀨戶內海交通要衝"], ["services", "agriculture"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-28", ["阪神工業帶西部，神戶港為重要貿易港，歷史上經歷阪神大地震"], ["port", "manufacturing", "quake_risk", "trade_gateway"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-27", ["關西經濟中心，商業、批發與製造，與台灣商貿往來密切"], ["services", "manufacturing", "trade_gateway", "port", "taiwan_biz"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-26", ["古都與文化教育重鎮，精密電子與觀光"], ["culture", "tourism", "electronics"], { mil: jmil(1, 0, 0, 0, "") });
p("JP-13", ["首都東京：政治、金融與企業總部集中，駐日美空軍司令部所在縣市之一"], ["capital", "finance", "services", "us_forces_host", "populous"], { mil: jmil(1, 0, 1, 2, "政府與防衛指揮機構、美軍航空設施所在") });
p("JP-14", ["橫濱與川崎工業帶；橫須賀為美國海軍重要基地所在，地方政治常與基地議題連動"], ["us_forces_host", "port", "manufacturing", "populous", "base_politics"], { mil: jmil(1, 2, 0, 3, "美國海軍與海上自衛隊設施所在") });
p("JP-02", ["北本州農漁縣，三澤有美空軍與航空自衛隊共用設施"], ["agriculture", "fishery", "us_forces_host", "depopulating"], { mil: jmil(2, 0, 2, 2, "自衛隊與美軍設施所在") });
p("JP-01", ["北海道：農業、酪農與漁業大區，陸上自衛隊兵力與設施相對集中，面向俄羅斯方向"], ["agriculture", "fishery", "tourism", "remote"], { mil: jmil(3, 1, 2, 0, "陸上自衛隊主力區域之一") });
const jpNote = { mil: jmil(1, 0, 0, 0, "") };
[["JP-03", "岩手縣", ["agriculture", "fishery", "quake_risk"], "三陸沿岸為東日本大震災災區，農畜產與漁業"],
 ["JP-04", "宮城縣", ["port", "quake_risk", "manufacturing"], "仙台為東北最大都市；震災復興與製造、港口"],
 ["JP-05", "秋田縣", ["agriculture", "depopulating", "aging"], "稻米與人口減少最快的縣之一"],
 ["JP-06", "山形縣", ["agriculture", "manufacturing"], "水果與精密製造"],
 ["JP-07", "福島縣", ["agriculture", "energy_hub", "quake_risk", "nuclear"], "核災後的復興與能源轉型"],
 ["JP-08", "茨城縣", ["manufacturing", "nuclear", "port"], "筑波研究學園都市與核能研究、港灣工業"],
 ["JP-09", "栃木縣", ["manufacturing", "agriculture"], "汽車零組件與草莓產區"],
 ["JP-10", "群馬縣", ["manufacturing", "autos"], "汽車與電機製造"],
 ["JP-11", "埼玉縣", ["populous", "manufacturing"], "東京都會區衛星都市，製造與物流"],
 ["JP-12", "千葉縣", ["port", "airport", "petrochemical"], "成田機場與京葉臨海工業區"],
 ["JP-15", "新潟縣", ["agriculture", "port", "energy_hub"], "稻米產地、日本海側港口與電力設施"],
 ["JP-16", "富山縣", ["manufacturing", "hydro_power"], "藥品、鋁製品與水力發電"],
 ["JP-17", "石川縣", ["culture", "tourism", "quake_risk"], "傳統工藝與觀光，2024 年能登半島地震災區"],
 ["JP-18", "福井縣", ["nuclear", "energy_hub", "fishery"], "核能電廠集中的日本海側縣"],
 ["JP-19", "山梨縣", ["agriculture", "tourism"], "葡萄與富士山觀光"],
 ["JP-20", "長野縣", ["manufacturing", "tourism", "electronics"], "精密機械與高原觀光"],
 ["JP-21", "岐阜縣", ["manufacturing"], "航太與機械零組件"],
 ["JP-22", "靜岡縣", ["manufacturing", "autos", "quake_risk", "port"], "汽車與機車製造，南海海溝地震警戒區"],
 ["JP-23", "愛知縣", ["autos", "manufacturing", "port", "trade_gateway"], "豐田所在的日本製造業核心，名古屋港為日本貿易額最大的港口之一"],
 ["JP-24", "三重縣", ["manufacturing", "electronics", "tourism"], "半導體與石化聚落、伊勢志摩觀光"],
 ["JP-25", "滋賀縣", ["manufacturing", "agriculture"], "琵琶湖水源與製造業"],
 ["JP-29", "奈良縣", ["tourism", "culture"], "古都與關西衛星住宅區"],
 ["JP-30", "和歌山縣", ["agriculture", "port", "quake_risk"], "柑橘與紀伊半島，南海海溝海嘯風險"]].forEach(([id, name, tags, line]) => p(id, [`${name}：${line}`], tags, jpNote));

// ───────────── 菲律賓北部（呂宋北部） ─────────────
const pmil = (a, n, f, us, note) => ({ army: a, navy: n, air: f, us, note });
p("PH-BTN", ["菲律賓最北的省份，離台灣蘭嶼不到 150 公里，人口少、島嶼間交通以海空為主", "颱風頻繁，傳統石屋與牧牛、漁業；地方曾辦理衝突情境下的應變座談"], ["outlying_island", "remote", "typhoon_path", "fishery", "frontline_island"], { mil: pmil(1, 0, 0, 0, "駐軍少，地緣位置敏感"), src: ["ph_edca"] });
p("PH-CAG", ["呂宋東北端農漁省（玉米、稻米、漁業），面向台灣與巴士海峽", "2023 年公布的美菲 EDCA 新地點中，卡加延有兩處；省長公開表達擔憂成為攻擊目標，地方與中央政策有張力"], ["edca_site", "us_forces_host", "agriculture", "fishery", "typhoon_path", "base_politics"], { mil: pmil(1, 1, 1, 2, "美菲 EDCA 協議地點所在省"), src: ["ph_edca", "ph_edca2"] });
p("PH-ISA", ["呂宋東北部農業大省（玉米、稻米），為美菲 EDCA 協議地點所在省之一"], ["edca_site", "us_forces_host", "agriculture", "typhoon_path", "base_politics"], { mil: pmil(1, 0, 0, 1, "美菲 EDCA 協議地點所在省"), src: ["ph_edca", "ph_edca2"] });
p("PH-ILN", ["北伊羅戈省：風力發電與農業，面向南海，是馬可仕家族的政治根據地"], ["energy_hub", "agriculture", "tourism", "typhoon_path"], { mil: pmil(1, 0, 0, 0, "") });
p("PH-ILS", ["南伊羅戈省：世界遺產古城維甘與農業、織品，北呂宋歷史文化區"], ["tourism", "agriculture", "culture"], { mil: pmil(1, 0, 0, 0, "") });
p("PH-LUN", ["拉烏尼翁省：衝浪與觀光，連接馬尼拉與北呂宋的走廊"], ["tourism", "agriculture"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-PAN", ["邦阿西楠省：農漁、鹽與林加延灣，人口稠密的中北呂宋門戶"], ["agriculture", "fishery", "populous", "port"], { mil: pmil(1, 0, 0, 0, "") });
p("PH-BEN", ["本格特省（含碧瑤）：高地蔬菜、礦業與避暑觀光，山區交通易受颱風土石流影響"], ["mountain", "agriculture", "tourism", "disaster_prone"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-MOU", ["高山省：科迪勒拉山區，少數民族聚居、水稻梯田與山地觀光"], ["mountain", "indigenous", "remote", "typhoon_path"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-IFU", ["伊富高省：世界遺產梯田，山區少數民族文化與觀光"], ["mountain", "indigenous", "tourism", "remote"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-KAL", ["卡林加省：科迪勒拉山區，少數民族聚居，交通不便"], ["mountain", "indigenous", "remote"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-APA", ["阿帕堯省：北呂宋山區，人口少、基礎建設有限"], ["mountain", "remote", "agriculture"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-ABR", ["阿布拉省：科迪勒拉山區，人口少、農業為主"], ["mountain", "remote", "agriculture"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-QUI", ["季里諾省：山區與農業，人口少"], ["mountain", "agriculture", "remote"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-NUV", ["新比斯開省：山間盆地與柑橘、稻米，連接北呂宋的公路要道"], ["agriculture", "mountain"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-AUR", ["奧羅拉省：呂宋東岸，衝浪與觀光，颱風登陸頻繁，交通較偏遠"], ["tourism", "typhoon_path", "remote", "fishery"], { mil: pmil(0, 0, 0, 0, "") });
p("PH-NUE", ["新怡詩夏省：中呂宋稻米倉，菲律賓重要糧食產區；一般認為是 EDCA 早期協議地點所在省"], ["grain", "agriculture", "edca_site", "us_forces_host"], { mil: pmil(1, 0, 0, 1, "美菲 EDCA 協議地點所在省（依一般報導，未逐條查證）") });

export const PROFILES = R;
export const profileOf = (id) => R[id] ?? null;
