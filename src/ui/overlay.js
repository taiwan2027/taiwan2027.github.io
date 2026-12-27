import { CATEGORY_LABELS } from "../data/labels.js";
import { PARTIES } from "../data/politics.js";
import { stampBox } from "./ink.js";
import { CHECK, hold, stampChoice } from "./kit.js";

const $ = (id) => document.getElementById(id);

/** 選項顯示順序：依事件 id 固定洗牌（同一事件每次看到的順序一樣，但不再總是「最穩的選項排第一」）。引擎仍以原始 index 結算。 */
function shuffled(views, key) {
  let h = [...key].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, 17);
  const rnd = () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const a = views.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * 事件決策視窗。views 來自引擎的 choiceViews（是否可選、效果預覽）。
 * onChoose(index) 由呼叫端處理；點選後視窗先關閉，呼叫端若失敗要自行重開。
 */
export function showEventModal(event, views, onChoose, text = event.text, person = null, pages = [], words = {}) {
  $("modalMeta").textContent = event.label ?? CATEGORY_LABELS[event.category] ?? "";
  $("modalTitle").textContent = event.title;
  const note = views.find((v) => v.intelNote)?.intelNote; // 情報精度註記只在事件內文後面標一次
  $("modalText").textContent = note ? `${text}（${note}）` : text;
  const pp = $("modalPerson");
  pp.innerHTML = person ? `${person.svg}<div><strong>${person.name}</strong><br><span class="small">${person.role}</span></div>` : "";
  pp.hidden = !person;
  const box = $("modalChoices");
  box.innerHTML = "";
  slip(pages);
  const shown = performance.now();
  for (const v of shuffled(views, event.id)) {
    const b = document.createElement("button");
    b.className = "choice";
    b.disabled = !v.available;
    b.innerHTML = `<span class="box">${CHECK}</span><span></span>`;
    b.children[1].textContent = v.label;
    const hint = document.createElement("small");
    hint.textContent = v.available
      ? [v.previewSplit.main.join("｜"), v.uncertain ? "含不確定結果或後續發展" : "", v.cabinet ? `${words.cab ?? "內閣"}：${v.cabinet}` : "", v.blockCost ? `${words.one ?? "閣員"}反對，需多花 ${v.blockCost} 政治資本說服` : ""].filter(Boolean).join("　｜　") || "無直接數值變化"
      : `未具備條件：${v.requiresText}`;
    b.append(hint);
    b.insertAdjacentHTML("beforeend", `<span class="mark" aria-hidden="true">${words.seal ?? "核定"}</span>`);
    b.onclick = () => { if (performance.now() - shown > 250) stampChoice(box, b, () => { hideEventModal(); onChoose(v.index); }); }; // 剛換一件事的瞬間不收，免得連點選到下一件
    box.appendChild(b);
    const rest = v.available ? v.previewSplit.rest : [];
    if (rest.length) { // 其餘變化都是好處，按了才列出來；不放在選項按鈕裡，免得誤選
      const m = document.createElement("button"); m.type = "button"; m.className = "morefx"; m.textContent = `還有 ${rest.length} 項`;
      m.setAttribute("aria-label", `${v.label}：還有 ${rest.length} 項變化`);
      m.onclick = () => { hint.textContent = hint.textContent.replace(v.previewSplit.main.join("｜"), v.preview); m.remove(); b.focus(); };
      box.appendChild(m);
    }
  }
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: event.title.length, pad: 3 }); // 急件章
}

