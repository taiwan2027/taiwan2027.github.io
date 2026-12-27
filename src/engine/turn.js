import { forcesPeaceTick } from "./theater.js";
import { revenueRows, ratingOf, localInterest, fiscalTick } from "./fiscal.js";
import { reportResult } from "./election_report.js";
import { country, bookBudget, addLog, applyEffects, applyUnitEffects, clamp, ok, fail, AP_PER_TURN, MONTHS_PER_TURN, tensionFloor } from "./state.js";
import { randInt } from "./rng.js";
import { goalsTick } from "./goals.js";
import { pickEvent, closeSeason, scheduleEvent, eventText, eventHeadline, passesCommonFilters, EVENT_MAP } from "./events.js";
import { advancePolls } from "./polls.js";
import { moodTick } from "./yearlyPoll.js";
import { advancePolitics } from "./politics.js";
import { checkStreakEndings, checkTimeLimit } from "./endings.js";
import { advanceWorld, advanceStory, newsNow } from "./world.js";
import { mainlineTick } from "./mainline.js";
import { storyTick } from "./story.js";
import { sceneTick, relineNow } from "./oppstory.js";
import { cnTick, cnSceneTick } from "./cnstory.js";
import { serialTick } from "./serial.js";
import { billTick, coalitionTick, caucusTick } from "./parliament.js";
import { intelTick } from "./intel.js";
import { extremeTick } from "./extreme.js";
import { wartimeTick, warApBonus } from "./wartime.js";
import { postwarTick } from "./postwar.js";
import { statecraftTick, cabinetGate } from "./statecraft.js";
import { modPct } from "./spirits.js";
import { REVIEW_CN } from "../data/review_cn.js";

const STAT_KEYS = ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"];
/** 數值回歸：每季把極端值往中間拉（每季套用 REGRESSION_PASSES 次）。高於 70 −1、高於 85 −2；低於 30 +1、低於 15 +2。 */
export const REGRESSION = { high: 85, low: 15, soft: 70, softLow: 30 };
export const regressionStep = (v) =>
  v > REGRESSION.high ? -2 : v > REGRESSION.soft ? -1 : v < REGRESSION.low ? 2 : v < REGRESSION.softLow ? 1 : 0;
/** 緊張度連續 LADDER_STREAK 回合（季）≥ LADDER_TENSION 時，排入升級階梯事件。 */
export const LADDER_TENSION = 60, LADDER_STREAK = 1;
export const REGRESSION_PASSES = 2;
/** 台灣的財政結餘超過 SURPLUS，各部會開始追加動支：每多 6 點多扣 1（每季套用兩次），錢存不成一座山。 */
export const SURPLUS = 60;
/** 平時存不了那麼多，開戰那一季動用一次國安準備金，讓戰時不會比以前更早見底。 */
export const WAR_FUND = 14;
/** 高緊張的經濟拖累有下限：經濟韌性 ≤ TENSION_GDP_FLOOR 時不再往下拖（避免長期貼底）。 */
export const TENSION_GDP_FLOOR = 30;
/** 新增的軍備與後勤等級超過 ARMS_FREE 的部分，每級每季另付維護費。 */
export const ARMS_FREE = 3;
export const armsUpkeep = (c) => Math.ceil(Math.max(0, Object.entries(c.cap ?? {}).reduce((x, [k, v]) => x + v - (c.capBase?.[k] ?? v), 0) - ARMS_FREE) * 0.7);
/** 每季財政收支 = 月度公式 × FISCAL_MULT。 */
export const FISCAL_MULT = 2;
const LADDER_ENTRY = { china: "cn_ladder_decision" };
const LADDER_DEFAULT = "ladder_admin_pressure";

/** 公債利息：每季 = 債務 × INTEREST_RATE（四捨五入）。 */
export const INTEREST_RATE = 0.05;
/** 財政見底：季末財政能力 ≤ BROKE_BUDGET 時支持率與穩定下滑（拖欠補助、延後支出）。 */
export const BROKE_BUDGET = 5;

