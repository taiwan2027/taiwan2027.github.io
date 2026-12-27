// 中華民國憲政運作（玩家為台灣時啟用）。
// 依據（全國法規資料庫，查證 2026-12-15；逐條對照見 docs/EVENTS.md）：
//   憲法增修條文第 2 條（總統任期、緊急命令、解散立法院、罷免、彈劾）、第 3 條（行政院長任命、覆議、不信任案）、
//   第 4 條（立法院 113 席、領土變更、彈劾）、第 12 條（修憲）；憲法第 39、43、49 條；
//   立法院職權行使法第 15、32–41、44、44-1 條；憲法訴訟法第 30、68–76 條；總統副總統選舉罷免法第 70–77 條。
// 抽象化：1 回合 = 1 個月；法定的「72 小時」「10 日」等短期程序在同一回合內處理；政黨皆為虛構板塊。
// 本模組使用 S.politics.rng（獨立串流），不消耗 S.rng。
import { LY, PARTIES, PARTY_IDS, START } from "../data/politics.js";
import { country, addLog, applyEffects, ok, fail, MONTHS_PER_TURN } from "./state.js";
import { nextFloatOf, gaussOf, subSeed } from "./rng.js";
import { endTaiwanTerm } from "./endings.js";
import {
  absMonth, nowAbs, absToYM, T, electSeats, simulateVote, courtConvicts, recallVotePasses, atLeast,
} from "./constitution.js";
import { newReferendumState, referendumTick, citizenInitiative } from "./referendum.js";
import { doctrinePartyBias } from "./doctrine.js";
import { pushRebuild, setPlan } from "./postwar.js";
import { warElectionAct, warPhaseAct, warTalksAct, warGaugeAct, warElectionCheck } from "./wartime.js";
import { CMD_START } from "../data/war_command.js";
import { startHandover } from "./party_style.js";
import { reportResult, pollGap, shareRows, splitWhy } from "./election_report.js";
import { storyVoteBonus } from "./story.js";
import { drawTurnout } from "./turnout.js";
import { signFrame } from "./stance.js";
import { kmAct } from "./kinmen.js";
import { shiftProcurement } from "./military_brief.js";
import { dissolveCoalition, inCoalition, CO_VOTE, unityBonus, roleOf, playerParty, caucusAfterElection, caucusAfterInauguration, billStance, returnToOpposition, addBoost, UNITY_START, enterCoalition } from "./parliament.js";
import { ownGov } from "./roles.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ymAbs = (ym) => absMonth(ym.year, ym.month);
/** 選舉日期依真實時程推算（待查證，見 docs/EVENTS.md）：總統就職 5 月 → 第 44 個月（1 月）改選；立法院 2 月就職 → 第 47 個月（1 月）改選。 */
export const PRES_ELECTION_OFFSET = 44, LY_ELECTION_OFFSET = 47;
/** 縣市首長與議員選舉：2030 年 11 月起每 4 年（待查證）。 */
export const LOCAL_FIRST = { year: 2030, month: 11 }, LOCAL_COUNTIES = 22;
/** 每季的機率 = 月機率 × MONTHS_PER_TURN（近似）。 */
const perTurn = (pMonth) => Math.min(1, pMonth * MONTHS_PER_TURN);
export const PREMIER_STANCES = {
  ruling: { label: "本黨資深人士", hint: "黨內整合較順，但在野黨不買單" },
  crossparty: { label: "跨黨派人選", hint: "降低與國會的摩擦，但黨內有雜音" },
  technocrat: { label: "專業文官", hint: "摩擦小幅降低，政治動員力較弱" },
};

export function initPolitics(S, seed) {
  return {
    rng: subSeed(seed, "politics"),
    presidentParty: START.presidentParty,
    president: { termStart: ymAbs(START.presidentTermStart), termsServed: 1, personNo: 1, pending: null },
    premier: { no: 1, since: ymAbs(START.premierSince), stance: "ruling", vacant: false, vacantTurn: null, ncBarUntil: 0, appointedTurn: -1 },
    ly: {
      status: "sitting", termStart: ymAbs(START.lyTermStart), termNo: 1, seats: { ...START.seats },
      breakdown: structuredClone(START.breakdown), pending: null, snapElectionAbs: null, speaker: START.speaker,
    },
    martialLaw: false,
    local: { nextAbs: absMonth(LOCAL_FIRST.year, LOCAL_FIRST.month), last: null }, // 縣市首長選舉
    emergency: null,       // { kind, issuedTurn, ratified: null | true }
    dissolveWindow: null,  // { turn }：不信任案通過後 10 日內的解散窗口
    nc: null,              // 待表決的不信任案 { filedTurn, signers }
    impeachment: null,     // { filedTurn, dueTurn } 憲法法庭審理中
    recall: null,          // { voteTurn } 立法院通過後等待全民投票
    lobby: 0, campaignBoost: 0,
    unity: UNITY_START, whip: -1, bill: null, billsDone: [], coalition: null, // v0.5 P2：黨內團結、法案、聯合政府
    budgetDeadlock: 0, dissolutions: 0, lastVote: null, lastElection: null,
    chronicle: [], refAftermath: null,
    referendum: newReferendumState(),
  };
}

/** v2 → v3 遷移用：以目前狀態補上憲政資料。 */
export const migratePolitics = (S) => initPolitics(S, S.rng);

const P = (S) => S.politics;
const taiwan = (S) => S.player === "taiwan";
const queue = (S, id, delay = 0) => S.countries.taiwan.mem.queue.push({ event: id, due: S.turn + delay });
const queued = (S, id) => S.countries.taiwan.mem.queue.some((q) => q.event === id);
const unqueue = (S, ids) => { const m = S.countries.taiwan.mem; m.queue = m.queue.filter((q) => !ids.includes(q.event)); };

export { note as civicNote };
function note(S, text) {
  const p = P(S);
  p.chronicle.unshift({ turn: S.turn, year: S.year, month: S.month, text });
  p.chronicle = p.chronicle.slice(0, 60);
  addLog(S, text);
}

export const partyName = (id) => PARTIES[id]?.name ?? id;
const seatsOf = (S, id) => P(S).ly.seats[id] ?? 0;

// ───────── 府院會關係 ─────────
/** 各黨對行政部門的立場（−1 敵對 … +1 支持）。 */
export function alignment(S, party) {
  return clampN(baseAlignment(S, party) + (party === P(S).presidentParty ? 0 : doctrinePartyBias(S, party)), -1, 1);
}
function baseAlignment(S, party) {
  const p = P(S), c = country(S);
  if (party === p.presidentParty) return 1;
  if (p.coalition?.partners.includes(party)) return clampN(0.3 + p.coalition.stability / 150, 0.3, 0.9); // 聯合政府夥伴
  const bonus = { ruling: 0, crossparty: 0.3, technocrat: 0.12 }[p.premier.stance] ?? 0;
  if (party === "xs") return clampN((c.approval - 58) / 45 - 0.1 + bonus, -1, 1);
  if (party === "ot") return clampN((c.approval - 48) / 70 + bonus * 0.5, -1, 1);
  return clampN(-0.9 + bonus, -1, 1); // 另一個主要政黨
}

/** 願意連署／提案反對行政部門的席次（立場 ≤ −minHostility）。except：這一黨不算。 */
export function oppositionSeats(S, minHostility = 0.2, except = null) {
  return PARTY_IDS.reduce((a, p) => a + (p !== except && alignment(S, p) <= -minHostility ? seatsOf(S, p) : 0), 0);
}
/** 你帶著在野黨團：要不要連署、投哪一邊，由你決定，不能替你投。回傳你的黨；不是在野就是 null。 */
const askedParty = (S) => (roleOf(S) === "caucus" && !ownGov(S) ? S.caucus?.party ?? null : null);

/** 府會摩擦度 0–100：少數政府、民意低、預算僵局、緊急命令都會升高。 */
export function govFriction(S) {
  const p = P(S), c = country(S), ruling = seatsOf(S, p.presidentParty);
  const stance = { ruling: 4, crossparty: -10, technocrat: -5 }[p.premier.stance] ?? 0;
  const f = 30 + (ruling < T.reconsiderMaintain ? 18 + (T.reconsiderMaintain - ruling) * 0.8 : -10)
    + (50 - c.approval) * 0.5 + p.budgetDeadlock * 8 + stance + (p.emergency ? 5 : 0);
  return Math.round(clampN(f, 0, 100));
}

// ───────── 條件讀取（事件的 { "pol": ... }）─────────
export const POL_FIELD_KEYS = [
  "lySeatsRuling", "lySeatsOpposition", "lyMajority", "divided", "dissolveWindow", "canDissolve", "lyDissolved", "dissolutions",
  "presTerms", "presMonths", "lyMonthsToElection", "premierMonths", "emergency", "martialLaw", "budgetDeadlock", "friction",
  "ncBar", "ncPending", "ncKey", "ncAlone", "inCo", "coAge", "coStable", "coLeft", "refActive", "refPassed", "refFailed",
  "refCross", "refSign", "refVote",
];

export function dissolutionStatus(S) {
  const p = P(S);
  if (!taiwan(S)) return { ok: false, reason: "此機制僅適用於台灣。" };
  if (p.ly.status !== "sitting") return { ok: false, reason: "立法院已經解散。" };
  if (!p.dissolveWindow) return { ok: false, reason: "僅能在立法院通過對行政院長的不信任案後十日內解散立法院（憲法增修條文第 2 條第 5 項）。" };
  if (p.martialLaw) return { ok: false, reason: "戒嚴期間不得解散立法院（憲法增修條文第 2 條第 5 項）。" };
  if (p.emergency) return { ok: false, reason: "緊急命令生效期間不得解散立法院（憲法增修條文第 2 條第 5 項）。" };
  return { ok: true, reason: "" };
}

