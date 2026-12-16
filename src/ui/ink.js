// 手繪筆觸（Rough.js）：印章框、鉛筆圈選。只負責畫面裝飾，不含遊戲邏輯。
// 固定 seed，讓同一個元素每次重畫的筆跡一樣，不會在每回合抖動。
import rough from "roughjs";

const NS = "http://www.w3.org/2000/svg";
const gen = rough.generator();

const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#c8302b";

/** 把 rough 產生的圖形轉成 <path>，筆畫寬度不隨 SVG 縮放改變 */
function toPaths(drawable, parent, cls) {
  for (const p of gen.toPaths(drawable)) {
    const el = document.createElementNS(NS, "path");
    el.setAttribute("d", p.d);
    el.setAttribute("class", cls);
    el.setAttribute("fill", "none");
    el.setAttribute("vector-effect", "non-scaling-stroke");
    parent.appendChild(el);
  }
}

/** 在元素外面蓋一個手繪框（印章、圈選日期）。重複呼叫會覆蓋舊的框。 */
export function stampBox(host, { seed = 7, color = "--red", pad = 5, double = true } = {}) {
  if (!host) return;
  host.querySelector(":scope > svg.inkbox")?.remove();
  const w = host.offsetWidth, h = host.offsetHeight;
  if (!w || !h) return;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "inkbox");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", w + pad * 2);
  svg.setAttribute("height", h + pad * 2);
  svg.style.cssText = `position:absolute;left:${-pad}px;top:${-pad}px;pointer-events:none;overflow:visible;color:var(${color})`;
  toPaths(gen.rectangle(pad - 2, pad - 2, w + 4, h + 4, { seed, roughness: 1.4, bowing: 1.2, stroke: "currentColor", strokeWidth: 2, disableMultiStroke: !double }), svg, "inkline");
  host.appendChild(svg);
}

/** 地圖上的鉛筆圈選：沿區域輪廓描一圈紅筆。d 是 SVG path 字串，畫進 group。 */
export function pencilPath(group, d, seed = 3) {
  group.replaceChildren();
  if (!d) return;
  toPaths(gen.path(d, { seed, roughness: 0.9, bowing: 0.6, stroke: ink("--red"), strokeWidth: 2.4, preserveVertices: true }), group, "pencil");
}

/** 單位被選取時，在標記外面畫一個手繪橢圓 */
export function pencilRing(w = 46, h = 34, seed = 11) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "ring");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", w + 8);
  svg.setAttribute("height", h + 8);
  svg.setAttribute("viewBox", `0 0 ${w + 8} ${h + 8}`);
  toPaths(gen.ellipse((w + 8) / 2, (h + 8) / 2, w, h, { seed, roughness: 1.6, stroke: "currentColor", strokeWidth: 2 }), svg, "inkline");
  return svg;
}
