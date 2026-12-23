// 政大選舉研究中心定期民調：每年第三季的一頁，以及「民調」分頁裡同樣的三張圖。
import { latestPoll, nccuPrev, nccuRead } from "../engine/index.js";
import { STANCE_REAL, IDENTITY_REAL, STANCE_LABELS, IDENTITY_LABELS, NCCU_SOURCE, NCCU_NOTE } from "../data/nccu.js";
import { PARTIES } from "../data/politics.js";
import { hideEventModal } from "./overlay.js";

const W = 640, H = 270, L = 34, R = 46, T = 18, B = 26;
// 顏色是一族一色（統一橘、維持藍、獨立青），同族的兩類用實線與虛線分；無反應與中立是灰色點線。
const STANCE = [["c2", "5 4"], ["c2"], ["c1", "5 4"], ["c1"], ["c3"], ["c3", "5 4"], ["c0", "2 3"]], IDENTITY = [["c3"], ["c1"], ["c2"], ["c0", "2 3"]], PARTY = [["c3"], ["c1"], ["c2"], ["c0", "2 3"]];

/** 一張趨勢圖：rows = [[年, [數值…]]…]。右端直接標數值，滑過或點一下看那一年。 */
function chart(id, title, labels, styles, rows, note) {
  const y0 = rows[0][0], y1 = Math.max(rows.at(-1)[0], y0 + 1), top = Math.ceil(Math.max(...rows.flatMap(([, v]) => v)) / 10) * 10;
  const x = (y) => L + ((y - y0) / (y1 - y0)) * (W - L - R), y = (v) => T + (1 - v / top) * (H - T - B), last = rows.at(-1);
  const grid = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10).filter((v) => top <= 50 || v % 20 === 0).map((v) => `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const span = y1 - y0, step = span > 24 ? 6 : span > 10 ? 3 : 1, ticks = rows.map(([q]) => q).filter((q) => (q - y0) % step === 0 && (q === y1 || y1 - q >= step * 0.7)).concat(last[0]).filter((q, i, a) => a.indexOf(q) === i);
  const lines = labels.map((_, i) => `<polyline class="${styles[i][0]}"${styles[i][1] ? ` stroke-dasharray="${styles[i][1]}"` : ""} points="${rows.map(([q, v]) => `${x(q).toFixed(1)},${y(v[i]).toFixed(1)}`).join(" ")}"/><circle class="${styles[i][0]}" cx="${x(last[0])}" cy="${y(last[1][i])}" r="3.5"/>`).join("");
  let at = -99; // 右端標籤由上往下排，太近就往下推
  const ends = labels.map((_, i) => [last[1][i], i]).sort((a, b) => b[0] - a[0]).map(([v]) => { at = Math.max(y(v) + 4, at + 13); return `<text class="v" x="${x(last[0]) + 7}" y="${at}">${v.toFixed(1)}</text>`; }).join("");
  const sim = last[0] > 2026 && y0 < 2026 ? `<rect class="sim" x="${x(2026)}" y="${T}" width="${x(last[0]) - x(2026)}" height="${H - T - B}"/><line class="cut" x1="${x(2026)}" x2="${x(2026)}" y1="${T}" y2="${H - B}"/><text x="${x(2026) - 5}" y="${T - 5}" text-anchor="end">政大公布 ←</text><text x="${x(2026) + 5}" y="${T - 5}">→ 遊戲模擬</text>` : "";
  const key = labels.map((l, i) => `<span><svg viewBox="0 0 26 8" aria-hidden="true"><line class="${styles[i][0]}" x1="1" x2="25" y1="4" y2="4"${styles[i][1] ? ` stroke-dasharray="${styles[i][1]}"` : ""}/></svg>${l}</span>`).join("");
  const table = `<details><summary>看數字表</summary><div class="tw"><table><tr><th>年</th>${labels.map((l) => `<th>${l}</th>`).join("")}</tr>${[...rows].reverse().map(([q, v]) => `<tr><td>${q}${q > 2026 ? "（模擬）" : ""}</td>${v.map((n) => `<td>${n.toFixed(1)}</td>`).join("")}</tr>`).join("")}</table></div></details>`;
  return `<figure class="ncf" data-rows='${JSON.stringify(rows)}' data-labels='${JSON.stringify(labels)}' data-x="${y0},${y1}"><figcaption>${title}（%）</figcaption><div class="key">${key}</div>
    <svg class="ncs" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}趨勢圖，最新一年：${labels.map((l, i) => `${l} ${last[1][i].toFixed(1)}%`).join("、")}">${sim}${grid}${ticks.map((q) => `<text x="${x(q)}" y="${H - 8}" text-anchor="middle">${q}</text>`).join("")}${lines}${ends}<line class="hair" y1="${T}" y2="${H - B}" visibility="hidden"/></svg>
    <p class="read" aria-live="off">${note}</p>${table}</figure>`;
}

const join = (real, S, key) => [...Object.entries(real).map(([y, v]) => [Number(y), v]), ...(S.mood?.years ?? []).map((r) => [r.y, r[key]])];
/** 三張圖與說明（字串）。 */
export function nccuCharts(S) {
  const ys = S.mood?.years ?? [], parties = ["hc", "ca", "xs"].map((p) => PARTIES[p].name).concat("中立或無反應");
  return `${chart("st", "統獨立場", STANCE_LABELS, STANCE, join(STANCE_REAL, S, "st"), "點圖上任何一年，看那一年的數字。")}
    ${chart("id", "臺灣人／中國人認同", IDENTITY_LABELS, IDENTITY, join(IDENTITY_REAL, S, "id"), "點圖上任何一年，看那一年的數字。")}
    ${ys.length ? chart("pa", "政黨偏好", parties, PARTY, ys.map((r) => [r.y, r.pa]), "三個政黨都是虛構的，所以沒有政大的歷史資料，從遊戲開始才有。") : `<p class="small">政黨偏好從 2027 年第三季開始有資料。三個政黨都是虛構的，沒有政大的歷史數字。</p>`}
    <p class="small src">${NCCU_SOURCE}。${NCCU_NOTE}</p>`;
}

/** 圖上滑過或點一下：直線停在最近的一年，下方寫出那一年的數字。 */
export function bindNccu(root) {
  const move = (e) => {
    const svg = e.target.closest?.(".ncs"); if (!svg) return;
    const f = svg.closest(".ncf"), rows = JSON.parse(f.dataset.rows), labels = JSON.parse(f.dataset.labels), [y0, y1] = f.dataset.x.split(",").map(Number), b = svg.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W, q = y0 + ((px - L) / (W - L - R)) * (y1 - y0), [y, v] = rows.reduce((a, r) => (Math.abs(r[0] - q) < Math.abs(a[0] - q) ? r : a)), hx = L + ((y - y0) / (y1 - y0)) * (W - L - R);
    const h = svg.querySelector(".hair"); h.setAttribute("x1", hx); h.setAttribute("x2", hx); h.setAttribute("visibility", "visible");
    f.querySelector(".read").textContent = `${y} 年${y > 2026 ? "（遊戲模擬）" : ""}：${labels.map((l, i) => `${l} ${v[i].toFixed(1)}`).join("、")}`;
  };
  root.addEventListener("pointermove", move); root.addEventListener("pointerdown", move);
}

const diff = (d) => (Math.abs(d) < 0.05 ? "持平" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`);
/** 每年第三季自動出現的一頁。 */
export function showNccu(S, onClose) {
  const $ = (id) => document.getElementById(id), row = latestPoll(S), prev = nccuPrev(S, row), box = $("modalChoices");
  $("modalMeta").textContent = `年度民調｜${row.y} 年第三季｜遊戲模擬`;
  $("modalTitle").textContent = "政大選舉研究中心定期民調";
  $("modalPerson").hidden = true;
  $("modalText").textContent = nccuRead(S, row);
  const rows = (labels, a, b) => labels.map((l, i) => `<tr><td>${l}</td><td>${a[i].toFixed(1)}%</td><td>${b ? diff(a[i] - b[i]) : ""}</td></tr>`).join("");
  const card = document.createElement("div"); card.className = "card small nccu";
  card.innerHTML = `<table class="fisc"><tr><th>和前一次比（百分點）</th><th>今年</th><th>差別</th></tr>${rows(STANCE_LABELS, row.st, prev.st)}${rows(["認同：臺灣人", "認同：都是", "認同：中國人"], row.id, prev.id)}</table>${nccuCharts(S)}`;
  const ok = document.createElement("button"); ok.className = "full"; ok.append("看完了"); ok.onclick = () => { hideEventModal(); onClose(); };
  box.replaceChildren(card, ok);
  $("modal").classList.add("open");
}
