// 戰時指揮與戰況（v0.10）：戰備等級、防禦重點、反擊強度、補給優先，加上戰況面板需要的趨勢、條件與戰爭日誌。
// 國家層級抽象：不描寫地點、目標、時程或戰術；制空制海只給「優勢／均勢／劣勢」。
import { country, ok, fail, recordChoice } from "./state.js";
import { requirePower } from "./roles.js";
import { RIVAL } from "./world.js";
import { ALERT, DEFENSE, RETAL, SUPPLY_PRI, CMD_START, SUPERIORITY } from "../data/war_command.js";

/** 兩敗俱傷：我方民心與對方持續力同時低於此值（依玩家國）。台灣較低，要真的耗盡，否則會搶在其他結局之前結束。 */
export const RUIN = { taiwan: 5, china: 15 };
/** 中國玩家：連續幾季失利以後，會議室要換人的機會。越打越久、民心與合法性越低，越壓不住；撐到見底時，合法性還有 party 是黨內換人，不到就是各地自己停。 */
export const OUSTED = { from: 4, base: 0.01, more: 0.015, weak: 0.003, max: 0.5, party: 60 };
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function initCmd(w) {
  for (const [k, v] of Object.entries(CMD_START)) w[k] ??= v;
  w.hist ??= []; w.journal ??= [];
  return w;
}

/** 調整指揮（不花行動點）。只有掌兵權的角色可以下令。 */
export function setCommand(S, patch = {}) {
  const pw = requirePower(S, "military"); if (!pw.ok) return pw;
  const w = S.wartime;
  if (!w || !["blockade", "war"].includes(S.phase)) return fail("封鎖或武裝衝突時才能下達戰時指令。");
  initCmd(w);
  const next = { ready: Number(patch.ready ?? w.ready), defense: patch.defense ?? w.defense, retal: Number(patch.retal ?? w.retal), supplyPri: patch.supplyPri ?? w.supplyPri };
  if (!ALERT[next.ready] || !DEFENSE[next.defense] || !RETAL[next.retal] || !SUPPLY_PRI[next.supplyPri]) return fail("指令內容不正確。");
  if (next.retal === 2 && w.retal < 2) recordChoice(S, "下令擴大反擊範圍");
  if (next.retal === 0 && w.retal > 0) recordChoice(S, "下令轉為克制、僅防禦");
  if (next.ready === 4 && w.ready < 4) recordChoice(S, "提升為全面戰備");
  Object.assign(w, next);
  return ok({ toast: `戰時指令已更新：${ALERT[w.ready].label}、防禦重點${DEFENSE[w.defense].label}、${RETAL[w.retal].label}、${SUPPLY_PRI[w.supplyPri].label}。` });
}

/** 四個指揮決定合起來的每季修正。 */
export function cmdMods(w) {
  initCmd(w);
  const a = ALERT[w.ready], d = DEFENSE[w.defense], r = RETAL[w.retal], s = SUPPLY_PRI[w.supplyPri];
  return {
    willRelief: a.willRelief + d.will + s.will, enemyLoss: a.enemyLoss + r.enemyLoss + s.enemyLoss,
    supply: d.supply + s.supply, lanes: d.lanes, intl: r.intl, budget: a.budget, tension: a.tension, escal: Math.max(0, a.escal + r.escal),
  };
}

/** 制空、制海的抽象等級（能力＋兵力比重 vs 對方能力）。 */
export function superiority(S) {
  const c = country(S), e = S.countries[RIVAL[S.player]];
  const cap = c.cap ?? {}, ec = e.cap ?? {}, al = c.forces?.alloc ?? {};
  const lv = (x) => SUPERIORITY[x > 0.7 ? 2 : x < -0.7 ? 0 : 1];
  return {
    air: lv(((cap.seaAir ?? 2) + (cap.airDefense ?? 2)) / 2 + (al.air ?? 0) * 0.4 - ((ec.seaAir ?? 2) + (ec.airDefense ?? 2)) / 2),
    sea: lv((cap.seaAir ?? 2) + (al.sea ?? 0) * 0.4 - (ec.seaAir ?? 2) + (S.wartime?.lanes ?? 50) / 50 - 1),
  };
}

const QUARTER = (S) => `${S.year} 年第 ${Math.ceil(S.month / 3)} 季`;

/** 每季結算後記錄：趨勢、損耗與一段戰爭日誌敘事。 */
export function recordQuarter(S, w, { willLoss, enemyLoss, support }) {
  initCmd(w);
  w.lastLoss = { own: Math.round(willLoss * 10) / 10, enemy: Math.round(enemyLoss * 10) / 10 };
  w.hist.push({ turn: S.turn, lanes: w.lanes, supply: w.supply, intl: w.intl, will: w.will, enemy: w.enemy });
  w.hist = w.hist.slice(-8);
  const choices = (S.keyChoices ?? []).filter((k) => k.turn >= S.turn - 1).map((k) => k.text).slice(-2);
  const tilt = enemyLoss > willLoss + 1 ? "對方的消耗明顯快於我方" : willLoss > enemyLoss + 1 ? "我方的消耗快於對方，壓力升高" : "雙方消耗相近，陷入僵持";
  const sup = superiority(S);
  const bits = [
    `${S.phase === "war" ? "武裝衝突" : "封鎖"}進入第 ${S.turn - (S.phaseSince ?? S.turn) + 1} 季，${tilt}`,
    `制空${sup.air}、制海${sup.sea}；${ALERT[w.ready].label}，${RETAL[w.retal].label}`,
    choices.length ? `本季決定：${choices.join("、")}` : "",
    support,
    w.supply < 3 ? "補給所剩無幾，民生配給收緊" : w.will < 30 ? "社會疲憊，要求停火的聲音升高" : w.intl >= 65 ? "國際社會的關注與斡旋意願升高" : "",
  ].filter(Boolean);
  w.journal.push({ turn: S.turn, when: QUARTER(S), text: bits.join("。") + "。" });
  w.journal = w.journal.slice(-24);
}