/** 對岸會公開反對的公投題目：現況、國號、領土、協議要不要複決。能源和兵役不算，兩岸已經談好的安排也不算。 */
const BEIJING_MINDS = new Set(["status_quo_reaffirm", "national_title_amendment", "territory_clause_amendment", "cross_strait_agreement_review"]);
export function polFields(S) {
  const p = P(S), now = nowAbs(S), pp = p.presidentParty, ruling = seatsOf(S, pp);
  const props = p.referendum.proposals, running = props.filter((x) => !["voted", "abandoned", "rejected"].includes(x.stage));
  return {
    lySeatsRuling: ruling,
    lySeatsOpposition: oppositionSeats(S),
    lyMajority: ruling >= T.reconsiderMaintain ? 1 : 0,
    divided: ruling >= T.reconsiderMaintain ? 0 : 1,
    dissolveWindow: p.dissolveWindow ? 1 : 0,
    canDissolve: dissolutionStatus(S).ok ? 1 : 0,
    lyDissolved: p.ly.status === "dissolved" ? 1 : 0,
    dissolutions: p.dissolutions,
    presTerms: p.president.termsServed,
    presMonths: now - p.president.termStart,
    lyMonthsToElection: p.ly.termStart + LY_ELECTION_OFFSET - now,
    premierMonths: now - p.premier.since,
    emergency: p.emergency ? 1 : 0,
    martialLaw: p.martialLaw ? 1 : 0,
    budgetDeadlock: p.budgetDeadlock,
    friction: govFriction(S),
    ncBar: now < p.premier.ncBarUntil ? 1 : 0,
    ncPending: p.nc ? 1 : 0,
    ncKey: ncMath(S).key ? 1 : 0, ncAlone: ncMath(S).gap <= 0 ? 1 : 0,
    inCo: inCoalition(S) ? 1 : 0, coAge: inCoalition(S) ? S.turn - p.coalition.since : 0, coStable: inCoalition(S) ? p.coalition.stability : 0, // 你的黨在別人的內閣裡：有沒有、幾季了、穩不穩
    coLeft: inCoalition(S) || S.story?.coEnd == null ? 99 : S.turn - S.story.coEnd, // 離開內閣幾季了（沒有入過閣、還在裡面：99）
    refActive: running.length,
    refCross: running.filter((x) => BEIJING_MINDS.has(x.template)).length, refSign: running.filter((x) => x.stage !== "announced").length, refVote: running.filter((x) => x.stage === "announced").length, // 北京會出聲的題目、還在連署、已經排定投票日
    refPassed: props.filter((x) => x.result?.pass).length,
    refFailed: props.filter((x) => x.result && !x.result.pass).length,
  };
}

// ───────── 行政院長 ─────────
/** 總統任命行政院長（不須立法院同意；增修條文第 3 條第 1 項）。也用於「更換閣揆」（任免無須副署，第 2 條第 2 項）。 */
export function appointPremier(S, stance = "ruling") {
  if (!taiwan(S)) return fail("此機制僅適用於台灣。");
  const p = P(S);
  if (!PREMIER_STANCES[stance]) return fail("無效的人選類型。");
  if (p.premier.appointedTurn === S.turn && !p.premier.vacant) return fail("本回合已任命過行政院長。");
  p.premier = { no: p.premier.no + 1, since: nowAbs(S), stance, vacant: false, vacantTurn: null, ncBarUntil: 0, appointedTurn: S.turn };
  if (stance === "crossparty") applyEffects(S, { legitimacy: 1 });
  note(S, `總統任命新任行政院長（${askedParty(S) ? PREMIER_STANCES[stance].label.replace("本黨", "執政黨") : PREMIER_STANCES[stance].label}），任命無須立法院同意、無須副署。`);
  return ok({ toast: `已任命行政院長：${PREMIER_STANCES[stance].label}` });
}

// ───────── 不信任案與解散立法院 ─────────
const NC_EVENTS = ["tw_nc_filed", "tw_nc_passed", "opp_nc_vote", "opp_nc_hold"];
/** 待表決的不信任案：提案那一邊幾席、還差幾票、加上你夠不夠（你在野時）。 */
export function ncMath(S) {
  const p = P(S), me = askedParty(S), they = p.nc?.signers ?? 0, mine = me ? seatsOf(S, me) : 0, gap = T.noConfidencePass - they;
  return { they, mine, gap, with: they + mine, key: !!me && gap > 0 && they + mine >= T.noConfidencePass };
}
function maybeFileNoConfidence(S) {
  const p = P(S), now = nowAbs(S);
  if (p.ly.status !== "sitting") return;
  if (p.nc || p.dissolveWindow || p.premier.vacant || now < p.premier.ncBarUntil) return;
  if (now - p.ly.termStart < 2 || now - p.premier.since < 6) return; // 新閣揆上任半年內不再提（遊戲節奏：避免每季倒閣洗版）
  const me = askedParty(S), sum = (ids) => ids.reduce((a, id) => a + seatsOf(S, id), 0);
  const foes = PARTY_IDS.filter((id) => id !== me && alignment(S, id) <= -0.2); // 你在野：只有另一個在野黨自己湊得齊連署才會提，本黨要不要跟由你決定
  if (sum(foes) < T.noConfidenceSigners) return;
  const f = govFriction(S);
  if (f < 50) return;
  if (nextFloatOf(p) < perTurn(0.015 + (f - 50) * 0.004)) {
    const big = foes.filter((id) => !SMALL.has(id)), by = !me && sum(big) >= T.noConfidenceSigners ? big : foes, signers = sum(by); // 大黨自己湊得齊，小黨就沒有簽名，表決時再看
    p.nc = { filedTurn: S.turn, signers, [me ? "by" : "signed"]: by };
    p.lobby = 0;
    queue(S, roleOf(S) !== "caucus" ? "tw_nc_filed" : ownGov(S) ? "opp_nc_hold" : "opp_nc_vote");
    note(S, `${askedParty(S) ? "另一個在野黨" : "在野黨團"}對行政院長提出不信任案（連署 ${signers} 人，門檻 ${T.noConfidenceSigners} 人）。依法 72 小時後、48 小時內記名投票。`);
  }
}

/** 開票的那一句（你在國會時接在結果後面，依這一局表決過幾次輪流）。 */
const NC_PASS = ["開票：贊成 {yes}、反對 {no}，過了。行政院長當天晚上交出識別證，總統沒有解散國會。", "贊成 {yes}、反對 {no}。過了，院長室的燈八點就關了。", "{yes} 比 {no}，又倒了一個內閣。議場外面在下雨，記者的傘全是同一種顏色。"];
const NC_FAIL = ["開票：贊成 {yes}、反對 {no}，差 {gap} 票。一年之內，不能再對同一位院長提。", "贊成 {yes}、反對 {no}，還是差 {gap} 票。提案的人把計票單摺好，放進口袋。", "{yes} 比 {no}，差 {gap} 票。院長坐在原來的位子，把水喝完才站起來。"];
/** 你坐在別人的內閣裡：投贊成就是退出；不領票傷感情；投反對算是守住（parliament.js 的 CO_VOTE）。 */
function partnerVoted(S, mine) {
  if (mine === "yes") return dissolveCoalition(S, "你的黨團投下贊成票，部長當天搬出辦公室");
  const co = P(S).coalition;
  if (co) co.stability = clampN(co.stability + (CO_VOTE[mine] ?? 0), 0, 100);
}
/** 小黨：沒有連署的案子，投不投看這次談得怎麼樣。 */
const SMALL = new Set(["xs", "ot"]);
/** 去協商過的不信任案：對方至少有這麼多人那天沒有到場。 */
const ABSENT = 4;
/** 倒閣是記名投票，黨團一起投：執政黨和夥伴反對，連署的黨贊成；沒有連署的小黨看這次談得怎麼樣，談不攏就不領票。
 *  likely：照各黨的傾向和協商的結果，這次過不過。談成了，對方缺席的人剛好讓它過不了。 */
function blocVote(S, leaning, me, mine, likely) {
  const p = P(S), n = { yes: 0, no: 0, skip: 0 };
  for (const id of PARTY_IDS) {
    const small = SMALL.has(id) && !(p.nc.by ?? p.nc.signed)?.includes(id);
    n[id === me ? { yes: "yes", no: "no" }[mine] ?? "skip" : leaning[id] <= 0 ? "no" : small && !likely ? "skip" : "yes"] += p.ly.seats[id] ?? 0;
  }
  const over = n.yes - T.noConfidencePass, away = !p.lobby ? 0 : Math.min(n.yes, likely ? Math.min(ABSENT, Math.max(0, over)) : Math.max(ABSENT, over + 1));
  return { yes: n.yes - away, no: n.no, skip: n.skip + away };
}
/** 不信任案表決：全體 1/2（57 席）以上贊成才通過。mine：你在野時怎麼投（yes 贊成、no 反對、其餘＝不領票；null 是沒有問到你）。 */
export function resolveNoConfidence(S, mine = null) {
  const p = P(S), me = askedParty(S), inCo = !!me && inCoalition(S), asked = mine !== null;
  if (!p.nc) return fail("目前沒有待表決的不信任案。");
  if (inCo && !asked) mine = "no"; // 沒有問到你：坐在內閣裡的黨，照例投反對
  const leaning = {}, seats = { ...p.ly.seats };
  for (const id of PARTY_IDS) {
    const base = -alignment(S, id);
    const w = SMALL.has(id) ? 1 : 0.4; // 主要政黨黨紀嚴，協商說服效果較小
    leaning[id] = id === p.presidentParty ? -1 : p.nc.by?.includes(id) ? 1 : clampN(base - p.lobby * w, -1, 1);
  }
  if (me) { leaning[me] = mine === "yes" ? 1 : -1; if (mine !== "yes" && mine !== "no") seats[me] = 0; }
  const v = blocVote(S, leaning, me, mine, simulateVote(p, seats, leaning).yes >= T.noConfidencePass);
  const passed = v.yes >= T.noConfidencePass, k = p.ncDone ?? 0, skip = v.skip ? `、未領票 ${v.skip}` : "";
  p.lastVote = { kind: "noConfidence", yes: v.yes, no: v.no, skip: v.skip, need: T.noConfidencePass, total: v.yes + v.no, passed, turn: S.turn, label: "不信任案" };
  p.nc = null; p.lobby = 0; p.ncDone = k + 1;
  if (inCo && asked) partnerVoted(S, mine);
  const said = (passed ? NC_PASS : NC_FAIL)[k % 3].replace("{yes}", v.yes).replace("{no}", v.no).replace("{gap}", T.noConfidencePass - v.yes);
  if (passed && roleOf(S) === "caucus") { // 要不要解散國會是總統的權限；這裡的總統不解散，下一季另派院長
    p.premier.vacant = true; p.premier.vacantTurn = S.turn;
    applyEffects(S, { stability: -1, approval: -1 });
    note(S, `不信任案表決：贊成 ${v.yes}、反對 ${v.no}${skip}（需 ${T.noConfidencePass} 票），通過。行政院長辭職，總統沒有解散立法院。`);
    return ok({ passed: true, message: said });
  }
  if (passed) {
    p.premier.vacant = true; p.premier.vacantTurn = S.turn; // 閣揆應於十日內辭職，並得呈請總統解散立法院
    p.dissolveWindow = { turn: S.turn };
    applyEffects(S, { stability: -1, approval: -1 });
    note(S, `不信任案表決：贊成 ${v.yes}、反對 ${v.no}${skip}（需 ${T.noConfidencePass} 票），通過。行政院長應於十日內提出辭職；總統得於十日內諮詢立法院長後宣告解散立法院。`);
    return ok({ passed: true, chain: "tw_nc_passed" });
  }
  p.premier.ncBarUntil = nowAbs(S) + 12; // 未通過：一年內不得對同一行政院長再提（增修條文第 3 條）
  applyEffects(S, { legitimacy: 1 });
  note(S, `不信任案表決：贊成 ${v.yes}、反對 ${v.no}${skip}（需 ${T.noConfidencePass} 票），未通過；一年內不得對同一行政院長再提。`);
  return ok({ passed: false, ...(roleOf(S) === "caucus" && { message: said }) });
}
/** 依法七十二小時後就要表決：那一季沒有輪到開會決定的，照程序表決完，不會拖到下一位院長、下一任總統。 */
function settleNoConfidence(S) {
  const p = P(S);
  if (!p.nc || p.nc.filedTurn >= S.turn || p.ly.status !== "sitting") return;
  unqueue(S, NC_EVENTS);
  const r = resolveNoConfidence(S);
  if (r.chain) queue(S, r.chain);
}