/** 每季財政收支：收入分稅收、非稅、外部、特別與政策經常收入（src/engine/fiscal.js），固定支出看戰備與社會穩定，另付公債與地方債利息。 */
export function fiscalFlow(c) {
  const income = Math.round(revenueRows(c).reduce((a, r) => a + r[2], 0) * (1 + modPct(c, "income") / 100)); // 精神、法律、閣員的收入修正
  const capUpkeep = Math.round(Math.max(0, Object.entries(c.cap ?? {}).reduce((x, [k, v]) => x + v - (c.capBase?.[k] ?? v), 0)) * 0.5); // 新增裝備的維持費：高於起始等級的部分
  const upkeep = Math.round((c.readiness * 0.03 + c.stability * 0.02) * FISCAL_MULT * (1 + modPct(c, "upkeep") / 100)) + capUpkeep;
  const interest = Math.round((c.debt ?? 0) * (c.fisc ? ratingOf(c).rate : INTEREST_RATE) * (c.relief ?? 1)) + localInterest(c); // relief：停火後債權人同意展延的部分（postwar.js）
  return { income, upkeep, interest, net: income - upkeep - interest };
}

export function holdElection(S, manual = false) {
  const c = country(S);
  const score = clamp(c.approval * 0.45 + c.stability * 0.2 + c.legitimacy * 0.2 + c.gdp * 0.15 + randInt(S, -9, 9));
  const win = score >= 50;
  if (win) applyEffects(S, { legitimacy: 3, approval: 2 });
  else applyEffects(S, { legitimacy: -8, approval: -10, stability: -4 });
  reportResult(S, { title: `${manual ? "提前" : "定期"}選舉結果`, lead: win ? "執政團隊取得支持" : "執政團隊失去多數支持", rows: [["模擬得分", `${score}／100（≥50 勝選）`]], gap: "",
    impact: win ? "合法性與支持率上升。" : "合法性、支持率與穩定大幅下滑。", next: win ? ["推動選前承諾"] : ["重整團隊與政策"] });
  addLog(S, `${manual ? "提前" : "定期"}選舉結果：${win ? "執政團隊取得支持" : "執政團隊失去多數支持"}（模擬得分 ${score}）。`);
  const message = `選舉結果：${win ? "執政團隊取得支持" : "執政團隊面臨政治挫敗"}；結果由民意、治理表現與隨機選民變動共同決定。`;
  S.lastEvent = message;
  return { win, score, message };
}

/** 中國：每 4 回合（一年）一次黨內人事與路線檢討，形式是年底的民主生活會（取代通用選舉）。依合法性與穩定調整民心；會怎麼開，看平常聽不聽得到真話。 */
export function partyReview(S) {
  const c = country(S);
  const score = Math.round(c.legitimacy * 0.5 + c.stability * 0.5), band = score >= 60 ? "ok" : score >= 40 ? "mid" : "bad";
  const lines = REVIEW_CN[band][(S.cn?.V ?? 50) >= 50 ? "open" : "shut"], text = lines[((S.cn?.mix ?? 0) + S.year) % lines.length]; // 每年換一句，順序依開局種子
  applyEffects(S, { ok: { approval: 2, legitimacy: 1 }, mid: { approval: -1 }, bad: { approval: -4, stability: -2 } }[band]);
  addLog(S, `黨內人事與路線檢討｜民主生活會：${text}（內部評估 ${score}）`);
  reportResult(S, { title: "黨內人事與路線檢討", lead: text, rows: [["內部評估", `${score}／100`], ["政權合法性", c.legitimacy], ["社會穩定", c.stability]], gap: "",
    impact: { ok: "民心與合法性小升。", mid: "民心微降。", bad: "民心與穩定下滑。" }[band], next: score >= 60 ? ["照現在的路線走"] : ["先把日子過穩：經濟、薪水、醫院", "重新想一想對台的路線"] });
  return { score, text };
}

/** 結束回合。回傳 { ok, event, gameOver? }；event 為本回合待玩家決策的事件，平靜的回合為 null。 */
/** 畫面的「結束本季」：總統上任第一季要先選完內閣。 */
export function nextQuarter(S) {
  const gate = S.pendingEvent ? ok() : cabinetGate(S);
  return gate.ok ? endTurn(S) : gate;
}

