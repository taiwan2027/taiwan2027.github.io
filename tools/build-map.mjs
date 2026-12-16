// 把 Natural Earth 10m admin-1 shapefile 轉成遊戲用的精簡地圖資料。
// 用法：node tools/build-map.mjs <解壓後的 natural-earth 資料夾> <輸出資料夾 src/data/map> <解壓後的內政部縣市界資料夾>
// 台灣 22 縣市全部取自內政部國土測繪中心「直轄市、縣(市)界線(TWD97經緯度)」（政府資料開放授權條款－第1版）；
// 其餘（中國、日本、菲律賓）取自 Natural Earth。
// 輸出：regions.js（區域中繼資料，引擎可直接引用）、geometry.js（經緯度輪廓）。
import { writeFileSync } from "node:fs";
import { readDbf, readShp } from "./shapefile.mjs";

const [, , rawDir, outDir, moiDir] = process.argv;
if (!rawDir || !outDir || !moiDir) throw new Error("用法：node build-map.mjs <neDir> <outDir> <moiDir>");

// ── 地圖範圍（經度 W–E、緯度 S–N） ──
const WIN = { w: 72.5, s: 15.5, e: 146.5, n: 54.0 };
const MARGIN = 0.6;

// ── 繁體中文（台灣用語）區名 ──
const TW = { // ISO → [名稱, 類型]
  "TW-TPE": ["臺北市", "直轄市"], "TW-TPQ": ["新北市", "直轄市"], "TW-TAO": ["桃園市", "直轄市"], "TW-TXG": ["臺中市", "直轄市"],
  "TW-TNN": ["臺南市", "直轄市"], "TW-KHH": ["高雄市", "直轄市"], "TW-KEE": ["基隆市", "市"], "TW-HSZ": ["新竹市", "市"],
  "TW-CYI": ["嘉義市", "市"], "TW-HSQ": ["新竹縣", "縣"], "TW-MIA": ["苗栗縣", "縣"], "TW-CHA": ["彰化縣", "縣"],
  "TW-NAN": ["南投縣", "縣"], "TW-YUN": ["雲林縣", "縣"], "TW-CYQ": ["嘉義縣", "縣"], "TW-PIF": ["屏東縣", "縣"],
  "TW-ILA": ["宜蘭縣", "縣"], "TW-HUA": ["花蓮縣", "縣"], "TW-TTT": ["臺東縣", "縣"], "TW-PEN": ["澎湖縣", "縣"],
  "TW-KIN": ["金門縣", "縣"], "TW-LIE": ["連江縣", "縣"],
};
const PH = { // 菲律賓北部（呂宋北部）：[ISO, 英文名] → 臺灣常用譯名
  "PH-BTN": "巴丹群島省", "PH-CAG": "卡加延省", "PH-ISA": "伊莎貝拉省", "PH-APA": "阿帕堯省", "PH-KAL": "卡林加省",
  "PH-ABR": "阿布拉省", "PH-ILN": "北伊羅戈省", "PH-ILS": "南伊羅戈省", "PH-MOU": "高山省", "PH-IFU": "伊富高省",
  "PH-QUI": "季里諾省", "PH-NUV": "新比斯開省", "PH-LUN": "拉烏尼翁省", "PH-BEN": "本格特省", "PH-PAN": "邦阿西楠省",
  "PH-AUR": "奧羅拉省", "PH-NUE": "新怡詩夏省",
};
const KIND = { Province: "省", "Autonomous Region": "自治區", Municipality: "直轄市", Prefecture: "縣", "Urban Prefecture": "府", Metropolis: "都", Circuit: "道" };
const COUNTRY = { TW: "taiwan", CN: "china", JP: "japan", PH: "philippines" };
// 太小的城市飛地（NE 以獨立面呈現）不單獨成區，由上級行政區覆蓋
const SKIP_NAMES = new Set(["Santiago", "Baguio", "Dagupan", "Angeles", "Olongapo"]);

const rows = readDbf(rawDir + "/ne_10m_admin_1_states_provinces.dbf");
const shapes = readShp(rawDir + "/ne_10m_admin_1_states_provinces.shp");

