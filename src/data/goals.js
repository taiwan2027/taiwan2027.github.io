// 三黨的勝利目標（虛構政黨；數字為遊戲設定）。難度來自開局位置與席次，不代表路線對錯。
export const GOAL_N = {
  windows: 4, hcReady: 65, hcUsa: 65,                         // 綠
  caReady: 50, chanStart: 50, chanHold: 45, chanQuarters: 4, dealChan: 55,   // 藍：交棒時管道 ≥ 50，四季後仍 ≥ 45；簽安排時管道 ≥ 55 對岸才會接受
  majTerms: 2,                                                // 藍：連續幾屆立委改選單獨過半
  depStart: 45, depMax: 58, depBase: 25, depChina: 0.7, depRate: 0.12,
  xsSeats: 25, coQuarters: 8, coBills: 2,                     // 白
  aloneCommit: 30, aloneTension: 65, warmDep: 70, warmReady: 45, eatenSeats: 5, eatenBreakups: 3, // 專屬失敗
  frameReady: 50,
};
/** 在野黨的支持度要自己爭取：什麼都不做時，對政府的不滿會流向別處；黨團動能（−5…5）與議事影響力（0–100）會變成支持度目標的位移（百分點）。
 *  leak：政府滿意度每低於 50 一點，有多少百分點流向別處——把政府打趴不等於自己長大。 */
export const OPP_GROWTH = { hc: { base: -12, leak: 0.6, momentum: 2.5, influence: 0.25 }, ca: { base: -9, leak: 0.6, momentum: 1.5, influence: 0.05 }, xs: { base: 0, leak: 0, momentum: 5, influence: 0.18 } };
/** 在野黨輔選能量的上限（執政黨是 8，在野資源較少）。 */
export const OPP_BOOST = 4;
/** 黨團動能每季流失的比例（要持續經營）。 */
export const MOMENTUM_FADE = 0.2;
/** 會改變「對中經濟依賴」的行動。 */
export const DEP_ACTIONS = { cs_trade_talks: 3, ca_trade_package: 3, cs_exchange: 1, ca_cross_strait_forum: 1, invest_promo: -3, sup_alt_source: -2, dip_usa: -1, dip_japan: -1 };

/** 選黨畫面：對岸對三黨施壓的方式不同（依據見 docs/REALITY.md）。 */
export const PARTY_FACE = {
  hc: "北京不和你的政府往來，改用軍演、制裁和孤立。被要求談統一的次數最少，開戰風險最高。",
  ca: "北京和你有黨對黨的管道，也最常要你接受前提。勝選之後，它會來催你兌現承諾。",
  xs: "北京用交流和議題拉攏你，每一次都要你表態。答應太多，支持者會問你到底是哪一邊。",
};
export const PARTY_GOALS = {
  hc: { name: "守得住", level: "標準", start: "現任總統", pitch: "關上開戰窗口、維持戰備與盟友，而且不是你先開戰。",
    fail: { name: "孤軍", text: "戰備很硬，但盟友認定你挑釁而停止援助" },
    rows: [
      { key: "windows", label: "六個開戰窗口至少關上四個", how: "窗口開始前把韌性、外部支持、兩岸溝通都拉到中等以上，或在窗口裡給台階" },
      { key: "strength", label: "結局時戰備與對美關係都在 65 以上", how: "軍購、演訓與對美外交要持續做，兩者都會自然下滑" },
      { key: "noStart", label: "戰爭不是由你主動開啟", how: "不要動用「開啟武裝衝突」" },
    ] },
  ca: { name: "換得成", level: "困難", start: "在野黨主席（國會 51 席）", pitch: "把政權換過來、做滿一任，連續兩屆拿下國會過半，並讓兩岸管道撐得住。",
    fail: { name: "溫水", text: "沒有戰爭，但對中經濟依賴過高、戰備過低，已經沒有說不的本錢" },
    rows: [
      { key: "term", label: "2040 年前贏得總統大選並做完一任", how: "在野時經營議事影響力與黨團動能，爭取下次大選" },
      { key: "majority", label: "連續兩屆立法院單獨取得 57 席", how: "開局之後的立委改選要連贏兩次（解散後改選也算一屆），中間一屆沒過半就重新計算；每次改選前維持黨內團結與動能" },
      { key: "record", label: "執政時沒有開戰，並留下撐得住的兩岸管道", how: "執政時顧好兩岸溝通，同時用招商、替代能源與對美日外交壓低對中依賴，戰備維持 50 以上" },
    ] },
  xs: { name: "長得大", level: "專家", start: "在野黨主席（國會 10 席）", pitch: "從 10 席長到關鍵少數，用聯合政府做出成績，再挑戰總統府。",
    fail: { name: "被吃掉", text: "席次掉到 5 席以下，或聯合政府散了三次" },
    rows: [
      { key: "seats", label: "立法院達到 25 席", how: "提高黨團動能與議事影響力，支持度會逐季成長" },
      { key: "coalition", label: "聯合政府合計 57 席以上撐滿兩年，並通過兩項跨黨法案（一項與國防有關）", how: "加入聯合政府後支持共同法案、提出國防法案，並維持聯盟穩定" },
      { key: "president", label: "2040 年前贏得總統大選", how: "先把支持度做到能和兩大黨競爭" },
    ] },
};
