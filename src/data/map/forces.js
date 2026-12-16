// 軍事存在資料（手寫）：國家層級的公開兵力數字，加上各區域的主要軍事設施（約略位置）。
//
// 資料原則（請維持）
//  1. 數字只收「有公開出處」的國家或軍種層級數字；每筆附 src（見 SOURCES）。查不到出處就留 null，不估算、不編造。
//  2. 設施只列公開來源明確提到的主要設施；座標刻意只取到小數第一位（約 10 公里），夠在地圖上標示位置，
//     但不是精確位置；不含機庫、掩體、彈藥、指揮所等細節，也不含兵力、艦機數量或弱點。
//  3. 每筆設施帶有 confidence：high＝官方或多家媒體一致；medium＝一般公開報導；
//     沒有 src 的設施來自撰寫者的一般知識，尚未逐條查證，發行前請核對。
//  4. 與遊戲的抽象化界線一致：這裡的資料只用來標示地圖與給事件當背景，不用來推導作戰細節。

import { SOURCES as PROFILE_SOURCES } from "./profiles.js";

export const FORCE_SOURCES = {
  ...PROFILE_SOURCES,
  us_cmpr: { title: "FDD：國防部 2024 年中國軍力報告摘要", url: "https://www.fdd.org/analysis/policy-briefs/new-department-of-defense-report-highlights-chinas-growing-military-power/" },
  us_cmpr_usni: { title: "USNI News：2024 年中國軍力報告", url: "https://news.usni.org/2024/12/19/china-expanding-pacific-operations-taiwan-invasion-not-possible-by-2027-say-dod-officials" },
  jp_okinawa_stats: { title: "沖繩縣：美軍專用設施面積統計（各縣占比）", url: "https://www.pref.okinawa.lg.jp/_res/projects/default_project/_page_/001/040/380/04_20260331_qap6p7.pdf" },
  jp_okinawa_share: { title: "沖繩縣：基地資料彙整（美軍人員比重）", url: "https://www.pref.okinawa.lg.jp/_res/projects/default_project/_page_/001/040/263/18_20260331_matome.pdf" },
  us_crs: { title: "CRS：駐沖繩美軍與普天間基地爭議", url: "https://www.everycrsreport.com/files/20160120_R42645_b2923b79273d07f6e99044618635574569c44249.html" },
  usfj_wiki: { title: "United States Forces Japan（概述）", url: "https://wikiwand.com/en/articles/United_States_Forces_Japan" },
  jp_white: { title: "防衛省：防衛白書（南西地域的部隊配置）", url: "https://www.mod.go.jp/j/press/wp/wp2024/pdf/R06zenpen.pdf" },
  ph_edca3: { title: "Inquirer：新增 EDCA 地點", url: "https://newsinfo.inquirer.net/1751973/palace-names-four-new-localities-as-edca-sites" },
};

/** 國家層級概況：只放查得到出處的數字，其餘為 null。 */
export const FORCE_TOTALS = {
  taiwan: {
    label: "台灣國軍",
    active: 188000, // 約 18.8 萬（2022 年報導引述國防部資料）
    byService: { army: 100000, navy: 41000, air: 35000 },
    note: "2022 年鏡週刊報導的常備兵力概數；請以最新國防報告書（114 年版）第三篇第五章核對。",
    src: ["tw_forces"],
  },
  china: {
    label: "中國人民解放軍",
    active: 2035000, // 國防部 2024 年中國軍力報告：現役約 203.5 萬
    reserve: 510000, paramilitary: 500000,
    navy: { shipsAndSubs: "超過 370 艘（含潛艦）", majorSurface: "超過 140 艘主要水面作戰艦" },
    note: "依美國國防部 2024 年中國軍力報告（涵蓋至 2024 年初）；空軍戰機總數在查得的摘要中沒有，保留空白。",
    src: ["us_cmpr", "us_cmpr_usni"],
  },
  japan: {
    label: "日本自衛隊",
    active: null,
    note: "防衛白書資料編有現員與裝備統計表，本次查詢未取得可引用的數字，留空待補。",
    src: ["jp_white"],
  },
  usa: {
    label: "駐日美軍",
    active: null,
    inJapan: "約 5 萬至 5.5 萬人（各來源年份與定義不同）",
    okinawaShare: "約有半數美軍人員駐紮在沖繩（CRS 2014 年數字）；專用設施面積占全國 70.3%",
    facilityAreaShare: { "JP-47": 70.3, "JP-02": 9.0, "JP-14": 5.6, "JP-13": 5.0 }, // %，沖繩縣統計
    note: "面積占比是專用設施面積，不是人數。",
    src: ["usfj_wiki", "us_crs", "jp_okinawa_stats"],
  },
  philippines: {
    label: "菲律賓武裝部隊",
    active: null,
    note: "未查得可引用的數字，留空待補。",
    src: [],
  },
};

/**
 * 主要軍事設施（約略位置）。
 * operator：誰的設施；branch：army/navy/air/marine/hq/joint；kind：用途類別（不含細節）。
 */
