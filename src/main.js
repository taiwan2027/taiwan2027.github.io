import { SAVE_VERSION } from "./engine/state.js";
import { setCommand } from "./engine/warcommand.js";
import "./style.css";
import {
  createGame, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, eventText, continueAsNewPresident,
  continueAsCaucusLeader, extremeBrief, actionStatus, changeDoctrine, setForces,
  saveGame, loadGame, clearSave, hasUnreadableSave, handoverBrief,
} from "./engine/index.js";
import { render } from "./ui/render.js";
import { showEventModal, showEndingModal, showMemoConfirm, toast, showHandover, showResult } from "./ui/overlay.js";
import { ACTIONS } from "./data/actions.js";
import { bindCivic } from "./ui/politics-panel.js";
import { showStartScreen } from "./ui/start-screen.js";
import { PLAYABLE_IDS } from "./data/playable.js";

// 只能選台灣或中國的領導人，且選定後不能更換。尚未選角時不存檔，避免重新整理後跳過選角。
const legacy = hasUnreadableSave();
if (legacy) clearSave(); // 版本落後或損毀的存檔直接丟棄，回到開局選角
const saved = loadGame();
const resumable = saved && PLAYABLE_IDS.includes(saved.player);
// 重新整理一律從選角畫面開新局；上次的存檔只在玩家按「繼續上次的進度」時才接續。
let S = createGame();
let awaitingPick = true;
const ui = { tab: "overview", selectedUnit: null }; // 純畫面狀態，不存檔

function refresh() {
  if (!awaitingPick) saveGame(S);
  render(S, ui);
}

function chooseRole(notice = "") {
  awaitingPick = true;
  const last = loadGame(); // 每次打開選角都重讀，避免拿到過期的存檔
  showStartScreen((player, doctrine, party) => {
    clearSave();
    S = createGame({ player, doctrine, party });
    awaitingPick = false;
    ui.selectedUnit = null; ui.forces = null;
    ui.tab = "overview";
    refresh();
    promptPendingEvent();
  }, { notice, onContinue: last && PLAYABLE_IDS.includes(last.player) && !last.gameOver ? () => continueSaved(last) : null });
}

function continueSaved(last) {
  S = last;
  awaitingPick = false;
  ui.selectedUnit = null; ui.forces = null; ui.tab = "overview";
  refresh();
  promptPendingEvent(); // 若存檔停在事件決策，接續顯示
}

/** 統一處理引擎回傳：失敗顯示提示、成功可附帶訊息，最後重畫與自動存檔。 */
function handle(result) {
  if (!result.ok) toast(result.message, "warn");
  else if (result.toast) toast(result.toast);
  refresh();
}

function restart() {
  awaitingPick = true; // 先標記，避免 refresh 把預設局存進去；新遊戲選定後才會覆蓋舊存檔
  S = createGame();
  ui.selectedUnit = null;
  refresh();
  chooseRole();
}

function promptPendingEvent() {
  if (S.results?.length) { const r = S.results.shift(); showResult(r, () => { refresh(); promptPendingEvent(); }); return; } // 選舉結果先於結局與事件
  if (S.gameOver) {
    showEndingModal(S.gameOver, {
      onRestart: restart,
      onStop: () => toast("遊戲已結束；按「重新開始」可開新局。"),
      onContinue: () => { handle(continueAsNewPresident(S)); promptPendingEvent(); },
      onCaucus: () => { handle(continueAsCaucusLeader(S)); promptPendingEvent(); },
    });
    return;
  }
  if (S.handover) { const b = handoverBrief(S); S.handover = null; if (b) { showHandover(b, () => { refresh(); promptPendingEvent(); }); return; } }
  if (!S.pendingEvent) return;
  const event = getPendingEvent(S);
  if (!event) { S.pendingEvent = null; refresh(); return; } // 存檔裡的事件已不存在於資料檔
  showEventModal(event, choiceViews(S, event), (i) => {
    const result = resolveEvent(S, i);
    handle(result);
    // 選項被拒絕時重新開啟，避免卡住；事件若立即連鎖（例如不信任案通過 → 當場決定解散與否）也要接著顯示
    if (!result.ok || S.pendingEvent || S.gameOver) promptPendingEvent();
  }, eventText(S, event));
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const { act, id } = el.dataset;
  if (act === "tab") { ui.tab = id; refresh(); }
  else if (act === "logmore") { ui.logAll = !ui.logAll; refresh(); }
  else if (act === "doctrine") { const v = document.getElementById("doctrineSel")?.value; if (v) handle(changeDoctrine(S, v)); }
  else if (act === "unit") { ui.selectedUnit = id; ui.tab = "military"; refresh(); }
  else if (act === "fplus" || act === "fminus") { const d = ui.forces; d.alloc[id] = Math.max(0, (d.alloc[id] ?? 0) + (act === "fplus" ? 1 : -1)); d.dirty = true; refresh(); }
  else if (act === "warcmd") { const patch = {}; document.querySelectorAll("[data-warcmd]").forEach((s) => (patch[s.dataset.warcmd] = s.value)); handle(setCommand(S, patch)); }
  else if (act === "fapply") { const r = setForces(S, ui.forces.alloc, ui.forces.stance); if (r.ok) ui.forces.dirty = false; handle(r.ok ? { ...r, toast: "兵力調度已更新。" } : r); }
  else if (act === "action") {
    const def = ACTIONS.find((a) => a.id === id), done = () => { handle(performAction(S, id)); if (S.gameOver || S.pendingEvent) promptPendingEvent(); };
    if (id === "coalition_talks") { document.getElementById("coalitionForm")?.scrollIntoView({ behavior: "smooth", block: "center" }); toast("請在「籌組聯合政府」選擇協商對象與條件。"); }
    else if (def?.extreme) { const st = actionStatus(S, id); if (!st.ok) handle(st); else showMemoConfirm(extremeBrief(S, id), done); }
    else done();
  }
});

// 群組開合由玩家決定後，重畫時沿用（toggle 不冒泡，用捕獲階段）
document.addEventListener("toggle", (e) => { const g = e.target.dataset?.grp; if (g) (ui.open ??= {})[g] = e.target.open; }, true);
if (matchMedia("(max-width: 760px)").matches) document.getElementById("leftBox").open = false; // 手機版：左欄收成摘要列

document.addEventListener("change", (e) => {
  const k = e.target.dataset?.fstance;
  if (k && ui.forces) { ui.forces.stance[k] = e.target.value; ui.forces.dirty = true; }
});

document.getElementById("nextTurn").addEventListener("click", () => {
  const result = endTurn(S);
  handle(result);
  if (result.ok) promptPendingEvent();
});

document.getElementById("reset").addEventListener("click", () => {
  if (!confirm("確定重新開始？目前進度將重置。")) return;
  restart();
});

bindCivic({ getState: () => S, getUi: () => ui, handle, prompt: promptPendingEvent }); // 憲政與民調分頁
refresh();
chooseRole(saved && !resumable ? "舊存檔的角色不在可選範圍內（目前只開放台灣與中國），請重新選擇。" : legacy ? `遊戲已更新為原型 0.${SAVE_VERSION}，舊進度無法沿用，已為你開新局，請選擇角色。` : "");
if (legacy) toast(`遊戲已更新為原型 0.${SAVE_VERSION}，已為你開新局。`);
