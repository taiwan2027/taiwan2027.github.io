// 按鈕行為：墨暈、核定印、長按確認、分頁籤的紅線。只管畫面，遊戲狀態由呼叫端處理；樣式在 style.css「按鈕」一節。

const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
const svg = (cls, d) => `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const TICK = svg("tick", "M4 13l5 5L20 6"), SPIN = svg("spin", "M12 3a9 9 0 1 0 9 9"), CHECK = svg("", "M3 12l7 8L23 1");

/** 按下的位置暈開一圈墨。 */
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest?.("button:not(.startcard,.unit,.hold,.map-tools button,.tabs button)");
  if (!b || b.disabled || calm()) return;
  const r = b.getBoundingClientRect(), i = document.createElement("span");
  i.className = "ink"; i.style.left = `${e.clientX - r.left}px`; i.style.top = `${e.clientY - r.top}px`;
  b.append(i); setTimeout(() => i.remove(), 650);
});

/** 事件選項：打勾、蓋「核定」，0.7 秒後才呼叫 done；這段時間再點一次立即前進。連點只算一次。 */
export function stampChoice(box, b, done) {
  if (box.classList.contains("set") || b.classList.contains("on") || !b.isConnected) return;
  box.classList.add("set"); b.classList.add("on");
  for (const x of box.querySelectorAll(".choice")) if (x !== b) x.disabled = true;
  const modal = box.closest(".modal");
  const go = () => { clearTimeout(t); modal.removeEventListener("click", go); box.classList.remove("set"); done(); };
  const t = setTimeout(go, calm() ? 0 : 700);
  setTimeout(() => { if (box.classList.contains("set") && b.isConnected) modal.addEventListener("click", go); });
}

/** 長按一秒才算數。鍵盤按住空白鍵或 Enter 一樣；報讀軟體只送出「點一下」，改成點兩次。 */
export function hold(b, done, ms = 1000) {
  const label = b.textContent;
  let t = 0, raf = 0, on = false, asked = false;
  const fire = () => { on = false; b.classList.remove("down"); b.classList.add("fired"); done(); };
  const step = (n) => { if (!on) return; const p = Math.min(1, Math.max(0, n - t) / ms); b.style.setProperty("--p", p); b.classList.toggle("hot", p > .5); if (p >= 1) fire(); else raf = requestAnimationFrame(step); };
  const go = () => { if (on || b.classList.contains("fired")) return; on = true; t = performance.now(); b.classList.remove("back"); b.classList.add("down"); raf = requestAnimationFrame(step); };
  const stop = () => { if (!on) return; on = false; cancelAnimationFrame(raf); b.classList.remove("down", "hot"); b.classList.add("back"); b.style.setProperty("--p", 0); };
  b.classList.add("hold");
  b.addEventListener("pointerdown", (e) => { if (e.button === 0) { b.setPointerCapture(e.pointerId); go(); } });
  for (const x of ["pointerup", "pointercancel", "blur"]) b.addEventListener(x, stop);
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  const key = (e) => e.key === " " || e.key === "Enter";
  b.addEventListener("keydown", (e) => { if (key(e)) { e.preventDefault(); if (!e.repeat) go(); } });
  b.addEventListener("keyup", (e) => { if (key(e)) { e.preventDefault(); stop(); } });
  b.addEventListener("click", (e) => { if (e.detail || b.classList.contains("fired")) return; if (asked) return fire(); asked = true; b.textContent = `${label}：再按一次確認`; });
}

/** 分頁籤：紅線從上次的位置滑到目前這一個。重畫後呼叫。 */
const last = {};
export function slideTabs(el) {
  const s = el?.querySelector("[aria-selected=true]");
  if (!s) return;
  let m = el.querySelector(":scope > i");
  const put = ([x, w]) => { m.style.width = `${w}px`; m.style.transform = `translateX(${x}px)`; }, to = [s.offsetLeft, s.offsetWidth], key = el.dataset.tabs;
  if (!m) { m = document.createElement("i"); m.setAttribute("aria-hidden", "true"); el.append(m); m.style.transition = "none"; put(last[key] ?? to); m.offsetWidth; m.style.transition = ""; }
  put(last[key] = to);
}
const slideAll = () => document.querySelectorAll(".tabs").forEach(slideTabs);
globalThis.addEventListener?.("resize", slideAll);
document.fonts?.ready.then(slideAll);
document.addEventListener("keydown", (e) => { // 左右鍵換分頁
  const b = e.target.closest?.(".tabs button"), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!b || !d) return;
  const el = b.parentElement, key = el.dataset.tabs, a = [...el.querySelectorAll("button")], n = (a.indexOf(b) + d + a.length) % a.length;
  e.preventDefault(); a[n].click();
  document.querySelector(`.tabs[data-tabs="${key}"]`)?.querySelectorAll("button")[n]?.focus();
});
