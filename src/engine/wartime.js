// v0.5 P4 戰時系統（季制、國家層級抽象）：局勢階段 peace → crisis → blockade → war → ceasefire。
// 只模擬「航道、補給、國際支持、民心士氣」四個量表與政治後果；不描寫任何作戰地點、目標、路線或時程。
// 每個階段都有降級出口事件；戰時選舉、緊急權與戒嚴依憲政程序抽象化（法源見 docs/WARTIME.md，皆待查證）。
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { supplyFromStocks } from "./supply.js";
import { nextFloatOf } from "./rng.js";
import { scheduleEvent, passesCommonFilters } from "./events.js";
import { EVENTS } from "../data/events/index.js";
import { endGame, cnPressure, CN_PRESSURE } from "./endings.js";
import { RIVAL } from "./world.js";
import { alignment } from "./politics.js";
import { simulateVote, T } from "./constitution.js";
import { PARTY_IDS } from "../data/politics.js";
import { forcesWarTick } from "./theater.js";
import { roleOf, eventAllowed } from "./roles.js";
import { seatSue } from "./seat.js";
import { provoked } from "./stance.js";
import { goalsOnWar } from "./goals.js";
import { intelMargin, confidenceOf } from "./intel.js";
import { initCmd, cmdMods, recordQuarter, RUIN } from "./warcommand.js";

export const PHASES = { peace: "承平", crisis: "危機", blockade: "封鎖", war: "武裝衝突", ceasefire: "停火" };
export const WAR_OPEN_TENSION = 75;
export const ENEMY_SCALE = 0.45, ENEMY_SCALE_CN = 0.8; // 中國玩家面對的是有盟友支援、地理易守的對手
/** 台灣玩家的長期消耗：每多打一季，補給缺口與援助疲乏（國際支持的目標值下降）各增加這麼多；後勤能力每級抵銷一成的補給缺口。 */
export const STRAIN = { supply: 0.15, intl: 1.25 };
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (S) => nextFloatOf(S.sim);
const tw = (S) => S.player === "taiwan";
const queue = (S, id) => { const q = country(S).mem.queue; if (!q.some((x) => x.event === id)) scheduleEvent(S, id, 0); };

function newWartime(S) {
  const c = country(S); // 補給季數與航道由平時的庫存與海運量換算（src/engine/supply.js）
  return { lanes: Math.round(c.stocks?.shipping ?? 70), supply: supplyFromStocks(c), intl: tw(S) ? 55 : 40, will: 65, enemy: 70, zero: 0, enemyZero: 0, mobilized: false, martial: null,
    cnEmergency: false, talksNext: {}, lossStreak: 0, startTurn: S.turn, by: null, warTurns: 0, electionChoices: [], ...initCmd({}) };
}

function setPhase(S, phase, why) {
  const prev = S.phase;
  S.phase = phase; S.phaseSince = S.turn;
  (S.phaseLog ??= []).push({ turn: S.turn, from: prev, to: phase });
  addLog(S, `局勢階段：${PHASES[prev]} → ${PHASES[phase]}（${why}）。`);
}

/** 開戰（升級或玩家決定）。 */
export function startWar(S, by) {
  S.wartime ??= newWartime(S);
  S.wartime.by ??= by; S.wartime.warStart = S.turn;
  if (tw(S) && (by === "player" || provoked(S))) { S.wartime.provoked = true; addLog(S, "盟友認為這場仗有一部分是台灣長期強硬升級出來的：援助會比較慢，對岸內部也比較團結。"); }
  S.tension = 100;
  setPhase(S, "war", by === "player" ? "決策者下令開啟武裝衝突" : "局勢升級失控");
  recordChoice(S, by === "player" ? "下令開啟武裝衝突" : "局勢升級為武裝衝突");
  applyEffects(S, { gdp: -6, trade: -10, stability: -4, world: -8 });
  queue(S, "war_outbreak"); if (tw(S)) queue(S, S.countries.taiwan.mem.seen.opp_war_01 ? "war_opp_outbreak" : "opp_war_01"); // 兩版依身分只演一版（takeDue 丟掉不符身分的那一則）
  goalsOnWar(S); // 記下由誰執政；在野時同一季請你表態朝野共同聲明
}

