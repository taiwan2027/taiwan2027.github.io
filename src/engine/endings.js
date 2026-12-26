// 最小結局系統。完整規格見 docs/ENDINGS.md；目前只實作：
//   - 台灣：任期結束（總統選舉政黨輪替／罷免通過／彈劾成立）
//   - 中國：領導層更替（合法性與穩定同時 < 15 連續 2 季）
//   - 雙方：長期僵持（第 56 回合＝2040 年第 4 季結束時，依整段歷程評分）
// 戰爭結局在 wartime.js；對岸政權壓力（cnPressure）的計算與連續計數在這裡。
// TODO（docs/ENDINGS.md §1）：annexation、regime_collapse 的完整版（後續分岔）、intl_stabilization、mutual_ruin、negotiated_framework、surrender_without_war。
import { mainlineVerdict } from "./mainline.js";
import { country, addLog, ok, fail, MAX_TURN, quarterOf } from "./state.js";
import { styleScore } from "./party_style.js";
import { scheduleEvent } from "./events.js";
import { continueAsCaucusLeader } from "./parliament.js";
import { partyVerdict, goalsView } from "./goals.js";
import { registerEnding } from "./register.js";
import { kmEnding } from "./kinmen.js";
import { cnText, cnAfter } from "./cnending.js";

export const CN_COLLAPSE = { below: 15, turns: 2 };
/** 對岸政權崩潰的門檻：第 turn 季以後，壓力 ≥ at 連續 quarters 季（docs/ENDINGS.md §2.2）。 */
export const CN_PRESSURE = { turn: 27, at: 32.5, quarters: 4, base: 17.5, span: 25, repel: 0.005 };
/** 中國政權壓力 0–100：沿用 §2 的權重，但只取台灣玩家局中會變動的三項（合法性與財政在背景模擬中是固定值）。 */
export const cnPressure = ({ countries: { china: c } }) => (0.25 * (100 - c.stability) + 0.2 * (100 - c.gdp) + 0.1 * (100 - c.approval)) / 0.55;

const TW_TERM_END = {
  turnover: "總統選舉結果出爐，政黨輪替。你的政府將在交接後卸任；你留下的國防、經濟與兩岸關係狀態，成為下一任政府的起點。",
  recall: "罷免案通過，你被解除總統職務，由副總統繼任至原任期屆滿。民意以最直接的方式否決了這屆政府。",
  impeachment: "憲法法庭宣告彈劾成立，你被解除總統職務，由副總統繼任。憲政程序走完了，但社會的分裂與不信任不會隨判決消失。",
};

/** 寫入結局。已結束的遊戲不會被覆寫（同回合先發生者為準）。extra：例如 { continuable: true } */
export function endGame(S, id, title, text, extra = {}) {
  if (S.gameOver) return S.gameOver;
  const party = partyVerdict(S, id); // 台灣：共同底線 → 該黨目標（goals.js）
  S.gameOver = { id, title, text: [text, extra.continuable ? "" : kmEnding(S, id), cnAfter(S, id), party?.text, mainlineVerdict(S, id)].filter(Boolean).join("\n\n"), turn: S.turn, recapList: (S.keyChoices ?? []).slice(-12).map((k) => ({ ...k, year: k.year ?? 2027 + Math.floor((k.turn - 1) / 4), quarter: k.quarter ?? ((k.turn - 1) % 4) + 1 })), ...extra };
  if (!extra.continuable) { const reg = registerEnding(S, id, title); if (reg) S.gameOver.register = reg; } // 誰在讀這本登記簿
  if (party) { S.gameOver.goals = goalsView(S, !extra.continuable); if (party.grade) S.gameOver.grade = party.grade; }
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
  if (S.gameOver.id === "tw_term_end_turnover") return fail("本黨敗選，你已不是總統；可轉任國會黨團領袖繼續，或就此收手。");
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
  if (S.player === "taiwan") S.streaks.cnPressure = cnPressure(S) >= CN_PRESSURE.at ? (S.streaks.cnPressure ?? 0) + 1 : 0;
  if (S.player !== "china") return null;
  const c = country(S);
  const fl = c.mem?.flags ?? {}; // 那頓沒有請你的晚飯（cx_dinner）
  if (fl.cn_oust != null) {
    const war = S.phase === "war", sea = war ? "當天晚上，前線收到的命令是「原地不動」。" : S.phase === "blockade" ? "外面的船，第三天開始一艘一艘往回走。" : "";
    return endGame(S, war ? "cn_war_leadership_change" : "cn_leadership_change", war ? "戰時領導層更替" : "領導層更替", fl.cn_oust_ill != null
      ? `你養病的那三個星期，名冊上空著的那一格被填好了。新的主位來看你，坐了二十分鐘，談的是枕頭。對台的方針寫著「保持不變」。${sea}他走了以後你才想起來，有一句話本來要告訴他：前面的人，要先叫回來吃飯。`
      : fl.cn_oust_elders != null
      ? `九個人都很客氣，紙上的字很大，方便你看。新的主位念了四分鐘，稱讚你這些年的工作。對台的方針寫著「保持不變」。${sea}你後來常想起那三位老人。他們在單子上寫的是「談談」，你請他們喝了三次茶。`
      : fl.cn_oust_self != null
      ? `你自己說累了。交接辦得很快，儀式四十分鐘，你坐在第一排。新的主位念稿子，念到「同志們」的時候，停下來看了你一眼。對台的方針寫著「保持不變」。${sea}你走出去的時候想，他們說的是哪一年的那一個方針。`
      : `那天早上你走進會議室，椅子已經換好了。新的主位稱讚了你這些年的工作，念了四分鐘。對台的方針寫著「保持不變」，沒有人說是哪一年的那一個。${sea}後來有人問，事前有沒有人跟你提過。沒有。那才是整件事最久的部分。`, war ? { recap: true } : {});
  }
  S.streaks.cnCollapse = c.legitimacy < CN_COLLAPSE.below && c.stability < CN_COLLAPSE.below ? S.streaks.cnCollapse + 1 : 0;
  if (S.streaks.cnCollapse < CN_COLLAPSE.turns) return null;
  if (S.phase === "war") return endGame(S, "cn_war_leadership_change", "戰時領導層更替", cnText(S, "hungry"), { recap: true });
  return endGame(S, "cn_leadership_change", "領導層更替", cnText(S, "failed"));
}

