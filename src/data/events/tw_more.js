// 台灣開局的文字層：同一件事第二次、第三次來怎麼寫，圍海或打仗的時候怎麼寫，每個選擇當下發生什麼。
// 只換文字，不動效果、條件和出現機會；中國開局看不到這一份（那邊有自己的 cn_view*.js）。
// 欄位：
//   text 第一次的內文；again 第二次起依序換；hot 圍海或打仗時的內文（可以是一串，依次數輪流）；war／block 只用在打仗／圍海
//   v [[條件, 內文]…] 條件成立時優先（寫到 phase 的最先，其次是 war／block／hot，再來才是其他條件）；keep 保留原事件的 textVariants；open 換掉因果鏈的開場（空字串＝不要開場）
//   c 每個選項 [第一次, 第二次…]（null＝沿用原句）；h 每個選項在圍海或打仗時的結果（可以是一串）；cv { 選項序號: [[條件, 結果, 日後那一句]…] }（結果和日後都可以是一串，依次數輪流）
//   lt 每個選項第二次起，日後翻回來的那一句；l 每個選項的標籤（null＝沿用）；lv { 選項序號: [[條件, 標籤]…] } 標籤依處境換；title 換標題；max 同一局最多演幾次（隨機抽到的事件）
// TW_ADD 是後來補的第四次、第五次…寫法，接在同一件事的 again、c、v 後面；TW_ECHO 是補的「日後那一句」，接在 lt 後面。
// TW_AFTER：最大的那幾個決定（宣布獨立、先開打）做完以後的說法（tw_more_after.js）。
// TW_FRESH：這件事演過了、這一項才第一次選的時候，結果怎麼寫（見 tw_more_fresh.js）。
import { TW_OPP } from "./tw_more_opp.js";
import { TW_MAIN } from "./tw_more_main.js";
import { TW_GOV } from "./tw_more_gov.js";
import { TW_REST } from "./tw_more_rest.js";
import { TW_WIN } from "./tw_more_win.js";
import { TW_LAST } from "./tw_more_last.js";
import { TW_ADD } from "./tw_more_add.js";
import { TW_ECHO } from "./tw_more_echo.js";
import { SAME, TW_FRESH } from "./tw_more_fresh.js";
import { TW_AFTER } from "./tw_more_after.js";

/** 最大的那幾個決定做完以後的說法，接在原本的條件寫法前面。 */
const after = (m = {}, a) => ({ ...m, v: [...a.v, ...(m.v ?? [])], ...((m.cv || a.cv) && { cv: Object.fromEntries([...new Set([...Object.keys(m.cv ?? {}), ...Object.keys(a.cv ?? {})])].map((i) => [i, [...(a.cv?.[i] ?? []), ...(m.cv?.[i] ?? [])]])) }) });
export const TW_MORE = { ...TW_OPP, ...TW_MAIN, ...TW_GOV, ...TW_REST, ...TW_WIN, ...TW_LAST };
for (const [id, a] of Object.entries(TW_AFTER)) TW_MORE[id] = after(TW_MORE[id], a);
export { TW_ADD, TW_ECHO, TW_FRESH, SAME };
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const conds = (c) => (Array.isArray(c) ? c : [c]);

/** 把後來補的寫法接上去：第一次的寫法不動。 */
function joined(e, m = {}, a) {
  if (!a) return m;
  return {
    ...m, v: [...(a.v ?? []), ...(m.v ?? [])], again: [...(m.again ?? e.again ?? []), ...(a.again ?? [])],
    c: e.choices.map((c, i) => { const [first, ...more] = list(m.c?.[i]), [, ...plus] = list(a.c?.[i]); return [first ?? null, ...(more.length ? more : c.outs ?? []), ...plus]; }),
  };
}
function layered(e, m, echo = {}, fresh = {}) {
  const top = (cond, text) => ({ if: conds(cond), text, top: true }), hot = (c) => conds(c).some((x) => "phase" in x), v = (m.v ?? []);
  const tops = [...v.filter(([c]) => hot(c)).map(([c, t]) => top(c, t)), ...(m.war ? [top({ phase: ["war"] }, m.war)] : []), ...(m.block ? [top({ phase: ["blockade"] }, m.block)] : []), ...(m.hot ? [top({ phase: ["blockade", "war"] }, m.hot)] : []), ...v.filter(([c]) => !hot(c)).map(([c, t]) => top(c, t))];
  const variants = [...tops, ...(m.text && !m.keep ? [] : e.textVariants ?? [])], again = m.again ?? e.again;
  return {
    ...e, layer: true, title: m.title ?? e.title, text: m.text ?? e.text, textVariants: variants.length ? variants : undefined, again: again?.length ? again : undefined, ...(m.open != null && { chainOpen: m.open }), ...(m.max && { max: m.max }),
    choices: e.choices.map((c, i) => {
      const [first, ...more] = list(m.c?.[i]);
      return { ...c, label: m.l?.[i] ?? c.label, out: first ?? c.out, outs: more.length ? more : c.outs, ...(fresh[i] && { fresh: fresh[i] }), ...(m.h?.[i] && { hot: m.h[i] }), ...((m.lt?.[i] || echo[i]) && { lts: [...(m.lt?.[i] ?? []), ...(echo[i] ?? [])] }), ...(m.cv?.[i] && { cases: [...(c.cases ?? []), ...m.cv[i].map(([cond, out, echo]) => ({ if: conds(cond), out, ...(echo && { echo }) }))] }), ...(m.lv?.[i] && { labels: m.lv[i].map(([cond, label]) => ({ if: conds(cond), label })) }) };
    }),
  };
}
const cache = new WeakMap(); // 以物件為鍵：情報摘要會傳進只有標題的同名事件
/** 台灣玩家看到的版本。 */
export function twEvent(ev) {
  if (!ev || ev.layer || !ev.choices || !(TW_MORE[ev.id] || TW_ADD[ev.id] || TW_ECHO[ev.id])) return ev;
  if (!cache.has(ev)) cache.set(ev, layered(ev, joined(ev, TW_MORE[ev.id], TW_ADD[ev.id]), TW_ECHO[ev.id], TW_FRESH[ev.id]));
  return cache.get(ev);
}
