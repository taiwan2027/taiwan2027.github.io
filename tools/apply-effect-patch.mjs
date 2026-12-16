// 套用 tools/effect_patch.json（替影響不足的事件選項補上數值）。
// node tools/apply-effect-patch.mjs --check  只檢查補丁格式與涵蓋範圍
// node tools/apply-effect-patch.mjs          檢查通過後寫回 src/data/events/*.json
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { STAT_LABELS } from "../src/data/labels.js";
import { OPINION_KEYS } from "../src/data/politics.js";
import { weakChoices, visibleCount } from "./check-effects.mjs";

const DIR = new URL("../src/data/events/", import.meta.url);
const COUNTRIES = ["taiwan", "china", "usa", "japan"];
const validKey = (k) => k in STAT_LABELS || (k.startsWith("relations.") && COUNTRIES.includes(k.slice(10))) || (k.startsWith("opinion.") && OPINION_KEYS.includes(k.slice(8)));

const patch = JSON.parse(readFileSync(new URL("effect_patch.json", import.meta.url), "utf8"));
const errors = [];
const weak = weakChoices();
const key = (e, c) => `${e}#${c}`;
const byKey = new Map(patch.map((p) => [key(p.event, p.choice), p]));
for (const w of weak) {
  const p = byKey.get(key(w.event, w.choice));
  if (!p) { errors.push(`缺少 ${key(w.event, w.choice)}`); continue; }
  // 與既有鍵重複的補丁項目直接略過（不覆寫原設計）
  const add = Object.fromEntries(Object.entries(p.add ?? {}).filter(([k]) => !(k in w.effects)));
  p.add = add;
  for (const [k, d] of Object.entries(add)) {
    if (!validKey(k)) errors.push(`${key(w.event, w.choice)} 不合法的鍵 ${k}`);
    if (!Number.isInteger(d) || d === 0 || Math.abs(d) > 5) errors.push(`${key(w.event, w.choice)} ${k} 必須是 −5…5 的非 0 整數`);
  }
  const merged = { ...w.effects, ...add };
  if (visibleCount(merged) < 2) errors.push(`${key(w.event, w.choice)} 補上後仍少於 2 項影響`);
  if (!Object.entries(merged).some(([k, d]) => (k === "tension" ? d > 0 : d < 0))) errors.push(`${key(w.event, w.choice)} 沒有任何代價（需至少一項負值或緊張度上升）`);
}
for (const p of patch) if (!weak.some((w) => key(w.event, w.choice) === key(p.event, p.choice))) errors.push(`多餘的補丁 ${key(p.event, p.choice)}`);
if (errors.length) { console.log(errors.slice(0, 30).join("\n")); console.log(`錯誤 ${errors.length} 個`); process.exit(1); }
if (process.argv.includes("--check")) { console.log(`補丁 OK（${patch.length} 個選項）`); process.exit(0); }

for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const url = new URL(f, DIR), raw = readFileSync(url, "utf8"), events = JSON.parse(raw);
  let changed = false;
  for (const e of events) e.choices.forEach((c, i) => {
    const p = byKey.get(key(e.id, i));
    if (p) { c.effects = { ...(c.effects ?? {}), ...p.add }; changed = true; }
  });
  if (changed) writeFileSync(url, JSON.stringify(events, null, 2) + "\n");
}
console.log(`已套用 ${patch.length} 個補丁`);
