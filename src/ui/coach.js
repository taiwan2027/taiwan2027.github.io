// 新手教學：把真實介面的位置一處一處亮出來，旁邊放一張小卡。
// 只切換分頁與捲動畫面，不改遊戲狀態，也不用遊戲的亂數。看過或跳過就記在瀏覽器，之後開局不再問。
import { cabinetMissing } from "../engine/statecraft.js";
import { roleOf } from "../engine/index.js";

const SEEN = "taiwan-strait-sim.coach";
export const coachSeen = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* 瀏覽器禁止儲存：下次再問就好 */ } };

/** 每一步：tab（政治分頁另有 section）是要切去的地方，targets 依序找第一個看得見的元素。標題加內文不超過 45 字。 */
export function coachSteps(S) {
  const china = S.player === "china", opp = !china && roleOf(S) !== "president";
  const end = { title: "結束本季", text: "行動點不用花完。按這裡就過三個月，接著看事件。", tab: "overview", targets: ["#nextTurn"] };
  const event = { title: "事件要你決定", text: "電報會送到這裡。每個選項下面都寫著影響，先看再選。", tab: "overview", targets: ["#eventBox"] };
  const stats = { title: "四個要顧的數字", text: opp ? "財政、穩定、支持和緊張。你在野，這些由政府決定。" : china ? "財政、穩定、民心低於 35 就危險。民心是報上來的，不一定準。" : "財政、穩定、支持低於 35 就危險。緊張越低越好。", tab: "overview", targets: ["#leftSum", "#leftBox"] };
  const act = (tab, section, text) => ({ title: "行動點數與行動", text, tab, section, targets: [`#tab-${tab} .act:not(:disabled)`, `#tab-${tab} .act`, `#tabs [data-id="${tab}"]`] });
  if (china) return [
    { title: "你的目標", text: "這張卡寫著本章要做到的事，還有會議室裡的真話和急迫感。", tab: "overview", targets: ["#mainCard"] },
    { title: "會議室的人", text: "每個人都記得你做過的一件事。換掉主管，說話的人也會換。", tab: "overview", targets: ["#people"] },
    stats, act("foreign", null, "每季有 6 點。按鈕上寫著要花幾點、會改變什麼。"), event,
    { title: "年底的民主生活會", text: "每年檢討一次人事和路線。剩兩季時，這裡會提醒你。", tab: "overview", targets: ["#ovTodo"] }, end,
  ];
  const windows = { title: "選舉與開戰窗口", text: "開戰窗口的時間寫在這裡。選舉剩兩季時，待辦會提醒。", tab: "overview", targets: ["#warWindow", "#storyCard"] };
  if (opp) return [
    { title: "你的目標", text: "三個目標都在這張卡。你在野，要先爭取勝選。", tab: "overview", targets: ["#goalCard"] },
    stats, act("politics", "caucus", "每季有 6 點。在野時，多半在「黨團」這一頁做事。"), event, windows, end,
  ];
  return [
    { title: "你的目標", text: "三個目標都在這張卡，選舉後結算。", tab: "overview", targets: ["#goalCard"] }, stats,
    ...(cabinetMissing(S).length ? [{ title: "先選內閣", text: "從這裡去選五位閣員，這一季免費。選完才能結束本季。", tab: "overview", targets: ["#apHint"] }] : []),
    act("foreign", null, "每季有 6 點。按鈕上寫著要花幾點、會改變什麼。"), event, windows, end,
  ];
}

const el = (tag, text = "", cls = "") => { const x = document.createElement(tag); x.textContent = text; x.className = cls; return x; };

