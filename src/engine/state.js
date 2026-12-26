import { COUNTRIES } from "../data/countries.js";
import { applyMainKey } from "./mainline.js";
import { initPolls, runRoutinePolls } from "./polls.js";
import { initPolitics } from "./politics.js";
import { subSeed } from "./rng.js";
import { CAP_START } from "../data/forces.js";
import { FISC_START, applyFisc } from "./fiscal.js";
import { initIntel } from "./intel.js";
import { startHandover } from "./party_style.js";
import { START } from "../data/politics.js";
import { startInOpposition } from "./parliament.js";
import { initGoals } from "./goals.js";
import { chooseDoctrine } from "./doctrine.js";
import { grantSpirit, removeSpirit, fireLeaker, replaceLeaker, reshuffle, PC_MAX } from "./spirits.js";
import { applyStock } from "./supply.js";
import { applyAlly } from "./alliance.js";
import { initStatecraft } from "./statecraft.js";
import { initStory, applyStoryKey } from "./story.js";
import { initCn, applyCnKey } from "./cnstory.js";
import { serialTick } from "./serial.js";

export const SAVE_VERSION = 12; // 跟遊戲版本對應：原型 0.12 → 12（package.json 0.12.0、刊頭「原型 0.12」）。每次改版都要升；舊版存檔一律丟棄、重新開局
/** v0.5 起一回合 = 一季（3 個月）。S.month 存的是該季第一個月（1、4、7、10）。 */
export const MONTHS_PER_TURN = 3;
export const quarterOf = (month) => Math.ceil(month / MONTHS_PER_TURN);
/** 資料檔裡以「月」寫的時間（冷卻、延遲、within）換算成回合；0 仍是 0。 */
export const monthsToTurns = (m) => (m > 0 ? Math.ceil(m / MONTHS_PER_TURN) : 0);
/** 每季行動點數；大型政策花 2 點，其餘 1 點（見 data/actions.js 的 cost）。 */
export const AP_PER_TURN = 6;
/** 時間上限：第 56 回合（2040 年第 4 季）結束時進入「長期僵持」結局。 */
export const MAX_TURN = 56;
/** v4 新增的狀態欄位（新局與舊存檔遷移共用）。 */
export const v4Fields = () => ({
  ap: AP_PER_TURN,
  cooldowns: {},   // 行動 id → 可再次使用的回合
  actionUse: {},   // 行動 id → 上次使用的回合（遞減報酬用）
  streaks: { highTension: 0, cnCollapse: 0, cnPressure: 0 },
  gameOver: null,  // { id, title, text, turn, continuable? }
  endingsSeen: [], // 選擇繼續的結局（最後回顧用）
});
export const INTRO_TEXT = "新政府完成就任，跨部門政策協調正式啟動。";
export const INTRO_CN = "2027 年第一次會。長桌邊有七張椅子，坐了六個人。會議紀錄從這一頁開始。";
export const GLOBAL_KEYS = ["tension", "world"];
/** 邊際遞減：這些數值已在 SOFT_CAP 以上時，增加量減半（越高越難再往上推）。 */
export const SOFT_CAP = 75;
export const SOFT_CAP_KEYS = ["gdp", "stability", "approval", "legitimacy", "trade", "readiness"];

export const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

/** 每個國家各自的敘事記憶：旗標、已發生事件、待觸發的後續事件。 */
export const newMemory = () => ({ flags: {}, seen: {}, queue: [] });

