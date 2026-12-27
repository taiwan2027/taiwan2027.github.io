// 金門（docs/SCRIPT.md 增補篇己）：甲線被封鎖與佔領、乙線和平示範區。只在台灣玩家的局運作，一局最多走一條，2028 年第四季以前不發生。
// 失去金門不等於遊戲結束，每一步都還能回頭。玩家看不到這裡的數值，只看得到場次與結局。
import { subSeed, nextFloatOf } from "./rng.js";
import { quarterOf, addLog, applyEffects, recordChoice, mem } from "./state.js";
import { scheduleEvent, EVENT_MAP } from "./events.js";
import { roleOf } from "./roles.js";
import { findMark, stamp } from "./ledger.js";
import { levels } from "./story.js";
import { startWar } from "./wartime.js";

const FIRST = 2028 * 4 + 4;
/** 頻率（遊戲設計）：start 每季開始的機率＝k × 風險；next 走到下一幕的基本機率（再減掉選項擋住的分量）。 */
export const KM = { a: { k: 0.052, next: [0.88, 0.94] }, b: { k: 0.03, next: [0.76, 0.83] }, risk: [0.17, 1.4], wait: 2, back: 0.06 };
export const KM_STATE = { normal: "正常", blockade: "被封鎖", held: "對岸實際控制", zone: "和平示範區（雙重治理）", back: "已收回" };
/** 在野時政府怎麼選（依執政黨）；沒有寫的照 1。 */
const GOV_PICK = { hc: { km_a1: 0, km_a2: 3, km_a3: 1, km_b1: 2, km_b2: 1, km_b3: 0 }, ca: { km_a1: 2, km_a2: 2, km_a3: 2, km_b1: 1, km_b2: 2, km_b3: 1 }, xs: { km_a1: 1, km_a2: 2, km_a3: 1, km_b1: 0, km_b2: 0, km_b3: 2 } };

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const nowQ = (S) => S.year * 4 + quarterOf(S.month);
export const drawKm = (seed) => ({ rng: subSeed(seed, "kinmen"), line: null, step: 0, at: 0, state: "normal", end: null, hold: 0, heart: 0, dep: 0, guard: 0 });
const kmOf = (S) => (S.story.km ??= drawKm(S.story.rng));

/** 金門民心（信不信中央）、對岸依賴（水電交通）、金門防務：從登記簿與全國水準算出來，再加上這條線裡的選擇。 */
export function kmLevels(S) {
  const k = kmOf(S), lv = levels(S), has = (m, v) => (findMark(S, m) ? v : 0);
  return {
    heart: clamp(48 + has("dongyu_back", 12) - has("dongyu_quiet", 10) + has("drill", 5) + (lv.U - 50) * 0.4 + k.heart),
    dep: clamp(52 + ((S.goals?.dep ?? 45) - 45) * 0.5 + (S.year - 2027) + has("depend", 8) - has("granary", 6) + k.dep),
    guard: clamp(30 + lv.R * 0.3 + has("drill", 6) + has("disperse", 6) - has("crew", 8) + k.guard),
    lv,
  };
}
/** 風險（夾在 KM.risk 之間：再平靜也不是零，再緊張也有上限）：甲線看緊張、金門防務、外部支持與北礁有沒有默認；乙線看統一與催談壓力、民心、依賴、內部團結。 */
export function kmRisk(S, line) {
  const { heart, dep, guard, lv } = kmLevels(S), s = S.story;
  return clamp(line === "a" ? (S.tension - 35) / 40 + (55 - guard) / 40 + (55 - lv.S) / 60 + (findMark(S, "tacit") ? 0.4 : 0)
    : (s.P - 25) / 40 + ((s.st?.push ?? 20) - 20) / 50 + (52 - heart) / 40 + (dep - 52) / 40 + (52 - lv.U) / 60, KM.risk[0], KM.risk[1]);
}
export const kmIs = (S, key) => { const k = S.story?.km; return !!k && (k.state === key || k.end === key || k.line === key || (!!k.over && key === `over${k.step}`)); };

