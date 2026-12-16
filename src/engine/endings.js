// 最小結局系統。完整規格見 docs/ENDINGS.md；目前只實作：
//   - 台灣：任期結束（總統選舉政黨輪替／罷免通過／彈劾成立）
//   - 中國：領導層更替（合法性與穩定同時 < 15 連續 2 季）
//   - 雙方：長期僵持（第 40 回合＝2036 年第 4 季結束時，依指標評分）
// TODO（docs/ENDINGS.md §1）：annexation、regime_collapse、intl_stabilization、mutual_ruin、negotiated_framework、surrender_without_war。
import { mainlineVerdict } from "./mainline.js";
import { country, addLog, ok, fail, MAX_TURN, quarterOf } from "./state.js";
import { styleScore } from "./party_style.js";
import { scheduleEvent } from "./events.js";

export const CN_COLLAPSE = { below: 15, turns: 2 };

const TW_TERM_END = {
  turnover: "總統選舉結果出爐，政黨輪替。你的政府將在交接後卸任；你留下的國防、經濟與兩岸關係狀態，成為下一任政府的起點。",
  recall: "罷免案通過，你被解除總統職務，由副總統繼任至原任期屆滿。民意以最直接的方式否決了這屆政府。",
  impeachment: "憲法法庭宣告彈劾成立，你被解除總統職務，由副總統繼任。憲政程序走完了，但社會的分裂與不信任不會隨判決消失。",
};

/** 寫入結局。已結束的遊戲不會被覆寫（同回合先發生者為準）。extra：例如 { continuable: true } */
export function endGame(S, id, title, text, extra = {}) {
  if (S.gameOver) return S.gameOver;
  const verdict = mainlineVerdict(S);
  S.gameOver = { id, title, text: verdict ? `${text}\n\n${verdict}` : text, turn: S.turn, recapList: (S.keyChoices ?? []).slice(-12), ...extra };
  S.pendingEvent = null;
  S.lastEvent = `${title}：${text}`;
  addLog(S, `【結局】${title}`);
  return S.gameOver;
}

/** 台灣總統任期提前或依選舉結束。reason：turnover／recall／impeachment */
export function endTaiwanTerm(S, reason) {
  const { score, grade } = gradeOf(S);
  const wartime = ["blockade", "war"].includes(S.phase);
  return endGame(S, `tw_term_end_${reason}`, wartime ? "戰時政權交接" : "任期結束", `${wartime ? "在封鎖與戰火下完成政權交接。" : ""}${TW_TERM_END[reason]}任內綜合評分 ${score}，評價：${grade}。`, { continuable: true, score, grade, caucusOption: reason === "turnover" });
}

/** 任期結束後選擇「以新任總統繼續」：結局記入 S.endingsSeen（最後可回顧），遊戲照常進行。 */
export function continueAsNewPresident(S) {
  if (!S.gameOver?.continuable) return fail("目前沒有可以繼續的結局。");
  (S.endingsSeen ??= []).push(S.gameOver);
  S.gameOver = null;
  if (S.politics?.president?.pending) { // 就職前是當選人：沒有行政權
    S.role = "president_elect";
    scheduleEvent(S, "trans_handover", 0);
    addLog(S, "你以總統當選人身分準備交接；就職前沒有行政權。");
    S.lastEvent = "身分：總統當選人。下一季就職後才能任命閣揆、調動軍隊與推動政策。";
    return ok();
  }
  addLog(S, "以新任總統的身分繼續執政。");
  S.lastEvent = "新任總統接手，政策從現有的局面繼續。";
  return ok();
}

/** 每回合結算時更新連續計數；中國政權連續 2 回合（季）合法性與穩定同時低於 15 → 領導層更替。 */
export function checkStreakEndings(S) {
  if (S.player !== "china") return null;
  const c = country(S);
  S.streaks.cnCollapse = c.legitimacy < CN_COLLAPSE.below && c.stability < CN_COLLAPSE.below ? S.streaks.cnCollapse + 1 : 0;
  if (S.streaks.cnCollapse < CN_COLLAPSE.turns) return null;
  return endGame(S, "cn_leadership_change", "領導層更替",
    "連續數月的治理失靈與社會不穩，讓黨內決定更換最高領導層。新的領導班子承諾「穩定壓倒一切」，你的路線被重新檢討。");
}

/** 長期僵持的評分（0–100）：玩家國家的綜合韌性，加上緊張度控制。 */
export function stalemateScore(S) {
  const c = country(S);
  const base = (c.gdp + c.stability + c.legitimacy + c.readiness + c.trade + c.approval + c.budget) / 7;
  const st = styleScore(S, c); // 執政風格：各黨重視的指標不同
  const core = st === null ? base : base * 0.5 + st * 0.5;
  return Math.round(core * 0.8 + (100 - S.tension) * 0.2);
}

const GRADES = [[70, "勝"], [55, "慘勝"], [40, "平"], [25, "敗"], [0, "慘敗"]];
export function gradeOf(S) {
  const score = stalemateScore(S);
  return { score, grade: GRADES.find(([min]) => score >= min)[1] };
}

export function checkTimeLimit(S) {
  if (S.turn < MAX_TURN) return null;
  const { score, grade } = gradeOf(S);
  const who = S.player === "taiwan" ? "台灣維持了實質自主，但問題沒有被解決，只是被延後。" : "兩岸沒有走向統一，也沒有爆發戰爭；壓力與誘因都還在桌上。";
  // 同樣是走到最後一季，依結局狀態給不同的標題與註記（避免每局都是同一個結局）
  const c = S.countries[S.player], att = S.crossStrait?.attitude ?? 50, warred = !!S.wartime?.warStart || !!S.wartime?.endedTurn;
  const [title, tail] = warred ? ["戰後的脆弱和平", "戰火雖停，重建與互信都還要很多年。"]
    : S.tension >= 70 ? ["劍拔弩張的僵局", "局勢始終在危機邊緣，任何誤判都可能點燃衝突。"]
    : S.tension < 35 && att >= 60 ? ["和緩共處的十年", "雙方找到管理分歧的方式，交流與溝通管道仍在運作。"]
    : c.gdp < 35 || c.stability < 35 ? ["疲憊的僵持", "對外沒有破局，但國內經濟與社會已經疲憊不堪。"]
    : ["長期僵持", ""];
  return endGame(S, "frozen_stalemate", title,
    `時間來到 ${S.year} 年第 ${quarterOf(S.month)} 季。${who}${tail}綜合評分 ${score}，評價：${grade}。`);
}