/** 長期僵持的評分（0–100）：玩家國家的綜合韌性，加上緊張度控制。 */
export function stalemateScore(S) {
  const c = country(S);
  const base = (c.gdp + c.stability + c.legitimacy + c.readiness + c.trade + c.approval + c.budget) / 7;
  const st = styleScore(S, c); // 執政風格：各黨重視的指標不同
  const core = st === null ? base : base * 0.5 + st * 0.5;
  return Math.round(core * 0.8 + (100 - S.tension) * 0.2);
}

/**
 * 台灣（主軸開啟時）的歷程評分：主軸 40 ＋ 窗口與危機 30 ＋ 最後國力 30。
 * 主軸看統一壓力壓得多低、最遠被逼到第幾幕、有沒有走上化解路線；窗口看每個窗口怎麼過（關窗 5、僥倖 2、開戰 0），再加上對岸加壓的受挫比例。
 */
export function scoreBreakdown(S) {
  const s = S.story, power = stalemateScore(S);
  if (!s) return null;
  const actPts = { 1: 18, 2: 14, 3: 8, 4: 0 }[s.maxAct] ?? 0;
  const story = Math.max(0, Math.min(40, Math.round((100 - s.P) * 0.3 + actPts + (s.resolved ? 8 : 0) - (s.warBy ? 10 : 0))));
  const ws = Object.values(s.windows ?? {});
  const winPts = ws.length ? ws.reduce((a, w) => a + (w.state === "closed" || w.how === "step" ? 5 : w.how === "luck" ? 2 : 0), 0) / (ws.length * 5) : 0.5;
  const presses = s.wins + s.fails;
  const crisis = Math.round(winPts * 20 + (presses ? s.fails / presses : 0.5) * 10) - (s.warBy ? 10 : 0);
  const rows = [
    ["主軸", Math.max(0, story), 40, `最遠到第 ${s.maxAct} 幕，統一壓力 ${s.P}${s.resolved ? "，走上化解路線" : ""}${s.warBy ? "，爆發戰爭" : ""}`],
    ["窗口與危機", Math.max(0, crisis), 30, `${ws.length} 個窗口中關窗 ${ws.filter((w) => w.state === "closed" || w.how === "step").length} 個；對岸加壓受挫 ${s.fails}／${presses} 次`],
    ["最後國力", Math.round(power * 0.3), 30, `經濟、穩定、合法性、戰備等綜合 ${power}`],
  ];
  return { total: rows.reduce((a, r) => a + r[1], 0), rows };
}

const GRADES = [[70, "勝"], [55, "慘勝"], [40, "平"], [25, "敗"], [0, "慘敗"]];
export function gradeOf(S) {
  const score = scoreBreakdown(S)?.total ?? stalemateScore(S);
  return { score, grade: GRADES.find(([min]) => score >= min)[1] };
}
/** 結局畫面用：逐項列分。 */
export const breakdownText = (S) => scoreBreakdown(S)?.rows.map(([k, v, max, why]) => `${k} ${v}／${max}（${why}）`).join("；") ?? "";