/** 開戰預警（story.js 提前一季算出下一季可能開戰時呼叫）：承平先進入危機，並排入預警事件。 */
export function warAlert(S) {
  if (S.phase === "peace") { setPhase(S, "crisis", "情報單位發出開戰預警"); S.story.alertT = S.tension; S.tension = Math.max(S.tension, ALERT_TENSION); }
  queue(S, "war_alert"); queue(S, "war_opp_alert");
}
export const ALERT_TENSION = 68;

/** 每季：AP 加成（緊急命令、戒嚴、戰爭狀態各 +1）。 */
export function warApBonus(S) {
  const w = S.wartime, p = S.politics;
  if (!w || !["blockade", "war"].includes(S.phase)) return 0;
  let b = 0;
  if (tw(S) && p?.emergency?.kind?.startsWith("war_")) b++;
  if (w.martial) b++;
  if (w.cnEmergency) b++;
  return b;
}

/** 特殊行動（actions.js 依 special 呼叫）。回傳附加訊息。 */
export function wartimeAction(S, def) {
  const w = S.wartime ??= newWartime(S), p = S.politics;
  switch (def.special) {
    case "war_mobilize":
      if (w.mobilized) return "已在動員狀態";
      w.mobilized = true; w.will = clampN(w.will + 10, 0, 100);
      recordChoice(S, "下令全民動員");
      return "全民動員：士氣 +10，經濟受衝擊";
    case "war_martial": {
      if (w.martial) return "已在戒嚴狀態";
      const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, clampN(alignment(S, id) + 0.15, -1, 1)]));
      const v = simulateVote(p, p.ly.seats, leaning);
      const pass = v.yes >= T.noConfidencePass;
      p.lastVote = { kind: "martial", yes: v.yes, no: v.no, need: T.noConfidencePass, total: v.total, passed: pass, turn: S.turn, label: "戒嚴案" };
      if (!pass) { applyEffects(S, { legitimacy: -2, approval: -2 }); recordChoice(S, "宣告戒嚴遭立法院否決"); return `立法院未通過戒嚴（同意 ${v.yes}／需 ${T.noConfidencePass}）`; }
      w.martial = { since: S.turn };
      applyEffects(S, { stability: 3, legitimacy: -2 }); w.intl = clampN(w.intl - 5, 0, 100);
      recordChoice(S, "宣告戒嚴（經立法院通過）");
      return `立法院通過戒嚴（同意 ${v.yes}）：+1 行動點、穩定上升，合法性與國際支持下降`;
    }
    case "war_martial_lift":
      if (!w.martial) return "目前沒有戒嚴";
      w.martial = null; applyEffects(S, { legitimacy: 2 });
      recordChoice(S, "解除戒嚴");
      return "解除戒嚴";
    case "cn_state_of_war":
      if (w.cnEmergency) return "已宣布";
      w.cnEmergency = true; queue(S, "war_sanctions");
      recordChoice(S, "宣布國家緊急狀態／戰爭狀態");
      return "宣布緊急狀態：+1 行動點；國際隨即宣布制裁";
    case "cn_mobilize":
      w.will = clampN(w.will + 8, 0, 100); queue(S, "war_sanctions");
      recordChoice(S, "下令國防動員");
      return "國防動員：士氣 +8；國際隨即宣布制裁";
    case "war_counter": { // 主動反擊／擴大軍事壓力：力度隨反擊強度指令
      const k = 1 + (w.retal ?? 1) * 0.3;
      w.enemy = clampN(Math.round(w.enemy - 7 * k), 0, 100); w.intl = clampN(Math.round(w.intl - 3 - (w.retal ?? 1) * 2), 0, 100); w.will = clampN(w.will + 2, 0, 100);
      recordChoice(S, tw(S) ? "下令主動反擊行動" : "下令擴大軍事壓力");
      return `對方持續力約 −${Math.round(7 * k)}；國際支持下降`;
    }
    case "war_convoy":
      w.lanes = clampN(w.lanes + 12, 0, 100); w.supply = clampN(Math.round((w.supply + 1) * 10) / 10, 0, 12);
      if (S.phase === "blockade") S.tension = clampN(S.tension + 2, 0, 100);
      recordChoice(S, "下令護航運補、突破封鎖");
      return "航道 +12、補給 +1 季；封鎖時緊張度 +2（升級風險）";
    case "cn_tighten":
      w.enemy = clampN(w.enemy - 4, 0, 100); w.intl = clampN(w.intl - 4, 0, 100);
      if (S.phase === "blockade") S.tension = clampN(S.tension + 2, 0, 100);
      recordChoice(S, "下令收緊封鎖管控");
      return "對方持續力 −4；國際支持 −4、緊張度 +2";
    case "war_mediation":
      w.intl = clampN(w.intl + 4, 0, 100);
      if (w.intl >= 50 && talksReady(S, w, "md")) { w.talksNext.md = S.turn + truceRule(S).again; queue(S, "war_mediation_plan"); recordChoice(S, "請求第三方斡旋"); return "國際支持 +4；第三方同意提出斡旋方案（下一個決策）"; }
      recordChoice(S, "請求第三方斡旋（對方觀望）");
      return w.intl < 50 ? "國際支持 +4；但國際支持未達 50，斡旋方仍在觀望" : "國際支持 +4；斡旋方案剛提過，冷卻中";
    case "war_ceasefire_offer":
      warTalksAct(S); recordChoice(S, S.phase === "war" ? "主動提出停火談判" : "主動提出解除封鎖談判");
      return "已提出談判；對方的回應會在下一個決策出現";
    case "war_intl_pressure":
      if (tw(S)) { w.intl = clampN(w.intl + 5, 0, 100); w.enemy = clampN(w.enemy - 3, 0, 100); recordChoice(S, "發動國際施壓"); return "國際支持 +5、對方持續力 −3"; }
      w.intl = clampN(w.intl + 3, 0, 100); applyEffects(S, { "ally.usa.commit": -4, "ally.japan.commit": -3 }); recordChoice(S, "外交分化對方盟友");
      return "國際支持 +3；美日承諾下降";
    case "war_deescalate":
      S.tension = clampN(S.tension - 8, 0, 100); w.enemy = clampN(w.enemy + 2, 0, 100); w.will = clampN(w.will - 2, 0, 100);
      if ((w.retal ?? 1) > 0) w.retal = Math.max(0, (w.retal ?? 1) - 1);
      if ((w.ready ?? 2) > 2) w.ready--;
      recordChoice(S, "釋出降級信號");
      return "緊張度 −8、反擊強度與戰備各降一級；對方喘息、民心略降";
    default: return "";
  }
}