function send(S, k) {
  const id = `km_${k.line}${k.step}`, role = roleOf(S);
  k.at = S.turn; k.hold = 0;
  if (role === "president") return scheduleEvent(S, id, 0);
  const c = GOV_PICK[S.politics.presidentParty]?.[id] ?? 1, gov = (S.story.gov ??= {});
  gov[id] = c; stamp(S, EVENT_MAP[id], c, "gov");
  for (const a of EVENT_MAP[id].choices[c].acts ?? []) if (a.type === "km") { const t = kmAct(S, a); if (t) addLog(S, t); }
  if (role === "caucus") scheduleEvent(S, `opp_${id}`, 0);
}
function enter(S, k) {
  k.step++;
  if (k.line === "a" && k.step === 2) { k.state = "blockade"; addLog(S, "對岸宣布金門周圍是「檢疫區」，船班、航班與海纜都中斷。"); }
  if (k.line === "a" && k.step === 3) { k.state = "held"; recordChoice(S, "金門：對岸實際控制"); addLog(S, "金門的港口與機場由對岸人員接管，沒有發生炮擊。"); applyEffects(S, { approval: -5, stability: -4, tension: 5, "story.P": 3 }); }
  if (k.line === "b" && k.step === 3) { k.state = "zone"; recordChoice(S, "金門：和平示範區開始運作"); addLog(S, "金門縣政府公布「和平示範區」協議。中央沒有授權，協議在法律上無效，對岸的協勤人員已經上岸。"); applyEffects(S, { legitimacy: -3, stability: -2, "story.P": 3 }); }
  send(S, k);
}
const back = (S, k, text) => { k.state = "back"; recordChoice(S, "金門：已收回"); addLog(S, text); };

/** 選項的動作：hold 擋住下一幕的分量；heart／dep／guard 改變金門；war 引發交火的機率；end 第三幕怎麼收。 */
export function kmAct(S, a) {
  if (!S.story) return "";
  const k = kmOf(S), r = () => nextFloatOf(k);
  k.hold += a.hold ?? 0;
  for (const x of ["heart", "dep", "guard"]) k[x] += a[x] ?? 0;
  if (a.war && r() < a.war) { fight(S); return "第三天凌晨，外海有一艘船先開了火。兩邊都說是對方。"; }
  if (!a.end || k.end) return "";
  const { heart, lv } = kmLevels(S);
  k.end = a.end;
  if (a.end === "retake") {
    const won = r() < clamp(0.15 + (lv.R - 50) / 200 + (lv.S - 50) / 400, 0.08, 0.35);
    fight(S);
    if (won) { back(S, k, "金門的港口在第九天收回，代價寫在名單上。戰爭沒有因此停下來。"); return "港口在第九天收回來了。沒有人慶祝，因為仗已經不只在金門。"; }
    return "船隊在外海停了下來，過不去。仗已經不只在金門。";
  }
  if (a.end === "recall") {
    if (r() < clamp(0.5 + (heart - 50) / 80 + (lv.U - 50) / 150, 0.15, 0.9)) { back(S, k, "中央收回金門縣政府越權簽下的協議，對岸協勤人員離島。"); return "協勤人員在第十二天搭船離開。港口的老人問，以後誰幫他提行李。"; }
    applyEffects(S, { tension: 6, stability: -3 });
    return "縣府收到公文，沒有照辦。協勤的人還在港口，只是換了一種背心。";
  }
  if (a.end === "vote") { k.vote = S.turn + 2; return "日期訂在半年後。"; }
  if (a.end === "ratify") k.ratified = S.turn;
  return "";
}
function fight(S) { S.story.warBy = "kinmen"; startWar(S, "escalation"); }