/** 中國開局走到 2040 年底、沒有打仗時的幾種樣子：先看家裡，再看會議室，最後看海峽。 */
const GOAL_LEFT = 68; // 急迫感還在這個數字以上：目標年還掛在牆上
export function chinaRest(S, c = country(S)) {
  const s = S.cn, r = c.relations.taiwan;
  if (!s) return null;
  if (S.tension >= 70) return ["劍拔弩張的僵局", "海面上天天有船，會議室裡天天有人問是不是今天。十四年裡沒有打起來，靠的是每一次都有人多等了一分鐘。"];
  if (c.gdp < 35 || c.stability < 35) return ["疲憊的僵持", "對外沒有破局。家裡的人已經很久沒有聽見好消息，也很久沒有人問他們想聽什麼。"];
  if (s.V <= 32) return ["漂亮的報表", "每一份報告都很好看，海面上也沒有出事。只是已經沒有人說得出，是從哪一年開始不準的。"];
  if (s.W >= GOAL_LEFT) return ["目標年還掛在牆上", "海面上沒有打起來。那個年份還寫在每一份文件的第一頁，每一季都有人問一次。你把答案又往後推了一季。"];
  if (S.tension < 36 && r >= 62) return ["和緩共處的年代", "兩邊找到一種過日子的辦法：電話有人接，船照開。沒有解決的那一條，還留在原來的那一頁。"];
  if (r <= 35) return ["沒有人說話的海峽", "沒有打仗，也沒有往來。兩邊的窗口都還在，只是很久沒有人坐在裡面。"];
  return ["長期僵持", "門沒有關上，也沒有人走過來。兩邊都說時間在自己這一邊，說了十四年。"];
}

export function checkTimeLimit(S) {
  if (S.turn < MAX_TURN) return null;
  const score = gradeOf(S).score, own = gradeOf(S).grade, grade = partyVerdict(S, "frozen_stalemate")?.grade ?? (S.phase === "war" && own === "勝" ? "慘勝" : own); // 台灣的評價看該黨目標；歷程分數是參考
  const who = S.player === "taiwan" ? "台灣維持了實質自主，但問題沒有被解決，只是被延後。" : "兩岸沒有走向統一，也沒有爆發戰爭；壓力與誘因都還在桌上。";
  // 同樣是走到最後一季，依結局狀態給不同的標題與註記（避免每局都是同一個結局）
  const c = S.countries[S.player], att = S.crossStrait?.attitude ?? 50, warred = !!S.wartime?.warStart || !!S.wartime?.endedTurn;
  const fighting = S.phase === "war";
  const own2040 = S.player === "china" && !fighting && !warred ? chinaRest(S, c) : null; // 中國開局：沒有打仗的十四年，也有好幾種樣子
  const [title, tail] = fighting ? ["戰爭未止", "2040 年底，仗還在打。這不是結束，只是故事說到這裡。傷亡、物資與疲憊每一季都在增加，停火的條件還沒有談成。"]
    : warred ? ["戰後的脆弱和平", "戰火雖停，重建與互信都還要很多年。"]
    : S.story?.km?.expand && S.story.km.state === "zone" ? ["金門模式", "原本只適用一座島的九條，現在是全台灣和對岸談判的草案。每一條都寫著暫時，也都寫著得延長。選舉照常舉行，能由選舉決定的事比以前少了一些。"]
    : S.story?.resolved ? ["談判框架", "各方都不完全滿意，靠第三方保證撐著這個框架；後續風險仍在。"]
    : own2040 ? own2040
    : S.tension >= 70 ? ["劍拔弩張的僵局", "局勢始終在危機邊緣，任何誤判都可能點燃衝突。"]
    : S.tension < 35 && att >= 60 ? ["和緩共處的年代", "雙方找到管理分歧的方式，交流與溝通管道仍在運作。"]
    : c.gdp < 35 || c.stability < 35 ? ["疲憊的僵持", "對外沒有破局，但國內經濟與社會已經疲憊不堪。"]
    : ["長期僵持", ""];
  if (S.player === "china") return endGame(S, "frozen_stalemate", title, `時間來到 ${S.year} 年第 ${quarterOf(S.month)} 季。${fighting ? cnText(S, "unfinished") : warred ? cnText(S, "truce") : `兩岸沒有統一，也沒有打仗。${tail}`}\n\n綜合評分 ${score}，評價：${grade}。`);
  return endGame(S, "frozen_stalemate", title,
    `${fighting ? "" : `時間來到 ${S.year} 年第 ${quarterOf(S.month)} 季。`}${warred ? "" : who}${tail}綜合評分 ${score}，評價：${grade}。${breakdownText(S) ? `\n\n評分明細：${breakdownText(S)}。` : ""}`);
}

/** 任期結束後的預設接續：本黨敗選只能轉任黨團領袖；罷免、彈劾或同黨交接由繼任者接手。 */
export const continueAfterTerm = (S) => (S.gameOver?.caucusOption ? continueAsCaucusLeader(S) : continueAsNewPresident(S));
