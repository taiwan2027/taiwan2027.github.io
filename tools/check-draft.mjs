// 檢查事件初稿：node tools/check-draft.mjs 初稿.json
// 檔案裡放一件事件，或好幾件的陣列。有要改的地方就逐條列出來，並以 1 結束。
import { readFileSync } from "node:fs";
import { lintDraft } from "./lint-draft.js";

const file = process.argv[2];
if (!file) { console.error("用法：node tools/check-draft.mjs 初稿.json"); process.exit(2); }

const data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const list = Array.isArray(data) ? data : [data];
let bad = 0;
list.forEach((event, i) => {
  const found = lintDraft(event);
  if (!found.length) return;
  bad++;
  console.log(event?.id ?? `第 ${i + 1} 件`);
  for (const p of found) console.log(`  ${p.where}：${p.message}`);
});
console.log(bad ? `${list.length} 件裡有 ${bad} 件要改。` : `${list.length} 件都沒有問題。`);
process.exitCode = bad ? 1 : 0;
