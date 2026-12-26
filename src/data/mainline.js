// 主線的四章（v0.11）：前三章各 10 季，第四章到 2040 年底。中國開局用；台灣改走主軸 v2 的四幕（src/engine/story.js）。
// 支線事件的選擇依實際影響累積到四條主線軸，章末依本章目標結算。
// 閣員依立場偏好某一條軸：選項推動該軸 → 支持，壓低該軸 → 反對；信任度隨之升降，並影響後續事件與選項。

export const AXES = { resil: "韌性", backing: "外部支持", channel: "兩岸溝通", cohesion: "內部團結" };
/** 中國開局的說法。 */
export const AXES_CN = { resil: "家底", backing: "外部空間", channel: "兩岸溝通", cohesion: "桌邊團結" };

/** 效果鍵 → 主線軸。值為 1 表示效果為正時推動該軸；-1 表示效果為負時推動（例如緊張下降＝溝通）。 */
export const AXIS_OF_KEY = (k) =>
  k === "tension" ? ["channel", -1]
  : k === "relations.china" || k === "relations.taiwan" ? ["channel", 1]
  : /^(readiness|gdp)$/.test(k) || k.startsWith("stock.") || k.startsWith("cap.") ? ["resil", 1]
  : /^ally\.\w+\.sanction$/.test(k) ? ["backing", -1]
  : /^(relations\.usa|relations\.japan|world|trade)$/.test(k) || k.startsWith("ally.") ? ["backing", 1]
  : /^(approval|stability|legitimacy|pc)$/.test(k) ? ["cohesion", 1]
  : null;

/** 每章 10 季。path：第三章由開章事件選定（外部支持或兩岸溝通）。 */
export const CHAPTER_TURNS = 10;
/** 各章目標門檻依隨機試玩的中位數訂（約一半的局達成；有方向地經營會更容易）。 */
export const CHAPTERS = [
  { n: 1, title: "站穩腳步", axis: "cohesion", need: 8, goal: "新政府的第一個兩年，先讓內閣與社會站在同一邊" },
  { n: 2, title: "壓力測試", axis: "resil", need: 8, goal: "外部壓力升高，經濟、庫存與戰備要撐得住" },
  { n: 3, title: "十字路口", axis: null, need: 3, goal: "選定靠外部支持或靠兩岸溝通，並把它做出成果" },
  { n: 4, title: "定局", axis: null, goal: "前三章的成敗決定最後留下什麼" },
];
/** 中國開局的四章：名稱與會議室的場次對得上（src/data/events/cn_view_main.js）。門檻是隨機試玩的中位數附近：認真經營，第一、三章多半做得到，第二章要特別存家底。 */
export const CHAPTERS_CN = [
  { n: 1, title: "七張椅子", axis: "cohesion", need: 12, goal: "讓坐在這裡的人，願意照同一套辦法走" },
  { n: 2, title: "帳單", axis: "resil", need: 6, goal: "外面如果把門關起來，油、糧、錢、兵撐得過幾個冬天" },
  { n: 3, title: "兩條路", axis: null, need: 5, goal: "往外找朋友，或往對岸把線接回來，只付得起一條" },
  { n: 4, title: "目標年", axis: null, goal: "到了 2035 年，要拿什麼給人看" },
];

const SLOT_AXIS = { defense: "resil", foreign: "backing", finance: "resil", intel: "resil", chief: "cohesion" };
const STANCE_AXIS = { 溫和: "channel", 親美日: "backing", 經貿: "backing", 社福: "cohesion", 民生: "cohesion", 制度: "cohesion", 改革: "cohesion", 宣傳: "cohesion", 跨黨: "cohesion", 黨內: "cohesion", 保守: "cohesion" };
export const prefAxis = (a) => STANCE_AXIS[a.stance] ?? SLOT_AXIS[a.slot];

/** 閣員主動方案被採納時的職位加成。 */
export const SLOT_BONUS = {
  defense: { readiness: 3 }, foreign: { world: 2, "relations.usa": 2 }, finance: { budget: 3 },
  intel: { stability: 2 }, chief: { approval: 2, legitimacy: 1 },
};

export const MOOD_START = 60, MOOD_SUPPORT = 3, MOOD_OPPOSE = -5, MOOD_BLOCK = 30, BLOCK_PC = 2;
export const MOOD_DISSENT = 20, MOOD_INITIATIVE = 85, MOOD_CRISIS = 40, CRISIS_RESIGN_CHANCE = 0.15;