/** 由事件觸發的階段變更（act type warPhase）。 */
export function warPhaseAct(S, to) {
  if (to === "ceasefire" && S.phase === "war") { setPhase(S, "ceasefire", "雙方接受停火框架"); S.tension = clampN(S.tension - 20, 0, 100); recordChoice(S, "接受停火框架");
    for (const [id, d] of [["war_reconstruction", 1], ["war_accountability", 2], ["war_opp_rebuild", 1], ["war_opp_accountability", 2]]) if (tw(S) || id === "war_reconstruction") scheduleEvent(S, id, d); } // 停火後固定演重建與問責（依身分演對應版本）
  else if (to === "crisis" && S.phase === "blockade") { setPhase(S, "crisis", "封鎖解除安排生效"); S.tension = clampN(S.tension - 12, 0, 100); recordChoice(S, "接受封鎖解除安排"); }
  else if (to === "deescalate" && S.phase === "crisis") { S.tension = clampN(S.tension - 10, 0, 100); }
  else if (to === "lift_martial" && S.wartime?.martial) { S.wartime.martial = null; recordChoice(S, "解除戒嚴"); }
  return ok();
}

/** 主動提出談判（act type warTalks 與停火提案行動）：武裝衝突時是停火談判，封鎖時是解除封鎖談判。 */
export function warTalksAct(S) {
  const w = S.wartime; if (!w || !["blockade", "war"].includes(S.phase)) return ok();
  const k = S.phase === "war" ? "cf" : "bl";
  (w.talksNext ??= {})[k] = S.turn + (k === "cf" ? truceRule(S).again : TALKS_COOLDOWN);
  queue(S, k === "cf" ? "war_ceasefire_talks" : "war_blockade_talks");
  return ok();
}