/** 勝負、停火、調停與降級出口的條件，以及目前的差距。 */
export function warConditions(S, margin = 8) {
  const w = S.wartime; if (!w) return [];
  const war = S.phase === "war", e = (v) => `${Math.max(0, v - margin)}–${Math.min(100, v + margin)}`;
  const quarters = S.turn - (w.warStart ?? S.phaseSince ?? S.turn);
  const rows = [];
  if (war) {
    rows.push({ kind: "勝利", label: S.player === "taiwan" ? "對方持續力歸零並維持兩季，對方停火求和（政權仍在）；久戰、戰損與內部壓力也可能讓對方提早求和，你要先撐住民心；只有對岸內部長期惡化時，才可能演變成政局動盪" : "對方持續力歸零並維持兩季，對方被迫停火", now: `對方持續力約 ${e(w.enemy)}，已歸零 ${w.enemyZero ?? 0} 季`, met: (w.enemyZero ?? 0) >= 1, gap: w.enemy > 0 ? `還差約 ${w.enemy}` : "再撐一季" });
    rows.push({ kind: "停火談判", label: "開戰滿 2 季，且（我方民心 <60 或對方持續力 <60 或國際支持 ≥60）時，對方會提出停火談判；也可以主動提出", now: `已 ${quarters} 季；民心 ${w.will}、國際支持 ${w.intl}`, met: quarters >= 2 && (w.will < 60 || w.enemy < 60 || w.intl >= 60), gap: quarters < 2 ? `還要 ${2 - quarters} 季` : w.intl < 60 ? `國際支持還差 ${60 - w.intl}` : "" });
  } else {
    rows.push({ kind: "解除封鎖", label: "緊張度降到 70 以下，封鎖逐步解除；或接受解除封鎖談判", now: `緊張度 ${S.tension}`, met: S.tension < 70, gap: S.tension >= 70 ? `還要降 ${S.tension - 69}` : "" });
  }
  rows.push({ kind: "國際調停", label: "國際支持 ≥65，且任一方（民心或持續力）<50 時，第三方會提出斡旋方案；也可以主動請求斡旋", now: `國際支持 ${w.intl}；民心 ${w.will}`, met: w.intl >= 65 && (w.will < 50 || w.enemy < 50), gap: w.intl < 65 ? `國際支持還差 ${65 - w.intl}` : "" });
  const cn = S.player === "china";
  if (war && cn) rows.push({ kind: "換人", label: `連續失利滿 ${OUSTED.from} 季以後，每一季都可能被換下來；拖得越久、民心和合法性越低，越容易`, now: `已連續失利 ${w.lossStreak ?? 0} 季`, met: false, gap: "", danger: (w.lossStreak ?? 0) >= OUSTED.from - 1 });
  rows.push({ kind: "失敗", label: cn ? `我方補給或民心歸零並維持兩季：合法性還有 ${OUSTED.party}，是黨內換人收攤；不到，就是各地自己停` : "我方補給或民心歸零並維持兩季", now: `補給 ${w.supply} 季、民心 ${w.will}，已見底 ${w.zero ?? 0} 季`, met: false, gap: `補給離見底 ${w.supply}、民心離見底 ${w.will}`, danger: w.supply <= 2 || w.will <= 15 });
  if (war) rows.push({ kind: "兩敗俱傷", label: `我方民心與對方持續力同時 ≤${RUIN[S.player]}`, now: `民心 ${w.will}、對方約 ${e(w.enemy)}`, met: false, gap: "", danger: w.will <= 25 && w.enemy <= 25 });
  return rows;
}

/** 這一季結算過的紀錄：停火以後又圍上來的第一季，最後一筆還是上一場的，不能拿來用。 */
export const freshLog = (S) => { const j = S.wartime?.journal?.at(-1); return j?.turn === S.turn ? j : null; };
/** 給戰況面板：趨勢文字（最近四季；中間隔開的，只算這一次的）。 */
export function trendOf(w, key) {
  const h = w.hist ?? []; let i = Math.max(0, h.length - 1); while (i > 0 && h.length - i < 4 && h[i].turn - h[i - 1].turn === 1) i--;
  const xs = h.slice(i).map((x) => x[key]);
  if (xs.length < 2) return "";
  const d = xs[xs.length - 1] - xs[0];
  return `${xs.join("→")}${d > 0 ? " ▲" : d < 0 ? " ▼" : ""}`;
}

export const commandOptions = () => ({ ALERT, DEFENSE, RETAL, SUPPLY_PRI });
export { clampN };