/** 登記簿插頁：印記回來的時候，內文上方夾著當年那一頁（日期、選的案、印）。 */
function slip(pages) {
  document.querySelectorAll("#modal .slip").forEach((x) => x.remove());
  for (const p of pages) $("modalText").before(slipCard(p));
}
function slipCard(p) {
  const d = document.createElement("div"); d.className = "slip";
  const h = document.createElement("strong"); h.textContent = `${p.book ?? "登記簿"}　${p.title}`;
  const c = document.createElement("p"); c.textContent = `選案：${p.choice}`;
  const s = document.createElement("span"); s.className = "slipseal"; s.textContent = p.seal ?? "核定";
  d.append(h, c, s);
  return d;
}
/** 換季時翻回的那一頁：先閃過當年的簽呈，再說後來發生的事。按一下或過幾秒就收起來。 */
export function flashPages(list) {
  document.getElementById("flash")?.remove();
  if (!list.length) return;
  const box = document.createElement("div"); box.id = "flash"; box.setAttribute("role", "status");
  for (const p of list) { const d = slipCard(p), t = document.createElement("p"); t.className = "sliptext"; t.textContent = p.text; d.append(t); box.append(d); }
  box.onclick = () => box.remove();
  document.body.append(box);
  setTimeout(() => box.remove(), 4000 + 3000 * list.length);
}
/** 最後一頁：挑一頁，寫一句話。onDone(第幾頁, 文字)。 */
export function showLastPage(v, onDone) {
  $("modalMeta").textContent = v.book ?? "登記簿"; $("modalTitle").textContent = v.title; $("modalText").textContent = v.text; $("modalPerson").hidden = true; slip([]);
  const box = $("modalChoices"); box.innerHTML = "";
  const input = document.createElement("input"); input.type = "text"; input.maxLength = 60; input.id = "lastLine"; input.placeholder = "先在這裡寫一句話，再按下你要寫的那一頁"; input.setAttribute("aria-label", "你要寫的那句話"); input.className = "full";
  box.append(input);
  const add = (label, i) => { const b = document.createElement("button"); b.className = "full"; b.append(label); b.onclick = () => { if (i >= 0 && !input.value.trim()) { input.focus(); return; } const t = input.value; hideEventModal(); onDone(i, t); }; box.append(b); };
  v.pages.forEach((p, i) => add(p.label, i)); add(v.close ?? "不寫，把簿子闔上", -1);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: 9, pad: 3 });
}

/** 結局畫面：沿用 #modal。可繼續的結局（台灣任期結束）有「就此收手」與「以新任總統繼續」；其餘只有「重新開始」。 */
export function showEndingModal(over, { onRestart, onStop, onContinue, onCaucus }) {
  $("modalMeta").textContent = `結局｜第 ${over.turn} 回合`;
  $("modalTitle").textContent = over.title;
  $("modalText").textContent = over.text;
  $("modalPerson").hidden = true; slip([]);
  const box = $("modalChoices");
  box.innerHTML = "";
  if (over.register) { // 誰在讀這本登記簿：翻開的人、最深的三頁、最後一句
    const g = over.register, r = document.createElement("div"), p = (t, cls = "") => { const x = document.createElement("p"); x.textContent = t; x.className = cls; r.append(x); };
    r.className = "card register"; r.id = "endRegister";
    const h = document.createElement("strong"); h.textContent = `翻開${g.book ?? "登記簿"}的人：${g.who}`; r.append(h);
    p(g.scene);
    for (const x of g.pages) { const d = slipCard(x), t = document.createElement("p"); t.className = "sliptext"; t.textContent = `「${x.line}」`; d.append(t); r.append(d); }
    if (g.extra) p(`最後多念了一句：「${g.extra}」`);
    if (g.last) { p(`${g.last.title}的旁邊，有你寫的一行字：`); p(g.last.text, "lastline"); }
    box.appendChild(r);
  }
  if (over.goals) { // 本黨目標的最後結算
    const r = document.createElement("div");
    r.className = "card small"; r.id = "endGoals";
    const h = document.createElement("strong"); h.textContent = `${over.goals.title}${over.grade ? `｜評價：${over.grade}` : "｜目前進度"}`; r.append(h);
    for (const k of over.goals.rows) { const p = document.createElement("p"); p.textContent = `${k.prov ? "◐" : k.done ? "✓" : "○"} ${k.label}${k.prov ? "（暫計）" : ""}｜${k.now}`; r.append(p); }
    if (over.goals.ach.length) { const p = document.createElement("p"); p.textContent = `成就：${over.goals.ach.join("、")}`; r.append(p); }
    box.appendChild(r);
  }
  if (over.recapList?.length) { // 結局回顧：玩家的關鍵選擇
    const r = document.createElement("div");
    r.className = "card small";
    r.innerHTML = "<strong>關鍵選擇回顧</strong>";
    for (const k of over.recapList) { const p = document.createElement("p"); p.textContent = `${k.year} 年第 ${k.quarter} 季｜${k.text}`; r.append(p); }
    box.appendChild(r);
  }
  const add = (label, fn) => {
    const b = document.createElement("button");
    b.className = "full";
    b.append(label);
    b.onclick = () => { hideEventModal(); fn(); };
    box.appendChild(b);
  };
  if (over.continuable) { if (over.caucusOption) add("轉任國會黨團領袖（本黨敗選，你不再是總統）", onCaucus); else add("由同黨繼任者接手繼續", onContinue); add("就此收手", onStop); add("重新開始", onRestart); }
  else add("重新開始", onRestart);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: over.title.length, pad: 3 });
}

