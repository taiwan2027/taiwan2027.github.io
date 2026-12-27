// 對岸怎麼看你（台灣玩家）。四個值，每季一起算：
//   tone 你這一方的姿態（−100 強硬 … 100 和緩）：由你選過的選項與行動累積，在野也算。
//   wait 對岸願意等的程度（−60 … 80）：看誰執政、你的姿態、你有沒有管道。越高越不急著動手。
//   push 催談壓力（0–100）：對岸用談的、給的、催的。藍、白比綠高得多；答應與依賴讓它上升，拒絕讓它下降。
//   hard 總統連續幾季只有強硬、沒有給過台階或溝通。盟友支持會跟著掉，給一次台階就歸零。
import { country, addLog, applyEffects } from "./state.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { roleOf } from "./parliament.js";
import { scheduleEvent, lately, newlyDeclared } from "./events.js";
import { endGame } from "./endings.js";
import { extremeBrief } from "./extreme.js";
import { talkBacklash, moodShock } from "./yearlyPoll.js";

const clampN = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
/** 北京對執政黨的預設反應：對綠拒絕官方往來、改用施壓；對藍有黨對黨的前提可談；對白先觀望。 */
export const RULING = { hc: { wait: -31, press: 0.17 }, ca: { wait: -5, press: 0 }, xs: { wait: 0, press: 0 } };
/** 你帶領的黨：姿態有多少會被北京當真（channel）、催談壓力的底線（push）、每季被要求談統一的機率（ask）。 */
export const PARTY_TALK = { hc: { channel: 0.25, push: 8, ask: 0.03, tone: -10, opp: 0, watch: 0.1 }, ca: { channel: 0.5, push: 34, ask: 0.18, tone: 12, opp: 28, watch: 0.252 }, xs: { channel: 0.5, push: 26, ask: 0.13, tone: 10, opp: 0, watch: 0.26 } };
/** 在野黨能換到的耐心有上限：你可以傳話，不能替政府答應。 */
export const OUT_CAP = 20;
/** 在野黨在國會盯得緊，政府回應加壓時比較少失手：最多少 PARTY_TALK.watch，照這裡折算。
 *  在野黨什麼都沒做時也有的分量：席次本來就能質詢、審預算，黨際管道也一直都在；其餘看議事影響力。白色是關鍵少數，兩大黨都要找它，所以不必主動爭取也有全部的分量。 */
export const OPP_BASE = { hc: 0.85, ca: 0.85, xs: 1 };
const oppPull = (S) => { const base = OPP_BASE[partyOf(S)] ?? 0; return base + (1 - base) * ((S.caucus?.influence ?? 0) / 100); };
export const HARD = { ally: 4, ask: 6, war: 3, tone: -24, keep: 8 };
const MARK = { steps: 3, line_hot: 2, tacit: 2, line_cold: 1, nail: -3, provoke: -3 };
const FX = { "story.C": 1.5, "relations.china": 0.5, tension: -0.5, "story.W": -1 };
export const TALKS = ["tk_table", "tk_list", "tk_phrase", "tk_date"];
export const SIGN = { at: 72 };

const partyOf = (S) => S.goals?.party ?? S.politics.presidentParty;
export const stanceOf = (S) => (S.story.st ??= { rng: subSeed(Math.floor(S.story.rng ?? 1), "stance"), tone: PARTY_TALK[partyOf(S)]?.tone ?? 0, wait: 0, push: PARTY_TALK[partyOf(S)]?.push ?? 10, hard: 0, now: 0, asked: 0, last: -9 });

/** 一個選項或行動有多和緩（正）或多強硬（負）。 */
export function toneOf(x) {
  let v = (x.step ? 4 : 0) + (x.cs ?? 0) * 0.7;
  for (const m of x.marks ?? []) v += MARK[m] ?? 0;
  for (const [k, d] of Object.entries(x.effects ?? {})) v += d * (FX[k] ?? 0);
  return v;
}
export function stanceOn(S, x, ev) {
  if (!S.story) return;
  stanceOf(S).now += toneOf(x);
  const push = x.effects?.["story.push"] ?? 0;
  if (x.push) stanceOf(S).push = clampN(stanceOf(S).push + x.push);
  if (ev?.id?.startsWith("tk_") && push > 0) talkBacklash(S, push);
}

