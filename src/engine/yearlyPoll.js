// 年度民意調查（台灣玩家）：每年第三季自動出現一次，不花行動點與財政。
// 量的是 polls.truth 的同一份真實民意；這裡只多管認同、六類的細分，以及兩岸風險升降帶來的震盪。
// S.mood：tw／cn 認同真值、forever／fast／quick 細分比例、ref 民眾習慣的風險、a* 長期基準、ev 這一年的大事、years 歷年結果。
import { country, shiftOpinion, applyEffects, addLog } from "./state.js";
import { gaussOf, subSeed } from "./rng.js";
import { newlyDeclared } from "./events.js";
import { STANCE_REAL, IDENTITY_REAL, STANCE_START } from "../data/yearlyPoll.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), r1 = (v) => Math.round(v * 10) / 10;
/** 階段讓民眾多感受到的風險（遊戲設計：歷史上沒有發生過）。 */
const PHASE_RISK = { crisis: 5, blockade: 25, war: 45, ceasefire: 10 };
/** 風險離開平常 CALM 點以內不算震盪；UP／DOWN 是每超過一點的影響；KEEP 是留下來的比例；BIG 以上要說明原因。 */
export const CALM = 9, UP = { ind: 0.08, uni: -0.03, tw: 0.055 }, DOWN = { ind: -0.06, uni: 0.022, tw: -0.06 }, KEEP = 0.35, BIG = 3;
const NEUTRAL = 40; // 政黨偏好的中立比例（遊戲設計：遊戲內政黨是虛構的，沒有對應的歷史資料）

const riskOf = (S) => S.tension + (PHASE_RISK[S.phase] ?? 0);
export function moodOf(S) {
  if (S.mood) return S.mood;
  const L = STANCE_REAL[2026], I = IDENTITY_REAL[2026], t = country(S).polls.truth;
  // 下面的亂數標籤不會顯示；改掉會讓同一個種子的結果全變，所以保留。
  return (S.mood = { rng: subSeed(Math.floor(country(S).polls.rng ?? 1), "nccu"), tw: I[0], cn: I[2], atw: I[0], ind: t.independence, uni: t.unification, forever: L[3] / (L[2] + L[3]), fast: L[5] / (L[4] + L[5]), quick: L[0] / (L[0] + L[1]), ref: riskOf(S), ev: [], years: [] });
}

/** 一次震盪：真實民意跟著動，其中一部分留成長期改變。 */
export function moodShock(S, { ind = 0, uni = 0, tw = 0 }) {
  const m = moodOf(S), t = country(S).polls.truth;
  const i = ind > 0 ? ind * clampN(1 - (t.independence - 28) / 40, 0, 1) : ind * clampN(t.independence / 28, 0, 1), u = uni * clampN(t.unification / 8, 0.2, 1.5); // 離平常越遠越難再動
  shiftOpinion(t, "independence", i); shiftOpinion(t, "unification", u);
  m.tw = clampN(m.tw + (tw > 0 ? tw * clampN((90 - m.tw) / 27, 0, 1) : tw), 35, 90);
  m.ind = clampN(m.ind + i * KEEP, 12, 55); m.uni = clampN(m.uni + u * KEEP, 2, 25); m.atw = clampN(m.atw + tw * KEEP, 45, 85);
}

