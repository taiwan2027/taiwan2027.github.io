// 遊戲不寫出真實民調機構的名稱（畫面、註解、檔名都不寫）。出處只記在本機的 docs/REALITY.md。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// 名稱拆開寫，這個檔案自己才不會命中；「憲政大事」不算。
const BAD = new RegExp(["(?<!憲)政" + "大", "政治" + "大學", "選舉研究" + "中心", "選研" + "中心", "nc" + "cu"].join("|"), "gi");
const SEED = `country(S).polls.rng ?? 1), "nc${"cu"}")`; // 亂數標籤（src/engine/yearlyPoll.js）：不會顯示，改掉會改變同種子的結果
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

test("打包進遊戲的檔案、測試與工具都沒有真實民調機構名稱（亂數標籤除外）", () => {
  const files = ["src", "tests", "tools"].flatMap((d) => walk(join(root, d))).concat(join(root, "index.html")), bad = [];
  assert.ok(files.length > 50);
  for (const p of files) {
    const rel = relative(root, p).replaceAll("\\", "/"); let text = readFileSync(p, "utf8");
    if (rel === "src/engine/yearlyPoll.js") text = text.replaceAll(SEED, "");
    const hit = (rel + "\n" + text).match(BAD); if (hit) bad.push(`${rel}：${hit.join("、")}`);
  }
  assert.deepEqual(bad, []);
});

test("打包進遊戲的檔案沒有真實政黨名稱；真實政黨的參考資料（src/data/parties.js）不被遊戲引用", () => {
  const REF = "src/data/parties.js", REAL = /民進黨|國民黨|民眾黨|民主進步黨/, bad = [];
  for (const p of walk(join(root, "src")).concat(join(root, "index.html"))) {
    const rel = relative(root, p).replaceAll("\\", "/"), text = readFileSync(p, "utf8");
    if (rel === REF) continue;
    if (REAL.test(text)) bad.push(rel);
    assert.ok(!/["'][^"']*\/parties\.js["']/.test(text), `${rel} 引用了 ${REF}`);
  }
  assert.deepEqual(bad, []);
});