/** 有些決定本身就是姿態：宣布獨立、自己先開打算強硬，提議接受統一算和緩。做完以後照平常，每季往中間退。 */
export function stanceSet(S, tone) {
  if (!S.story) return;
  const t = stanceOf(S);
  t.tone = tone < 0 ? Math.min(t.tone, tone) : Math.max(t.tone, tone);
  if (t.tone <= HARD.tone) t.hot = S.turn; // 之後兩年內開打，盟友會說這場仗有一部分是台灣升級出來的
  if (indNow(S)) t.wait = Math.min(t.wait, IND_WAIT);
}
/** 宣布獨立以後，對岸最多只肯等這麼多，不管是哪一個黨執政。 */
const IND_WAIT = -30;
/** 宣布了獨立，還沒有站穩，也沒有收回去。 */
export const indNow = (S) => newlyDeclared(S) || !!(S.extreme?.independence && !S.extreme.independence.over);

/** 開戰機率的倍數：對岸越願意等越低。 */
export const waitMult = (S) => clampN(1 - (S.story.st?.wait ?? 0) / 70, 0.15, 1.9);
/** 開戰窗口的壓力門檻加減：不想等的時候，不必等壓力累積到頂。 */
export const waitGate = (S) => Math.round((S.story.st?.wait ?? 0) / 5);
/** 加壓得手的加減：綠執政時北京不談、只加壓。 */
export const pressBonus = (S) => {
  if (!S.story.st) return 0;
  const base = RULING[S.politics?.presidentParty]?.press ?? 0, p = partyOf(S);
  return roleOf(S) !== "caucus" ? base : base - oppPull(S) * (PARTY_TALK[p]?.watch ?? 0);
};
/** 這一季北京改用談的，不加壓：越願意等，越常這樣。 */
export const talksInstead = (S) => { const t = stanceOf(S); return nextFloatOf(t) < clampN(t.wait / 100, 0, 0.7); };
/** 這場仗是不是台灣長期強硬升級出來的：你執政時連續強硬，之後兩年內開打都算，下野也算。 */
export const provoked = (S) => S.turn - (S.story?.st?.hot ?? -99) <= HARD.keep;

/** 每季（storyTick 呼叫，在開戰判定之前）。 */
export function stanceTick(S, atWar) {
  const t = stanceOf(S), pid = partyOf(S), P = PARTY_TALK[pid] ?? PARTY_TALK.hc, pres = roleOf(S) === "president", n = t.now;
  t.now = 0;
  if (atWar) return;
  t.tone = Math.round(clampN(t.tone * 0.8 + clampN(n / 14, -1, 1) * 20, -100, 100) * 10) / 10 + 0; // + 0：避免 −0 存檔後變成 0
  if (!pres) t.hard = 0;
  else if (n >= 2) { if (t.hard >= HARD.ally) addLog(S, "你給了一次台階，盟友不再往後退。"); t.hard = 0; }
  else if (n <= -2) t.hard++;
  if (t.hard >= HARD.ally) {
    applyEffects(S, { "ally.usa.commit": -3, "ally.japan.commit": -2, "relations.usa": -1, "relations.japan": -1 });
    addLog(S, `連續 ${t.hard} 季只有強硬、沒有給過台階：盟友的承諾下降。`);
    if (t.hard === HARD.ask) scheduleEvent(S, "tk_exit", 0);
  }
  if (pres && (t.hard >= HARD.war || t.tone <= HARD.tone)) t.hot = S.turn;
  const target = (RULING[S.politics.presidentParty]?.wait ?? 0) + t.tone * P.channel + (pres ? 0 : oppPull(S) * P.opp); // 在野黨有管道、影響力大時，北京願意等它
  t.wait = Math.round(clampN(t.wait + clampN((pres ? target : Math.min(target, OUT_CAP)) - t.wait, -6, 6), -60, 80)) + 0;
  if (indNow(S)) t.wait = Math.min(t.wait, IND_WAIT);
  if (t.wait >= 28) S.story.P = Math.max(0, S.story.P - 1); // 願意等：統一壓力不再每季往上堆
  const dep = S.goals?.dep ?? 45, goal = P.push + Math.max(0, t.tone) * 0.3 + (pid === "hc" ? 0 : Math.max(0, dep - 55) * 0.5);
  t.push = Math.round(clampN(t.push + clampN(goal - t.push, -1.5, 1.5)) * 10) / 10;
  if (S.turn < 4) return;
  if (t.push >= SIGN.at && S.turn - (t.sign ?? -99) >= 8) { t.sign = S.turn; t.asked++; t.last = S.turn; scheduleEvent(S, "tk_sign", 0); return; }
  if (S.turn - t.last >= 2 && nextFloatOf(t) < P.ask * (0.7 + t.push / 100)) {
    const open = TALKS.filter((id) => id !== t.prev && (id !== "tk_date" || S.year >= 2030)), other = open.filter((id) => !lately(S, id, 8)), list = other.length ? other : open; // 兩年內談過的題目先放著
    t.prev = list[Math.floor(nextFloatOf(t) * list.length)]; t.last = S.turn; t.asked++;
    scheduleEvent(S, t.prev, 0);
  }
}