/** 記下這一年會讓民意動的事；weight 是風險或民意動了多少；id 是哪一場。 */
export function moodNote(S, title, weight, id) {
  if (S.player !== "taiwan" || !title || weight < 4) return;
  moodOf(S).ev.push({ t: S.turn, title, w: Math.round(weight), ...(id && { id }) });
}
/** 講的是封鎖、開戰、停火本身的場次：那一年已經寫了「停火」，就不再寫「停火談判」。 */
const SAME_AS = { war_blockade_begins: "對岸封鎖", war_blockade_talks: "對岸封鎖", war_alert: "開戰", war_outbreak: "開戰", war_opp_outbreak: "開戰", opp_war_01: "開戰", war_ceasefire_talks: "停火", war_ceasefire_terms: "停火", war_mediation: "停火", war_mediation_plan: "停火", war_mediation_round2: "停火", war_story_aftermath: "停火", opp_war_05: "停火" };
/** 這一年最大的兩件事。 */
const bigTwo = (list) => { const has = new Set(list.map((x) => x.title)); return [...list].sort((a, b) => b.w - a.w).filter((x, i, a) => !has.has(SAME_AS[x.id]) && a.findIndex((z) => z.title === x.title) === i).slice(0, 2).map((x) => x.title); };

/** 每季：風險偏離平常時的震盪，與長期平穩交流的緩慢移動。第三季做一次民調，回傳這一年的結果。 */
export function moodTick(S) {
  if (S.player !== "taiwan") return null;
  const m = moodOf(S), g = () => gaussOf(m), gap = riskOf(S) - m.ref;
  if (m.phase !== S.phase) { if (["blockade", "war", "ceasefire"].includes(S.phase)) moodNote(S, { blockade: "對岸封鎖", war: "開戰", ceasefire: "停火" }[S.phase], 60); m.phase = S.phase; }
  m.ref += gap * 0.2;
  const x = Math.max(0, Math.abs(gap) - CALM), k = gap > 0 ? UP : DOWN;
  if (x) {
    moodShock(S, { ind: k.ind * x, uni: k.uni * x, tw: k.tw * x });
    m.forever = clampN(m.forever + x * 0.0012, 0.35, 0.8); // 怕戰爭或鬆一口氣的人，都往「永遠維持現狀」移動
  } else if (S.tension < 40 && country(S).relations.china >= 55) { m.ind = Math.max(18, m.ind - 0.15); m.uni = Math.min(16, m.uni + 0.05); m.atw = Math.max(52, m.atw - 0.12); }
  m.tw += (m.atw - m.tw) * 0.07 + g() * 0.45; m.cn = clampN(m.cn + (2.5 + (m.uni - 8) * 0.15 - m.cn) * 0.1 + g() * 0.08, 0.8, 8);
  m.forever = clampN(m.forever + g() * 0.006, 0.35, 0.8); m.fast = clampN(m.fast + (0.17 + Math.max(0, gap) * 0.001 - m.fast) * 0.1 + g() * 0.006, 0.1, 0.35);
  return S.month >= 7 && S.month <= 9 && m.years.at(-1)?.y !== S.year ? survey(S, m) : null;
}

const to100 = (v) => { const s = v.reduce((a, b) => a + b, 0); return v.map((n) => r1((n / s) * 100)); };
function survey(S, m) {
  const c = country(S), t = c.polls.truth, e = (v) => Math.max(0.3, v + gaussOf(m) * Math.sqrt(v * (100 - v) / 4000) * 1.2), nr = e(6.4), k = (100 - nr) / 100;
  const st = to100([t.unification * m.quick * k, t.unification * (1 - m.quick) * k, t.statusQuo * (1 - m.forever) * k, t.statusQuo * m.forever * k, t.independence * (1 - m.fast) * k, t.independence * m.fast * k].map(e).concat(nr));
  const nr2 = e(3.6), id = to100([e(m.tw), e(Math.max(3, 100 - m.tw - m.cn - nr2)), e(m.cn), nr2]);
  const nt = clampN(NEUTRAL + (50 - c.approval) * 0.1 + gaussOf(m), 25, 55), pa = to100([...["hc", "ca", "xs"].map((p) => e((t["vote_" + p] * (100 - nt)) / 100)), nt]);
  const prev = lastYear(m), row = { y: S.year, st, id, pa, ev: bigTwo(m.ev.filter((x) => !x.told && S.turn - x.t <= 4)) };
  if (newlyDeclared(S)) row.now = 1; // 宣布獨立以後的第一次：同一個「現狀」，已經有兩種意思
  row.big = Math.max(...["st", "id"].flatMap((q) => row[q].map((v, i) => Math.abs(v - prev[q][i])))) >= BIG;
  m.ev = m.ev.filter((x) => S.turn - x.t < 4).map((x) => ({ ...x, told: 1 })); // 寫過的不再寫，那一季稍晚才發生的留給下一次；圍過、打過的還要留著，選舉會看（politics.js 的 cross）
  m.years.push(row);
  const v = 100 - st[6]; // 事件與門檻讀的顯示值：扣掉無反應、三類合計 100
  for (const [key, n] of [["statusQuo", st[2] + st[3]], ["independence", st[4] + st[5]], ["unification", st[0] + st[1]]]) c.polls.shown[key] = { turn: S.turn, year: S.year, month: S.month, value: r1((n / v) * 100), margin: 1.5, n: 4000, kind: "yearly" };
  addLog(S, `年度民意調查：${yearlyRead(S, row)}`);
  return row;
}
const START_ROW = { y: 2026, st: STANCE_REAL[2026], id: IDENTITY_REAL[2026], pa: null };
export const lastYear = (m) => m.years.at(-1) ?? START_ROW;
export const latestPoll = (S) => (S.mood ? lastYear(S.mood) : START_ROW);

