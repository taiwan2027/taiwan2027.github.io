// 把 vite build 的結果（dist/）合併成單一自含的 dist-single/index.html：JS、CSS 全部內嵌，沒有外部請求。
// 用法：npm run build:single
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
let html = readFileSync(join(dist, "index.html"), "utf8");
const asset = (p) => readFileSync(join(dist, p.replace(/^\.?\//, "")), "utf8");

html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src) => `<script type="module">${asset(src).replace(/<\/script/gi, "<\\/script")}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href) => `<style>${asset(href)}</style>`);

const left = html.match(/(src|href)="(\.?\/assets\/[^"]+|https?:\/\/[^"]+)"/g);
if (left) throw new Error(`還有外部或未內嵌的資源：${left.join(", ")}`);
const others = readdirSync(join(dist, "assets")).filter((f) => !/\.(js|css)$/.test(f));
if (others.length) throw new Error(`assets 裡有未處理的檔案：${others.join(", ")}`);

mkdirSync(join(root, "dist-single"), { recursive: true });
writeFileSync(join(root, "dist-single", "index.html"), html);
console.log(`dist-single/index.html ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB`);
