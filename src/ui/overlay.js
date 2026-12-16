import { CATEGORY_LABELS } from "../data/labels.js";
import { stampBox } from "./ink.js";

const $ = (id) => document.getElementById(id);

/**
 * 事件決策視窗。views 來自引擎的 choiceViews（是否可選、效果預覽）。
 * onChoose(index) 由呼叫端處理；點選後視窗先關閉，呼叫端若失敗要自行重開。
 */
export function showEventModal(event, views, onChoose, text = event.text) {
  $("modalMeta").textContent = CATEGORY_LABELS[event.category] ?? "";
  $("modalTitle").textContent = event.title;
  const note = views.find((v) => v.intelNote)?.intelNote; // 情報精度註記只在事件內文後面標一次
  $("modalText").textContent = note ? `${text}（${note}）` : text;
  const box = $("modalChoices");
  box.innerHTML = "";
  for (const v of views) {
    const b = document.createElement("button");
    b.className = "full choice";
    b.disabled = !v.available;
    b.append(v.label);
    const hint = document.createElement("div");
    hint.className = "small";
    hint.textContent = v.available
      ? [v.preview, v.uncertain ? "含不確定結果或後續發展" : "", v.cabinet ? `內閣：${v.cabinet}` : "", v.blockCost ? `閣員反對，需多花 ${v.blockCost} 政治資本說服` : ""].filter(Boolean).join("　｜　") || "無直接數值變化"
      : `未具備條件：${v.requiresText}`;
    b.append(hint);
    b.onclick = () => { hideEventModal(); onChoose(v.index); };
    box.appendChild(b);
  }
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: event.title.length, pad: 3 }); // 急件章
}

/** 結局畫面：沿用 #modal。可繼續的結局（台灣任期結束）有「就此收手」與「以新任總統繼續」；其餘只有「重新開始」。 */
export function showEndingModal(over, { onRestart, onStop, onContinue, onCaucus }) {
  $("modalMeta").textContent = `結局｜第 ${over.turn} 回合`;
  $("modalTitle").textContent = over.title;
  $("modalText").textContent = over.text;
  const box = $("modalChoices");
  box.innerHTML = "";
  if (over.recapList?.length) { // 結局回顧：玩家的關鍵選擇
    const r = document.createElement("div");
    r.className = "card small";
    r.innerHTML = "<strong>關鍵選擇回顧</strong>";
    for (const k of over.recapList) { const p = document.createElement("p"); p.textContent = `${k.year} 年第 ${k.quarter} 季｜${k.text}`; r.append(p); }
    box.appendChild(r);
  }
  const add = (label, fn) => {
    const b = document.createElement("button");
    b.className = "full choice";
    b.append(label);
    b.onclick = () => { hideEventModal(); fn(); };
    box.appendChild(b);
  };
  if (over.continuable) { add("以新任總統繼續", onContinue); if (over.caucusOption) add("轉任國會黨團領袖", onCaucus); add("就此收手", onStop); }
  else add("重新開始", onRestart);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: over.title.length, pad: 3 });
}

/** 簽呈：極端選項執行前的確認。brief 來自引擎 extremeBrief。 */
export function showMemoConfirm(brief, onConfirm) {
  $("modalMeta").textContent = "簽呈｜須經核定";
  $("modalTitle").textContent = brief.title;
  $("modalText").textContent = brief.met
    ? `門檻已達${brief.path ? `（${brief.path}路徑）` : ""}。預估成功機率約 ${brief.chance}%。`
    : `門檻未達。仍可強行推動，但成功機率僅約 ${brief.chance}%，失敗代價極大。`;
  const box = $("modalChoices");
  box.innerHTML = "";
  const t = document.createElement("table");
  t.className = "fisc";
  for (const c of brief.checks) { const r = t.insertRow(); r.insertCell().textContent = c.label; r.insertCell().textContent = `${c.value}`; r.insertCell().textContent = c.need; r.insertCell().textContent = c.ok ? "達" : "未達"; }
  const cons = document.createElement("div");
  cons.className = "card small";
  cons.innerHTML = "<strong>預估後果</strong>";
  for (const x of brief.consequences) { const p = document.createElement("p"); p.textContent = "・" + x; cons.append(p); }
  box.append(t, cons);
  const add = (label, fn) => { const b = document.createElement("button"); b.className = "full choice"; b.append(label); b.onclick = () => { hideEventModal(); fn?.(); }; box.appendChild(b); };
  add(`核定執行（3 點，結果不可撤回）`, onConfirm);
  add("退回，暫不執行", null);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: brief.title.length, pad: 3 });
}

/** 政黨交接簡報（新政黨執政時跳出一次）。 */
export function showHandover(b, onClose) {
  $("modalMeta").textContent = "政黨交接簡報";
  $("modalTitle").textContent = b.title;
  $("modalText").textContent = `${b.party}執政。評分重點：${b.scoreText}。`;
  const box = $("modalChoices");
  box.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card small";
  const lines = [`施政優先：${b.priorities.join("、")}`, `黨內壓力：${b.factionNote}`,
    b.blocked.length ? `無法推動：${b.blocked.join("、")}` : "", "本黨專屬行動已加入各分頁（標「本黨」）。"].filter(Boolean);
  for (const x of lines) { const p = document.createElement("p"); p.textContent = "・" + x; card.append(p); }
  const ok = document.createElement("button");
  ok.className = "full choice"; ok.append("收到，開始執政");
  ok.onclick = () => { hideEventModal(); onClose(); };
  box.append(card, ok);
  $("modal").classList.add("open");
}

/** 選舉結果簽呈：結果、得票或席次、與民調落差、對你的影響、下一步。 */
export function showResult(r, onClose) {
  $("modalMeta").textContent = "簽呈｜選舉結果";
  $("modalTitle").textContent = r.title + (r.lead ? `：${r.lead}` : "");
  $("modalText").textContent = r.gap ? `與民調比較：${r.gap}。` : "";
  const box = $("modalChoices");
  box.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card small";
  const tb = document.createElement("table"); tb.className = "fisc";
  for (const [k, v] of r.rows) { const tr = tb.insertRow(); tr.insertCell().textContent = k; tr.insertCell().textContent = v; }
  const im = document.createElement("p"); im.textContent = `對你的影響：${r.impact}`;
  const nx = document.createElement("p"); nx.textContent = `下一步：${r.next.join("；")}`;
  card.append(tb, im, nx);
  const ok = document.createElement("button");
  ok.className = "full choice"; ok.append("閱畢");
  ok.onclick = () => { hideEventModal(); onClose(); };
  box.append(card, ok);
  $("modal").classList.add("open");
}

export const hideEventModal = () => $("modal").classList.remove("open");

/** 非阻塞提示（取代原型的 alert）。 */
export function toast(message, kind = "info") {
  const el = document.createElement("div");
  el.className = "toast" + (kind === "warn" ? " warn" : "");
  el.textContent = message;
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