/** 戰時選舉（act type warElection）。 */
export function warElectionAct(S, option) {
  const p = S.politics, w = S.wartime;
  w?.electionChoices.push(option);
  switch (option) {
    case "as_scheduled": recordChoice(S, "戰時選舉照常舉行"); break;
    case "partial": recordChoice(S, "受影響地區延期投票"); break;
    case "extend":
      if (rnd(S) < 0.1) { p.electionDelay = (p.electionDelay ?? 0) + 12; recordChoice(S, "延任釋憲獲准（罕見）"); addLog(S, "大法官作出罕見解釋，選舉延後一年。"); }
      else { applyEffects(S, { legitimacy: -5, approval: -6 }); recordChoice(S, "延任修憲／釋憲失敗"); addLog(S, "延任的修憲提案未達門檻、釋憲聲請遭駁回，選舉照常舉行。"); }
      break;
    case "freeze":
      p.electionDelay = (p.electionDelay ?? 0) + 12; p.frozeElection = true;
      if (w) w.intl = clampN(w.intl - 12, 0, 100);
      recordChoice(S, "以戒嚴凍結選舉（違憲爭議）");
      addLog(S, "以戒嚴凍結選舉：憲政爭議全面爆發，國際支持重挫，罷免與政局更替的壓力持續累積。");
      break;
  }
  return ok();
}

/** 給 politics.js：封鎖或戰時、一季內有全國選舉 → 排入戰時選舉決策（每次選舉問一次）。 */
export function warElectionCheck(S, nextAbs, now) {
  const p = S.politics;
  if (!["blockade", "war"].includes(S.phase) || nextAbs == null || nextAbs - now > 3 || p.warElectionAsked === nextAbs) return;
  p.warElectionAsked = nextAbs;
  queue(S, "war_election_decision");
}

/** 談判事件：一次提出後冷卻 TALKS_COOLDOWN 季（拒絕後同樣冷卻），避免洗版。 */
/** 停火談判：開打滿 wait 季才有第一次，談不成要再隔 again 季。 */
export const CEASEFIRE = { wait: 4, again: 8 };
const truceRule = (S) => (tw(S) ? CEASEFIRE : { wait: 2, again: TALKS_COOLDOWN }); // 中國玩家沿用原本的節奏
export const TALKS_COOLDOWN = 3;
const talksReady = (S, w, k) => S.turn >= ((w.talksNext ??= {})[k] ?? 0);

/** 對岸政權是否崩潰：守住台灣本身不會造成崩潰；要內部壓力長期偏高，再加上引爆（目前壓力越高、對岸歷年加壓受挫越多，越可能）。 */
function rivalCollapses(S) {
  const p = cnPressure(S);
  if (S.turn < CN_PRESSURE.turn || (S.streaks.cnPressure ?? 0) < CN_PRESSURE.quarters || p < CN_PRESSURE.at) return false;
  const repelled = (S.story?.fails ?? 0) - (S.story?.wins ?? 0); // 歷年加壓受挫多於得手：玩家守得越好，對岸內部越難交代
  return rnd(S) < (p - CN_PRESSURE.base) / CN_PRESSURE.span + repelled * CN_PRESSURE.repel - (S.wartime?.provoked ? PROVOKED.fall : 0);
}

/** 對岸主動求和（台灣玩家）：對方持續力已低、台灣還撐得住時，戰損、內部壓力與戰爭長度越高越可能。先放出口風，下一季仍撐不下去才正式求和。 */
/** 戰時主位換人那一通電話：附責任條款談成的機會、再推一次推成崩潰的機會。 */
const TERMS = 0.5, PUSH = 0.25;
/** 長期強硬升級出來的仗：國際支持的目標較低、對岸內部較團結（消耗較慢、較不肯先求和、較不容易垮）、盟友前幾季只給間接支援、國內一直有人問為什麼要打。 */
export const PROVOKED = { intl: 30, loss: 0.65, sue: 1.2, fall: 0.7, aid: 4, will: 5 };
export const SUE = { enemy: 32, will: 10, base: -4.82, wear: 0.06, press: 0.08, long: 0.1, hold: 0.035 };
export function sueChance(S) {
  const w = S.wartime;
  if (!tw(S) || S.phase !== "war" || w.enemy > SUE.enemy || w.will <= SUE.will) return 0;
  const x = SUE.base + SUE.wear * (SUE.enemy - w.enemy) + SUE.press * (cnPressure(S) - 30) + SUE.long * (w.warTurns - 8) + SUE.hold * (w.will - w.enemy) + seatSue(S) - (w.provoked ? PROVOKED.sue : 0);
  return 1 / (1 + Math.exp(-x));
}