/** 簽呈：極端選項執行前的確認。brief 來自引擎 extremeBrief。 */
export function showMemoConfirm(brief, onConfirm, words = {}) {
  $("modalMeta").textContent = words.memo ?? "簽呈｜須經核定";
  $("modalTitle").textContent = brief.title;
  $("modalPerson").hidden = true;
  $("modalText").textContent = brief.say ?? (brief.met
    ? `門檻已達${brief.path ? `（${brief.path}路徑）` : ""}。預估成功機率約 ${brief.chance}%。`
    : `門檻未達。仍可強行推動，但成功機率僅約 ${brief.chance}%，失敗代價極大。`);
  const box = $("modalChoices");
  box.innerHTML = "";
  const t = document.createElement("table");
  t.className = "fisc chk";
  for (const c of brief.checks) { const r = t.insertRow(); r.insertCell().textContent = c.label; const n = r.insertCell(); n.textContent = `${c.value}`; if (n.textContent.length <= 7) n.className = "k"; r.insertCell().textContent = c.need; r.insertCell().textContent = c.ok ? "達" : "未達"; }
  const cons = document.createElement("div");
  cons.className = "card small";
  cons.innerHTML = "<strong>預估後果</strong>";
  for (const x of brief.consequences) { const p = document.createElement("p"); p.textContent = "・" + x; cons.append(p); }
  box.append(t, cons);
  holdOrBack(box, `按住，${words.seal ?? "核定"}執行（3 點）`, "退回，暫不執行", onConfirm);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: brief.title.length, pad: 3 });
}

/** 按住一秒才執行，另附一個退回鈕。 */
function holdOrBack(box, label, back, onConfirm) {
  const h = document.createElement("button"), tip = document.createElement("p"), no = document.createElement("button");
  h.className = "full"; h.append(label); h.setAttribute("aria-describedby", "holdTip");
  tip.className = "small"; tip.id = "holdTip"; tip.textContent = "執行後不能撤回。要按住一秒，中途放開就取消。用鍵盤時按住空白鍵或 Enter。";
  no.className = "full"; no.append(back); no.onclick = hideEventModal;
  box.append(h, tip, no);
  hold(h, () => { hideEventModal(); onConfirm(); });
}

/** 其他不能回頭的決定（動員、重新開始）。 */
export function showHoldConfirm({ meta, title, text, label, back }, onConfirm) {
  $("modalMeta").textContent = meta; $("modalTitle").textContent = title; $("modalText").textContent = text; $("modalPerson").hidden = true; slip([]);
  const box = $("modalChoices"); box.innerHTML = "";
  holdOrBack(box, label, back, onConfirm);
  $("modal").classList.add("open");
  stampBox($("modalStamp"), { seed: title.length, pad: 3 });
}

