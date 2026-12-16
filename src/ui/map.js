// 戰略態勢圖：以 SVG 繪製真實行政區劃，單位以經緯度定位。
// 資料來自 src/data/map/（區域 id／name／country／輪廓），本檔只負責投影、繪製與互動，不含遊戲邏輯。
import {
  MAP_BOUNDS, REGIONS, GEOMETRY, REGION_BY_ID, COUNTRY_NAMES, COUNTRY_LABELS, SEA_LABELS,
  PROFILES, TAG_LABELS, MIL_LEVELS, FORCE_TOTALS, FORCE_SOURCES, INSTALLATIONS, BRANCH_LABELS, OPERATOR_LABELS, installationsIn,
} from "../data/map/index.js";
import { COUNTRIES } from "../data/countries.js";
import { pencilPath, pencilRing } from "./ink.js";

const NS = "http://www.w3.org/2000/svg";

// ── 投影：等距圓柱（以 25°N 為標準緯線），1 度緯度 = SCALE 個 SVG 單位 ──
const LAT0 = 25, K = Math.cos((LAT0 * Math.PI) / 180), SCALE = 100;
const { w: LON_W, e: LON_E, s: LAT_S, n: LAT_N } = MAP_BOUNDS;
export const project = (lon, lat) => [(lon - LON_W) * K * SCALE, (LAT_N - lat) * SCALE];
const WORLD = { x0: 0, y0: 0, x1: (LON_E - LON_W) * K * SCALE, y1: (LAT_N - LAT_S) * SCALE };

// 畫面比例固定（寬:高），由 CSS aspect-ratio 配合，所以 viewBox 不必隨容器重算
const ASPECT = 1.05;

/** 以「中心經緯度＋涵蓋經度寬度」描述視野 */
const viewOf = (lon, lat, widthDeg) => {
  const [cx, cy] = project(lon, lat);
  return { cx, cy, w: widthDeg * K * SCALE };
};
const MIN_W = 1.2 * K * SCALE; // 最大放大：約 1.2 度經度寬
const MAX_W = WORLD.x1; // 最大縮小：整個資料範圍（東經 72.5°–146.5°）
export const VIEWS = {
  strait: viewOf(123.6, 26.0, 20.6), // 預設：台海與周邊
  taiwan: viewOf(120.6, 24.3, 5.8),
  all: { cx: WORLD.x1 / 2, cy: WORLD.y1 / 2, w: MAX_W },
};
const DEFAULT_W = VIEWS.strait.w;

const degWidth = (w) => w / (K * SCALE);
const zoomClass = (w) => (degWidth(w) < 6.8 ? "z-near" : degWidth(w) < 14 ? "z-mid" : degWidth(w) < 32 ? "z-far" : "z-wide");

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.appendChild(n);
  return n;
};

function ringsToPath(rings) {
  return rings.map((f) => {
    let d = "";
    for (let i = 0; i < f.length; i += 2) {
      const [x, y] = project(f[i], f[i + 1]);
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }
    return d + "Z";
  }).join("");
}

// ── 模組狀態（純畫面，不存檔） ──
let root, svg, unitsEl, tipEl, infoEl, gSel, gInst;
let showInst = false; // 軍事設施圖層（預設關閉，避免畫面擁擠）
let view = { ...VIEWS.strait };
let units = [], selectedUnit = null;
let selectedRegion = null;
let regionInfoProvider = null; // (region) => HTML 字串：日後引擎可掛各縣市數值
let onRegionSelect = null;
const pathOf = {}; // region id → <path>
const MINOR = new Set(["CN-HK", "CN-SH", "CN-TJ", "CN-BJ"]); // 面積很小的區域，標籤只在近景顯示

function clampView() {
  view.w = Math.min(MAX_W, Math.max(MIN_W, view.w));
  const h = view.w / ASPECT;
  const lim = (c, half, lo, hi) => (half * 2 >= hi - lo ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, c)));
  view.cx = lim(view.cx, view.w / 2, WORLD.x0, WORLD.x1);
  view.cy = lim(view.cy, h / 2, WORLD.y0, WORLD.y1);
}

