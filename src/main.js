import { SAVE_VERSION } from "./engine/state.js";
import { setCommand } from "./engine/warcommand.js";
import "./style.css";
import {
  createGame, performAction, nextQuarter, resolveEvent, getPendingEvent, choiceViews, eventText, continueAsNewPresident,
  continueAsCaucusLeader, extremeBrief, actionStatus, actionCost, changeDoctrine, setForces,
  saveGame, loadGame, clearSave, canResume, hasUnreadableSave, handoverBrief,
  lastPageView, writeLastPage, recalledPages, recallsFor, turnedPages, pageCard, chainPage,
} from "./engine/index.js";
import { cabinetMissing, cabinetGate, cabFree } from "./engine/statecraft.js";
import { render } from "./ui/render.js";
import { eventPerson } from "./ui/portrait.js";
import { cnUi } from "./data/ui-china.js";
import { showEventModal, showEndingModal, showMemoConfirm, toast, showHandover, showResult, showLastPage, flashPages, showHoldConfirm } from "./ui/overlay.js";
import { ACTIONS } from "./data/actions.js";
import { bindCivic, civicState } from "./ui/politics-panel.js";
import { showStartScreen } from "./ui/start-screen.js";
import { coachSeen, openCoach } from "./ui/coach.js";
import { showYearly } from "./ui/yearlyPoll.js";
import { slideTabs, SPIN, TICK } from "./ui/kit.js";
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
  document.querySelectorAll(".tabs").forEach(slideTabs);
  markDone();
}

/** 本季做過的行動：在清單裡維持「本季已執行」的樣子。還能再做的（沒有冷卻）只閃一下。 */
function markDone() {
  if (ui.acted?.turn !== S.turn) ui.acted = { turn: S.turn, ids: new Set() };
  for (const id of ui.acted.ids) for (const b of document.querySelectorAll(`.act[data-id="${id}"]:disabled`)) { b.classList.add("done"); b.querySelector(".cost").innerHTML = TICK; b.querySelector("small").prepend("本季已執行。"); }
}
/** 結果已經算完，這裡只把轉圈和打勾補在重畫後的按鈕上。 */
function flashAct(id) {
  ui.acted.ids.add(id);
  for (const b of document.querySelectorAll(`.act[data-id="${id}"]`)) {
    const c = b.querySelector(".cost"), was = c.innerHTML;
    b.classList.add("busy"); c.innerHTML = SPIN;
    setTimeout(() => { b.classList.replace("busy", "done"); c.innerHTML = TICK; if (!b.disabled) setTimeout(() => { b.classList.remove("done"); c.innerHTML = was; }, 900); }, 350);
  }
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
    if (coachSeen()) promptPendingEvent(); else coach(true); // 先問要不要看教學，結束後才跳交接簡報與事件
  }, { notice, onContinue: canResume(last) && PLAYABLE_IDS.includes(last.player) ? () => continueSaved(last) : null });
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

/** 新手教學：只切分頁，不動遊戲狀態。 */
function coach(ask) {
  openCoach(S, { ask, goto: (tab, section) => { ui.tab = tab; if (section) civicState(ui).section = section; refresh(); }, done: promptPendingEvent });
}

/** 跳到「法律與閣員」的內閣卡。 */
function openCabinet() {
  ui.tab = "politics"; civicState(ui).section = "cabinet";
  refresh();
  document.getElementById("cabinetCard")?.scrollIntoView({ block: "start" });
}