/** 簽下統一框架：要國會和民意都過得去，門檻與「接受統一安排談判」相同；過不了，付出的是民調、團結與信用。在野時政府不肯談就不成立。 */
export function signFrame(S) {
  if (roleOf(S) !== "president" && S.politics.presidentParty === "hc") { applyEffects(S, { "story.push": -20, approval: -2, stability: -3 }); return "你說可以談。總統府說，總統府沒有要談。黨部外面來了兩群人，喊的話剛好相反。"; }
  if (nextFloatOf(stanceOf(S)) >= extremeBrief(S, "accept_unification").chance / 100) {
    applyEffects(S, { legitimacy: -15, approval: -20, stability: -10, "story.push": -40 });
    moodShock(S, { ind: 5, uni: -2, tw: 4 });
    if (S.caucus) { S.caucus.momentum = Math.max(-5, S.caucus.momentum - 3); S.caucus.influence = Math.max(0, S.caucus.influence - 20); }
    return "文件送進國會那天，外面的人比選舉那天還多。沒有一個委員會願意排審查。簽了名的那一頁，被退回你的桌上。";
  }
  endGame(S, "annexation_accepted", "接受統一框架", "沒有一艘船開火。一份談了很多年的文件通過了，條文裡每一句單獨看都說得通。往來更方便了，外島的船照常開。後來每一次選舉可以談的事，比前一次少一項。避免了戰爭，代價是自主與制度，由下一代承擔。");
  return "你簽了。";
}

/** 給畫面。打過仗以後這四個值不再動，不顯示。 */
export function stanceView(S) {
  const t = S.story?.st;
  if (!t || S.wartime?.warStart) return null;
  const band = (v, a, b, w) => (v >= b ? w[2] : v >= a ? w[1] : w[0]);
  return { ...t, push: Math.round(t.push), waitText: band(t.wait, -10, 20, ["不想等", "還在看", "願意等"]), toneText: indNow(S) ? "你宣布了獨立" : `你的姿態${band(t.tone, -15, 15, ["偏強硬", "不特別強硬或和緩", "偏和緩"])}`,
    ruling: S.phase === "blockade" ? "船還圍在外面。北京不急著談，先看你撐得了多久。" : indNow(S) ? "你宣布獨立以後，北京不談了，能用的手段都往上加。" : { hc: "北京不和現在的政府往來，改用軍演和經濟手段施壓。", ca: "北京有黨對黨的管道，每一次見面都會提到前提。", xs: "北京用交流和議題拉攏，每一次都要一個表態。" }[S.politics?.presidentParty] ?? "",
    warn: t.hard >= HARD.ally ? `已經連續 ${t.hard} 季只有強硬、沒有給過台階，盟友的承諾每季下降。給一次台階或做一次兩岸溝通就會停。` : t.hard >= HARD.ally - 2 ? `已經連續 ${t.hard} 季只有強硬。再 ${HARD.ally - t.hard} 季，盟友會開始往後退。` : "" };
}