/** viewBox 在容器內的實際對應：s = 每個 SVG 單位的螢幕像素，(ox,oy) = 留白偏移 */
function fit() {
  const W = root.clientWidth || 1, H = root.clientHeight || 1, h = view.w / ASPECT;
  const s = Math.min(W / view.w, H / h);
  return { s, ox: (W - view.w * s) / 2, oy: (H - h * s) / 2, h };
}

function applyView() {
  clampView();
  const h = view.w / ASPECT;
  svg.setAttribute("viewBox", `${(view.cx - view.w / 2).toFixed(2)} ${(view.cy - h / 2).toFixed(2)} ${view.w.toFixed(2)} ${h.toFixed(2)}`);
  svg.style.setProperty("--u", (1 / fit().s).toFixed(4)); // 1 螢幕像素 = --u 個 SVG 單位，讓文字大小不隨縮放改變
  const u = 1 / fit().s;
  for (const c of gInst?.children ?? []) c.setAttribute("r", (5.5 * u).toFixed(3));
  svg.classList.remove("z-wide", "z-far", "z-mid", "z-near");
  svg.classList.add(zoomClass(view.w));
  root.classList.toggle("zoomed", Math.abs(view.w - DEFAULT_W) > DEFAULT_W * 0.02); // 偏離預設視野時，觸控單指才改為拖曳平移
  placeUnits();
}

/** 螢幕座標（相對地圖容器的像素）→ SVG 座標 */
function toWorld(px, py) {
  const { s, ox, oy, h } = fit();
  return [view.cx - view.w / 2 + (px - ox) / s, view.cy - h / 2 + (py - oy) / s];
}

function zoomAt(factor, px, py) {
  const r = root.getBoundingClientRect();
  const [wx, wy] = toWorld(px ?? r.width / 2, py ?? r.height / 2);
  const nw = Math.min(MAX_W, Math.max(MIN_W, view.w * factor));
  const k = nw / view.w;
  // 保持游標所指的世界座標不動
  view.cx = wx - (wx - view.cx) * k; view.cy = wy - (wy - view.cy) * k; view.w = nw;
  applyView();
}

function animateTo(target) {
  const from = { ...view }, t0 = performance.now(), D = 320;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / D), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    view = { cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e, w: from.w + (target.w - from.w) * e };
    applyView();
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ── 區域資訊 ──
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const srcLinks = (keys) => (keys?.length
  ? `<p class="small src">資料來源：${[...new Set(keys)].map((k) => FORCE_SOURCES[k] ? `<a href="${FORCE_SOURCES[k].url}" target="_blank" rel="noopener noreferrer">${esc(FORCE_SOURCES[k].title)}</a>` : "").filter(Boolean).join("、")}</p>`
  : `<p class="small src">此區特性主要為一般知識整理，尚未逐條查證。</p>`);

function forceTotalsHtml(country, hasUs) {
  const rows = [];
  const t = FORCE_TOTALS[country];
  const fmt = (n) => n.toLocaleString("zh-Hant");
  if (t) {
    const bits = [];
    if (t.active) bits.push(`現役約 ${fmt(t.active)} 人`);
    if (t.byService) bits.push(`陸 ${fmt(t.byService.army)}／海 ${fmt(t.byService.navy)}／空 ${fmt(t.byService.air)}`);
    if (t.reserve) bits.push(`後備約 ${fmt(t.reserve)}`);
    if (t.navy) bits.push(`海軍${t.navy.shipsAndSubs}，${t.navy.majorSurface}`);
    rows.push(`<p><b>${t.label}</b>：${bits.join("；") || "（無可引用的公開數字）"}</p><p class="small">${t.note}</p>`);
  }
  if (hasUs) {
    const u = FORCE_TOTALS.usa;
    rows.push(`<p><b>${u.label}</b>：${u.inJapan}；${u.okinawaShare}</p><p class="small">${u.note}</p>`);
  }
  return rows.length ? `<details class="fdetails"><summary>國家層級兵力概況（公開資料，非本區統計）</summary>${rows.join("")}</details>` : "";
}

