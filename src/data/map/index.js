// 地圖資料入口（手寫）。regions.js / geometry.js 由 tools/build-map.mjs 產生，請勿手改。
//
// 每個區域的穩定識別：
//   id       ISO 3166-2 風格代碼（TW-TPE、CN-FJ、JP-47、PH-BTN…），引擎日後掛區域數值請以 id 為鍵
//   name     繁體中文（台灣用語）
//   country  遊戲國家鍵：taiwan / china / japan / philippines（與 countries.js 的鍵一致；菲律賓尚無可玩資料）
//   kind     行政層級（直轄市／縣／省…）
//   center   標籤錨點 [lon, lat]
export { MAP_BOUNDS, REGIONS } from "./regions.js";
export { GEOMETRY } from "./geometry.js";
export { PROFILES, profileOf, TAG_LABELS, MIL_LEVELS, SOURCES } from "./profiles.js";
export { FORCE_TOTALS, FORCE_SOURCES, INSTALLATIONS, BRANCH_LABELS, OPERATOR_LABELS, installationsIn } from "./forces.js";
export { STORY_HOOKS } from "./hooks.js";
import { REGIONS } from "./regions.js";

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]));
export const regionsOf = (country) => REGIONS.filter((r) => r.country === country);

export const COUNTRY_NAMES = { taiwan: "台灣", china: "中國", japan: "日本", philippines: "菲律賓" };

/** 國家層級標籤（遠景顯示） */
export const COUNTRY_LABELS = [
  { text: "中國", lon: 103.5, lat: 34.5 },
  { text: "台灣", lon: 122.9, lat: 23.2 },
  { text: "日本", lon: 131.6, lat: 33.2 },
  { text: "菲律賓", lon: 121.7, lat: 17.1 },
];

/** 海域標籤；near = 近景（放大到台灣）時是否仍顯示 */
export const SEA_LABELS = [
  { text: "台灣海峽", lon: 119.5, lat: 24.3, near: true, rot: -62 },
  { text: "東海", lon: 125.2, lat: 29.0 },
  { text: "南海", lon: 114.9, lat: 18.9 },
  { text: "巴士海峽", lon: 120.9, lat: 20.9, near: true },
  { text: "西太平洋", lon: 128.4, lat: 21.4 },
  { text: "黃海", lon: 122.9, lat: 34.6 },
];