/** 剛排進來就圍海或開戰，那一幕沒有演到：退回前一步，等海面平靜了再來。政府代為決定的已經算數，不退；第三幕已經發生，也不退。 */
function unsent(S, k) {
  const id = `km_${k.line}${k.step}`, m = mem(S);
  if (!k.line || k.step > 2 || k.state !== "normal" || k.over || m.seen[id] || S.story.gov?.[id] != null) return;
  m.queue = m.queue.filter((q) => q.event !== id);
  k.step--; k.at = S.turn; k.hold = 0;
  if (!k.step) k.line = null;
}
/** 每季（storyTick 呼叫，在開戰判定之前）。 */
export function kmTick(S, atWar) {
  const k = kmOf(S);
  if (S.phase === "war" || S.phase === "blockade") unsent(S, k);
  if (atWar || S.phase === "war" || S.phase === "blockade" || nowQ(S) < FIRST) return;
  const r = nextFloatOf(k), wait = S.turn - k.at;
  if (!k.line) {
    if (S.story.resolved && S.tension < 40) return; // 已經坐上談判桌
    const pa = KM.a.k * kmRisk(S, "a"), pb = KM.b.k * kmRisk(S, "b");
    if (r < pa + pb) { k.line = r < pa ? "a" : "b"; enter(S, k); }
    return;
  }
  if (k.step < 3 && !k.over) {
    if (wait < KM.wait) return;
    if (r < clamp(KM[k.line].next[k.step - 1] + (kmRisk(S, k.line) - 1) * 0.15 - k.hold, 0.03, 0.97)) return enter(S, k);
    k.over = true;
    if (k.state === "blockade") k.state = "normal";
    const role = roleOf(S), id = { president: `km_${k.line}_end`, caucus: `opp_km_${k.line}_end` }[role];
    if (id) scheduleEvent(S, id, 0); // 沒有走到底，也要有下文
    else addLog(S, k.line === "a" ? "金門外海的海警退回原來的巡查次數。補給船照班表進港，水壓回到平常。" : "金門與對岸的共同方案停在紙上。橋的那一頭還是欄杆。");
    return;
  }
  if (k.step < 3) return;
  if (!k.end) { if (wait >= KM.wait) k.end = k.line === "a" ? "protest" : "dual"; return; } // 沒有人回答：拖成現狀
  if (k.vote === S.turn) {
    if (r < clamp(0.9 - Math.max(0, S.story.P - 40) / 120, 0.4, 0.95)) back(S, k, "全國性公投否決金門和平示範區，縣政府撤回協議，對岸協勤人員離島。");
    else { applyEffects(S, { legitimacy: -3, "story.P": 4 }); addLog(S, "全國性公投沒有否決示範區。法律上領土沒有變更，示範區照常運作。"); }
    return;
  }
  if (k.state !== "held" && k.state !== "zone") return;
  if (wait % 4 === 0) { // 金門之後，下一個是哪裡
    applyEffects(S, k.state === "held" ? { "story.P": 1, tension: 2 } : { "story.P": 1, "story.push": 3 });
    addLog(S, k.state === "held" ? "澎湖的船長說，最近海面上多了幾艘沒看過的船。" : "對岸官方媒體把「金門模式」寫進年度報導，後面接的是「也適用於其他地方」。");
  }
  if (k.ratified && S.story.P >= 45 && S.turn - k.ratified >= 8 && !k.expand) { k.expand = true; recordChoice(S, "示範區成為全台灣的談判框架"); addLog(S, "對岸提議以金門示範區為範本，和全台灣談同一份框架。"); }
  const lv = levels(S);
  if (["talk", "dual"].includes(k.end) && S.story.P < 40 && lv.C >= 45 && r < KM.back) back(S, k, k.end === "talk" ? "談了很多輪以後，對岸人員分三批離開金門。公報上寫的是「任務完成」。" : "金門縣議會以一票之差撤回示範區章程，對岸協勤人員離島。");
}

const END_TEXT = {
  normal: "金門：水照樣從兩邊來，兵照樣站在那裡。觀光客問，哪一面旗子是真的。賣麵的人說，都是真的，麵要不要加蛋。",
  fighting: "金門：仗沒有打到這裡，也沒有放過這裡。船班還沒有恢復。賣麵的人每天早上把椅子放下來，晚上再放上去。",
  warred: "金門：仗沒有打到這裡，也沒有放過這裡。船班停了很久，水先恢復，船後來才來。賣麵的人把招牌擦乾淨，等第一個客人。",
  eased: "金門：那一年的水壓，後來有人做成一張圖，掛在水廠的牆上。線往下掉，又回來。圖的旁邊沒有寫是誰讓它回來的。",
  blockade: "金門：檢疫區還沒有撤。島上的人學會看水壓過日子，早上兩個小時，先裝滿浴缸。",
  held: "金門：對岸的人還在港口。法律上什麼都沒有變，選票上還印著金門縣，寄過去的那一箱原封退了回來。",
  zone: "金門：兩種臂章在同一個港口值班。有人說這是和平的樣子，有人說這是不見了的樣子。兩種人住在同一條街。",
  back: "金門：人和旗子都回來了。港口的欄杆換過新的，舊的那一段留著，上面有兩種漆。",
};
/** 結局後面的金門段落。 */
export function kmEnding(S, id) {
  const k = S.story?.km;
  if (!k) return "";
  const won = ["war_rival_sues_for_peace", "war_regime_collapse_rival"].includes(id);
  if (won && ["held", "zone", "blockade"].includes(k.state)) k.state = "back"; // 仗打完，對岸撤走
  if (/annex|submission/.test(id)) return "";
  return END_TEXT[k.state !== "normal" ? k.state : S.phase === "war" && !won ? "fighting" : S.wartime?.warStart ? "warred" : k.line ? "eased" : "normal"];
}