const regionInfoHtml = (r) => {
  const pr = PROFILES[r.id];
  let h = `<strong>${r.name}</strong> <span class="tag">${COUNTRY_NAMES[r.country] ?? r.country}</span> <span class="tag">${r.kind}</span>`;
  if (pr?.lean) h += ` <span class="tag lean">${esc(pr.lean)}</span>`;
  if (pr) {
    h += `<ul class="traits">${pr.traits.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
    h += `<p class="chips">${pr.tags.filter((t) => !t.startsWith("theater_")).slice(0, 10).map((t) => `<span class="chip">${TAG_LABELS[t] ?? t}</span>`).join("")}${pr.tags.filter((t) => t.startsWith("theater_")).map((t) => `<span class="chip">${TAG_LABELS[t]}</span>`).join("")}</p>`;
    const mil = pr.mil;
    if (mil) {
      h += `<p class="mil"><b>軍事存在（概略）</b>：陸 ${MIL_LEVELS[mil.army]}／海 ${MIL_LEVELS[mil.navy]}／空 ${MIL_LEVELS[mil.air]}${mil.us ? `／美軍 ${MIL_LEVELS[mil.us]}` : ""}${mil.note ? `（${esc(mil.note)}）` : ""}</p>`;
    }
    const inst = installationsIn(r.id);
    if (inst.length) {
      h += `<p class="small"><b>主要軍事設施（位置約略至約 10 公里）</b></p><ul class="insts">${inst.map((i) => `<li><span class="idot o-${i.operator}"></span>${esc(i.name)}　<span class="small">${OPERATOR_LABELS[i.operator]}・${BRANCH_LABELS[i.branch]}・${esc(i.kind)}</span></li>`).join("")}</ul>`;
    }
    h += forceTotalsHtml(r.country, !!(mil && mil.us));
    h += srcLinks([...(pr.src ?? []), ...inst.flatMap((i) => i.src ?? [])]);
  }
  h += `<p class="small">區域代碼 ${r.id}</p>` + (regionInfoProvider?.(r) ?? "");
  return h;
};

function showInfo() {
  const r = REGION_BY_ID[selectedRegion];
  infoEl.innerHTML = r ? regionInfoHtml(r) : `<span class="small">點選地圖上的行政區可查看資訊；滑鼠移過可預覽名稱。</span>`;
}

function selectRegion(id) {
  selectedRegion = id;
  pencilPath(gSel, id && pathOf[id] ? pathOf[id].getAttribute("d") : null, id ? id.length * 7 : 3); // 紅鉛筆沿輪廓圈一圈
  showInfo();
  if (id) onRegionSelect?.(REGION_BY_ID[id]);
}

// ── 單位標記（HTML 按鈕疊在 SVG 上，保留 data-act="unit" 事件委派與鍵盤可及性） ──
const lonLatOf = (u) => {
  if (Number.isFinite(u.lon) && Number.isFinite(u.lat)) return [u.lon, u.lat];
  // 舊版存檔的單位只有 x/y 百分比：改用資料檔中同 id 單位的經緯度
  for (const c of Object.values(COUNTRIES)) { const f = c.units.find((v) => v.id === u.id); if (f) return [f.lon, f.lat]; }
  return null;
};

function placeUnits() {
  if (!unitsEl) return;
  const { s, ox, oy, h } = fit(), x0 = view.cx - view.w / 2, y0 = view.cy - h / 2;
  const W = root.clientWidth || 1, H = root.clientHeight || 1;
  const placed = []; // 已放置標籤的螢幕矩形，用來錯開重疊的標籤
  for (const b of unitsEl.children) {
    const ll = b._ll; if (!ll) continue;
    const [x, y] = project(ll[0], ll[1]);
    const sx = ox + (x - x0) * s, sy = oy + (y - y0) * s;
    const out = sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20;
    b.style.display = out ? "none" : "";
    b.style.left = sx.toFixed(1) + "px"; b.style.top = sy.toFixed(1) + "px";
    if (out) continue;
    const lw = (b._lw = b.querySelector('.lbl').offsetWidth + 12); // 標籤寬度（像素）
    let dy = 0;
    const hit = (d) => placed.some((p) => sx + 10 < p.x + p.w && sx + 10 + lw > p.x && sy + d - 9 < p.y + 18 && sy + d + 9 > p.y);
    for (const d of [0, 18, -18, 36, -36, 54, -54]) { dy = d; if (!hit(d)) break; }
    placed.push({ x: sx + 10, y: sy + dy - 9, w: lw });
    b.style.setProperty("--ly", dy + "px");
    b.classList.toggle("dodged", dy !== 0);
  }
}

/** 由 render.js 每次重畫時呼叫：畫出目前玩家國家的單位 */
export function updateUnits(list, selectedId) {
  units = list; selectedUnit = selectedId;
  if (!unitsEl) return;
  unitsEl.replaceChildren(...units.map((u) => {
    const b = document.createElement("button");
    b.className = "unit" + (selectedUnit === u.id ? " selected" : "");
    b.dataset.act = "unit"; b.dataset.id = u.id;
    b.title = `${u.name}（${u.type}）`;
    b.setAttribute("aria-label", `${u.name}，${u.type}`);
    b._ll = lonLatOf(u);
    b.innerHTML = `<span class="dot"><i></i></span><span class="lbl">${u.type}</span>`; // 兵棋符號框：方框＋兵種標示
    b.querySelector(".dot").classList.add("k-" + (u.type === "空軍" ? "air" : u.type === "海軍" ? "sea" : u.type === "陸軍" ? "land" : "other"));
    if (selectedUnit === u.id) b.prepend(pencilRing());
    return b;
  }));
  placeUnits();
}

// ── 建立地圖 ──
function build() {
  svg = el("svg", { class: "mapsvg", role: "img", "aria-label": "東亞戰略態勢圖：台灣、中國沿海、日本與菲律賓北部行政區劃", preserveAspectRatio: "xMidYMid meet" });
  root.prepend(svg);

  // 經緯網
  const grat = el("g", { class: "graticule" }, svg);
  for (let lon = 75; lon <= 145; lon += 5) { const [x] = project(lon, 0); el("line", { x1: x, x2: x, y1: WORLD.y0, y2: WORLD.y1 }, grat); }
  for (let lat = 20; lat <= 50; lat += 5) { const [, y] = project(0, lat); el("line", { x1: WORLD.x0, x2: WORLD.x1, y1: y, y2: y }, grat); }

  // 行政區（REGIONS 已依面積由大到小排序，小區後畫、蓋在大區上，如臺北市在新北市上）
  const gR = el("g", { class: "regions" }, svg);
  for (const r of REGIONS) {
    const p = el("path", { d: ringsToPath(GEOMETRY[r.id]), class: `region c-${r.country}`, "data-region": r.id }, gR);
    pathOf[r.id] = p;
  }
  gSel = el("g", { class: "selection" }, svg);

  // 軍事設施圖層（預設隱藏，由地圖右上「設施」鈕切換）
  gInst = el("g", { class: "installations", visibility: "hidden" }, svg);
  for (const i of INSTALLATIONS) {
    const [x, y] = project(i.lon, i.lat);
    const c = el("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 4, class: `inst o-${i.operator} b-${i.branch}`, "data-inst": i.id, "data-region": i.region }, gInst);
    el("title", {}, c).textContent = `${i.name}（${OPERATOR_LABELS[i.operator]}・${BRANCH_LABELS[i.branch]}）`;
  }

  // 標籤
  const gL = el("g", { class: "labels" }, svg);
  const text = (cls, str, lon, lat, rot) => {
    const [x, y] = project(lon, lat);
    const t = el("text", { class: cls, x: x.toFixed(1), y: y.toFixed(1), "text-anchor": "middle", "dominant-baseline": "middle" }, gL);
    if (rot) t.setAttribute("transform", `rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})`);
    t.textContent = str;
  };
  for (const r of REGIONS) text(`rlabel t-${r.country}${MINOR.has(r.id) ? " minor" : ""}`, r.name.replace(/(特別行政區|壯族自治區)$/, ""), r.center[0], r.center[1]);
  for (const c of COUNTRY_LABELS) text("clabel" + (c.text === "台灣" ? " ctw" : ""), c.text, c.lon, c.lat);
  for (const s of SEA_LABELS) text("slabel" + (s.near ? " keep" : ""), s.text, s.lon, s.lat, s.rot);

  // 控制鈕與提示框
  const tools = document.createElement("div");
  tools.className = "map-tools";
  tools.innerHTML =
    `<button type="button" data-zoom="in" aria-label="放大" title="放大">＋</button><button type="button" data-zoom="out" aria-label="縮小" title="縮小">－</button>` +
    `<button type="button" data-zoom="taiwan" title="聚焦台灣">台灣</button><button type="button" data-zoom="strait" title="台海與周邊（預設視野）">台海</button><button type="button" data-zoom="all" title="顯示全圖">全圖</button><button type="button" data-layer="inst" aria-pressed="false" title="顯示或隱藏主要軍事設施（位置約略）">設施</button>`;
  root.appendChild(tools);
  tipEl = document.createElement("div"); tipEl.className = "map-tip"; tipEl.hidden = true; root.appendChild(tipEl);

  tools.addEventListener("click", (e) => {
    const lay = e.target.closest("[data-layer]");
    if (lay) { showInst = !showInst; gInst.setAttribute("visibility", showInst ? "visible" : "hidden"); lay.setAttribute("aria-pressed", String(showInst)); lay.classList.toggle("on", showInst); return; }
    const z = e.target.closest("[data-zoom]")?.dataset.zoom; if (!z) return;
    if (z === "in") zoomAt(0.6); else if (z === "out") zoomAt(1 / 0.6);
    else animateTo(VIEWS[z]);
  });

  bindPointer();
  new ResizeObserver(() => applyView()).observe(root);
}

// ── 滑鼠／觸控：hover 提示、點選、拖曳平移、雙指縮放、Ctrl＋滾輪縮放 ──
function bindPointer() {
  const pts = new Map(); // pointerId → {x,y}
  let down = null, dragged = false, pinch0 = null;
  const rel = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const regionAt = (e) => e.target.closest?.("[data-region]")?.dataset.region ?? null;

  svg.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { down = { x: e.clientX, y: e.clientY, region: regionAt(e), cx: view.cx, cy: view.cy }; dragged = false; }
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), w: view.w }; dragged = true; tipEl.hidden = true; }
  });

  svg.addEventListener("pointermove", (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch0) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const r = root.getBoundingClientRect();
      zoomAt((pinch0.w * pinch0.d) / d / view.w, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); // 目標寬度 = 起始寬度 × 起始指距 / 目前指距
      return;
    }
    if (down && pts.size === 1) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!dragged && Math.hypot(dx, dy) > 6) { dragged = true; tipEl.hidden = true; try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
      if (dragged && (e.pointerType === "mouse" || root.classList.contains("zoomed"))) {
        const upp = 1 / fit().s;
        view.cx = down.cx - dx * upp; view.cy = down.cy - dy * upp;
        applyView();
      }
      return;
    }
    // hover 提示（僅滑鼠）
    if (e.pointerType === "mouse") {
      const id = regionAt(e), r = REGION_BY_ID[id];
      if (!r) { tipEl.hidden = true; return; }
      const [px, py] = rel(e);
      const inst = INSTALLATIONS.find((i) => i.id === e.target.dataset?.inst);
      tipEl.textContent = inst ? `${inst.name}｜${OPERATOR_LABELS[inst.operator]}・${BRANCH_LABELS[inst.branch]}（位置約略）` : `${r.name}｜${COUNTRY_NAMES[r.country]}`;
      tipEl.hidden = false;
      const w = root.clientWidth;
      tipEl.style.left = Math.min(px + 12, w - tipEl.offsetWidth - 4) + "px";
      tipEl.style.top = Math.max(4, py - 30) + "px";
    }
  });

  const end = (e) => {
    const was = pts.has(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    if (was && down && pts.size === 0) {
      if (!dragged && e.type === "pointerup") selectRegion(down.region === selectedRegion ? null : down.region);
      down = null;
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") tipEl.hidden = true; });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault(); // 滑鼠移到地圖上時，滾輪用來縮放（不捲動頁面）
    const [px, py] = rel(e);
    zoomAt(Math.pow(1.0015, e.deltaY), px, py); // 依滾動量連續縮放，觸控板與滑鼠滾輪手感一致
  }, { passive: false });
}

/** 掛載地圖（可重複呼叫，只會建立一次）。需要 index.html 內的 #map、#units、#regionInfo。 */
export function mountMap() {
  if (root) return;
  root = document.getElementById("map");
  unitsEl = document.getElementById("units");
  infoEl = document.getElementById("regionInfo");
  build();
  showInfo();
  applyView();
}

/** 日後引擎要在區域資訊卡顯示各縣市數值時，註冊 (region) => HTML 字串 */
export function setRegionInfoProvider(fn) { regionInfoProvider = fn; showInfo(); }
export function setRegionSelectHandler(fn) { onRegionSelect = fn; }
export { selectRegion };