const SUE_REPLY = { accept: "兩邊的新聞稿用了不同的動詞，沒有人去改對方的那一個。", release: "多打了九天，回來四十一個人。", seat: "坐上主位的人說這場仗不是他開的，兩邊各自宣布停火。", terms: "多打了一個月，責任和撤軍日期都寫進了條文。" };
/** 沒有人接電話的那七十二小時，你做了什麼（war_rival_fracture 的 rivalFall）。 */
const RIVAL_KIND = {
  regroup: "你按兵不動，只開了一條人道走廊。對岸分成幾塊，各自談判，後來慢慢重新坐回同一張桌子。",
  occupy: "你趁機推進，接管了幾座沿海城市的行政。原本互相開火的部隊因此站到了一起，你手上多了一塊地方，和一份很長的帳單。",
  trustee: "盟友先一起確認了核武在誰手上，幾個關鍵的設施改由國際託管。台灣沒有單獨作主，也沒有單獨承擔。",
};
const RIVAL_FALL = ["對岸政局動盪", "累積多年的經濟下滑、社會不滿與信任流失，在戰事難以為繼時一併引爆，對岸停火並進入權力重組。台灣守住了，但付出的代價，包括傷亡、經濟與社會創傷，需要很多年才能恢復；新的對岸政局走向仍充滿不確定。"];
function endWar(S, id, title, text) {
  S.wartime.endedTurn = S.turn;
  return endGame(S, id, title, text, { recap: true });
}