export function endTurn(S) {
  if (S.gameOver) return fail("遊戲已結束。");
  if (S.pendingEvent) return fail("請先處理本回合事件。");
  S.results = []; // 上季的選舉結果簽呈已由畫面顯示過
  const c = country(S);
  let bal = c.budget;
  const over = () => { bookBudget(S, "本季其他收支", bal); return ok({ event: null, gameOver: S.gameOver }); }; // 這一季就結束的局，財政明細也記完整
  if (checkTimeLimit(S)) return over();
  closeSeason(S);

  S.turn++;
  S.month += MONTHS_PER_TURN;
  if (S.month > 12) { S.month -= 12; S.year++; }
  S.ap = AP_PER_TURN;

  // 財政收支
  const f = fiscalFlow(c);
  applyEffects(S, { budget: f.net });
  bal = bookBudget(S, "稅收與固定支出", bal);
  const arms = S.player === "taiwan" ? armsUpkeep(c) : 0;
  if (arms) { applyEffects(S, { budget: -arms }); bal = bookBudget(S, "軍備維護費（存量偏高）", bal); }
  const ft = fiscalTick(c, S.turn);
  applyEffects(S, ft.fx);
  ft.notes.forEach((n) => addLog(S, n));
  // 財政見底：連續越久懲罰越重（拖欠補助、軍費與薪資，最後波及經濟與戰備）
  S.brokeStreak = c.budget <= BROKE_BUDGET ? Math.min(4, (S.brokeStreak ?? 0) + 1) : Math.max(0, (S.brokeStreak ?? 0) - 1);
  if (c.budget > BROKE_BUDGET && c.budget <= 20) applyEffects(S, { approval: c.budget <= 12 ? -2 : -1 }); // 財政吃緊：補助縮水、民怨漸增（還沒到見底）
  if (c.budget <= BROKE_BUDGET) {
    const n = S.brokeStreak;
    applyEffects(S, { approval: -2 - n, stability: -1 - Math.floor(n / 2), readiness: n >= 2 ? -2 : 0, gdp: n >= 3 ? -1 : 0 });
    addLog(S, n >= 3 ? "財政連續見底：軍費、薪資與補助都在拖欠，戰備與經濟開始受損。" : "財政見底：部分補助與建設款項延後撥付，民怨上升。");
  }
  statecraftTick(S); // 政治資本、國家精神、法律與閣員的持續效果
  (S.history ??= []).push({ turn: S.turn, year: S.year, gdp: c.gdp, budget: c.budget, stability: c.stability, approval: c.approval, readiness: c.readiness, tension: S.tension, P: S.story?.P }); // 走勢圖用（季初快照）
  // 延遲生效的政策（稅制改革、招商等）
  for (const d of (S.delayed ??= []).filter((x) => x.due <= S.turn)) { applyEffects(S, d.effects); addLog(S, d.log); }
  S.delayed = S.delayed.filter((x) => x.due > S.turn);
  bal = bookBudget(S, "政策生效", bal);

  // 背景經濟與制度漂移
  if (S.world < 45) applyEffects(S, { gdp: -2, approval: -1 });
  else if (S.world > 70) applyEffects(S, { gdp: 2 });
  if (S.tension > 70) applyEffects(S, { gdp: c.gdp > TENSION_GDP_FLOOR ? -3 : 0, stability: -2, approval: -1, world: -2 });
  else if (S.tension < 30) applyEffects(S, { gdp: 2, stability: 1 });

  // 數值回歸：極端值往中間拉
  for (let i = 0; i < REGRESSION_PASSES; i++) {
    for (const k of STAT_KEYS) c[k] = clamp(c[k] + (k === "budget" && S.player === "taiwan" && c[k] > SURPLUS && S.phase !== "war" ? -Math.ceil((c[k] - SURPLUS) / 6) : regressionStep(c[k])));
    for (const k of Object.keys(c.relations)) c.relations[k] = clamp(c.relations[k] + regressionStep(c.relations[k])); // 關係也要維護，不經營會淡化
  }

  bal = bookBudget(S, c.budget > bal ? "支出自動縮減" : "結餘偏高，各部會追加動支", bal);

  // 單位持續效果（一季套用兩次月度的維持效果）
  for (const u of c.units) for (let i = 0; i < 2; i++) {
    applyUnitEffects(u, { readiness: -1 });
    if (u.morale < 55) applyUnitEffects(u, { morale: 1 });
  }
  if (!["blockade", "war"].includes(S.phase)) applyEffects(S, forcesPeaceTick(S)); // 兵力調度：平時為部署與訓練（戰時由 wartimeTick 結算）

  S.tension = clamp(S.tension + randInt(S, -3, 6) + Math.round((50 - (S.crossStrait?.attitude ?? 50)) / 20) + (S.tension < tensionFloor(S) ? 2 : 0)); // 略偏上升：平均 +1.5／季；對岸態度好時漂移較小（−2…+2）
  S.world = clamp(S.world + randInt(S, -3, 3) + Math.round((58 - S.world) / 12)); // 國際環境：隨機起伏，並往中間回歸（否則長期只會單向惡化）
  if (S.crossStrait) S.crossStrait.attitude += Math.sign(50 - S.crossStrait.attitude); // 對岸態度每季往中間回落 1（善意與敵意都會淡化）

  // 民調：更新真實民意並做例行民調（每季三次月度漂移，之後的選舉與事件條件都依此）
  for (let i = 0; i < MONTHS_PER_TURN; i++) advancePolls(S);
  S.yearlyPage = moodTick(S)?.y ?? null; // 年度民意調查（每年第三季）：畫面看完就清掉
  if (S.player === "taiwan") {
    // 台灣依憲政體制運作：總統與立委選舉、不信任案、公投等見 politics.js；不使用通用的「每 12 回合選舉」
    advancePolitics(S);
    billTick(S); coalitionTick(S); caucusTick(S); goalsTick(S);
  } else {
    S.electionIn--;
    if (S.electionIn <= 0) {
      if (S.player === "china") partyReview(S); else holdElection(S, false);
      S.electionIn = 4;
    }
  }
  extremeTick(S);
  bal = bookBudget(S, "地方配合與其他", bal); // 先記帳再看結局：這一季就結束的局，財政明細也要對得上
  if (S.gameOver || checkStreakEndings(S)) return over();
  intelTick(S);
  bal = bookBudget(S, "情報經費", bal);
  advanceWorld(S);
  advanceStory(S);
  mainlineTick(S); // 主線章節與內閣介入
  bal = bookBudget(S, "國際與政局變動", bal);
  const phase = S.phase;
  storyTick(S); // 主軸 v2（台灣）：四幕加壓、開戰窗口、選前案件、美國角色
  cnTick(S); // 中國開局：會議室、老百姓與對面那一邊
  if (S.gameOver) return over();
  bal = bookBudget(S, "先前決定的後續", bal);
  if (wartimeTick(S) || S.gameOver) return over();
  if (S.story && S.phase === "blockade" && phase !== "blockade") sceneTick(S, !!S.wartime?.warStart); // 這一季船圍上來：平常的場次收回去，換成圍海的
  if (["blockade", "war"].includes(S.phase) && !["blockade", "war"].includes(phase)) relineNow(S);
  newsNow(S); // 這一季才圍上來、才開打：簡報和頭條也換成那個時候的
  bal = bookBudget(S, "戰時支出", bal);
  postwarTick(S); // 停火後：一季一季補回戰爭造成的缺口
  bal = bookBudget(S, "重建援助與專款", bal);
  if (S.player === "taiwan" && S.phase === "war" && !S.wartime.fund) { S.wartime.fund = S.turn; c.budget = clamp(c.budget + WAR_FUND); bookBudget(S, "動用國安準備金（一次）", bal); }
  S.ap = AP_PER_TURN + warApBonus(S);

  // 危機升級：緊張度連續偏高 → 排入升級階梯
  S.streaks.highTension = S.tension >= LADDER_TENSION ? S.streaks.highTension + 1 : 0;
  const ladder = LADDER_ENTRY[S.player] ?? LADDER_DEFAULT;
  if (S.streaks.highTension === LADDER_STREAK && passesCommonFilters(S, EVENT_MAP[ladder])) scheduleEvent(S, ladder, 0); // 尊重冷卻：緊張度上下震盪時不會每季重排

  cnSceneTick(S); // 中國開局：這一季的場次，照現在是平時、圍海還是打仗來排
  serialTick(S); // 那一頭：海峽另一邊的人這一季在做什麼（只給畫面看）
  const was = S.phase, event = pickEvent(S);
  if (S.phase !== was) newsNow(S); // 在野：停火、解除封鎖是政府在這裡談成的，頭條要跟上
  if (event) {
    S.pendingEvent = event.id;
    S.lastEvent = eventHeadline(S, event); // 日誌在決策後才寫（含選擇與結果），這裡不重複記
  } else {
    S.pendingEvent = null;
    S.lastEvent = "本季平靜。";
    addLog(S, S.lastEvent);
  }
  return ok({ event });
}