/** 政黨交接簡報（新政黨執政時跳出一次）。 */
export function showHandover(b, onClose) {
  $("modalMeta").textContent = "政黨交接簡報";
  $("modalTitle").textContent = b.title;
  $("modalPerson").hidden = true;
  $("modalText").textContent = `${b.party}執政。評分重點：${b.scoreText}。`;
  const box = $("modalChoices");
  box.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card small";
  const lines = [`黨內壓力：${b.factionNote}`,
    b.blocked.length ? `無法推動：${b.blocked.join("、")}` : "", "標「本黨」的行動只有你的黨能做。"].filter(Boolean);
  for (const x of lines) { const p = document.createElement("p"); p.textContent = "・" + x; card.append(p); }
  const ok = document.createElement("button");
  ok.className = "full"; ok.append("收到，開始執政");
  ok.onclick = () => { hideEventModal(); onClose(); };
  box.append(card, ok);
  $("modal").classList.add("open");
}

/** 投票率的一張簡單的圖：低、平常、高三段和今天的位置，下面是原因與幫了誰。 */
function turnoutChart(t) {
  const x = (v) => `${Math.max(0, Math.min(100, (v - 45) * 2))}%`, box = document.createElement("div"), sg = (d) => `${d > 0 ? "+" : "−"}${Math.abs(d)}`; // 橫軸 45% 到 95%
  const level = t.pct < t.low ? "過低" : t.pct > t.high ? "過高" : "平常", helped = Object.entries(t.shift).filter(([, d]) => d).sort((a, b) => b[1] - a[1]);
  box.className = "turnout";
  box.innerHTML = `<p class="to-head">投票率 <strong>${t.pct}%</strong>（${level}；平常約 ${t.base}%）</p>
    <div class="to-bar" role="img" aria-label="投票率 ${t.pct}%，低於 ${t.low}% 為過低，高於 ${t.high}% 為過高"><i class="lo" style="width:${x(t.low)}"></i><i class="hi" style="left:${x(t.high)}"></i><b style="left:${x(t.pct)}"></b></div>
    <div class="to-axis"><span style="left:${x(t.low)}">${t.low}%</span><span style="left:${x(t.high)}">${t.high}%</span></div>
    <p>為什麼（數字是百分點）：</p><ul>${(t.why.length ? t.why : [["和平常的年份差不多", 0]]).map(([k, d]) => `<li>${k}${d ? `（${sg(d)}）` : ""}</li>`).join("")}</ul>
    <p>幫了誰：${helped.length ? `${helped.map(([id, d]) => `${PARTIES[id].short} ${sg(d)}`).join("、")} 個百分點。` : ""}${t.note}</p>`;
  return box;
}

/** 選舉結果簽呈：結果、得票或席次、與民調落差、對你的影響、下一步。 */
export function showResult(r, onClose) {
  $("modalMeta").textContent = /前情提要/.test(r.title) ? "簽呈｜年度摘要" : /^公投/.test(r.title) ? "簽呈｜公投結果" : /^黨內人事/.test(r.title) ? "簽呈｜黨內人事" : "簽呈｜選舉結果";
  const long = (r.lead?.length ?? 0) > 24; // 一整句話放內文，標題只留事情的名字
  $("modalTitle").textContent = r.title + (r.lead && !long ? `：${r.lead}` : "");
  $("modalPerson").hidden = true;
  $("modalText").textContent = [long && r.lead, r.gap && `與民調比較：${r.gap}。`].filter(Boolean).join("\n\n");
  const box = $("modalChoices");
  box.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card small";
  const tb = document.createElement("table"); tb.className = "fisc";
  for (const [k, v] of r.rows) { // 手機寬度：黨名不拆成兩行，數字只在「｜」後面換行
    const tr = tb.insertRow(), name = tr.insertCell(), val = tr.insertCell(), parts = String(v).split("｜");
    name.textContent = k; if (k.length <= 5) name.className = "k";
    parts.forEach((t, i) => { const s = document.createElement("span"); s.className = "seg"; s.textContent = t + (i < parts.length - 1 ? "｜" : ""); val.append(s); });
  }
  const im = document.createElement("p"); im.textContent = `對你的影響：${r.impact}`;
  const nx = document.createElement("p"); nx.textContent = `下一步：${r.next.join("；")}`;
  card.append(tb, ...(r.turnout ? [turnoutChart(r.turnout)] : []), im, nx);
  const ok = document.createElement("button");
  ok.className = "full"; ok.append("看完了");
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
