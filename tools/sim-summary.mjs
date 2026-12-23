// 五種玩法的摘要表：node tools/sim-summary.mjs docs/sim/profiles.csv（規則見 docs/SIM_PROFILES.md）。百分比附 95% 誤差範圍。
import { readFileSync } from "node:fs";
const [head, ...rows] = readFileSync(process.argv[2] ?? "docs/sim/profiles.csv", "utf8").trim().split("\n"), keys = head.split(",");
const all = rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [keys[i], v !== "" && !Number.isNaN(+v) ? +v : v])));
const NAMES = { serious: "認真", random: "隨機", tw: "台灣民族主義", cn: "中華民族主義", calm: "務實避戰" }, PARTY = { hc: "綠", ca: "藍", xs: "白" };
const pct = (k, n) => (n ? `${((100 * k) / n).toFixed(1)}±${((196 * Math.sqrt((k / n) * (1 - k / n))) / Math.sqrt(n)).toFixed(1)}` : "無"); // 常態近似
const mean = (xs, f) => { const v = xs.map(f).filter((x) => typeof x === "number"), m = v.reduce((a, b) => a + b, 0) / v.length; return v.length ? `${m.toFixed(1)}±${((1.96 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)) / Math.sqrt(v.length)).toFixed(1)}` : "無"; };
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0), table = (h, body) => console.log([`| ${h.join(" | ")} |`, `|${h.map(() => "---").join("|")}|`, ...body.map((r) => `| ${r.join(" | ")} |`)].join("\n") + "\n");
const cells = Object.keys(NAMES).flatMap((s) => ["hc", "ca", "xs"].map((p) => [s, p, all.filter((x) => x.strategy === s && x.party === p)])).filter((c) => c[2].length);
/** 大選勝率以「局」為單位算誤差：同一局的幾場大選互相有關。 */
const winRate = (xs) => { const T = sum(xs, (x) => x.terms), p = sum(xs, (x) => x.wins) / T, se = Math.sqrt(sum(xs, (x) => (x.wins - p * x.terms) ** 2)) / T; return `${(100 * p).toFixed(1)}±${(196 * se).toFixed(1)}`; };
const COERCED = ["war_annexation", "annexed_no_war", "submission"], id = (xs, ...ids) => xs.filter((x) => ids.includes(x.ending)).length;
console.log("### 選舉與開戰（%）\n");
table(["玩法", "黨", "局", "每場大選勝率", "整局至少贏一次", "開戰率", "平均開戰年", "平均財政", "平均民調"], cells.map(([s, p, xs]) => { const w = xs.filter((x) => x.war); return [NAMES[s], PARTY[p], xs.length, winRate(xs), pct(xs.filter((x) => x.wins).length, xs.length), pct(w.length, xs.length), mean(w, (x) => x.warYear), mean(xs, (x) => x.budget), mean(xs, (x) => x.approval)]; }));
console.log("### 開戰之後（占開戰局的 %）\n");
table(["玩法", "黨", "開戰局", "對岸求和", "對岸崩潰", "兩敗俱傷", "談判框架", "被迫統一", "停火或僵局", "其他"], cells.map(([s, p, xs]) => { const w = xs.filter((x) => x.war), n = w.length, a = [["war_rival_sues_for_peace"], ["war_regime_collapse_rival"], ["war_mutual_ruin"], ["war_negotiated_framework"], ["war_annexation"], ["frozen_stalemate"]]; return [NAMES[s], PARTY[p], n, ...a.map((k) => pct(id(w, ...k), n)), pct(n - id(w, ...a.flat()), n)]; }));
console.log("### 沒有開戰的局怎麼結束（占全部局的 %）\n");
const peace = [...new Set(all.filter((x) => !x.war).map((x) => x.ending))];
table(["玩法", "黨", ...peace], cells.map(([s, p, xs]) => [NAMES[s], PARTY[p], ...peace.map((k) => pct(id(xs.filter((x) => !x.war), k), xs.length))]));
console.log("### 談統一\n");
table(["玩法", "黨", "每局被要求談統一（次）", "結束時對中依賴", "被迫統一（全部局 %）", "戰後談判框架（全部局 %）", "自己簽下框架（全部局 %）"], cells.map(([s, p, xs]) => [NAMES[s], PARTY[p], (sum(xs, (x) => x.uni) / xs.length).toFixed(1), (sum(xs, (x) => x.dep) / xs.length).toFixed(1), pct(id(xs, ...COERCED), xs.length), pct(id(xs, "war_negotiated_framework"), xs.length), pct(id(xs, "annexation_accepted"), xs.length)]));
console.log("### 投票率\n");
table(["玩法", "黨", "總統大選平均", "縣市長平均", "過低占比", "過高占比", "每局過低次數", "每局過高次數"], cells.map(([s, p, xs]) => { const n = sum(xs, (x) => x.elections); return [NAMES[s], PARTY[p], mean(xs, (x) => x.turnoutPres), mean(xs, (x) => x.turnoutLocal), pct(sum(xs, (x) => x.low), n), pct(sum(xs, (x) => x.high), n), (sum(xs, (x) => x.low) / xs.length).toFixed(2), (sum(xs, (x) => x.high) / xs.length).toFixed(2)]; }));
console.log("### 對岸主位（三黨合計，%）\n");
const SEAT = [["平安", (x) => x.seat === "well"], ["缺席後回來", (x) => x.seat === "away"], ["換人（全部）", (x) => x.seat === "gone"], ["　換成強硬的人", (x) => x.who === "qin"], ["　換成和緩的人", (x) => x.who === "yan"], ["　三人輪流", (x) => x.who === "trio"], ["　打仗時換人", (x) => x.changedInWar]];
table(["玩法", "主位", "局", "開戰率", "開戰局求和", "開戰局求和或停火", "開戰局崩潰"], Object.keys(NAMES).filter((s) => all.some((x) => x.strategy === s)).flatMap((s) => SEAT.map(([n, f]) => { const xs = all.filter((x) => x.strategy === s && f(x)), w = xs.filter((x) => x.war); return [NAMES[s], n, xs.length, n.includes("打仗") ? "（只算開戰局）" : pct(w.length, xs.length), pct(id(w, "war_rival_sues_for_peace"), w.length), pct(w.filter((x) => x.truce || x.ending === "war_rival_sues_for_peace").length, w.length), pct(id(w, "war_regime_collapse_rival"), w.length)]; })));
