// 找出內容重複或語意相近的事件候選：以標題＋內文的二字詞 Jaccard 相似度排序（人工判斷後再合併）。
// 用法：node tools/dedupe-events.mjs [門檻，預設 0.3]
import { EVENTS } from "../src/data/events/index.js";
const TH = +(process.argv[2] ?? 0.3);
const grams = (s) => { const a = [...s.replace(/[\s，。、「」：；！？（）]/g, "")], g = new Set(); for (let i = 0; i < a.length - 1; i++) g.add(a[i] + a[i + 1]); return g; };
const sim = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };
const G = EVENTS.map((e) => ({ e, t: grams(e.title), g: grams(e.title + e.text + e.choices.map((c) => c.label).join("")) }));
const out = [];
for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
  const s = Math.max(sim(G[i].g, G[j].g), sim(G[i].t, G[j].t) * 0.8);
  if (s >= TH) out.push([s, G[i].e, G[j].e]);
}
out.sort((a, b) => b[0] - a[0]);
for (const [s, a, b] of out) console.log(`${s.toFixed(2)}  ${a.id}（${a.title}｜${(a.countries ?? ["*"]).join("/")}）  ↔  ${b.id}（${b.title}｜${(b.countries ?? ["*"]).join("/")}）`);
console.log(`候選 ${out.length} 組（門檻 ${TH}）`);
