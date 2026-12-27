import { SAVE_VERSION } from "./state.js";
import { INTEL_START, DEFAULT_ALLOC } from "./intel.js";
import { CAP_START } from "../data/forces.js";
import { UNITY_START, playerParty } from "./parliament.js";
import { initGoals } from "./goals.js";
import { FISC_START } from "./fiscal.js";
import { initStatecraft } from "./statecraft.js";
import { cnOf } from "./cnstory.js";

/** 補上較新版本才有的欄位（v0.5 P1 之前的 v5 存檔可以繼續玩）。 */
function migrate(S) {
  for (const [id, c] of Object.entries(S.countries)) { c.cap ??= { ...CAP_START[id] }; c.capBase ??= { ...CAP_START[id] }; c.intel ??= { ...INTEL_START[id] }; if (FISC_START[id]) c.fisc ??= { ...FISC_START[id] }; }
  S.intelAlloc ??= { ...DEFAULT_ALLOC }; S.infil ??= { level: 0, exposure: 0 }; S.rivalInfil ??= 20;
  S.role ??= "president"; S.caucus ??= null; S.mediaUse ??= []; S.version = SAVE_VERSION; S.phase ??= "peace"; S.phaseSince ??= S.turn; S.wartime ??= null; S.keyChoices ??= []; S.extreme ??= {}; S.doctrine ??= null;
  (S.streaks ??= { highTension: 0, cnCollapse: 0 }).cnPressure ??= 0;
  const p = S.politics;
  if (p && S.player === "taiwan") { p.unity ??= UNITY_START; p.whip ??= -1; p.bill ??= null; p.billsDone ??= []; p.coalition ??= null; }
  initStatecraft(S);
  if (p && S.player === "taiwan") S.goals ??= initGoals(S, playerParty(S)); // 0.12 舊局：身分不變，從現在起記錄該黨目標
  cnOf(S); // 中國開局的舊局：會議室的兩個數字、台北由誰執政，從現在補起
  return S;
}

const KEY = "taiwan-strait-sim.save";
const NUM_KEYS = ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"];

export const serialize = (S) => JSON.stringify({ v: SAVE_VERSION, state: S });

/** 只接受目前版本的存檔；版本落後的存檔不做半套遷移，一律丟棄並重新開局（避免狀態不一致）。 */
export const MIN_SAVE_VERSION = SAVE_VERSION;
export class LegacySaveError extends Error {}

/** 反序列化並驗證；格式不符就丟錯，由呼叫端決定如何處理。 */
export function deserialize(text) {
  const data = JSON.parse(text);
  if (!data || !Number.isInteger(data.v) || data.v < 1 || data.v > SAVE_VERSION) throw new Error("存檔版本不符");
  if (data.v < MIN_SAVE_VERSION) throw new LegacySaveError("遊戲版本已更新，舊版存檔無法沿用，請重新開始。");
  const S = data.state;
  const ok =
    S && Number.isInteger(S.turn) && Number.isInteger(S.rng) && S.countries && S.countries[S.player] &&
    Object.values(S.countries).every((c) => NUM_KEYS.every((k) => Number.isFinite(c[k])) && Array.isArray(c.units)) &&
    Array.isArray(S.log);
  if (!ok) throw new Error("存檔內容損毀");
  return migrate(S);
}

// 儲存位置以參數傳入，引擎本身不依賴瀏覽器；預設用 localStorage。
// 沙盒 iframe 等環境可能禁止 localStorage（存取就丟錯）：改用記憶體，不報錯，只是重新整理後不保留。
const memory = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = String(v); }, removeItem(k) { delete this.d[k]; } };
function defaultStore() {
  try { const ls = globalThis.localStorage; ls.setItem("__probe", "1"); ls.removeItem("__probe"); return ls; } catch { return memory; }
}
const store = (s) => s ?? defaultStore();

export function saveGame(S, storage) {
  try { store(storage).setItem(KEY, serialize(S)); return true; } catch { return false; }
}

/** 本機有存檔但讀不進來（版本落後或損毀）時回傳 true，畫面用來丟棄舊存檔並提示已開新局。 */
export function hasUnreadableSave(storage) {
  try { const t = store(storage).getItem(KEY); if (!t) return false; deserialize(t); return false; } catch { return true; }
}

export function loadGame(storage) {
  try {
    const text = store(storage).getItem(KEY);
    return text ? deserialize(text) : null;
  } catch { return null; }
}

/** 這份存檔還接得下去：任期結束、敗選轉任黨團的結局也算。不然在結局畫面關掉網頁，回來就只能開新局。 */
export const canResume = (S) => !!S && (!S.gameOver || !!S.gameOver.continuable);

export function clearSave(storage) {
  try { store(storage).removeItem(KEY); } catch { /* ignore */ }
}