/** 把目標捲到標題列下方，再把小卡放在不會蓋住它的地方；放不下就貼著底部，亮框只畫露出來的部分。 */
function place(card, ring, target) {
  const gap = 12, vw = document.documentElement.clientWidth, vh = innerHeight;
  target.scrollIntoView({ block: "nearest", behavior: "instant" });
  if (!target.closest(".mast")) scrollBy({ top: target.getBoundingClientRect().top - document.querySelector(".mast").getBoundingClientRect().bottom - gap, behavior: "instant" });
  const r = target.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  const midX = Math.max(gap, Math.min(r.left, vw - w - gap)), midY = Math.max(gap, Math.min(r.top, vh - h - gap));
  const [x, y] = r.bottom + gap + h + gap <= vh ? [midX, r.bottom + gap] : r.right + gap + w + gap <= vw ? [r.right + gap, midY] : r.left - gap - w >= gap ? [r.left - gap - w, midY]
    : r.top - gap - h >= gap ? [midX, r.top - gap - h] : [vw - w - gap, vh - h - gap];
  card.style.left = `${x}px`; card.style.top = `${y}px`;
  const covers = x < r.right && x + w > r.left && y < r.bottom && y > r.top, top = Math.max(4, r.top - 4), left = Math.max(4, r.left - 4);
  Object.assign(ring.style, { left: `${left}px`, top: `${top}px`, width: `${Math.min(vw - 4, r.right + 4) - left}px`, height: `${(covers ? y - gap : Math.min(vh - 4, r.bottom + 4)) - top}px` });
}

/**
 * 開始教學。ask：先問要不要看。goto(tab, section) 切分頁並重畫；done() 在看完、跳過或直接開始之後呼叫一次。
 * 用原生 dialog：背後的按鈕按不到，鍵盤焦點留在卡片裡，Esc 等於跳過。
 */
export function openCoach(S, { ask = false, goto, done }) {
  if (document.getElementById("coach")) return;
  const steps = coachSteps(S), box = el("dialog"), ring = el("div"), card = el("div"), head = el("strong"), text = el("p"), row = el("div", "", "coachrow");
  let i = ask ? -1 : 0;
  box.id = "coach"; ring.id = "coachRing"; card.id = "coachCard"; head.id = "coachHead"; text.id = "coachText";
  box.setAttribute("aria-labelledby", "coachHead"); box.setAttribute("aria-describedby", "coachText"); card.setAttribute("aria-live", "polite");
  card.append(head, text, row); box.append(ring, card);
  const btn = (label, fn, cls = "") => { const b = el("button", label, cls); b.type = "button"; b.onclick = fn; return b; };
  const target = () => steps[i].targets.map((q) => document.querySelector(q)).find((x) => x?.getClientRects().length);
  const fit = () => { const t = i >= 0 && target(); ring.hidden = !t; if (t) place(card, ring, t); };
  const finish = () => { if (!box.isConnected) return; removeEventListener("resize", fit); box.close(); box.remove(); markSeen(); goto("overview"); scrollTo({ top: 0, behavior: "instant" }); done(); };
  const show = (n) => {
    i = n;
    const s = steps[i];
    box.classList.toggle("asking", !s);
    if (s) goto(s.tab, s.section);
    head.textContent = s ? s.title : "第一次玩嗎？";
    text.textContent = s ? s.text : "教學會帶你看一遍畫面，之後也能按「教學」重看。";
    const last = i === steps.length - 1;
    row.replaceChildren(...(s ? [el("span", `${i + 1}／${steps.length}`, "small"), ...(i ? [btn("上一步", () => show(i - 1))] : []), btn(last ? "開始玩" : "下一步", () => (last ? finish() : show(i + 1)), "primary"), ...(last ? [] : [btn("跳過", finish)])]
      : [btn("看 1 分鐘教學", () => show(0), "primary"), btn("直接開始", finish)]));
    if (!s) card.removeAttribute("style");
    fit();
    row.querySelector(".primary").focus({ preventScroll: true });
  };
  box.addEventListener("cancel", (e) => { e.preventDefault(); finish(); });
  document.body.append(box);
  box.showModal();
  addEventListener("resize", fit);
  show(i);
}
