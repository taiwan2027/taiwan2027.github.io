// 介面文字掃描：在假的 DOM 上把每個分頁、政治子頁都畫一遍（含封鎖與武裝衝突），不能出現 undefined、NaN 或空值字樣。
import test from "node:test";
import assert from "node:assert/strict";

// 最小假 DOM：任何元素都吸收屬性設定，記下寫進去的 innerHTML／textContent。
const written = [];
function el() {
  const store = { style: new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}) }), dataset: {}, hidden: false, value: "", children: [] };
  const fn = () => el();
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "innerHTML" || k === "textContent" || k === "outerHTML") return "";
      if (k === "querySelectorAll" || k === "getElementsByTagName") return () => [];
      if (k === "classList") return { add() {}, remove() {}, toggle() {}, contains: () => false };
      if (k === "getBoundingClientRect") return () => ({ width: 800, height: 600, left: 0, top: 0 });
      if (k === "closest" || k === "getAttribute") return () => null;
      if (k === Symbol.toPrimitive) return () => "";
      if (["parentElement", "firstChild", "lastChild", "nextSibling", "ownerSVGElement"].includes(k)) return el();
      if (["clientWidth", "clientHeight", "offsetWidth", "offsetHeight", "scrollTop", "length"].includes(k)) return 0;
      if (k === "insertAdjacentHTML") return (_, v) => written.push(String(v));
      return fn;
    },
    set(t, k, v) { if (k === "innerHTML" || k === "textContent") written.push(String(v)); else t[k] = v; return true; },
  });
}
globalThis.document = { getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), createElementNS: () => el(), body: el(), addEventListener() {} };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.window = { addEventListener() {}, innerWidth: 1200, matchMedia: () => ({ matches: false, addEventListener() {} }) };

const BAD = /undefined|NaN|\bnull\b|\[object Object\]/;

test("每個分頁與政治子頁的文字都沒有 undefined／NaN／null（平時、封鎖、武裝衝突、台灣與中國）", async () => {
  const { render } = await import("../src/ui/render.js");
  const { createGame, endTurn, getPendingEvent, resolveEvent } = await import("../src/engine/index.js");
  const { startWar, wartimeTick } = await import("../src/engine/wartime.js");
  const { UI_TABS, POLITICS_PAGES } = await import("../src/data/ui-groups.js");
  const play = (S, n) => { for (let i = 0; i < n && !S.gameOver; i++) { let k = 0; while (getPendingEvent(S) && k++ < 10) resolveEvent(S, 0); endTurn(S); } let k = 0; while (getPendingEvent(S) && k++ < 10) resolveEvent(S, 0); };
  let panels = 0;
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ seed: 77, player });
    const scenes = [() => play(S, 3), () => { S.tension = 90; S.phase = "blockade"; S.phaseSince = S.turn; S.wartime = null; wartimeTick(S); S.turn++; wartimeTick(S); }, () => { S.tension = 99; S.phase = "crisis"; startWar(S, "escalation"); wartimeTick(S); S.turn++; wartimeTick(S); }];
    for (const scene of scenes) {
      scene();
      for (const [tab] of UI_TABS) for (const [page] of tab === "politics" ? POLITICS_PAGES : [[null]]) {
        written.length = 0;
        render(S, { tab, civic: { section: page ?? "policy" }, selectedUnit: null, open: {} });
        if (tab === "military" && S.wartime && ["blockade", "war"].includes(S.phase) && written.some((t) => t.includes("戰況面板") && t.includes("勝負、停火與調停條件") && t.includes("戰時指揮"))) panels++;
        const bad = written.filter((t) => BAD.test(t.replace(/data-[\w-]+="[^"]*"/g, "")));
        assert.deepEqual(bad.map((t) => t.match(/.{0,60}(undefined|NaN|\bnull\b|\[object Object\]).{0,30}/s)?.[0]), [], `${player} ${S.phase} ${tab}/${page}`);
      }
    }
  }
  assert.ok(panels >= 2, `戰況面板出現 ${panels} 次`);
});

test("總覽頁有「那一頭」：兩種開局第一季就看得到，回應上一季的那一句會註明是哪一件事", async () => {
  const { render } = await import("../src/ui/render.js");
  const { createGame } = await import("../src/engine/index.js");
  const { serialView } = await import("../src/engine/serial.js");
  const { EVENT_MAP } = await import("../src/engine/events.js");
  for (const [player, by] of [["taiwan", "sv_m1_04"], ["china", "cx_open"]]) {
    const S = createGame({ seed: 5, player });
    S.serial.now[0].by = by;
    written.length = 0;
    render(S, { tab: "overview", civic: { section: "policy" }, selectedUnit: null, open: {} });
    const box = written.find((t) => t.includes("那一頭"));
    assert.ok(box && serialView(S).every((v) => box.includes(v.at) && box.includes(v.text)), player);
    assert.ok(box.includes(`上一季的〈${EVENT_MAP[by].title}〉`), player);
  }
});