/** 解散立法院。須在不信任案通過後十日內、經諮詢立法院長；戒嚴或緊急命令期間不得解散。 */
export function dissolveLegislature(S) {
  const st = dissolutionStatus(S);
  if (!st.ok) return fail(st.reason);
  const p = P(S);
  p.ly.status = "dissolved";
  p.ly.pending = null; // 解散使既有的任期更替作廢
  p.ly.snapElectionAbs = nowAbs(S) + 1; // 六十日內改選（法定上限）；以 1 回合（約 30 日）近似
  p.dissolveWindow = null;
  p.dissolutions++;
  applyEffects(S, { stability: -2, tension: 1 });
  note(S, `總統諮詢立法院長（${partyName(p.ly.speaker)}籍；諮詢不具拘束力）後，宣告解散立法院。六十日內舉行立法委員選舉，新任期重新起算；新國會就職前視同休會。`);
  return ok({ chain: "tw_snap_campaign" });
}

// ───────── 選舉 ─────────
/** 選民怎麼打執政黨的分數（各 −1 到 1）：兩岸看緊張度、有沒有往來、一年內有沒有封鎖或開戰；內政看民調、財政、民生、內閣有沒有出事。
 *  縣市長與立委選舉用同一套。land 是一面倒的程度：兩邊同時很好（正）或同時很差（負）才不是 0，只有一邊差不會；沒有另外擲骰。 */
export const MOOD = { good: 0.547, bad: 0.42 };
export function rulingMood(S) {
  const c = country(S), p = P(S), one = (v) => clampN(v, -1, 1), seen = (id) => S.turn - (c.mem.seen[id]?.turn ?? -99) <= 4;
  const shock = ["blockade", "war"].includes(S.phase) || (S.mood?.ev ?? []).some((x) => S.turn - x.t <= 4 && ["對岸封鎖", "開戰"].includes(x.title));
  const parts = { 民調: one((c.approval - 48) / 40), 財政: one((c.budget - 50) / 40), 民生: one((Math.min(c.gdp, c.trade, c.stability) - 58) / 30), 內閣: seen("cabinet_scandal") ? -1 : p.premier?.vacant ? -0.5 : one((c.legitimacy - 70) / 30) };
  const low = Object.keys(parts).sort((a, b) => parts[a] - parts[b])[0];
  const cross = one((36 - S.tension) / 45 + ((S.crossStrait?.attitude ?? 50) - 50) / 100 + (c.relations.china - 65) / 100 - (shock ? 0.35 : 0));
  const home = one(parts.民調 * 0.55 + parts.財政 * 0.15 + parts.民生 * 0.15 + parts.內閣 * 0.15);
  return { cross, home, low, land: landOf(cross, home) };
}
export const landOf = (cross, home) => Math.max(0, Math.min(cross, home) - MOOD.good) - Math.max(0, Math.min(-cross, -home) - MOOD.bad);
/** 選後一兩句話：這個結果是兩岸情勢還是內政造成的。 */
function moodWhy(mood, big) {
  const g = (v) => (v > 0.15 ? 1 : v < -0.15 ? -1 : 0), x = g(mood.cross), h = g(mood.home), LOW = { 民調: "政府做的事說服不了人", 財政: "錢花到哪裡去了", 民生: "店面和薪水", 內閣: "內閣一直出事" }[mood.low];
  const a = x > 0 ? "兩岸這一年平穩，選民沒有拿它來罰執政黨。" : x < 0 ? "兩岸情勢緊張，投票所外面，大家先談的是船和警報。" : "", b = h > 0 ? "內政交得出成績，替執政黨守住不少地方。" : h < 0 ? `內政拖累執政黨，選民講得最多的是${LOW}。` : "";
  return `${a}${b}${big && mood.land ? (mood.land < 0 ? "兩件事一起壞，連基本盤都走了。" : "兩件事一起好，連對手的老地盤都換了人。") : ""}` || "兩岸和內政都普通，多數地方照原來的基本盤投。";
}
/** 立委選舉：兩岸與內政把地方選區的票往執政黨推或往外推（百分點），推走的票給另一個大黨（地方組織比較完整）。不設變動上限；一面倒時才會大起大落。
 *  單一政黨 85 席以上平均約 15% 是指定的遊戲設計，要調就調 slope（越大越常發生）。 */
export const LY_WIND = { cross: 7, home: 4, slope: 112 };
function localShift(shares, pp, mood) {
  const s = Math.max(-shares[pp], LY_WIND.cross * mood.cross + LY_WIND.home * mood.home + LY_WIND.slope * mood.land), rival = pp === "hc" ? "ca" : pp === "ca" ? "hc" : shares.hc > shares.ca ? "hc" : "ca";
  return { ...shares, [pp]: shares[pp] + s, [rival]: Math.max(0, shares[rival] - s) };
}
/** 上一屆的得票（開局用）：地方選區的基本盤從這裡算。 */
const START_SHARES = { hc: 44, ca: 42, xs: 10, ot: 4 };
function electionShares(S, snap, noise = true) {
  const p = P(S), c = country(S), t = c.polls.truth, pp = p.presidentParty;
  const sh = {};
  for (const id of PARTY_IDS) sh[id] = Math.max(0.5, t["vote_" + id] + (noise ? gaussOf(p) * 2 : 0));
  if (snap) { // 解散後的改選：民意低迷時執政黨承擔更多責任
    const blame = (50 - c.approval) * 0.08;
    sh[pp] -= blame;
  }
  sh[pp] += p.campaignBoost;
  for (const id of PARTY_IDS) sh[id] += localMachine(S, id); // 地方執政版圖的組織戰力
  const mine = roleOf(S) === "caucus" ? S.caucus.party : pp; // 黨團團結與黨團表現 → 玩家所屬政黨
  sh[mine] += unityBonus(S) + (roleOf(S) === "caucus" ? S.caucus.momentum * 0.5 + (S.caucus.boost ?? 0) : 0) + storyVoteBonus(S); // 選前案件累積的群體支持
  for (const id of PARTY_IDS) sh[id] = Math.max(0.5, sh[id]);
  const sum = PARTY_IDS.reduce((a, id) => a + sh[id], 0);
  for (const id of PARTY_IDS) sh[id] = (sh[id] * 100) / sum;
  return sh;
}

function reanchorOpinion(S, shares) {
  const t = country(S).polls.truth;
  for (const id of PARTY_IDS) t["vote_" + id] = 0.3 * t["vote_" + id] + 0.7 * shares[id];
}

/** 陳怡君以無黨籍選上東嶼那一區：她那一席要算進「其他」，從你以外最大的那個黨來。 */
function islandSeat(S, seats, breakdown) {
  const m = S.countries.taiwan?.mem, a = m?.seen.arc_hai_4?.choice, b = m?.seen.opp_f_hai?.choice, on = (f) => f in m.flags;
  if (!S.goals || seats.ot > 0 || !(a === 0 || a === 1 && on("yijun_in") || b === 0 || b === 1 && !on("dongyu_seat") || b === 2)) return;
  const from = ["hc", "ca", "xs"].filter((id) => id !== playerParty(S) && breakdown[id][0] > 0).sort((x, y) => breakdown[y][0] - breakdown[x][0])[0];
  if (!from) return;
  breakdown[from][0]--; seats[from]--; breakdown.ot[0]++; seats.ot++;
}

export function holdLegislativeElection(S, snap) {
  const p = P(S), ly = p.ly, to = S.story ? drawTurnout(S, snap ? "snap" : "pres") : null, shares = withTurnout(electionShares(S, snap), to), mood = S.goals ? rulingMood(S) : null, { seats, breakdown, local } = mood ? electSeats(shares, p.lastElection?.shares ?? START_SHARES, localShift(shares, p.presidentParty, mood)) : electSeats(shares);
  islandSeat(S, seats, breakdown);
  p.campaignBoost = 0; if (S.caucus) S.caucus.boost = 0;
  reanchorOpinion(S, shares);
  const pp = p.presidentParty;
  const line = PARTY_IDS.map((id) => `${PARTIES[id].short}${seats[id]}`).join("、");
  p.lastElection = { kind: snap ? "snap" : "regular", turn: S.turn, shares, seats, ...(mood && { ruling: pp, cross: mood.cross, home: mood.home }) };
  const mine = playerParty(S), maj = seats[mine] >= T.reconsiderMaintain, top = S.goals && PARTY_IDS.find((id) => seats[id] >= T.amendQuorum);
  if (S.story) S.story.seatNews = { n: seats[mine], d: seats[mine] - (ly.seats[mine] ?? 0) };
  reportResult(S, { title: snap ? "解散改選結果" : "立法委員選舉結果", rows: shareRows(shares, seats, to ? to.pct / 100 : turnoutOf(S, snap ? 0.6 : 0.68), mood && local), turnout: snap ? to : null, gap: pollGap(S, shares, mine, "政黨票"),
    impact: (mood ? moodWhy(mood, ["hc", "ca", "xs"].some((id) => Math.abs(seats[id] - (ly.seats[id] ?? 0)) > 30)) : "") + splitWhy(shares, seats) + (maj ? `${PARTIES[mine].short}取得過半，法案與預算較易通過。` : `${PARTIES[mine].short}未過半，需協商或組聯合政府。`) + (top ? `${PARTIES[top].short}有 ${seats[top]} 席，達到全體立委的四分之三：自己就能在立法院通過修憲案的提出，公告半年後仍要公民複決。` : ""),
    next: maj ? ["推動優先法案", "鞏固黨內團結"] : ["到「國會與政黨」協商聯合政府", "調整法案優先順序"] });
  if (["peace", "crisis"].includes(S.phase ?? "peace") && !queued(S, "cs_election_reaction") && S.turn - (S.countries.taiwan.mem.seen.cs_election_reaction?.turn ?? -99) > 3) queue(S, "cs_election_reaction"); // 選後對岸表態（兩岸政治線）
  if (snap) {
    ly.seats = seats; ly.breakdown = breakdown; ly.status = "sitting"; ly.termStart = nowAbs(S); ly.termNo++; ly.snapElectionAbs = null;
    note(S, `解散後的立法委員選舉結果：${line}（總統所屬${PARTIES[pp].short}${seats[pp] >= T.reconsiderMaintain ? "取得過半" : "未過半"}）。選舉結果確認後十日內新國會自行集會，任期重新起算。`);
    queue(S, "tw_post_election_cabinet");
  } else {
    ly.pending = { seats, breakdown, startAbs: ly.termStart + LY.termMonths };
    note(S, `立法委員選舉結果：${line}（總統所屬${PARTIES[pp].short}${seats[pp] >= T.reconsiderMaintain ? "取得過半" : "未過半"}）；新國會二月一日就職。`);
  }
}