/** 反對「先答應統一前提」的人：永遠維持現狀加上兩類獨立。 */
export const wary = (S) => { const s = latestPoll(S).st; return s[3] + s[4] + s[5]; };
/** 答應談統一的民意代價（政府支持率），隨最近一次年度民意調查變動；約 60% 時是 2 點。 */
export const talkCost = (S) => clampN(Math.round((wary(S) - 48) / 6), 0, 6);
/** 答應了一次：付出民意，並引起反彈。 */
export function talkBacklash(S, push) {
  const n = talkCost(S);
  if (n) { applyEffects(S, { approval: -n }); addLog(S, `最近一次年度民意調查有 ${r1(wary(S))}% 選永遠維持現狀或獨立：答應談，支持率再少 ${n}。`); }
  moodShock(S, { ind: push * 0.12, uni: -push * 0.03, tw: push * 0.08 });
}

const inner = (t) => t.replaceAll("「", "『").replaceAll("」", "』"); // 事件名放進引號裡
/** 一句白話解讀：和前一次比，動最多的是哪一類。 */
export function yearlyRead(S, row) {
  const ys = S.mood.years, i = ys.indexOf(row), prev = i > 0 ? ys[i - 1] : START_ROW;
  const grp = (s) => ({ 維持現狀: s[2] + s[3], 獨立: s[4] + s[5], 統一: s[0] + s[1] }), a = grp(row.st), b = grp(prev.st);
  const [name, d] = Object.entries(a).map(([k, v]) => [k, r1(v - b[k])]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
  const why = row.ev.length ? `這一年發生了${row.ev.map((x) => `「${inner(x)}」`).join("和")}。` : ["war", "blockade"].includes(S.phase) ? "這一年仗還在打。" : "找不到單獨一件大事，比較像是前幾年慢慢累積下來的。";
  return `每 100 個人裡，約 ${Math.round(a.維持現狀)} 個選維持現狀，${Math.round(a.獨立)} 個偏獨立，${Math.round(a.統一)} 個偏統一。${Math.abs(d) < 1 ? "和前一次幾乎一樣。" : `和前一次比，選${name}的${d > 0 ? "多" : "少"}了 ${Math.abs(d)} 個百分點。`}${row.big && Math.abs(d) >= 2 ? `今年變動比較大，${why}` : ""}${row.now ? "今年很多人反問訪員：「現狀，是宣布以前的，還是以後的？」" : ""}`;
}
export const yearlyPrev = (S, row) => { const ys = S.mood?.years ?? [], i = ys.indexOf(row); return i > 0 ? ys[i - 1] : START_ROW; };
export { STANCE_START };