/** 每季推進。回傳 true 表示遊戲結束。 */
export function wartimeTick(S) {
  const c = country(S);
  S.phase ??= "peace";
  if (S.phase === "peace") {
    if (S.tension >= 75) { setPhase(S, "crisis", "緊張度持續攀升"); queue(S, "war_crisis_onset"); }
    return false;
  }
  if (S.phase === "crisis") {
    if (S.tension < 55) setPhase(S, "peace", "緊張度回落");
    else if (S.tension >= 92 && rnd(S) < ({ 高: 0.15, 中: 0.25, 低: 0.35 })[confidenceOf(intelMargin(S))]) { // 受情報影響：看得清楚較有機會先降溫
      S.wartime ??= newWartime(S);
      setPhase(S, "blockade", tw(S) ? "對岸宣布封鎖性管控措施" : "局勢升級為封鎖對峙");
      applyEffects(S, { trade: -6, gdp: -3 });
      queue(S, "war_blockade_begins");
      if (roleOf(S) === "caucus") queue(S, "war_caucus_budget"); // 黨團看不到行政部門的封鎖決策，改由戰時特別預算表態
    }
    return false;
  }
  if (S.phase === "ceasefire") {
    const held = S.turn - S.phaseSince;
    if (held >= 2 && S.wartime) { S.wartime.martial = null; S.wartime.cnEmergency = false; }
    if (held >= 2 && S.tension >= 75) { setPhase(S, "crisis", "停火後緊張度再度升高"); S.tension = Math.min(S.tension, 74); }
    else if (held >= 4) setPhase(S, "peace", "停火守住一年，轉入戰後的對峙與重建");
    return false;
  }
  const w = S.wartime ??= newWartime(S), cap = c.cap ?? {};
  const cm = cmdMods(w); // 戰時指揮（戰備等級、防禦重點、反擊強度、補給優先）
  const war0 = S.phase === "war", th = forcesWarTick(S, war0); // 兵力調度
  const before = w.shown ?? { lanes: w.lanes, supply: w.supply, intl: w.intl, will: w.will }; // 和上一季簡報公布的數字比，季中事件與盟友支援造成的變動才會算進箭頭
  const war = S.phase === "war";
  // 國際支持：台灣隨盟友關係，中國隨制裁壓力漂移；戒嚴持續拖累
  const allies = tw(S) ? (c.relations.usa + c.relations.japan) / 2 - (w.provoked ? PROVOKED.intl : 0) : 35;
  const long = tw(S) && war ? w.warTurns : 0; // 已打了幾季：援助疲乏與庫存隨時間消耗（中國玩家不適用）
  w.intl = clampN(Math.round(w.intl + (allies - long * STRAIN.intl - w.intl) / (long ? 3 : 6) + (w.martial ? -2 : 0) + cm.intl), 0, 100);
  w.lanes = clampN(Math.round(w.lanes - (war ? 12 : 7) + th.lanes + (cap.seaAir ?? 0) * 2 + (w.intl > 60 ? 3 : 0) + cm.lanes), 0, 100);
  w.supply = clampN(Math.round((w.supply - (war ? 3 : 2) + w.lanes / 25 + (cap.logistics ?? 0) * 0.3 + (w.mobilized ? 0.5 : 0) + th.supply + cm.supply - long * STRAIN.supply * (1 - (cap.logistics ?? 0) / 10)) * 10) / 10, 0, 12);
  // 雙方對稱的抽象消耗：對方的海空與不對稱能力造成損耗，自己的防空、固守、國際支持減少損耗
  const ec = S.countries[RIVAL[S.player]].cap ?? {};
  const willLoss = war
    ? 3 + (w.provoked ? PROVOKED.will : 0) + rnd(S) * 3 + (ec.seaAir ?? 3) * 0.8 + (ec.asymmetric ?? 2) * 0.6 - th.willRelief - (cap.airDefense ?? 0) * 0.8 - (w.intl - 50) / 10
      + (w.supply < 3 ? 4 : 0) - (w.mobilized ? 1 : 0) - (w.martial ? 1 : 0) - cm.willRelief
    : 2 - th.willRelief * 0.5 + (w.supply < 3 ? 3 : 0) - (w.intl - 50) / 20 - cm.willRelief * 0.5;
  // 規模不對稱：台灣玩家面對的對手縱深較大，持續力消耗較慢（×ENEMY_SCALE）
  const scale = tw(S) ? ENEMY_SCALE : ENEMY_SCALE_CN;
  const enemyLoss = scale * (w.provoked ? PROVOKED.loss : 1) * (war
    ? 3 + rnd(S) * 3 + (cap.seaAir ?? 2) * 0.8 + (cap.asymmetric ?? 2) * 0.6 + th.enemyLoss - (ec.airDefense ?? 3) * 0.8 - (50 - w.intl) / 10 + cm.enemyLoss
    : 0.5 + th.enemyLoss * 0.5 + (w.intl - 50) / 20 + cm.enemyLoss * 0.3);
  w.will = clampN(Math.round(w.will - willLoss + th.will), 0, 100);
  w.intl = clampN(Math.round(w.intl + th.intl), 0, 100);
  w.enemy = clampN(Math.round(w.enemy - enemyLoss), 0, 100);
  const dl = (k) => { const d = Math.round((w[k] - before[k]) * 10) / 10; return d > 0 ? `↑${d}` : d < 0 ? `↓${-d}` : "→"; };
  w.report = `航道 ${w.lanes}${dl("lanes")}、補給 ${w.supply} 季${dl("supply")}、國際支持 ${w.intl}${dl("intl")}、社會意志 ${w.will}${dl("will")}；對方持續力${enemyLoss > willLoss ? "消耗較快" : "消耗較慢"}；${th.notes.join("，")}`;
  w.shown = { lanes: w.lanes, supply: w.supply, intl: w.intl, will: w.will };
  // 每季一個戰時決策：從戰時事件池輪替（條件成立、冷卻已過），沒有合適的才用通用戰況簡報
  if (cm.budget) applyEffects(S, { budget: cm.budget });
  if (cm.tension && !war) S.tension = clampN(S.tension + cm.tension, 0, 100);
  recordQuarter(S, w, { willLoss, enemyLoss, support: c.allies?.usa?.support ? (tw(S) ? "美方" : "美方對台灣") + { direct: "直接介入", indirect: "提供間接支援", none: "仍在觀望" }[c.allies.usa.support.kind] : "" });
  // 國際調停：國際支持高、且任一方撐不住時，第三方提出斡旋方案
  if (w.intl >= 65 && (w.will < 50 || w.enemy < 50) && talksReady(S, w, "md")) { w.talksNext.md = S.turn + truceRule(S).again; queue(S, "war_mediation_plan"); }
  // 每季一個戰時決策：武裝衝突時一半機率是「我方遭到攻擊」的回應決策，其餘從戰時事件池輪替
  const attackId = tw(S) ? "war_under_attack" : "cn_war_under_attack";
  if (war && rnd(S) < 0.5 && passesCommonFilters(S, EVENTS.find((e) => e.id === attackId))) { queue(S, attackId); }
  else {
  let pool = EVENTS.filter((e) => e.warPool && passesCommonFilters(S, e));
  if (!pool.length && roleOf(S) === "caucus") { // 黨團的戰時事件較少：冷卻中也輪替，只避開上一季那件
    const seen = country(S).mem.seen;
    pool = EVENTS.filter((e) => e.warPool && eventAllowed(S, e) && (!e.countries || e.countries.includes(S.player)) && S.turn - (seen[e.id]?.turn ?? -99) > 1);
  }
  queue(S, pool.length ? pool[Math.floor(rnd(S) * pool.length)].id : "war_quarterly_report");
  }
  applyEffects(S, war ? { gdp: -4, trade: -5, stability: -2, budget: -3 } : { gdp: -2, trade: -3, stability: -1 });
  if (w.martial && S.turn - w.martial.since === 2) queue(S, "war_martial_shadow"); // 戒嚴滿 6 個月 → 歷史陰影
  if (w.martial) applyEffects(S, { legitimacy: -2 });
  // 立法院可以解除戒嚴：民意下滑時表決
  if (w.martial && tw(S) && c.approval < 35 && rnd(S) < 0.3) { w.martial = null; addLog(S, "立法院決議解除戒嚴。"); recordChoice(S, "立法院決議解除戒嚴"); }

  const rivalFalls = () => !!endWar(S, "war_regime_collapse_rival", RIVAL_FALL[0], [RIVAL_FALL[1], RIVAL_KIND[w.fall]].filter(Boolean).join("\n\n"));
  if (war && w.fracture) return rivalFalls(); // 上一季已經沒有人接電話
  if (war) {
    w.warTurns++;
    if (S.player === "china") { w.lossStreak = willLoss > enemyLoss ? w.lossStreak + 1 : 0; if (w.lossStreak >= 3) return !!endWar(S, "cn_war_leadership_change", "戰時領導層更替", "衝突連續數季失利，黨內與軍方要求究責，最高領導層被迫更替。新領導層接受停火談判；衝突造成的傷亡、制裁與經濟損失，將長期影響這一代人。"); }
    if (talksReady(S, w, "cf") && S.turn - (w.warStart ?? S.turn) >= truceRule(S).wait && (w.will < 60 || w.enemy < 60 || w.intl >= 60)) { w.talksNext.cf = S.turn + truceRule(S).again; queue(S, "war_ceasefire_talks"); }
  } else if (talksReady(S, w, "bl") && S.turn - S.phaseSince >= 1) { w.talksNext.bl = S.turn + TALKS_COOLDOWN; queue(S, "war_blockade_talks"); }
  if (S.tension < 70 && !war) { setPhase(S, "crisis", "封鎖逐步解除"); return false; }
  if (!war && !S.story && ((S.tension >= 98 && rnd(S) < 0.2) || rnd(S) < cm.escal)) { startWar(S, "escalation"); return false; } // 台灣玩家的開戰改由主軸 v2 的窗口判定（src/engine/story.js） // 戰備與反擊強度越高，封鎖越容易擦槍走火

  // 結局：任一方補給或士氣連續兩季見底
  w.zero = w.supply <= 0 || w.will <= 0 ? w.zero + 1 : 0;
  w.enemyZero = w.enemy <= 0 ? w.enemyZero + 1 : 0;
  if (war && w.will <= RUIN[S.player] && w.enemy <= RUIN[S.player]) return !!endWar(S, "war_mutual_ruin", "兩敗俱傷", "雙方都耗盡了繼續作戰的能力，在國際調停下停火。沒有贏家：傷亡、經濟崩跌、社會創傷與國際秩序的動盪，將由兩岸與整個區域共同承擔。");
  if (w.zero >= 2) {
    if (S.player === "taiwan") return !!(w.intl >= 60
      ? endWar(S, "war_negotiated_framework", "談判框架", "補給與士氣見底，在盟友與國際社會斡旋下，雙方接受一個暫時的談判框架。台灣保住了部分自主，但在安全、經貿與政治上都做出重大讓步；這個框架能否持久，沒有人知道。")
      : endWar(S, "war_annexation", "被迫接受統一安排", "補給與士氣見底，國際支持不足，台灣被迫接受統一安排。戰爭停止了，但政治體制、公民自由與生活方式的改變，加上戰爭的傷痕，將由這一代與下一代承擔。"));
    return !!endWar(S, "war_regime_collapse_cn", "政權動盪", "長期戰爭耗盡了補給與民心，國內出現大規模不滿，政權穩定受到根本衝擊，被迫無條件停火並進入權力重組。戰爭的代價遠超過任何一方的預期。");
  }
  const collapse = () => { // 對岸內部斷線：先演「沒有人接電話」，下一季才分曉
    const scene = { caucus: "opp_war_06", president: "war_rival_fracture" }[roleOf(S)];
    if (!scene || w.fracture) return rivalFalls();
    w.fracture = S.turn; queue(S, scene); addLog(S, "對岸各地的說法互相矛盾，沒有一條線有人接。沒有人知道現在是誰在管。"); return false;
  };
  const refused = w.sueReply === "refuse"; // 你掛了那通電話：至少再打一季
  if (refused) { w.sueReply = null; w.sueAt = null; w.enemyZero = Math.min(w.enemyZero, 1); }
  if (w.terms) { w.terms = false; if (rnd(S) < TERMS) w.sueReply = "terms"; else addLog(S, "停火條文談到最後一頁破裂：撤軍日期那一格，對岸沒有人肯填。"); }
  if (w.push) { // 趁主位站不穩再推一次：可能推成崩潰，也可能把他們推回同一張桌子
    w.push = false;
    if (rnd(S) < PUSH) return collapse();
    w.enemy = clampN(w.enemy + 10, 0, 100); w.enemyZero = 0; addLog(S, "再推的那一次，讓對岸會議室裡的人重新坐回同一張桌子。");
  }
  if (w.sueReply) return !!endWar(S, "war_rival_sues_for_peace", "對岸停火求和", `${SUE_REPLY[w.sueReply]}對岸判斷再打下去得不償失，主動提出停火並要求談判；政權仍在，立場也沒有放棄。台灣守住了自主，代價是大量傷亡、受創的經濟與需要很多年才能修復的社會。和平能維持多久，取決於接下來的談判。`);
  /** 對岸先開口：一通電話打到你桌上（一局一次）。電話接通以前，對岸內部也可能先散掉。 */
  const rings = () => war && !refused && roleOf(S) === "president" && !c.mem.seen.war_sue_call && !w.called;
  const call = () => { w.called = S.turn; if (rivalCollapses(S)) return collapse(); queue(S, "war_sue_call"); return false; };
  if (w.enemyZero === 1 && rings()) return call();
  if (w.enemyZero >= 2) {
    if (S.player === "taiwan") return !w.called && rivalCollapses(S) ? collapse()
      : !!endWar(S, "war_rival_sues_for_peace", "對岸停火求和", "對岸無力再戰，接受停火並要求談判；政權仍在，立場也沒有放棄。台灣守住了自主，代價是大量傷亡、受創的經濟與需要很多年才能修復的社會。雙方都在重整，和平能維持多久，取決於接下來的談判與重建。");
    return !!endWar(S, "war_annexation_coercion", "以武力完成統一", "對岸持續作戰的能力耗盡，被迫接受統一安排。但以戰爭完成的統一帶來全面制裁、國際孤立、長期治理與維穩成本，以及兩岸社會難以癒合的創傷。");
  }
  if (war && tw(S)) {
    if (w.sueAt && w.enemy <= SUE.enemy && w.will > SUE.will) return !w.called && rivalCollapses(S) ? collapse() : !!endWar(S, "war_rival_sues_for_peace", "對岸停火求和", "對岸還沒有被打垮，但戰損、經濟與內部壓力讓它判斷再打下去得不償失，主動提出停火並要求談判；政權仍在，立場也沒有放棄。台灣守住了自主，代價是大量傷亡、受創的經濟與需要很多年才能修復的社會。和平能維持多久，取決於接下來的談判。");
    w.sueAt = !refused && w.enemyZero === 0 && rnd(S) < sueChance(S) ? S.turn : null;
    if (w.sueAt) addLog(S, "對岸透過第三方放出求和的口風：不再堅持原先的條件，只要求停火與談判。下一季會知道是不是真的。");
    if (w.sueAt && rings()) return call();
  }
  return false;
}

/** 給畫面的檢視。對手持續力是估計值（情報誤差）。 */
export function wartimeView(S, margin = 8) {
  const w = S.wartime;
  return { phase: S.phase ?? "peace", phaseLabel: PHASES[S.phase ?? "peace"], active: !!w && ["blockade", "war"].includes(S.phase),
    lanes: w?.lanes, supply: w?.supply, intl: w?.intl, will: w?.will, enemy: w ? `${Math.max(0, w.enemy - margin)}–${Math.min(100, w.enemy + margin)}` : null,
    martial: !!w?.martial, mobilized: !!w?.mobilized, cnEmergency: !!w?.cnEmergency, report: w?.report ?? "", rival: RIVAL[S.player] };
}