// ── 幾何工具 ──
const area = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % n]; a += x1 * y2 - x2 * y1; } return a / 2; };
const bbox = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);

function clip(ring, box) { // Sutherland–Hodgman
  const edges = [
    [(p) => p[0] >= box.w, (a, b) => { const t = (box.w - a[0]) / (b[0] - a[0]); return [box.w, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[0] <= box.e, (a, b) => { const t = (box.e - a[0]) / (b[0] - a[0]); return [box.e, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[1] >= box.s, (a, b) => { const t = (box.s - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), box.s]; }],
    [(p) => p[1] <= box.n, (a, b) => { const t = (box.n - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), box.n]; }],
  ];
  let out = ring.slice(0, -1);
  for (const [inside, cross] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i];
      if (inside(b)) { if (!inside(a)) out.push(cross(a, b)); out.push(b); }
      else if (inside(a)) out.push(cross(a, b));
    }
    if (!out.length) return [];
  }
  return out;
}

function dp(pts, tol) { // Douglas–Peucker（開放折線）
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let md = 0, mi = -1;
    const [x1, y1] = pts[s], [x2, y2] = pts[e], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const [x, y] = pts[i];
      let d;
      if (L === 0) d = Math.hypot(x - x1, y - y1);
      else { const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)); d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)); }
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyRing(ring, tol) {
  const pts = ring.slice(0, -1);
  if (pts.length < 8) return pts;
  // 以離起點最遠的點切成兩段，避免閉合環退化
  let fi = 0, fd = -1; pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } });
  const a = dp(pts.slice(0, fi + 1), tol), b = dp([...pts.slice(fi), pts[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// ── 選取要納入的記錄 ──
const sel = [];
rows.forEach((r, i) => {
  const adm = r.adm0_a3;
  if (!["CHN", "JPN", "PHL", "HKG"].includes(adm)) return; // 台灣改由內政部資料提供
  if (SKIP_NAMES.has(r.name) && adm === "PHL") return;
  const rings = shapes[i].filter((g) => area(g) < 0); // 只留外環（順時針）；內環（飛地）捨棄，由繪製順序讓小區蓋在大區上
  const b = rings.length ? rings.map(bbox).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])]) : null;
  if (!b || b[2] < WIN.w || b[0] > WIN.e || b[3] < WIN.s || b[1] > WIN.n) return;
  sel.push({ i, r, rings });
});

const regions = new Map(); // id → { meta, rings }
function add(id, meta, rings) {
  if (!regions.has(id)) regions.set(id, { meta: { id, ...meta }, rings: [] });
  regions.get(id).rings.push(...rings);
}
for (const { r, rings } of sel) {
  const iso = r.iso_3166_2;
  if (r.adm0_a3 === "HKG") add("CN-HK", { name: "香港特別行政區", nameEn: "Hong Kong", country: "china", kind: "特別行政區" }, rings);
  else if (r.adm0_a3 === "MAC") add("CN-MO", { name: "澳門特別行政區", nameEn: "Macau", country: "china", kind: "特別行政區" }, rings);
  else if (r.adm0_a3 === "PHL") {
    const n = PH[iso]; if (!n) continue;
    add(iso, { name: n, nameEn: r.name, country: "philippines", kind: "省" }, rings);
  } else if (r.adm0_a3 === "JPN") {
    add(iso, { name: iso === "JP-13" ? "東京都" : r.name_zht, nameEn: r.name, country: "japan", kind: KIND[r.type_en] || "縣" }, rings);
  } else {
    add(iso, { name: r.name_zht, nameEn: r.name, country: "china", kind: KIND[r.type_en] || "省" }, rings);
  }
}