function seatPendingLegislature(S) {
  const ly = P(S).ly, pend = ly.pending;
  ly.seats = pend.seats; ly.breakdown = pend.breakdown; ly.termStart = pend.startAbs; ly.termNo++; ly.pending = null;
  P(S).nc = null; unqueue(S, NC_EVENTS); // 屆期不連續：上一屆沒有表決的不信任案不再處理
  note(S, "新一屆立法院就職，任期 4 年。");
}

/** 政黨輪替時，新政府的支持率至少從這裡開始。 */
const HONEYMOON = 45;
/** 總統大選的競爭（百分點）：現任連任優勢；同黨每多連續執政一任的疲乏；你領先時對手會動員追上多少；選情的不確定性。 */
export const RACE = { incumbent: 4.5, fatigue: 3, rally: { hc: 0.88, ca: 0.99, xs: 1 }, rallyMax: 40, swing: 4, coStep: 0.5, coMax: 1.5, doubt: 0.7 };
/** 中國玩家的台灣大選沿用原本的規則（沒有玩家在經營台灣政黨）。 */
const NPC_RACE = { incumbent: 1.5, fatigue: 0, rally: { hc: 0.89, ca: 0, xs: 0 }, rallyMax: 0, swing: 3 };
const raceOf = (S) => (S.goals ? RACE : NPC_RACE);
/** 各黨大選得分（還沒加不確定性）與對手動員追回的百分點。 */
function raceScore(S, shares) {
  const p = P(S), pr = p.president, pp = p.presidentParty, me = playerParty(S), R = raceOf(S), score = {};
  for (const id of ["hc", "ca", "xs"]) {
    const edge = id !== pp ? 0 : (pr.termsServed < 2 ? R.incumbent : 0) - ((pr.partyTerms ?? pr.termsServed) - 1) * R.fatigue; // 現任者可競選連任（任期 4 年、連選得連任一次）
    // 白色沒有執政紀錄；參加聯合政府每撐一季，選民就多一點把總統交給它的信心
    const record = id === "xs" && me === "xs" && pp !== "xs" ? Math.min(RACE.coMax, (S.goals?.co?.q ?? 0) * RACE.coStep) - RACE.doubt : 0;
    score[id] = shares[id] + edge + record;
  }
  const rival = Object.keys(score).filter((id) => id !== me).sort((a, b) => score[b] - score[a])[0];
  const rally = Math.min(R.rallyMax, Math.max(0, score[me] - score[rival]) * R.rally[me]); // 壓倒性領先時追不完
  score[rival] += rally;
  return { score, me, rival, rally };
}
/** 本黨下次總統大選的黨內推估勝率 0–1（依目前民意、輔選、執政疲乏與對手動員）。 */
export function raceOutlook(S) {
  const { score, me, rival, rally } = raceScore(S, electionShares(S, false, false));
  const chance = Object.keys(score).filter((id) => id !== me).reduce((a, id) => a / (1 + Math.exp((-1.7 * (score[me] - score[id])) / (Math.SQRT2 * Math.hypot(RACE.swing, 2)))), 1);
  return { chance, rivalName: PARTIES[rival].short, rally };
}

export function holdPresidentialElection(S) {
  const p = P(S), pr = p.president, pp = p.presidentParty, shares = electionShares(S, false);
  const { score, rival, rally } = raceScore(S, shares);
  const to = S.story ? drawTurnout(S, "pres") : null; // 投票率與立委選舉同一天、同一個數字
  for (const id of Object.keys(score)) score[id] += gaussOf(p) * raceOf(S).swing + (to?.shift[id] ?? 0);
  const winner = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
  let next;
  if (winner === pp && pr.termsServed < 2) next = { party: winner, termsServed: pr.termsServed + 1, personNo: pr.personNo };
  else next = { party: winner, termsServed: 1, personNo: pr.personNo + 1 };
  pr.pending = { ...next, startAbs: pr.termStart + LY.termMonths };
  const msg = winner === pp && pr.termsServed < 2 ? "現任總統連任" : winner === pp ? "現任總統任期屆滿（連選得連任一次），由同黨新人當選" : `政黨輪替：${PARTIES[winner].name}當選`;
  note(S, `總統選舉結果：${msg}；新任期將於 3 個月後開始。`);
  const mine = playerParty(S), sum = Object.values(score).reduce((a, b) => a + Math.max(0, b), 0), sh = Object.fromEntries(PARTY_IDS.map((id) => [id, ((Math.max(0, score[id] ?? 0)) * 100) / sum]));
  reportResult(S, { title: "總統選舉結果", rows: shareRows(sh, null, to ? to.pct / 100 : turnoutOf(S, 0.72)), turnout: to, gap: pollGap(S, sh, mine) + (rally >= 1 ? `；你選前領先，${PARTIES[rival].short}全力動員追回約 ${Math.round(rally)} 個百分點` : ""), lead: msg,
    impact: winner === mine ? "本黨贏得總統大選，3 個月後就職。" : roleOf(S) === "caucus" ? "本黨未勝選，你以黨團身分繼續影響國會。" : `本黨敗選，3 個月後交出行政權${S.goals?.chair ? "；你回到在野黨主席的位置，遊戲繼續" : ""}。`,
    next: winner === mine ? ["規劃就職與人事", "延續或調整政策路線"] : ["以黨團身分監督", "重建黨內與地方基本盤"] });
  pr.pending.mandate = to && (to.pct < to.low ? "low" : to.pct > to.high ? "high" : null);
  if (pr.pending.mandate && ["president", "caucus"].includes(roleOf(S))) queue(S, `to_after_${pr.pending.mandate}`);
  if (winner === mine) queue(S, "side_elec_honeymoon", 1); else if (roleOf(S) === "caucus") { if (!S.countries.taiwan.mem.seen.opp_e_after) queue(S, "opp_e_after"); queue(S, "opp_party_review", 1); } else if (!S.goals?.chair) queue(S, "side_party_purge", 1); // 黨主席敗選由 returnToOpposition 排檢討，不重複排
  // 選舉支線：勝選蜜月期／敗選黨內清算
  if (["peace", "crisis"].includes(S.phase ?? "peace") && !queued(S, "cs_election_reaction") && S.turn - (S.countries.taiwan.mem.seen.cs_election_reaction?.turn ?? -99) > 3) queue(S, "cs_election_reaction"); // 選後對岸表態（兩岸政治線）
  if (roleOf(S) === "caucus") caucusAfterElection(S, winner);
  else if (winner !== pp && S.goals?.chair) returnToOpposition(S); // 黨主席開局的玩家：敗選就回到在野，不結束遊戲
  else if (winner !== pp) endTaiwanTerm(S, "turnover");
}

/** 投票率過低或過高時的得票增減（百分點），加完再換回百分比。 */
function withTurnout(shares, to) {
  if (!to) return shares;
  for (const [id, d] of Object.entries(to.shift)) shares[id] = Math.max(0.5, shares[id] + d);
  const sum = PARTY_IDS.reduce((a, id) => a + shares[id], 0);
  for (const id of PARTY_IDS) shares[id] = (shares[id] * 100) / sum;
  return shares;
}
/** 中國玩家的台灣選舉用的投票率：基準值，加上緊張情勢（危機時更多人出來投票）與小幅隨機。 */
const turnoutOf = (S, base) => Math.min(0.85, base + (S.tension ?? 40) / 1000 + gaussOf(P(S)) * 0.015);

/** 政黨輪替那天兩邊怎麼說 [往交流或加碼靠, 往另一邊靠, 差不多]：平時、圍海或打仗時、停火兩年內。 */
const TURNOVER_CN = {
  calm: ["北京釋出善意，暫停部分軍機擾台，邀請新政府重啟對話，但要求先表態「一中」框架。", "北京批評新政府「挾洋謀獨」，軍演與灰色地帶施壓隨之升高。", "北京表示「聽其言、觀其行」，暫不改變對台部署。"],
  hot: ["北京說，換了人，條件可以再談一次。外面的船沒有退。", "北京說，換誰都一樣，外面的船不會因為一場選舉就走。", "北京沒有評論，外面的船也沒有動。"],
  truce: ["北京說，願意跟新政府談通航和重建，但要求先表態「一中」框架。", "北京提醒新政府，停火協議還在，每一句話都會有人記下來。", "北京表示「聽其言、觀其行」，停火線兩邊暫時沒有變化。"],
};
const TURNOVER_US = {
  calm: ["華府歡迎新政府加強防衛，國會隨即提出新的軍售與訓練合作。", "華府公開表示「關切」，擔心台灣在安全上搭便車，軍售審查變慢。", "華府表示將與新政府維持既有合作。"],
  hot: ["華府當天就跟新政府通了電話，彈藥照原來的時程送。", "華府公開說支持不變，私下問新政府打算守多久。", "華府說，他們支持的是台灣，不是哪一個政黨。"],
  truce: ["華府歡迎新政府接著把防衛補回來，彈藥的清單重新排了順序。", "華府公開表示「關切」，擔心停火以後台灣就鬆了下來。", "華府說，停火以後講好的合作，一樣一樣照做。"],
};
/** 政黨輪替後的對外政策轉向：依兩黨的立場差，改變兩岸緊張、對中對美關係與主軸壓力，並寫一份說明。 */
function turnoverImpact(S, from, to) {
  const a = PARTIES[from].ideology, b = PARTIES[to].ideology;
  const dx = b.exchange - a.exchange, ds = b.sovereignty - a.sovereignty, du = b.usRelations - a.usRelations, dd = b.defense - a.defense;
  const fx = { tension: Math.round(ds * 3 - dx * 2), "relations.china": Math.round(dx * 3 - ds * 3), "relations.usa": Math.round(du * 3 + dd), "story.C": Math.round(dx), "story.P": Math.round(ds * 2 - dx) };
  applyEffects(S, fx);
  S.countries.taiwan.mem.flags.power_turnover = S.turn; queue(S, "sl_turnover_100", 1); queue(S, "sl_turnover_own", 1); // 劇情片段：新政府路線一季後落地，相關事件優先接續
  const t = S.wartime?.truceAt, now = ["blockade", "war"].includes(S.phase) ? "hot" : t != null && S.turn - t <= 8 ? "truce" : "calm", pick = (v, x) => x[v > 0 ? 0 : v < 0 ? 1 : 2];
  const china = pick(dx - ds, TURNOVER_CN[now]), us = pick(du + dd, TURNOVER_US[now]);
  const sg = (v) => (v > 0 ? `+${v}` : `${v}`);
  reportResult(S, { title: `政黨輪替：${PARTIES[to].name}上台`, lead: `${PARTIES[from].short} → ${PARTIES[to].short}`,
    rows: [["兩岸交流", b.exchange > a.exchange ? "放寬" : b.exchange < a.exchange ? "收緊" : "大致不變"], ["主權論述", b.sovereignty > a.sovereignty ? "更強調主權" : b.sovereignty < a.sovereignty ? "淡化主權爭議" : "大致不變"],
      ["國防與對美", dd + du > 0 ? "加碼" : dd + du < 0 ? "降溫" : "大致不變"], ["兩岸緊張", sg(fx.tension)], ["對中關係", sg(fx["relations.china"])], ["對美關係", sg(fx["relations.usa"])]],
    gap: "", impact: `${china}${us}`, next: ["觀察對岸下一步", "調整國策與內閣"] });
  note(S, `政黨輪替：${PARTIES[to].name}執政。${china}${us}`);
}