function promptPendingEvent() {
  if (S.yearlyPage && !S.gameOver) { S.yearlyPage = null; showYearly(S, () => { refresh(); promptPendingEvent(); }); return; } // 每年第三季的年度民意調查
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
  if (!S.pendingEvent) {
    const last = lastPageView(S); // 2040 年第 2 季：最後一頁
    if (last) showLastPage(last, (i, text) => { writeLastPage(S, i, text); refresh(); });
    else if (cabinetMissing(S).length) { if (cabFree(S)) openCabinet(); else toast(cabinetGate(S).message, "warn"); } // 簡報與事件都看完後：上任第一季帶去組閣，任期中的空缺先提示
    return;
  }
  const event = getPendingEvent(S);
  if (!event) { S.pendingEvent = null; refresh(); return; } // 存檔裡的事件已不存在於資料檔
  showEventModal(event, choiceViews(S, event), (i) => {
    const result = resolveEvent(S, i);
    handle(result);
    // 選項被拒絕時重新開啟，避免卡住；事件若立即連鎖（例如不信任案通過 → 當場決定解散與否）也要接著顯示
    promptPendingEvent(); // 沒有下一件事時，這裡也負責接著出現的「最後一頁」
  }, eventText(S, event), eventPerson(event, S), recalledPages(S, recallsFor(S, event), chainPage(S, event)).map((x) => pageCard(S, x)), cnUi(S)?.modal);
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const { act, id } = el.dataset;
  if (act === "tab") { ui.tab = id; refresh(); }
  else if (act === "cabinet") openCabinet();
  else if (act === "logmore") { ui.logAll = !ui.logAll; refresh(); }
  else if (act === "doctrine") { const v = document.getElementById("doctrineSel")?.value; if (v) handle(changeDoctrine(S, v)); }
  else if (act === "unit") { ui.selectedUnit = id; ui.tab = "military"; refresh(); }
  else if (act === "fplus" || act === "fminus") { const d = ui.forces; d.alloc[id] = Math.max(0, (d.alloc[id] ?? 0) + (act === "fplus" ? 1 : -1)); d.dirty = true; refresh(); }
  else if (act === "warcmd") { const patch = {}; document.querySelectorAll("[data-warcmd]").forEach((s) => (patch[s.dataset.warcmd] = s.value)); handle(setCommand(S, patch)); }
  else if (act === "fapply") { const r = setForces(S, ui.forces.alloc, ui.forces.stance); if (r.ok) ui.forces.dirty = false; handle(r.ok ? { ...r, toast: "兵力調度已更新。" } : r); }
  else if (act === "action") {
    const def = ACTIONS.find((a) => a.id === id), done = () => { const r = performAction(S, id); handle(r); if (r.ok) flashAct(id); if (S.gameOver || S.pendingEvent) promptPendingEvent(); };
    if (id === "coalition_talks") { document.getElementById("coalitionForm")?.scrollIntoView({ behavior: "smooth", block: "center" }); toast("請在「籌組聯合政府」選擇協商對象與條件。"); }
    else if (def?.extreme) { const st = actionStatus(S, id); if (!st.ok) handle(st); else showMemoConfirm(extremeBrief(S, id), done, cnUi(S)?.modal); }
    else if (["war_mobilize", "cn_mobilize"].includes(id) && actionStatus(S, id).ok) showHoldConfirm({ meta: cnUi(S)?.modal.memo ?? "須經核定", title: def.label, text: `${def.hint}。動員令一發布就不能收回。`, label: `按住，發布動員令（${actionCost(def, S)} 點）`, back: "退回，暫不發布" }, done);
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
  const result = nextQuarter(S);
  handle(result);
  if (!result.ok && cabinetMissing(S).length) openCabinet();
  if (result.ok) { flashPages(turnedPages(S)); promptPendingEvent(); }
});

document.getElementById("coachStart").addEventListener("click", () => { if (!awaitingPick && !S.gameOver && !document.querySelector(".modal.open")) coach(false); });

document.getElementById("reset").addEventListener("click", () => {
  showHoldConfirm({ meta: "重新開始", title: "把這一局收起來？", text: "目前的進度會清除，沒有辦法找回來。", label: "按住，重新開始並清除進度", back: "不要，回到這一局" }, restart);
});

bindCivic({ getState: () => S, getUi: () => ui, handle, prompt: promptPendingEvent }); // 憲政與民調分頁
refresh();
chooseRole(saved && !resumable ? "舊存檔的角色不在可選範圍內（目前只開放台灣與中國），請重新選擇。" : legacy ? `遊戲已更新為原型 0.${SAVE_VERSION}，舊進度無法沿用，已為你開新局，請選擇角色。` : "");
if (legacy) toast(`遊戲已更新為原型 0.${SAVE_VERSION}，已為你開新局。`);