export const INSTALLATIONS = [
  // 台灣（國軍）
  { id: "tw-zuoying", name: "左營海軍基地", operator: "taiwan", branch: "navy", kind: "軍港", region: "TW-KHH", lon: 120.3, lat: 22.7, confidence: "high", src: ["tw_forces"] },
  { id: "tw-suao", name: "蘇澳海軍基地", operator: "taiwan", branch: "navy", kind: "軍港", region: "TW-ILA", lon: 121.9, lat: 24.6, confidence: "medium" },
  { id: "tw-magong", name: "馬公基地", operator: "taiwan", branch: "navy", kind: "軍港", region: "TW-PEN", lon: 119.6, lat: 23.6, confidence: "medium", src: ["tw_forces"] },
  { id: "tw-keelung", name: "基隆海軍基地", operator: "taiwan", branch: "navy", kind: "軍港", region: "TW-KEE", lon: 121.7, lat: 25.1, confidence: "high", src: ["tw_forces"] },
  { id: "tw-hsinchu", name: "新竹空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-HSZ", lon: 120.9, lat: 24.8, confidence: "medium" },
  { id: "tw-taichung", name: "清泉崗空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-TXG", lon: 120.6, lat: 24.3, confidence: "medium" },
  { id: "tw-chiayi", name: "嘉義空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-CYQ", lon: 120.4, lat: 23.5, confidence: "medium" },
  { id: "tw-tainan", name: "台南空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-TNN", lon: 120.2, lat: 23.0, confidence: "medium" },
  { id: "tw-pingtung", name: "屏東空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-PIF", lon: 120.5, lat: 22.7, confidence: "medium" },
  { id: "tw-zhihang", name: "志航基地（台東）", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-TTT", lon: 121.1, lat: 22.8, confidence: "high", src: ["tw_forces"] },
  { id: "tw-hualien", name: "花蓮空軍基地", operator: "taiwan", branch: "air", kind: "空軍基地", region: "TW-HUA", lon: 121.6, lat: 24.0, confidence: "high", src: ["tw_forces"] },
  { id: "tw-taipei-hq", name: "國防部與軍種司令部（臺北）", operator: "taiwan", branch: "hq", kind: "指揮機構", region: "TW-TPE", lon: 121.5, lat: 25.1, confidence: "high", src: ["tw_forces"] },
  { id: "tw-kinmen", name: "金門防衛部", operator: "taiwan", branch: "army", kind: "離島防衛區", region: "TW-KIN", lon: 118.4, lat: 24.4, confidence: "medium" },
  { id: "tw-matsu", name: "馬祖防衛部", operator: "taiwan", branch: "army", kind: "離島防衛區", region: "TW-LIE", lon: 119.9, lat: 26.2, confidence: "medium" },

  // 中國（只列公開的戰區與艦隊指揮機構所在城市）
  { id: "cn-east-hq", name: "東部戰區（南京）", operator: "china", branch: "hq", kind: "戰區機關", region: "CN-JS", lon: 118.8, lat: 32.1, confidence: "medium", src: ["cn_theater"] },
  { id: "cn-south-hq", name: "南部戰區（廣州）", operator: "china", branch: "hq", kind: "戰區機關", region: "CN-GD", lon: 113.3, lat: 23.1, confidence: "medium" },
  { id: "cn-north-hq", name: "北部戰區（瀋陽）", operator: "china", branch: "hq", kind: "戰區機關", region: "CN-LN", lon: 123.4, lat: 41.8, confidence: "high", src: ["cn_theater"] },
  { id: "cn-central-hq", name: "中部戰區（北京）", operator: "china", branch: "hq", kind: "戰區機關", region: "CN-BJ", lon: 116.4, lat: 39.9, confidence: "medium", src: ["cn_theater"] },
  { id: "cn-west-hq", name: "西部戰區（成都）", operator: "china", branch: "hq", kind: "戰區機關", region: "CN-SC", lon: 104.1, lat: 30.7, confidence: "medium" },
  { id: "cn-east-fleet", name: "東海艦隊（寧波）", operator: "china", branch: "navy", kind: "艦隊機關", region: "CN-ZJ", lon: 121.6, lat: 29.9, confidence: "medium" },
  { id: "cn-south-fleet", name: "南海艦隊（湛江）", operator: "china", branch: "navy", kind: "艦隊機關", region: "CN-GD", lon: 110.4, lat: 21.2, confidence: "medium" },
  { id: "cn-north-fleet", name: "北海艦隊（青島）", operator: "china", branch: "navy", kind: "艦隊機關", region: "CN-SD", lon: 120.4, lat: 36.1, confidence: "medium" },

  // 駐日美軍（沖繩縣統計與一般公開資料）
  { id: "us-kadena", name: "嘉手納（美空軍）", operator: "usa", branch: "air", kind: "空軍基地", region: "JP-47", lon: 127.8, lat: 26.4, confidence: "high", src: ["us_crs", "jp_okinawa_stats"] },
  { id: "us-futenma", name: "普天間（美海兵隊）", operator: "usa", branch: "marine", kind: "海兵隊航空設施", region: "JP-47", lon: 127.8, lat: 26.3, confidence: "high", src: ["us_crs"] },
  { id: "us-henoko", name: "名護辺野古周邊（美海兵隊）", operator: "usa", branch: "marine", kind: "海兵隊設施", region: "JP-47", lon: 128.0, lat: 26.5, confidence: "high", src: ["us_crs"] },
  { id: "us-yokosuka", name: "橫須賀（美海軍）", operator: "usa", branch: "navy", kind: "海軍基地", region: "JP-14", lon: 139.7, lat: 35.3, confidence: "high", src: ["jp_okinawa_stats"] },
  { id: "us-yokota", name: "橫田（美空軍、駐日美軍司令部）", operator: "usa", branch: "hq", kind: "空軍基地與指揮機構", region: "JP-13", lon: 139.3, lat: 35.7, confidence: "high", src: ["jp_okinawa_stats", "usfj_wiki"] },
  { id: "us-misawa", name: "三澤（美空軍）", operator: "usa", branch: "air", kind: "空軍基地", region: "JP-02", lon: 141.4, lat: 40.7, confidence: "high", src: ["jp_okinawa_stats"] },
  { id: "us-sasebo", name: "佐世保（美海軍）", operator: "usa", branch: "navy", kind: "海軍基地", region: "JP-42", lon: 129.7, lat: 33.2, confidence: "medium" },
  { id: "us-iwakuni", name: "岩國（美海兵隊）", operator: "usa", branch: "marine", kind: "海兵隊航空設施", region: "JP-35", lon: 132.2, lat: 34.1, confidence: "medium" },

  // 日本自衛隊（防衛白書提及的南西地域與主要基地城市）
  { id: "jp-naha", name: "那霸（自衛隊航空與陸上部隊）", operator: "japan", branch: "joint", kind: "自衛隊設施", region: "JP-47", lon: 127.7, lat: 26.2, confidence: "high", src: ["jp_white"] },
  { id: "jp-yonaguni", name: "與那國（沿岸監視部隊）", operator: "japan", branch: "army", kind: "監視部隊駐地", region: "JP-47", lon: 123.0, lat: 24.5, confidence: "high", src: ["jp_white"] },
  { id: "jp-ishigaki", name: "石垣島（陸上自衛隊駐屯地）", operator: "japan", branch: "army", kind: "陸自駐屯地", region: "JP-47", lon: 124.2, lat: 24.4, confidence: "high", src: ["jp_white"] },
  { id: "jp-miyako", name: "宮古島（陸上自衛隊駐屯地）", operator: "japan", branch: "army", kind: "陸自駐屯地", region: "JP-47", lon: 125.3, lat: 24.8, confidence: "high", src: ["jp_white"] },
  { id: "jp-amami", name: "奄美大島（陸上自衛隊駐屯地）", operator: "japan", branch: "army", kind: "陸自駐屯地", region: "JP-46", lon: 129.5, lat: 28.4, confidence: "high", src: ["jp_white"] },
  { id: "jp-kure", name: "呉（海上自衛隊）", operator: "japan", branch: "navy", kind: "海自基地", region: "JP-34", lon: 132.6, lat: 34.2, confidence: "medium" },
  { id: "jp-sasebo", name: "佐世保（海上自衛隊）", operator: "japan", branch: "navy", kind: "海自基地", region: "JP-42", lon: 129.7, lat: 33.2, confidence: "medium" },
  { id: "jp-nyutabaru", name: "新田原（航空自衛隊）", operator: "japan", branch: "air", kind: "空自基地", region: "JP-45", lon: 131.5, lat: 32.1, confidence: "medium" },

  // 菲律賓（EDCA 協議地點：公開報導的所在省與地點名稱）
  { id: "ph-camilo-osias", name: "卡米洛奧西亞斯海軍基地（EDCA）", operator: "philippines", branch: "navy", kind: "EDCA 協議地點", region: "PH-CAG", lon: 122.1, lat: 18.5, confidence: "high", src: ["ph_edca", "ph_edca2"] },
  { id: "ph-lal-lo", name: "拉洛機場（EDCA）", operator: "philippines", branch: "air", kind: "EDCA 協議地點", region: "PH-CAG", lon: 121.7, lat: 18.2, confidence: "high", src: ["ph_edca", "ph_edca2"] },
  { id: "ph-melchor", name: "梅爾喬·德拉克魯斯營（EDCA）", operator: "philippines", branch: "army", kind: "EDCA 協議地點", region: "PH-ISA", lon: 121.8, lat: 17.1, confidence: "high", src: ["ph_edca", "ph_edca2"] },
  { id: "ph-magsaysay", name: "麥格塞塞堡（EDCA）", operator: "philippines", branch: "army", kind: "EDCA 協議地點", region: "PH-NUE", lon: 121.1, lat: 15.4, confidence: "medium" },
];

export const BRANCH_LABELS = { army: "陸軍", navy: "海軍", air: "空軍", marine: "海兵隊", hq: "指揮機構", joint: "聯合／多軍種" };
export const OPERATOR_LABELS = { taiwan: "台灣", china: "中國", usa: "美國", japan: "日本", philippines: "菲律賓" };

export const installationsIn = (regionId) => INSTALLATIONS.filter((i) => i.region === regionId);