function inaugurate(S) {
  const p = P(S), pr = p.president, nx = pr.pending, changedParty = nx.party !== p.presidentParty, newPerson = nx.personNo !== pr.personNo, from = p.presidentParty;
  if (S.goals) pr.partyTerms = nx.party !== p.presidentParty ? 1 : (pr.partyTerms ?? pr.termsServed) + 1; // 同黨連續執政第幾任（執政疲乏）
  p.recall = null; unqueue(S, ["tw_recall_filed", "opp_x_rc_days"]); // 罷免的是上一任：新任期開始就不再進行
  if (newPerson) { p.impeachment = null; p.tried = null; unqueue(S, ["tw_impeachment_filed"]); } // 換了人：針對前一位的彈劾也不再進行
  if (changedParty) { p.nc = null; p.dissolveWindow = null; unqueue(S, NC_EVENTS); } // 前一個內閣總辭：不信任案失去對象
  pr.termStart = nx.startAbs; pr.termsServed = nx.termsServed; pr.personNo = nx.personNo; pr.pending = null;
  if (S.role === "president_elect") { S.role = "president"; addLog(S, "就職典禮完成：你正式就任總統，取得行政權。"); }
  p.presidentParty = nx.party;
  S.countries.taiwan.mem.flags.inaugurated = S.turn; // 劇情線：就職後對岸試探
  if (newPerson) applyEffects(S, { approval: 3, legitimacy: 2 });
  if (changedParty && S.goals) applyEffects(S, { approval: Math.max(0, HONEYMOON - country(S).approval) }); // 蜜月期：新執政黨不必背前任的低支持度
  if (nx.mandate) applyEffects(S, nx.mandate === "low" ? { approval: -2, legitimacy: -3 } : { legitimacy: 3, stability: -2, "story.W": 2 }); // 投票率過低：民意基礎薄；過高：授權強，國會也更對立
  if (changedParty) (p.past ??= []).push({ party: from, turn: S.turn }); // 下台的執政黨：畫像和「同一個政府」的場次會讀
  if (changedParty) { p.premier.vacant = true; p.premier.vacantTurn = S.turn; queue(S, "tw_post_election_cabinet"); }
  if (changedParty && inCoalition(S)) note(S, "總統換了人，聯合政府跟著結束。你們的部長把辦公室交出去，紙箱搬回黨部。");
  if (changedParty) p.coalition = null;
  if (changedParty && roleOf(S) === "president") startHandover(S);
  if (changedParty) turnoverImpact(S, from, nx.party);
  note(S, `新任期總統就職${changedParty ? "（執政黨輪替，須任命行政院長）" : ""}。`);
  caucusAfterInauguration(S);
}

// ───────── 縣市首長選舉（22 縣市各有基本盤，加上全國風向與地方變數）─────────
/** 各縣市基本盤（示意，不對應真實縣市；正值偏綠、負值偏藍，百分點）。依據與校準見 docs/REALITY.md 第三節。 */
const COUNTY_BASE = [24, 21, 18, 16, 13, 7, 5, 3, 1, 0, -1, -3, -4, -6, -8, -10, -14, -16, -18, -20, -22, -25];
/** 白色較有機會的都會縣市（加分）與無黨籍有實力的縣市（勝選機率）；鍵是上表的位置。 */
const CITY = { 7: 6, 8: 5, 9: 9, 10: 7, 11: 4 }, LOCALS = { 13: 0.3, 16: 0.25, 19: 0.3, 21: 0.35 };
/** 縣市長的全國風向（百分點）：政黨支持度差距、期中效應、兩岸、內政；平常最多推 cap，推不倒對手的鐵票區。一面倒時才再推 land×slope。 */
export const LOCAL_WIND = { cap: 9, gap: 0.2, midterm: -2.5, cross: 5, home: 7, slope: 260, third: 38 };
/** 中國玩家沿用原本的規則：各縣市的地方差異（正值偏向執政黨）。 */
const NPC_LEAN = [6, 4, -3, -6, 2, 0, -2, 5, -4, 3, -1, 1, -5, 7, -7, 2, -2, 0, 4, -3, 1, -1];

/** 選前輔選策略（tw_local_campaign 的旗標，選前兩季內有效）→ 玩家所屬政黨在各縣市的加分。 */
function localPush(S) {
  const f = S.countries.taiwan.mem.flags, recent = (k) => k in f && S.turn - f[k] <= 2;
  return recent("local_all_in") ? 4 : recent("local_money") ? 2.5 : 0;
}

/** 逐縣市開票：基本盤＋全國風向＋地方變數。風向來自政黨支持度差距、期中效應、兩岸與內政，平常最多推 cap 個百分點，推不倒對手的鐵票區。
 *  兩岸與內政同時很好或同時很差（MOOD）時，基本盤才會鬆動，可能 22 比 0；只有一邊差不會。整體平均約 10% 是指定的遊戲設計。 */
function countyWins(S, push, ts, mood) {
  const p = P(S), v = country(S).polls.truth, pp = p.presidentParty, mine = playerParty(S), wins = { hc: 0, ca: 0, xs: 0, other: 0 }, W = LOCAL_WIND;
  const { cross, home } = mood, side = pp === "hc" ? 1 : pp === "ca" ? -1 : 0, own = W.midterm + W.cross * cross + W.home * home;
  const land = mood.land * W.slope, wave = Math.abs(land); // 正：執政黨一面倒地贏；負：一面倒地輸
  const wind = clampN((v.vote_hc - v.vote_ca) * W.gap + own * side + ts.hc - ts.ca + (mine === "hc" ? push : mine === "ca" ? -push : 0), -W.cap, W.cap) + land * side, calm = clampN(1 - wave / 20, 0, 1);
  const xs = ts.xs + (mine === "xs" ? push : 0) + (side ? -wave : own * 0.5 + land);
  for (let i = 0; i < LOCAL_COUNTIES; i++) {
    const margin = COUNTY_BASE[i] + wind + gaussOf(p) * 5, third = Math.min(v.vote_xs, 34) + (CITY[i] ?? -6) + xs + gaussOf(p) * 5;
    wins[nextFloatOf(p) < (LOCALS[i] ?? 0) * calm ? "other" : third > LOCAL_WIND.third + Math.abs(margin) * 0.5 ? "xs" : margin >= 0 ? "hc" : "ca"]++;
  }
  return wins;
}

export function holdLocalElections(S) {
  const p = P(S), t = country(S).polls.truth, pp = p.presidentParty, rival = pp === "hc" ? "ca" : "hc";
  const mine = playerParty(S), push = localPush(S), allIn = localPush(S) === 4;
  const to = S.story ? drawTurnout(S, "local") : null, ts = to?.shift ?? { hc: 0, ca: 0, xs: 0 };
  const mood = S.goals ? rulingMood(S) : null, wins = S.goals ? countyWins(S, push, ts, mood) : { [pp]: 0, [rival]: 0, other: 0 };
  if (!S.goals) for (let i = 0; i < LOCAL_COUNTIES; i++) {
    const a = t["vote_" + pp] + NPC_LEAN[i] * (pp === "hc" ? 1 : -1) + gaussOf(p) * 6 - (50 - country(S).approval) * 0.15 + ts[pp];
    const b = t["vote_" + rival] - NPC_LEAN[i] * (pp === "hc" ? 1 : -1) * 0.5 + gaussOf(p) * 6 + ts[rival];
    const o = (t.vote_xs ?? 0) + (t.vote_ot ?? 0) - 8 + gaussOf(p) * 8 + ts.xs;
    wins[a >= b && a >= o ? pp : b >= o ? rival : "other"]++;
  }
  const my = wins[mine] ?? wins.other, small = mine === "xs", good = my >= (small ? 5 : 11), bad = my <= (small ? 1 : 7), ruling = mine === pp; // 白色地方組織小，門檻另訂
  const cc = S.caucus, bump = (inf, mom) => { if (cc) { cc.influence = clampN(cc.influence + inf, 0, 100); cc.momentum = clampN(cc.momentum + mom, -5, 5); } };
  if (good) {
    if (ruling) applyEffects(S, { approval: 3, legitimacy: 2, stability: 1 });
    p.unity = clampN((p.unity ?? UNITY_START) + 6, 0, 100); bump(8, 1);
  } else if (bad) {
    if (ruling) applyEffects(S, { approval: allIn ? -6 : -3, stability: -1, legitimacy: allIn ? -2 : 0 });
    p.unity = clampN((p.unity ?? UNITY_START) - 10, 0, 100); bump(-5, -1);
  }
  // 地方執政版圖：之後每季影響中央地方合作，並成為下一次大選的組織戰力
  p.local.held = { ...wins };
  p.campaignBoost = clampN(p.campaignBoost + (wins[pp] - 11) * 0.3, -8, 8);
  p.local.last = { turn: S.turn, year: S.year, wins, ruling: pp, rival, ...(mood && { cross: mood.cross, home: mood.home }) };
  p.local.nextAbs += 48;
  const me = PARTIES[mine]?.short ?? "本黨", third = S.goals ? [...["hc", "ca", "xs"].filter((id) => id !== pp && id !== rival).map((id) => [PARTIES[id].short, wins[id]]), ["無黨籍", wins.other]] : [["其他", wins.other]];
  note(S, `縣市首長與議員選舉：${PARTIES[pp].short} ${wins[pp]} 席、${PARTIES[rival].short} ${wins[rival]} 席、${third.map(([n, w]) => `${n} ${w} 席`).join("、")}（共 ${LOCAL_COUNTIES} 縣市）。${good ? `${me}拿下多數縣市，地方組織戰力延續到下一次大選。` : bad ? `${me}地方選舉慘敗，黨內開始究責。` : "雙方互有勝負。"}`);
  reportResult(S, { title: "縣市首長選舉結果", rows: [[PARTIES[pp].short, `${wins[pp]} 縣市`], [PARTIES[rival].short, `${wins[rival]} 縣市`], ...third.map(([n, w]) => [n, `${w} 縣市`]), ...(to ? [["投票率", `${to.pct}%`]] : [])], turnout: to,
    gap: "", impact: (mood ? moodWhy(mood, Object.values(wins).includes(LOCAL_COUNTIES)) : "") + (good ? `${me}拿下地方，大選聲勢與黨內團結都上升；之後四年中央地方合作較順。` : bad ? `${me}地方受挫，黨內團結下滑${ruling ? "，地方首長可能不配合中央" : ""}。` : "雙方互有勝負。"),
    next: ["檢視地方建設與補助", "調整大選布局"] });
  queue(S, "tw_local_election_aftermath");
}