// ── 內政部縣市界：台灣 22 縣市 ──
{
  const base = moiDir + "/COUNTY_MOI_1140318";
  const mrows = readDbf(base + ".dbf"), mshp = readShp(base + ".shp");
  const isoByName = Object.fromEntries(Object.entries(TW).map(([iso, [n]]) => [n, iso]));
  mrows.forEach((m, i) => {
    const iso = isoByName[m.COUNTYNAME];
    if (!iso) { console.warn("未對應的內政部記錄", m.COUNTYNAME); return; }
    add(iso, { name: TW[iso][0], nameEn: m.COUNTYENG, country: "taiwan", kind: TW[iso][1] }, mshp[i].filter((g) => area(g) < 0));
  });
}

// ── 裁切＋簡化＋量化 ──
const box = { w: WIN.w - MARGIN, e: WIN.e + MARGIN, s: WIN.s - MARGIN, n: WIN.n + MARGIN };
const geometry = {}, metas = [];
let pts = 0;
for (const [id, { meta, rings }] of regions) {
  const fine = meta.country === "taiwan" || meta.country === "japan";
  const tw = meta.country === "taiwan";
  const tol = id === "TW-LIE" ? 0.0003 : tw ? 0.0015 : fine ? 0.0015 : 0.012, minArea = id === "TW-LIE" ? 0.00002 : tw ? 0.00003 : fine ? 0.00012 : 0.002;
  const prec = fine ? 3 : 2;
  const out = [];
  for (const g of rings) {
    let c = clip(g, box);
    if (c.length < 3) continue;
    if (Math.abs(area(c)) < minArea) continue;
    c = simplifyRing([...c, c[0]], tol);
    if (c.length < 3) continue;
    const q = c.map(([x, y]) => [+x.toFixed(prec), +y.toFixed(prec)]);
    out.push(q.flat());
    pts += q.length;
  }
  if (!out.length) { console.warn("無輪廓，略過", id); continue; }
  geometry[id] = out;
  // 標籤錨點：最大外環的 bbox 中心（避開被裁切的區域）
  const big = rings.filter((g) => { const b = bbox(g); return b[2] > WIN.w && b[0] < WIN.e && b[3] > WIN.s && b[1] < WIN.n; }).sort((a, b) => -Math.abs(area(a)) + Math.abs(area(b)))[0];
  const bb = bbox(big), cb = [Math.max(bb[0], WIN.w), Math.max(bb[1], WIN.s), Math.min(bb[2], WIN.e), Math.min(bb[3], WIN.n)];
  metas.push({ ...meta, center: [+((cb[0] + cb[2]) / 2).toFixed(2), +((cb[1] + cb[3]) / 2).toFixed(2)] });
}

// 繪製順序：面積大的先畫、小的後畫（小區蓋在大區上，如臺北市在新北市上）
const polyArea = (id) => geometry[id].reduce((s, f) => { const r = []; for (let i = 0; i < f.length; i += 2) r.push([f[i], f[i + 1]]); return s + Math.abs(area(r)); }, 0);
metas.sort((a, b) => polyArea(b.id) - polyArea(a.id));

const stamp = "// 由 tools/build-map.mjs 轉出，請勿手改；要改請改腳本後重跑。\n// 資料來源：台灣 22 縣市—內政部國土測繪中心「直轄市、縣(市)界線(TWD97經緯度)」（政府資料開放授權條款－第1版）；中國、日本、菲律賓—Natural Earth 10m admin-1（公有領域）。\n";
writeFileSync(outDir + "/geometry.js", stamp + "// 每區：外環陣列，環為 [lon,lat,lon,lat,...] 扁平座標（WGS84 度）。內環（飛地）已省略，繪製順序由 regions.js 決定。\nexport const GEOMETRY = " + JSON.stringify(geometry) + ";\n");
const regionsJs = `${stamp}export const MAP_BOUNDS = ${JSON.stringify(WIN)};\n\nexport const REGIONS = ${JSON.stringify(metas, null, 0).replace(/\},\{/g, "},\n{")};\n`;
writeFileSync(outDir + "/regions.js", regionsJs);
console.log("區域數", metas.length, "總頂點", pts);
const byC = {}; metas.forEach((m) => (byC[m.country] = (byC[m.country] || 0) + 1)); console.log(byC);
console.log(metas.filter((m) => m.country === "taiwan").map((m) => m.id + m.name).join(" "));