export function createGame({ seed = (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0, player = "taiwan", doctrine = null, party = null } = {}) {
  const S = {
    version: SAVE_VERSION,
    turn: 1, year: 2027, month: 1,
    tension: 42, world: 65,
    player,
    countries: structuredClone(COUNTRIES),
    log: [],
    electionIn: 4,
    war: false,
    rng: seed >>> 0,
    lastEvent: player === "china" ? INTRO_CN : INTRO_TEXT,
    pendingEvent: null, // 尚未決策的事件 id（存檔後重開仍會要求決策）
    role: "president", caucus: null, mediaUse: [], // v0.5 P2：台灣玩家身分（總統／國會黨團領袖）
    ...v4Fields(),
  };
  for (const c of Object.values(S.countries)) { c.mem = newMemory(); c.debt = 0; c.revenue = 0; }
  for (const [id, c] of Object.entries(S.countries)) { c.cap = { ...CAP_START[id] }; c.capBase = { ...CAP_START[id] }; if (FISC_START[id]) c.fisc = { ...FISC_START[id] }; } // 抽象能力等級 0–5；capBase 用來計算新增裝備維持費
  // v0.5：背景國家模擬／簡報／故事線（獨立亂數串流）與延遲生效的政策
  S.sim = { rng: subSeed(seed, "world"), brief: null, used: {}, arcs: {}, headlines: [] };
  S.delayed = [];
  initIntel(S);
  S.phase = "peace"; S.phaseSince = 1; S.wartime = null; S.keyChoices = []; S.extreme = {}; S.doctrine = null;
  if (doctrine) chooseDoctrine(S, doctrine);
  // v3：民調（各國）與憲政／公投（台灣）。各自使用獨立的亂數串流，不影響事件的亂數序列。
  for (const [id, c] of Object.entries(S.countries)) { initPolls(S, id, c); runRoutinePolls(S, c); }
  S.politics = initPolitics(S, seed);
  initStatecraft(S, seed); // v0.9：政治資本、法律、閣員、國家精神
  addLog(S, "新遊戲開始：玩家擔任所選國家的最高政治決策者。");
  if (player === "taiwan") {
    const opposition = !!party && party !== START.presidentParty; // 藍、白以在野黨主席開局，總統仍是綠色島嶼黨
    S.goals = initGoals(S, party ?? START.presidentParty, opposition);
    if (opposition) startInOpposition(S, party);
    else if (party) startHandover(S);
  }
  initStory(S, seed); // v0.12：主軸 v2（台灣）
  if (player === "china") initCn(S, seed); // 中國開局的劇本：會議室、老百姓、對面那一邊
  serialTick(S); // 那一頭：開局就有第一句
  return S;
}

export const country = (S) => S.countries[S.player];
export const mem = (S) => (country(S).mem ??= newMemory());

/** 放進引號裡：標題或選項本身已經有「」的，裡面換成『』。 */
export const quote = (t) => `「${t.replaceAll("「", "『").replaceAll("」", "』")}」`;
export function addLog(S, text) {
  S.log.unshift(`第 ${S.turn} 回合｜${text}`);
  S.log = S.log.slice(0, 40);
}

/**
 * 套用數值變動，一律夾在 0–100。鍵可為：
 *  - 國家數值（gdp、budget…）
 *  - 全球數值（tension、world）
 *  - "relations.<國家id>"：與他國的關係（對象就是自己時略過）
 */
/** 緊張度低於此值時，降溫效果剩三分之一。 */
export const LOW_TENSION = 20;
/** 緊張度下限：降溫手段只能壓到這裡（不能刷到 0）。台灣主線的統一壓力越高，下限越高（對岸的壓力是常數）。 */
export const TENSION_FLOOR = 12;
export const tensionFloor = (S) => TENSION_FLOOR + Math.round((S.story?.P ?? 0) * 0.4);
export function applyEffects(S, effects = {}) {
  const c = country(S);
  for (const [key, d] of Object.entries(effects)) {
    if (key === "tension" && d < 0) { const fl = tensionFloor(S); if (S.tension > fl) S.tension = clamp(Math.max(fl, S.tension + (S.tension < LOW_TENSION ? Math.trunc(d / 3) : d))); } // 降溫有下限，緊張已低時效果剩三分之一
    else if (GLOBAL_KEYS.includes(key)) S[key] = clamp(S[key] + d);
    else if (key.startsWith("opinion.")) {
      // 真實民意（隱藏）的位移；該國沒有此議題時略過（與 relations 對自己略過同理）
      const truth = c.polls?.truth, k = key.slice("opinion.".length);
      if (truth && k in truth) shiftOpinion(truth, k, d);
    } else if (key.startsWith("fisc.")) applyFisc(c, key.slice(5), d);
    else if (key.startsWith("spirit.")) { if (d > 0) grantSpirit(c, key.slice(7), S.turn); else removeSpirit(c, key.slice(7)); }
    else if (key === "cabinet.fire") fireLeaker(c);
    else if (key === "cabinet.replace") { const t = replaceLeaker(c, S.player); if (t) addLog(S, t); }
    else if (key === "cabinet.reshuffle") { const t = reshuffle(c, S.player); if (t) addLog(S, `內閣改組：${t}`); }
    else if (key.startsWith("main.") || key.startsWith("cab.")) applyMainKey(S, key, d);
    else if (key.startsWith("story.") || key.startsWith("vote.") || key.startsWith("us.")) applyStoryKey(S, key, d);
    else if (key.startsWith("cn.")) applyCnKey(S, key, d);
    else if (key.startsWith("stock.")) applyStock(c, key.slice(6), d);
    else if (key.startsWith("ally.")) applyAlly(c, key.slice(5), d);
    else if (key === "pc") { if (c.pc != null) c.pc = Math.max(0, Math.min(PC_MAX, c.pc + d)); }
    else if (key.startsWith("cap.")) {
      const k = key.slice(4);
      if (c.cap && k in c.cap) c.cap[k] = Math.max(0, Math.min(5, c.cap[k] + d));
    } else if (key.startsWith("relations.")) {
      const target = key.slice("relations.".length);
      if (c.relations[target] !== undefined) c.relations[target] = clamp(c.relations[target] + d);
    } else if (typeof c[key] === "number") c[key] = clamp(c[key] + (d > 0 && SOFT_CAP_KEYS.includes(key) && c[key] >= SOFT_CAP ? Math.ceil(d / 2) : d));
    else throw new Error(`未知的數值鍵：${key}`);
  }
}

/** 台灣的單筆支出：超過 4 的部分減半，大筆採購與大型事件不會一次打穿財政；同一季的事件已扣滿 EVENT_SPEND 時，後面的事件只收一半。還債不減。 */
export const EVENT_SPEND = 6;
export function easeSpend(S, fx, event = false) {
  if (!(fx?.budget < 0) || S.player !== "taiwan" || fx.debt < 0) return fx;
  const d = -fx.budget, once = d > 4 ? 4 + Math.ceil((d - 4) / 2) : d;
  const spent = event ? (S.fiscLog ?? []).reduce((a, x) => a + (x.ev && x.t === S.turn && x.d < 0 ? -x.d : 0), 0) : 0;
  return { ...fx, budget: -(spent >= EVENT_SPEND ? Math.ceil(once / 2) : once) };
}

/** 財政明細（台灣）：把這一步前後的財政差額記下來，畫面用來說明這一季為什麼增減；只留最近兩季。回傳目前的財政。 */
export function bookBudget(S, label, from, ev = false) {
  const now = country(S).budget;
  if (S.player === "taiwan" && now !== from) {
    const log = S.fiscLog?.length && S.fiscLog[0].t < S.turn - 1 ? (S.fiscLog = S.fiscLog.filter((x) => x.t >= S.turn - 1)) : (S.fiscLog ??= []);
    log.push({ t: S.turn, label, d: now - from, ...(ev && { ev: 1 }) });
  }
  return now;
}

/** 推動真實民意；立場三類（維持現狀／獨立／統一）合計恆為 100，由「維持現狀」吸收差額。 */
export function shiftOpinion(truth, key, d) {
  const lim = (v) => Math.max(1, Math.min(99, v));
  truth[key] = lim(truth[key] + d);
  if (key === "independence" || key === "unification") {
    const rest = lim(truth.independence) + lim(truth.unification);
    if (rest > 98) { const f = 98 / rest; truth.independence *= f; truth.unification *= f; }
    truth.statusQuo = 100 - truth.independence - truth.unification;
  }
}

export function applyUnitEffects(unit, effects = {}) {
  for (const [key, d] of Object.entries(effects)) unit[key] = clamp(unit[key] + d);
}

/** 關鍵選擇紀錄（結局頁回顧用）。 */
export const recordChoice = (S, text) => { (S.keyChoices ??= []).push({ turn: S.turn, year: S.year, quarter: Math.ceil(S.month / 3), text }); S.keyChoices = S.keyChoices.slice(-30); };
export const ok = (extra = {}) => ({ ok: true, ...extra });
export const fail = (message) => ({ ok: false, message });