/** 地方執政版圖的每季影響：執政黨縣市太少 → 地方不配合中央；夠多 → 政策推動順利。 */
function localTick(S) {
  const p = P(S), pp = p.presidentParty;
  if (!p.local) return;
  const held = (p.local.held ??= S.goals ? { hc: 10, ca: 11, xs: 0, other: 1 } : { [pp]: 7, [pp === "hc" ? "ca" : "hc"]: 12, other: 3 }); // 開局：2026 年底的地方選舉結果（docs/REALITY.md）
  const n = held[pp] ?? 0;
  if (n <= 7 && S.turn % 2 === 1) applyEffects(S, { stability: -1, budget: -1 }); // 防疫、民防、預算執行都要地方配合
  else if (n >= 13 && S.turn % 2 === 0) applyEffects(S, { stability: 1 });
  if (S.turn % 4 === 0 && n <= 7) note(S, `地方版圖：執政黨只有 ${n} 個縣市，多個縣市拒絕配合中央的民防演練與預算執行。`);
}
/** 地方組織戰力 → 大選得票（縣市越多，動員越強；每多一縣市約 +0.35 個百分點）。 */
export const localMachine = (S, id) => {
  const held = P(S).local?.held;
  if (!held) return 0;
  const n = id === "xs" || id === "ot" ? (held[id] ?? 0) + held.other / 2 : held[id] ?? 0;
  return (n - LOCAL_COUNTIES / 2.5) * 0.35;
};

// ───────── 緊急命令、戒嚴 ─────────
export const EMERGENCY_KINDS = {
  crisis: { label: "緊急危難處置", effects: { stability: 3, readiness: 4, tension: 2, legitimacy: -3 } },
  fiscal: { label: "財政經濟重大變故處置", effects: { budget: 8, gdp: 1, legitimacy: -3, approval: -1 } },
  // 戰時緊急命令（封鎖或武裝衝突時）：生效期間 +1 行動點，追認後每季合法性 −1；不追認則失效並重挫支持率
  war_requisition: { label: "戰時徵用與物資管制", effects: { readiness: 3, budget: 4, approval: -2, legitimacy: -2 } },
  war_price: { label: "物價凍結與民生物資配給", effects: { stability: 3, gdp: -2, legitimacy: -2 } },
};

/** 發布緊急命令（增修條文第 2 條第 3 項）：經行政院會議決議，十日內提交立法院追認，不同意則立即失效。 */
export function issueEmergencyDecree(S, kind) {
  if (!taiwan(S)) return fail("此機制僅適用於台灣。");
  const p = P(S), k = EMERGENCY_KINDS[kind];
  if (!k) return fail("無效的緊急命令類型。");
  if (p.emergency) return fail("已有生效中的緊急命令。");
  applyEffects(S, k.effects);
  p.emergency = { kind, issuedTurn: S.turn, ratified: null };
  note(S, `總統經行政院會議決議發布緊急命令（${k.label}），並於十日內提交立法院追認。`);
  return ok({ toast: "已發布緊急命令，下一季立法院將表決追認。" });
}

export function liftEmergency(S) {
  const p = P(S);
  if (!taiwan(S) || !p.emergency) return fail("目前沒有生效中的緊急命令。");
  p.emergency = null;
  applyEffects(S, { legitimacy: 1 });
  note(S, "緊急命令解除。");
  return ok();
}

function ratifyEmergency(S) {
  const p = P(S), e = p.emergency;
  if (!e || e.ratified !== null || e.issuedTurn >= S.turn || p.ly.pending) return; // 新國會就職前不表決
  const rally = S.tension >= 60 ? 0.2 : 0;
  const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, clampN(alignment(S, id) + rally, -1, 1)]));
  const v = simulateVote(p, p.ly.seats, leaning);
  // 追認門檻：增修條文未明定，職權行使法第 15 條為記名投票；本遊戲以全體過半（57）近似（待查證）。
  const passed = v.yes >= T.noConfidencePass;
  p.lastVote = { kind: "emergency", yes: v.yes, no: v.no, need: T.noConfidencePass, total: v.total, passed, turn: S.turn, label: "緊急命令追認" };
  if (passed) { e.ratified = true; note(S, `立法院追認緊急命令：同意 ${v.yes}、不同意 ${v.no}。`); }
  else { const war = e.kind.startsWith("war_"); p.emergency = null; applyEffects(S, war ? { approval: -6, legitimacy: -3 } : { approval: -2, legitimacy: -2 }); note(S, `立法院不同意追認緊急命令（同意 ${v.yes}、不同意 ${v.no}），該命令立即失效。`); }
}

// ───────── 覆議、預算 ─────────
/** 覆議：行政院經總統核可移請，立法院十五日內表決；維持原決議需超過全體 1/2（57 席）。 */
export function reconsiderBill(S) {
  const p = P(S);
  if (!taiwan(S) || p.ly.status !== "sitting") return fail("立法院目前無法審議覆議案。");
  const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, id === p.presidentParty ? -1 : clampN(-alignment(S, id), -1, 1)]));
  const v = simulateVote(p, p.ly.seats, leaning);
  const maintained = v.yes >= T.reconsiderMaintain;
  p.lastVote = { kind: "reconsider", yes: v.yes, no: v.no, need: T.reconsiderMaintain, total: v.total, passed: maintained, turn: S.turn, label: "覆議案（維持原決議）" };
  if (maintained) { applyEffects(S, { approval: -1, legitimacy: -1, stability: -1 }); note(S, `覆議案表決：維持原決議 ${v.yes} 票（需 ${T.reconsiderMaintain}），原決議維持，行政院長應即接受。`); }
  else { applyEffects(S, { approval: 1, legitimacy: 1 }); note(S, `覆議案表決：維持原決議僅 ${v.yes} 票（需 ${T.reconsiderMaintain}），不維持，原決議失效。`); }
  return ok({ maintained });
}

// ───────── 彈劾、罷免（由在野黨發動）─────────
export function removePresident(S, why, reason) {
  const p = P(S), pr = p.president;
  pr.personNo++; pr.since = nowAbs(S); (p.ousted ??= []).push(p.presidentParty); // 副總統繼任至原任期屆滿（憲法第 49 條）；是否計入連任次數待查證，此處不重算
  applyEffects(S, { stability: -5, legitimacy: -6, approval: -4 });
  p.impeachment = null; p.recall = null;
  note(S, `${why}，總統解職，由副總統繼任至原任期屆滿（憲法第 49 條）。`);
  if (roleOf(S) !== "caucus") endTaiwanTerm(S, reason); // 黨團領袖身分時，被解職的是對手的總統
}

/** 立法院表決沒有過的彈劾、罷免，隔兩年才會再提（2006 年罷免案半年內提過三次，都沒有過三分之二；遊戲不重演這麼多次）。 */
const TRY_AGAIN = 8;
/** 全民投票否決了罷免，這一任不能再對同一個人提（總統副總統選舉罷免法第 78 條第 2 項）；憲法法庭判過的彈劾也比照。 */
const barred = (S) => S.turn + Math.max(0, Math.ceil((P(S).president.termStart + LY.termMonths - nowAbs(S)) / MONTHS_PER_TURN) - TRY_AGAIN);
function maybeOppositionInitiatives(S) {
  const p = P(S), c = country(S), now = nowAbs(S), rest = (k) => S.turn - (p.tried?.[k] ?? -99) < TRY_AGAIN, failed = (k) => { (p.tried ??= {})[k] = S.turn; };
  if (p.ly.status !== "sitting" || p.impeachment || p.recall) return;
  if (askedParty(S)) return; // 你在野：三分之二一定要有你的票，要不要提由你決定（場次 opp_c_impeach）
  const hostile = oppositionSeats(S);
  // 彈劾總統：全體 1/2 提議、2/3 決議後聲請憲法法庭
  if (hostile >= T.impeachPropose && c.approval < 45 && !rest("impeach") && nextFloatOf(p) < perTurn(0.01 + (45 - c.approval) * 0.002)) {
    const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, id === p.presidentParty ? -1 : clampN(-alignment(S, id), -1, 1)]));
    const v = simulateVote(p, p.ly.seats, leaning);
    const passed = v.yes >= T.impeachPass;
    p.lastVote = { kind: "impeach", yes: v.yes, no: v.no, need: T.impeachPass, total: v.total, passed, turn: S.turn, label: "總統彈劾案" };
    if (passed) {
      p.impeachment = { filedTurn: S.turn, dueTurn: S.turn + 1 + Math.floor(nextFloatOf(p) * 2) }; // 憲法法庭應於六個月（兩季）內裁判（憲法訴訟法第 76 條）
      queue(S, "tw_impeachment_filed");
      note(S, `立法院通過總統彈劾案（${v.yes} 票，需 ${T.impeachPass}），聲請憲法法庭審理；法庭應於六個月內裁判。`);
    } else { failed("impeach"); note(S, `總統彈劾案表決：${v.yes} 票，未達 2/3（${T.impeachPass} 票），不成立。`); }
    return;
  }
  // 罷免總統：全體 1/4 提議、2/3 同意；就職未滿一年不得罷免（選罷法第 70 條）
  if (now - p.president.termStart >= 12 && hostile >= T.recallPropose && c.approval < 38 && !rest("recall") && nextFloatOf(p) < perTurn(0.015 + (38 - c.approval) * 0.002)) {
    const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, id === p.presidentParty ? -1 : clampN(-alignment(S, id), -1, 1)]));
    const v = simulateVote(p, p.ly.seats, leaning);
    const passed = v.yes >= T.recallPass;
    p.lastVote = { kind: "recall", yes: v.yes, no: v.no, need: T.recallPass, total: v.total, passed, turn: S.turn, label: "總統罷免案" };
    if (passed) { p.recall = { voteTurn: S.turn + 1 }; queue(S, "tw_recall_filed"); note(S, `立法院通過總統罷免案（${v.yes} 票，需 ${T.recallPass}），宣告成立；將於六十日內交付全體選舉人投票。`); }
    else { failed("recall"); note(S, `總統罷免案表決：${v.yes} 票，未達 2/3（${T.recallPass} 票），不成立。`); }
  }
}

