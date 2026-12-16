// 檢查每個事件選項都有至少 2 項可見影響（effects 中非 0 的鍵）。
// node tools/check-effects.mjs        → 列出不合格的選項，有則退出碼 1
// node tools/check-effects.mjs --json → 以 JSON 輸出不合格清單（給補數值用）
import { EVENTS } from "../src/data/events/index.js";

export const MIN_EFFECTS = 2;
export const visibleCount = (fx = {}) => Object.values(fx).filter((d) => d !== 0).length;

export function weakChoices(events = EVENTS) {
  const out = [];
  for (const e of events) e.choices.forEach((c, i) => {
    if (visibleCount(c.effects) < MIN_EFFECTS) out.push({ event: e.id, title: e.title, text: e.text, choice: i, label: c.label, effects: c.effects ?? {} });
  });
  return out;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("check-effects.mjs")) {
  const w = weakChoices();
  if (process.argv.includes("--json")) console.log(JSON.stringify(w, null, 1));
  else { for (const x of w) console.log(`${x.event}#${x.choice} ${x.label} ${JSON.stringify(x.effects)}`); console.log(`不合格 ${w.length} 個`); }
  process.exit(w.length ? 1 : 0);
}
