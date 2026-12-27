// 中國開局場次的寫法。fx 用簡寫，載入時展開成一般效果鍵：
//   V 真話、W 急迫感、U 民心、st 穩定、leg 合法性、eco 經濟、tr 貿易、fin 財政、ld 地方債、R 戰備、T 緊張、wd 國際景氣、
//   tw 對台灣、us 對美國、jp 對日本、uc 美國對台承諾、jc 日本對台承諾、pc 政治資本、en 能源庫存、fd 糧食庫存、mt 關鍵物資。
const X = { V: "cn.V", W: "cn.W", U: "approval", st: "stability", leg: "legitimacy", eco: "gdp", tr: "trade", fin: "budget", ld: "fisc.localDebt", R: "readiness", T: "tension", wd: "world",
  tw: "relations.taiwan", us: "relations.usa", jp: "relations.japan", uc: "ally.usa.commit", jc: "ally.japan.commit", pc: "pc", en: "stock.energy", fd: "stock.food", mt: "stock.materials" };
export const fx = (f = {}) => Object.fromEntries(Object.entries(f).filter(([, d]) => d).map(([k, d]) => { if (!X[k]) throw new Error(`沒有這個簡寫：${k}`); return [X[k], d]; }));
/** 日後：n 季後翻回這一頁。extra 可帶 if（條件）、when＋until（等時機）、setFlags。 */
export const L = (n, text, f = {}, extra = {}) => ({ in: n, text, effects: fx(f), ...extra });
/** 選項：說法、當下的結果、影響、印記（空白分隔）、日後。extra 可帶 cases、setFlags、acts、requires、showIf。 */
export const o = (label, out, f, marks = "", later = [], extra = {}) => ({ label, out, effects: fx(f), ...(marks && { marks: marks.split(" ") }), ...([later].flat().length && { later: [later].flat() }), ...extra });
/** 依前面的事決定的結果。 */
export const when = (cond, out, f = {}, more = {}) => ({ if: [cond].flat(), out, effects: fx(f), ...more });
/** 決策視窗左上角的分類，依場次代號的開頭。 */
const LABEL = { cx: "會議室", cp: "老百姓", cb: "圍海", cw: "戰時", cr: "停火以後" };
/** 場次：cn 是排程（見 src/engine/cnstory.js）。 */
export const sc = (id, title, text, cn, choices, extra = {}) => ({ id, category: "politics", label: LABEL[id.slice(0, 2)], countries: ["china"], weight: 0, cooldown: 0, engineQueued: true, title, text, choices, cn, ...extra });
export const v = (cond, text) => ({ if: [cond].flat(), text });
/** 開打以後才第一次演到這件事：內文和結果換成戰時的說法。 */
export const WAR1 = (id) => [{ phase: ["war"] }, { notSeen: id }];
/** 仗還在打的時候的結果。 */
export const inWar = (out) => ({ cases: [{ if: [{ phase: ["war"] }], out }] });
export const chose = (id, choice) => ({ chose: id, choice });
export const mark = (k) => ({ mark: k });
export const did = (key, choice) => ({ did: key, choice });
export const low = { cn: "V", lt: 38 }, high = { cn: "V", gte: 62 }, urgent = { cn: "W", gte: 65 }, calm = { cn: "W", lt: 45 };
/** 舊事件在中國開局的說法。每個選項：[說法, 當下的結果, 影響（不寫就照舊事件）, 印記, 日後, 其他欄位]；影響可用簡寫，也可以直接寫完整的鍵。 */
const FULL = /[.]|^(approval|stability|legitimacy|gdp|trade|budget|readiness|tension|world|debt|pc)$/;
const mix = (f) => Object.fromEntries(Object.entries(f).filter(([, d]) => d).flatMap(([k, d]) => (FULL.test(k) ? [[k, d]] : Object.entries(fx({ [k]: d })))));
const alt = ([label, out, f, marks, later, more] = []) => ({ label, out, ...(f && { effects: mix(f) }), ...(marks && { marks: marks.split(" ") }), ...([later ?? []].flat().length && { later: [later].flat() }), ...more });
export const w = (title, text, c, extra = {}) => ({ title, text, c: c.map((x) => x && alt(x)), ...extra });
/** 年度會議：哪幾年開會決定，那幾年各寫什麼（[標題, 內文]）；其餘年份寫成一行會議紀錄。hot = { block: 圍海那一年, war: 打仗那一年, after: 停火以後三年內, lifted: 沒有打起來、船撤回來以後一年內, un: 宣布完成統一、台灣沒有接受以後一年內, briefs: 圍海或打仗時的一行紀錄 }；每一種同一局只演一次。 */
const TIMES = [{ phase: ["blockade"] }, { phase: ["war"] }, { since: "truce", within: 33 }, { since: "lifted", within: 12 }, { ext: "declare_unification", end: "no", within: 12 }];
export const yearly = (years, briefs, hot) => ({ ask: Object.keys(years).map(Number), briefs, ...(hot && { hotBriefs: hot.briefs }),
  textVariants: [...(hot ? [hot.block, hot.war ?? hot.block, hot.after, hot.lifted, hot.un].flatMap((x, i) => (x ? [{ if: [TIMES[i]], title: x[0], text: x[1], once: true }] : [])) : []),
    ...Object.entries(years).map(([y, [title, text]]) => ({ if: [{ stat: "year", gte: +y }, { stat: "year", lte: +y + 1 }], title, text }))] });
/** 年度會議的結果：每一屆不一樣。years = { 年份: 說法 }，用在該年與次年；hot 用在圍海、打仗、停火以後、解圍以後（一句，或 [圍海, 打仗, 停火以後, 解圍以後] 各一句）。 */
export const inYear = (years, hot) => ({ cases: [...(hot ? TIMES.flatMap((t, i) => { const x = Array.isArray(hot) ? hot[i] : i < 2 && hot; return x ? [{ if: [t], out: x }] : []; }) : []), ...Object.entries(years).map(([y, out]) => ({ if: [{ stat: "year", gte: +y }, { stat: "year", lte: +y + 1 }], out }))] });