// ───────── 罷免總統：你帶著在野黨團提案 ─────────
/** 立法院那一關：人有沒有到齊、有沒有人跑票，前後差一、兩票。 */
const LY_NOISE = 1.2, RECALL_AFTER = 12;
/** 倒閣成了，總統可以解散立法院，大家都要重選：別的在野黨不一定跟（和黨團自己提不信任案同一個機率）。 */
const NC_JOIN = 0.75;
/** 現在不能提罷免的原因；可以提是 null。就職滿一年才能提、全民投票否決過的同一任不能再提（總統副總統選舉罷免法第 70、78 條）；投票日排不到大選前面的，也不用提。 */
export function recallBar(S) {
  const p = P(S), pr = p.president, now = nowAbs(S), months = now - Math.max(pr.termStart, pr.since ?? 0);
  if (S.phase === "war") return "仗還在打，開不了投票所，罷免案排不進去。";
  if (p.ly.status !== "sitting") return "立法院已經解散，現在沒有人可以表決。";
  if (p.recall) return "罷免案已經交付全民投票，先等投票日。";
  if (p.recallNo === pr.termStart) return "這一任的罷免案已經投過票，沒有通過。依法同一任不能再提。";
  if (pr.pending || now + 6 >= pr.termStart + PRES_ELECTION_OFFSET + (p.electionDelay ?? 0)) return "離總統大選不到半年，罷免的投票日排不到選前。要換人，就在大選換。";
  if (months < RECALL_AFTER) return `總統就職未滿一年，依法不能提罷免（還要 ${RECALL_AFTER - months} 個月）。`;
  return null;
}
/** 立法院那一關，你這一邊湊得到幾票：自己的黨團，加上對政府夠反感（立場 −0.2 以下）的在野黨。執政黨和坐在內閣裡的夥伴不會倒戈；影響力不到 60，那一天會有人沒到。 */
export function recallTally(S) {
  const p = P(S), me = S.caucus?.party, ids = PARTY_IDS.filter((id) => id !== p.presidentParty && !p.coalition?.partners.includes(id) && (id === me || alignment(S, id) <= -0.2));
  const seats = ids.reduce((a, id) => a + seatsOf(S, id), 0), away = Math.min(seats, clampN(Math.round((60 - (S.caucus?.influence ?? 60)) / 10), 0, 6));
  return { seats, away, votes: seats - away, own: Math.max(0, seatsOf(S, me) - away) };
}
/** 全民投票的估計（還沒有算那一天的運氣）：民調越低，出門的人越多、同意的人也越多；push 是宣傳期做的事。 */
const recallMean = (S, push = {}) => { const a = country(S).approval; return { turnout: 0.4 + (50 - a) / 200 + (push.turnout ?? 0), share: ((100 - a) / 100) * 0.9 + (push.share ?? 0) }; };
const above = (z) => 1 / (1 + Math.exp(-1.7 * z)); // 常態分布的近似
/** 罷免和倒閣各有幾成：立法院 76 票、倒閣 57 票、全民投票的投票率與同意票都要過半。 */
export function recallOdds(S) {
  const p = P(S), t = recallTally(S), m = recallMean(S, p.recall?.push);
  const cabBar = p.premier.vacant ? "行政院長出缺" : nowAbs(S) < p.premier.ncBarUntil ? "一年內已經提過，沒有過" : null;
  const ly = above((t.votes - T.recallPass + 0.5) / LY_NOISE), vote = above((m.turnout - 0.5) / 0.03) * above((m.share - 0.5) / 0.03);
  return { ...t, ...m, cabBar, cab: cabBar ? 0 : (t.own >= T.noConfidencePass ? 1 : NC_JOIN) * above((t.votes - T.noConfidencePass + 0.5) / LY_NOISE), ly, vote, chance: ly * vote };
}
/** 黨團同一天送出兩案：罷免總統要全體三分之二，倒閣要過半。z 是那一天的運氣，u 決定別的在野黨跟不跟倒閣。end：filed 罷免成立、half 只倒了內閣、short 都沒有過。 */
export function fileRecall(S, z = 0, u = 0) {
  const p = P(S), t = recallOdds(S), yes = clampN(Math.round(t.votes + z * LY_NOISE), 0, t.seats), nc = u < NC_JOIN ? yes : Math.min(yes, t.own);
  const no = [p.presidentParty, ...(p.coalition?.partners ?? [])].reduce((a, id) => a + seatsOf(S, id), 0), filed = yes >= T.recallPass, cab = !t.cabBar && nc >= T.noConfidencePass;
  p.lastVote = { kind: "recall", yes, no, skip: LY.total - yes - no, need: T.recallPass, total: yes + no, passed: filed, turn: S.turn, label: "總統罷免案" };
  p.rcVote = { turn: S.turn, yes, no, nc, cab };
  if (!t.cabBar) {
    p.nc = null; p.lobby = 0; unqueue(S, NC_EVENTS); // 別的黨先提的那一份，跟這一份併在一起表決
    if (cab) { p.premier.vacant = true; p.premier.vacantTurn = S.turn; }
    else p.premier.ncBarUntil = nowAbs(S) + 12;
    note(S, `不信任案表決：贊成 ${nc}、反對 ${no}${nc < yes ? `、未領票 ${yes - nc}` : ""}（需 ${T.noConfidencePass} 票），${cab ? "通過。行政院長辭職，總統沒有解散立法院。" : "未通過；一年內不得對同一行政院長再提。"}`);
  }
  if (filed) p.recall = { voteTurn: S.turn + 2 }; // 下一季是宣傳期，再下一季開票
  note(S, filed ? `立法院通過總統罷免案（${yes} 票，需 ${T.recallPass}），宣告成立；將於六十日內交付全體選舉人投票。` : `總統罷免案表決：${yes} 票，未達 2/3（${T.recallPass} 票），不成立。`);
  return { end: filed ? "filed" : cab ? "half" : "short", yes, no, cab };
}
/** 場次裡的 {rc…}：立法院投了幾票、離兩個門檻差幾票；全民投票的投票率與票數（萬）。 */
export const recallWord = (S, k) => { const { rcVote: v, recallResult: r } = P(S), wan = (n) => `${Math.round(n / 10000)}`; return `${{ Yes: v?.yes, Gap: v && T.recallPass - v.yes, NcGap: v && T.noConfidencePass - v.nc, Turn: r && (r.turnout * 100).toFixed(1), Agree: r && wan(r.yes), Against: r && wan(r.no) }[k] ?? ""}`; };

function resolveImpeachmentTrial(S) {
  const p = P(S), c = country(S), im = p.impeachment;
  if (!im || S.turn < im.dueTurn) return;
  const pAgree = clampN(0.25 + (50 - c.legitimacy) / 150, 0.05, 0.7);
  const agree = clampN(Math.round(15 * pAgree + gaussOf(p) * 1.6), 0, 15);
  const convict = courtConvicts(agree);
  note(S, `憲法法庭判決：${agree} 位大法官同意彈劾成立（需 ${atLeast(15, 2, 3)} 位），${convict ? "彈劾成立" : "彈劾不成立"}。`);
  if (convict) removePresident(S, "憲法法庭宣告彈劾成立", "impeachment");
  else { p.impeachment = null; (p.tried ??= {}).impeach = barred(S); applyEffects(S, { legitimacy: 3, approval: 2 }); }
}

function resolveRecallVote(S) {
  const p = P(S), c = country(S), r = p.recall;
  if (!r || S.turn < r.voteTurn) return;
  if (S.phase === "war") { if (!r.put) note(S, "仗還在打，中央選舉委員會把總統罷免的投票日往後延。"); r.put = true; return; }
  const E = 19_500_000, m = recallMean(S, r.push), mine = roleOf(S) === "caucus";
  const turnout = clampN(m.turnout + gaussOf(p) * 0.03, 0.2, 0.85);
  const share = clampN(m.share + gaussOf(p) * 0.03, 0.05, 0.95);
  const votes = Math.round(E * turnout), yes = Math.round(votes * share), no = votes - yes;
  const pass = recallVotePasses(votes, yes, no, E);
  note(S, `總統罷免投票：投票率 ${(turnout * 100).toFixed(1)}%（需過選舉人總額半數），同意 ${(yes / 10000).toFixed(0)} 萬、不同意 ${(no / 10000).toFixed(0)} 萬，${pass ? "通過" : "不通過"}。`);
  reportResult(S, { title: "總統罷免投票結果", rows: [["投票率", `${(turnout * 100).toFixed(1)}%`], ["同意", `${(yes / 10000).toFixed(0)} 萬`], ["不同意", `${(no / 10000).toFixed(0)} 萬`]],
    gap: "", lead: pass ? "罷免通過" : "罷免不通過", impact: pass ? "總統去職，依法由副總統繼任。" : "罷免失敗，總統正當性與支持率回升。",
    next: mine ? (pass ? ["盯著新總統提名的副總統人選", "準備下一次大選"] : ["找回沒有出門投票的人", "換一個題目監督政府"]) : pass ? ["處理繼任與內閣"] : ["趁勢推動政策", "修補與反對陣營的關係"] });
  p.recallResult = { turn: S.turn, turnout, yes, no, pass };
  if (pass) removePresident(S, "罷免案通過", "recall");
  else { p.recall = null; p.recallNo = p.president.termStart; (p.tried ??= {}).recall = barred(S); applyEffects(S, { legitimacy: 3, approval: 3 }); }
  const did = S.extreme?.did?.cc_topple;
  if (did?.end === "filed") did.end = pass ? "ok" : "no";
  if (!mine) { if (!pass) queue(S, "tw_rc_kept"); return; }
  if (S.caucus) { S.caucus.momentum = clampN(S.caucus.momentum + (pass ? 2 : -2.5), -5, 5); S.caucus.influence = clampN(S.caucus.influence + (pass ? 6 : -15), 0, 100); }
  queue(S, pass ? "opp_x_rc_pass" : "opp_x_rc_lost");
}

// ───────── 事件可呼叫的動作（choice.acts）─────────
export const ACT_TYPES = ["signFrame", "joinCoalition", "dep", "appointPremier", "replacePremier", "lobby", "ncVote", "dissolve", "campaignBoost", "reconsider", "budgetDeadlock", "citizenInitiative", "emergencyDecree", "coalitionBreak", "coalitionPatch", "warElection", "warPhase", "caucus", "procure", "warGauge", "csRespond", "warTalks", "warCmd", "billStance", "sueReply", "seatPeace", "rivalFall", "chain", "km", "rebuild", "rebuildPlan", "recall", "amend", "lean"];

export function runActs(S, acts = []) {
  const texts = []; let chain = null;
  for (const a of acts) {
    const p = P(S);
    let r = ok();
    switch (a.type) {
      case "appointPremier": r = appointPremier(S, a.stance); break;
      case "replacePremier": p.nc = null; p.lobby = 0; r = appointPremier(S, a.stance); break;
      case "lobby": p.lobby = clampN(p.lobby + (a.value ?? 0), 0, 1); break;
      case "ncVote": r = resolveNoConfidence(S, a.mine); if (r.ok && r.message) texts.push(r.message); break;
      case "dissolve": r = dissolveLegislature(S); break;
      case "campaignBoost": addBoost(S, a.value ?? 0); break;
      case "reconsider": r = reconsiderBill(S); break;
      case "budgetDeadlock": p.budgetDeadlock = clampN(p.budgetDeadlock + (a.delta ?? 0), 0, 3); break;
      case "citizenInitiative": r = citizenInitiative(S, a.template); break;
      case "emergencyDecree": r = issueEmergencyDecree(S, a.kind); break;
      case "coalitionBreak": dissolveCoalition(S, a.why); break;
      case "warElection": r = warElectionAct(S, a.option); break;
      case "warPhase": r = warPhaseAct(S, a.to); break;
      case "warTalks": warTalksAct(S); break;
      case "rebuildPlan": { const msg = setPlan(S, a.plan); if (msg) addLog(S, `戰後重建｜${msg}。`); break; }
      case "rebuild": { const msg = pushRebuild(S, a.key); if (msg) addLog(S, `戰後重建｜${msg}。`); break; }
      case "warCmd": if (S.wartime) for (const [k, v] of Object.entries(a.set ?? {})) if (k in CMD_START) S.wartime[k] = v; break;
      case "procure": { const t = shiftProcurement(S, a.turns); if (t) texts.push(t); break; }
      case "csRespond": { // 兩岸前因後果：你的選擇改變對岸態度，對岸的回應寫進國情簡報
        const cs = S.crossStrait ??= { attitude: 50, response: "", turn: 0 };
        cs.attitude = clampN(cs.attitude + (a.delta ?? 0), 0, 100);
        if (a.text) { cs.response = a.text; cs.turn = S.turn; }
        if (S.player === "taiwan" && a.delta) applyEffects(S, { "relations.china": Math.round(a.delta / 3) });
        break;
      }
      case "warGauge": warGaugeAct(S, a.gauges); break;
      case "caucus": if (S.caucus) { S.caucus.influence = clampN(S.caucus.influence + (a.influence ?? 0), 0, 100); S.caucus.momentum = clampN(S.caucus.momentum + (a.momentum ?? 0), -5, 5); } if (a.unity) p.unity = clampN((p.unity ?? 60) + a.unity, 0, 100); break;
      case "chain": r = ok({ chain: a.event }); break; // 同一夜接著演下一場
      case "sueReply": if (S.wartime) S.wartime.sueReply = a.reply; break; // 對岸先求和：你怎麼回
      case "km": texts.push(kmAct(S, a)); break; // 金門
      case "signFrame": texts.push(signFrame(S)); break; // 促統：簽下框架
      case "seatPeace": if (S.wartime && !(a.how === "terms" && S.story?.seat?.who === "qin")) S.wartime[a.how] = true; break; // 主位換人後的停火：附條款（terms）或再推一次（push）
      case "rivalFall": if (S.wartime) S.wartime.fall = a.kind; break; // 沒有人接電話的七十二小時
      case "billStance": r = billStance(S, a.stance); break;
      case "joinCoalition": enterCoalition(S); break;
      case "dep": if (S.goals) S.goals.dep = clampN(S.goals.dep + a.value, 0, 100); break; // 對中經濟依賴
      case "recall": if (p.recall) { const q = (p.recall.push ??= {}); for (const k of ["turnout", "share"]) q[k] = (q[k] ?? 0) + (a[k] ?? 0); } break; // 罷免的宣傳期：多少人出門、多少人投同意
      case "amend": if (S.extreme?.independence) S.extreme.independence.push = (S.extreme.independence.push ?? 0) + (a.turnout ?? 0); break; // 修憲複決：多少人出門
      case "lean": if (S.cn?.tw) S.cn.tw.lean = { turn: S.turn, d: a.d }; break; // 中國開局：對面下一次大選往哪一邊偏
      case "coalitionPatch": if (p.coalition && (roleOf(S) !== "caucus" || inCoalition(S))) { p.coalition.stability = clampN(p.coalition.stability + (a.stability ?? 0), 0, 100); p.coalition.consensus = clampN(p.coalition.consensus + (a.consensus ?? 0), 0, 100); } break;
      default: throw new Error(`未知的動作：${a.type}`);
    }
    if (!r.ok) texts.push(r.message);
    if (r.chain && !chain) chain = r.chain;
  }
  return { texts, chain };
}

// ───────── 每回合推進 ─────────
export function advancePolitics(S) {
  const p = P(S), now = nowAbs(S), ly = p.ly, pr = p.president;
  if (p.dissolveWindow && p.dissolveWindow.turn < S.turn) {
    p.dissolveWindow = null;
    note(S, "不信任案通過後十日的解散期間已過，總統未解散立法院。");
  }
  settleNoConfidence(S);
  if (ly.status === "dissolved" && ly.snapElectionAbs != null && now >= ly.snapElectionAbs) holdLegislativeElection(S, true);
  const delay = p.electionDelay ?? 0; // 戰時延後（月）
  warElectionCheck(S, Math.min(...[!pr.pending ? pr.termStart + PRES_ELECTION_OFFSET + delay : Infinity, ly.status === "sitting" && !ly.pending ? ly.termStart + LY_ELECTION_OFFSET + delay : Infinity]), now);
  if (ly.status === "sitting" && !ly.pending && now >= ly.termStart + LY_ELECTION_OFFSET + delay) holdLegislativeElection(S, false);
  if (ly.pending && now >= ly.pending.startAbs) seatPendingLegislature(S);
  if (!pr.pending && now >= pr.termStart + PRES_ELECTION_OFFSET + delay) holdPresidentialElection(S);
  if (pr.pending && now >= pr.pending.startAbs) inaugurate(S);

  referendumTick(S);
  ratifyEmergency(S);
  resolveImpeachmentTrial(S);
  resolveRecallVote(S);

  p.local ??= { nextAbs: absMonth(LOCAL_FIRST.year, LOCAL_FIRST.month), last: null };
  if (now >= p.local.nextAbs - 3 && p.local.campaign !== p.local.nextAbs) { p.local.campaign = p.local.nextAbs; queue(S, roleOf(S) !== "caucus" ? (S.year >= 2038 ? "tw_l38_local_campaign" : "tw_local_campaign") : S.countries.taiwan.mem.seen.opp_l_local ? "opp_local_campaign" : "opp_l_local"); } // 選前一季：輔選策略
  if (now >= p.local.nextAbs) holdLocalElections(S);
  localTick(S);
  if (p.emergency?.ratified) applyEffects(S, { legitimacy: -1 }); // 長期緊急狀態的合法性成本（每季）

  maybeFileNoConfidence(S);
  maybeOppositionInitiatives(S);

  if (p.premier.vacant && ly.status === "sitting" && !queued(S, "tw_post_election_cabinet") && !queued(S, "tw_nc_passed") && S.turn - (p.premier.vacantTurn ?? S.turn) >= 1) {
    appointPremier(S, "ruling");
  }

  const f = govFriction(S);
  if (f >= 70) applyEffects(S, { approval: -1, stability: -1 });
  else if (f <= 25 && S.turn % 2 === 0) applyEffects(S, { approval: 1 });
  p.budgetDeadlock = p.budgetDeadlock > 0 ? p.budgetDeadlock - 1 : 0;

  // 距離下一次全國性選舉的回合數（季）；剛開完票、還沒就職的，從新的任期算
  const nexts = [(pr.pending?.startAbs ?? pr.termStart) + PRES_ELECTION_OFFSET, ly.status === "sitting" ? (ly.pending?.startAbs ?? ly.termStart) + LY_ELECTION_OFFSET : null, ly.snapElectionAbs].filter((x) => x != null && x >= now);
  S.electionIn = nexts.length ? Math.ceil((Math.min(...nexts) - now) / MONTHS_PER_TURN) : 4;
}

// ───────── 給畫面的整體檢視 ─────────
export function civicView(S) {
  const p = P(S), now = nowAbs(S), pr = p.president, ly = p.ly, pp = p.presidentParty;
  const ruling = seatsOf(S, pp);
  const diss = dissolutionStatus(S);
  const fmt = (abs) => { const { year, month } = absToYM(abs); return `${year} 年 ${month} 月`; };
  return {
    active: taiwan(S),
    thresholds: T,
    president: {
      party: pp, partyName: partyName(pp), termsServed: pr.termsServed, personNo: pr.personNo,
      monthsServed: now - pr.termStart, termEnd: fmt(pr.termStart + 48), election: fmt(pr.termStart + PRES_ELECTION_OFFSET), pending: pr.pending,
      recallBarred: now - Math.max(pr.termStart, pr.since ?? 0) < 12, recallDone: p.recallNo === pr.termStart,
    },
    premier: { ...p.premier, stanceLabel: PREMIER_STANCES[p.premier.stance].label, months: now - p.premier.since, ncBarred: now < p.premier.ncBarUntil, ncBarUntil: fmt(p.premier.ncBarUntil) },
    ly: {
      status: ly.status, seats: ly.seats, breakdown: ly.breakdown, ruling, rulingMajority: ruling >= T.reconsiderMaintain,
      majority: T.reconsiderMaintain, total: LY.total, termNo: ly.termNo, election: fmt(ly.termStart + LY_ELECTION_OFFSET), termEnd: fmt(ly.termStart + 48),
      pending: ly.pending, snap: ly.snapElectionAbs != null ? fmt(ly.snapElectionAbs) : null,
      parties: PARTY_IDS.map((id) => ({ id, ...PARTIES[id], seats: ly.seats[id], alignment: Math.round(alignment(S, id) * 100) / 100 })),
    },
    friction: govFriction(S),
    dissolution: { open: !!p.dissolveWindow, ...diss },
    emergency: p.emergency, martialLaw: p.martialLaw, nc: p.nc, impeachment: p.impeachment, recall: p.recall,
    budgetDeadlock: p.budgetDeadlock, dissolutions: p.dissolutions, lastVote: p.lastVote, lastElection: p.lastElection,
    chronicle: p.chronicle.slice(0, 14),
    nextElectionIn: S.electionIn,
    local: p.local ? { next: fmt(p.local.nextAbs), last: p.local.last } : null,
  };
}
