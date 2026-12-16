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
import { warElectionAct, warPhaseAct, warTalksAct, warElectionCheck } from "./wartime.js";
import { CMD_START } from "../data/war_command.js";
import { startHandover } from "./party_style.js";
import { reportResult, pollGap, shareRows } from "./election_report.js";
import { shiftProcurement } from "./military_brief.js";
import { dissolveCoalition, unityBonus, roleOf, playerParty, caucusAfterElection, caucusAfterInauguration, UNITY_START } from "./parliament.js";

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

/** 願意連署／提案反對行政部門的席次（立場 ≤ −minHostility）。 */
export function oppositionSeats(S, minHostility = 0.2) {
  return PARTY_IDS.reduce((a, p) => a + (alignment(S, p) <= -minHostility ? seatsOf(S, p) : 0), 0);
}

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
  "ncBar", "ncPending", "refActive", "refPassed", "refFailed",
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

export function polFields(S) {
  const p = P(S), now = nowAbs(S), pp = p.presidentParty, ruling = seatsOf(S, pp);
  const props = p.referendum.proposals;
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
    refActive: props.filter((x) => !["voted", "abandoned", "rejected"].includes(x.stage)).length,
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
  note(S, `總統任命新任行政院長（${PREMIER_STANCES[stance].label}），任命無須立法院同意、無須副署。`);
  return ok({ toast: `已任命行政院長：${PREMIER_STANCES[stance].label}` });
}

// ───────── 不信任案與解散立法院 ─────────
function maybeFileNoConfidence(S) {
  const p = P(S), now = nowAbs(S);
  if (p.ly.status !== "sitting") return;
  if (p.nc || p.dissolveWindow || p.premier.vacant || now < p.premier.ncBarUntil) return;
  if (now - p.ly.termStart < 2 || now - p.premier.since < 6) return; // 新閣揆上任半年內不再提（遊戲節奏：避免每季倒閣洗版）
  const signers = oppositionSeats(S);
  if (signers < T.noConfidenceSigners) return;
  const f = govFriction(S);
  if (f < 50) return;
  if (nextFloatOf(p) < perTurn(0.015 + (f - 50) * 0.004)) {
    p.nc = { filedTurn: S.turn, signers };
    p.lobby = 0;
    queue(S, "tw_nc_filed");
    note(S, `在野黨團對行政院長提出不信任案（連署 ${signers} 人，門檻 ${T.noConfidenceSigners} 人）。依法 72 小時後、48 小時內記名投票。`);
  }
}

/** 不信任案表決：全體 1/2（57 席）以上贊成才通過。 */
export function resolveNoConfidence(S) {
  const p = P(S);
  if (!p.nc) return fail("目前沒有待表決的不信任案。");
  const leaning = {};
  for (const id of PARTY_IDS) {
    const base = -alignment(S, id);
    const w = id === "ot" || id === "xs" ? 1 : 0.4; // 主要政黨黨紀嚴，協商說服效果較小
    leaning[id] = id === p.presidentParty ? -1 : clampN(base - p.lobby * w, -1, 1);
  }
  const v = simulateVote(p, p.ly.seats, leaning);
  const passed = v.yes >= T.noConfidencePass;
  p.lastVote = { kind: "noConfidence", yes: v.yes, no: v.no, need: T.noConfidencePass, total: v.total, passed, turn: S.turn, label: "不信任案" };
  p.nc = null; p.lobby = 0;
  if (passed) {
    p.premier.vacant = true; p.premier.vacantTurn = S.turn; // 閣揆應於十日內辭職，並得呈請總統解散立法院
    p.dissolveWindow = { turn: S.turn };
    applyEffects(S, { stability: -1, approval: -1 });
    note(S, `不信任案表決：贊成 ${v.yes}、反對 ${v.no}（需 ${T.noConfidencePass} 票）——通過。行政院長應於十日內提出辭職；總統得於十日內諮詢立法院長後宣告解散立法院。`);
    return ok({ passed: true, chain: "tw_nc_passed" });
  }
  p.premier.ncBarUntil = nowAbs(S) + 12; // 未通過：一年內不得對同一行政院長再提（增修條文第 3 條）
  applyEffects(S, { legitimacy: 1 });
  note(S, `不信任案表決：贊成 ${v.yes}、反對 ${v.no}（需 ${T.noConfidencePass} 票）——未通過；一年內不得對同一行政院長再提。`);
  return ok({ passed: false });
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
function electionShares(S, snap) {
  const p = P(S), c = country(S), t = c.polls.truth, pp = p.presidentParty;
  const sh = {};
  for (const id of PARTY_IDS) sh[id] = Math.max(0.5, t["vote_" + id] + gaussOf(p) * 2);
  if (snap) { // 解散後的改選：民意低迷時執政黨承擔更多責任
    const blame = (50 - c.approval) * 0.08;
    sh[pp] -= blame;
  }
  sh[pp] += p.campaignBoost;
  const mine = roleOf(S) === "caucus" ? S.caucus.party : pp; // 黨團團結與黨團表現 → 玩家所屬政黨
  sh[mine] += unityBonus(S) + (roleOf(S) === "caucus" ? S.caucus.momentum : 0);
  for (const id of PARTY_IDS) sh[id] = Math.max(0.5, sh[id]);
  const sum = PARTY_IDS.reduce((a, id) => a + sh[id], 0);
  for (const id of PARTY_IDS) sh[id] = (sh[id] * 100) / sum;
  return sh;
}

function reanchorOpinion(S, shares) {
  const t = country(S).polls.truth;
  for (const id of PARTY_IDS) t["vote_" + id] = 0.3 * t["vote_" + id] + 0.7 * shares[id];
}

export function holdLegislativeElection(S, snap) {
  const p = P(S), ly = p.ly, shares = electionShares(S, snap), { seats, breakdown } = electSeats(shares);
  p.campaignBoost = 0;
  reanchorOpinion(S, shares);
  const pp = p.presidentParty;
  const line = PARTY_IDS.map((id) => `${PARTIES[id].short}${seats[id]}`).join("、");
  p.lastElection = { kind: snap ? "snap" : "regular", turn: S.turn, shares, seats };
  const mine = playerParty(S), maj = seats[mine] >= T.reconsiderMaintain;
  reportResult(S, { title: snap ? "解散改選結果" : "立法委員選舉結果", rows: shareRows(shares, seats), gap: pollGap(S, shares, mine),
    impact: maj ? `${PARTIES[mine].short}取得過半，法案與預算較易通過。` : `${PARTIES[mine].short}未過半，需協商或組聯合政府。`,
    next: maj ? ["推動優先法案", "鞏固黨內團結"] : ["到「國會與政黨」協商聯合政府", "調整法案優先順序"] });
  if (["peace", "crisis"].includes(S.phase ?? "peace") && !queued(S, "cs_election_reaction") && S.turn - (S.countries.taiwan.mem.seen.cs_election_reaction?.turn ?? -99) > 3) queue(S, "cs_election_reaction"); // 選後對岸表態（兩岸政治線）
  if (snap) {
    ly.seats = seats; ly.breakdown = breakdown; ly.status = "sitting"; ly.termStart = nowAbs(S); ly.termNo++; ly.snapElectionAbs = null;
    note(S, `解散後的立法委員選舉結果：${line}（總統所屬${PARTIES[pp].short}${seats[pp] >= T.reconsiderMaintain ? "取得過半" : "未過半"}）。選舉結果確認後十日內新國會自行集會，任期重新起算。`);
    queue(S, "tw_post_election_cabinet");
  } else {
    ly.pending = { seats, breakdown, startAbs: ly.termStart + LY.termMonths };
    note(S, `立法委員選舉結果：${line}（總統所屬${PARTIES[pp].short}${seats[pp] >= T.reconsiderMaintain ? "取得過半" : "未過半"}）；新國會將於 3 個月後就職。`);
  }
}

function seatPendingLegislature(S) {
  const ly = P(S).ly, pend = ly.pending;
  ly.seats = pend.seats; ly.breakdown = pend.breakdown; ly.termStart = pend.startAbs; ly.termNo++; ly.pending = null;
  note(S, "新一屆立法院就職，任期 4 年。");
}

export function holdPresidentialElection(S) {
  const p = P(S), pr = p.president, pp = p.presidentParty, shares = electionShares(S, false);
  const score = {};
  for (const id of ["hc", "ca", "xs"]) {
    const incumbent = id === pp && pr.termsServed < 2 ? 1.5 : 0; // 現任者可競選連任（任期 4 年、連選得連任一次）
    score[id] = shares[id] + incumbent + gaussOf(p) * 3;
  }
  const winner = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
  let next;
  if (winner === pp && pr.termsServed < 2) next = { party: winner, termsServed: pr.termsServed + 1, personNo: pr.personNo };
  else next = { party: winner, termsServed: 1, personNo: pr.personNo + 1 };
  pr.pending = { ...next, startAbs: pr.termStart + LY.termMonths };
  const msg = winner === pp && pr.termsServed < 2 ? "現任總統連任" : winner === pp ? "現任總統任期屆滿（連選得連任一次），由同黨新人當選" : `政黨輪替：${PARTIES[winner].name}當選`;
  note(S, `總統選舉結果：${msg}；新任期將於 3 個月後開始。`);
  const mine = playerParty(S), sum = Object.values(score).reduce((a, b) => a + Math.max(0, b), 0), sh = Object.fromEntries(PARTY_IDS.map((id) => [id, ((Math.max(0, score[id] ?? 0)) * 100) / sum]));
  reportResult(S, { title: "總統選舉結果", rows: shareRows(sh), gap: pollGap(S, sh, mine), lead: msg,
    impact: winner === mine ? "本黨贏得總統大選，3 個月後就職。" : roleOf(S) === "caucus" ? "本黨未勝選，你以黨團身分繼續影響國會。" : "本黨敗選，3 個月後交出行政權。",
    next: winner === mine ? ["規劃就職與人事", "延續或調整政策路線"] : ["以黨團身分監督", "重建黨內與地方基本盤"] });
  if (["peace", "crisis"].includes(S.phase ?? "peace") && !queued(S, "cs_election_reaction") && S.turn - (S.countries.taiwan.mem.seen.cs_election_reaction?.turn ?? -99) > 3) queue(S, "cs_election_reaction"); // 選後對岸表態（兩岸政治線）
  if (roleOf(S) === "caucus") caucusAfterElection(S, winner);
  else if (winner !== pp) endTaiwanTerm(S, "turnover");
}

function inaugurate(S) {
  const p = P(S), pr = p.president, nx = pr.pending, changedParty = nx.party !== p.presidentParty, newPerson = nx.personNo !== pr.personNo;
  pr.termStart = nx.startAbs; pr.termsServed = nx.termsServed; pr.personNo = nx.personNo; pr.pending = null;
  if (S.role === "president_elect") { S.role = "president"; addLog(S, "就職典禮完成：你正式就任總統，取得行政權。"); }
  p.presidentParty = nx.party;
  if (newPerson) applyEffects(S, { approval: 3, legitimacy: 2 });
  if (changedParty) { p.premier.vacant = true; p.premier.vacantTurn = S.turn; queue(S, "tw_post_election_cabinet"); }
  if (changedParty) p.coalition = null;
  if (changedParty && roleOf(S) === "president") startHandover(S);
  note(S, `新任期總統就職${changedParty ? "（執政黨輪替，須任命行政院長）" : ""}。`);
  caucusAfterInauguration(S);
}

// ───────── 縣市首長選舉（不逐縣市模擬：22 縣市依政黨支持度加地方差異抽勝負）─────────
/** 各縣市的地方差異（虛構、示意；正值偏向第一大黨，負值偏向第二大黨）。 */
const COUNTY_LEAN = [6, 4, -3, -6, 2, 0, -2, 5, -4, 3, -1, 1, -5, 7, -7, 2, -2, 0, 4, -3, 1, -1];

export function holdLocalElections(S) {
  const p = P(S), t = country(S).polls.truth, pp = p.presidentParty, rival = pp === "hc" ? "ca" : "hc";
  const wins = { [pp]: 0, [rival]: 0, other: 0 };
  for (let i = 0; i < LOCAL_COUNTIES; i++) {
    const a = t["vote_" + pp] + COUNTY_LEAN[i] * (pp === "hc" ? 1 : -1) + gaussOf(p) * 6 - (50 - country(S).approval) * 0.15;
    const b = t["vote_" + rival] - COUNTY_LEAN[i] * (pp === "hc" ? 1 : -1) * 0.5 + gaussOf(p) * 6;
    const o = (t.vote_xs ?? 0) + (t.vote_ot ?? 0) - 8 + gaussOf(p) * 8;
    wins[a >= b && a >= o ? pp : b >= o ? rival : "other"]++;
  }
  const good = wins[pp] >= 11, bad = wins[pp] <= 7;
  if (good) { applyEffects(S, { approval: 2, legitimacy: 1 }); p.campaignBoost = clampN(p.campaignBoost + 1, -8, 8); }
  else if (bad) { applyEffects(S, { approval: -3, stability: -1 }); p.campaignBoost = clampN(p.campaignBoost - 1.5, -8, 8); }
  p.local.last = { turn: S.turn, year: S.year, wins, ruling: pp, rival };
  p.local.nextAbs += 48;
  note(S, `縣市首長與議員選舉：${PARTIES[pp].short} ${wins[pp]} 席、${PARTIES[rival].short} ${wins[rival]} 席、其他 ${wins.other} 席（共 ${LOCAL_COUNTIES} 縣市）。${good ? "執政黨守住地方基本盤，聲勢延續到下一次大選。" : bad ? "執政黨地方選舉受挫，黨內與社會開始檢討。" : "雙方互有勝負。"}`);
  reportResult(S, { title: "縣市首長選舉結果", rows: [[PARTIES[pp].short, `${wins[pp]} 縣市`], [PARTIES[rival].short, `${wins[rival]} 縣市`], ["其他", `${wins.other} 縣市`]],
    gap: "", impact: good ? "執政黨守住地方，大選聲勢延續。" : bad ? "執政黨地方受挫，支持率下滑。" : "雙方互有勝負。", next: ["檢視地方建設與補助", "調整大選布局"] });
  queue(S, "tw_local_election_aftermath");
}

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
  else { const war = e.kind.startsWith("war_"); p.emergency = null; applyEffects(S, war ? { approval: -6, legitimacy: -3 } : { approval: -2, legitimacy: -2 }); note(S, `立法院不同意追認緊急命令（同意 ${v.yes}、不同意 ${v.no}）——該命令立即失效。`); }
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
  if (maintained) { applyEffects(S, { approval: -1, legitimacy: -1, stability: -1 }); note(S, `覆議案表決：維持原決議 ${v.yes} 票（需 ${T.reconsiderMaintain}）——原決議維持，行政院長應即接受。`); }
  else { applyEffects(S, { approval: 1, legitimacy: 1 }); note(S, `覆議案表決：維持原決議僅 ${v.yes} 票（需 ${T.reconsiderMaintain}）——不維持，原決議失效。`); }
  return ok({ maintained });
}

// ───────── 彈劾、罷免（由在野黨發動）─────────
export function removePresident(S, why, reason) {
  const p = P(S), pr = p.president;
  pr.personNo++; // 副總統繼任至原任期屆滿（憲法第 49 條）；是否計入連任次數待查證，此處不重算
  applyEffects(S, { stability: -5, legitimacy: -6, approval: -4 });
  p.impeachment = null; p.recall = null;
  note(S, `${why}，總統解職，由副總統繼任至原任期屆滿（憲法第 49 條）。`);
  if (roleOf(S) !== "caucus") endTaiwanTerm(S, reason); // 黨團領袖身分時，被解職的是對手的總統
}

function maybeOppositionInitiatives(S) {
  const p = P(S), c = country(S), now = nowAbs(S);
  if (p.ly.status !== "sitting" || p.impeachment || p.recall) return;
  const hostile = oppositionSeats(S);
  // 彈劾總統：全體 1/2 提議、2/3 決議後聲請憲法法庭
  if (hostile >= T.impeachPropose && c.approval < 45 && nextFloatOf(p) < perTurn(0.01 + (45 - c.approval) * 0.002)) {
    const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, id === p.presidentParty ? -1 : clampN(-alignment(S, id), -1, 1)]));
    const v = simulateVote(p, p.ly.seats, leaning);
    const passed = v.yes >= T.impeachPass;
    p.lastVote = { kind: "impeach", yes: v.yes, no: v.no, need: T.impeachPass, total: v.total, passed, turn: S.turn, label: "總統彈劾案" };
    if (passed) {
      p.impeachment = { filedTurn: S.turn, dueTurn: S.turn + 1 + Math.floor(nextFloatOf(p) * 2) }; // 憲法法庭應於六個月（兩季）內裁判（憲法訴訟法第 76 條）
      queue(S, "tw_impeachment_filed");
      note(S, `立法院通過總統彈劾案（${v.yes} 票，需 ${T.impeachPass}），聲請憲法法庭審理；法庭應於六個月內裁判。`);
    } else note(S, `總統彈劾案表決：${v.yes} 票，未達 2/3（${T.impeachPass} 票），不成立。`);
    return;
  }
  // 罷免總統：全體 1/4 提議、2/3 同意；就職未滿一年不得罷免（選罷法第 70 條）
  if (now - p.president.termStart >= 12 && hostile >= T.recallPropose && c.approval < 38 && nextFloatOf(p) < perTurn(0.015 + (38 - c.approval) * 0.002)) {
    const leaning = Object.fromEntries(PARTY_IDS.map((id) => [id, id === p.presidentParty ? -1 : clampN(-alignment(S, id), -1, 1)]));
    const v = simulateVote(p, p.ly.seats, leaning);
    const passed = v.yes >= T.recallPass;
    p.lastVote = { kind: "recall", yes: v.yes, no: v.no, need: T.recallPass, total: v.total, passed, turn: S.turn, label: "總統罷免案" };
    if (passed) { p.recall = { voteTurn: S.turn + 1 }; queue(S, "tw_recall_filed"); note(S, `立法院通過總統罷免案（${v.yes} 票，需 ${T.recallPass}），宣告成立；將於六十日內交付全體選舉人投票。`); }
    else note(S, `總統罷免案表決：${v.yes} 票，未達 2/3（${T.recallPass} 票），不成立。`);
  }
}

function resolveImpeachmentTrial(S) {
  const p = P(S), c = country(S), im = p.impeachment;
  if (!im || S.turn < im.dueTurn) return;
  const pAgree = clampN(0.25 + (50 - c.legitimacy) / 150, 0.05, 0.7);
  const agree = clampN(Math.round(15 * pAgree + gaussOf(p) * 1.6), 0, 15);
  const convict = courtConvicts(agree);
  note(S, `憲法法庭判決：${agree} 位大法官同意彈劾成立（需 ${atLeast(15, 2, 3)} 位）——${convict ? "彈劾成立" : "彈劾不成立"}。`);
  if (convict) removePresident(S, "憲法法庭宣告彈劾成立", "impeachment");
  else { p.impeachment = null; applyEffects(S, { legitimacy: 3, approval: 2 }); }
}

function resolveRecallVote(S) {
  const p = P(S), c = country(S), r = p.recall;
  if (!r || S.turn < r.voteTurn) return;
  const E = 19_500_000;
  const turnout = clampN(0.4 + (50 - c.approval) / 200 + gaussOf(p) * 0.03, 0.2, 0.85);
  const share = clampN(((100 - c.approval) / 100) * 0.9 + gaussOf(p) * 0.03, 0.05, 0.95);
  const votes = Math.round(E * turnout), yes = Math.round(votes * share), no = votes - yes;
  const pass = recallVotePasses(votes, yes, no, E);
  note(S, `總統罷免投票：投票率 ${(turnout * 100).toFixed(1)}%（需過選舉人總額半數），同意 ${(yes / 10000).toFixed(0)} 萬、不同意 ${(no / 10000).toFixed(0)} 萬——${pass ? "通過" : "不通過"}。`);
  reportResult(S, { title: "總統罷免投票結果", rows: [["投票率", `${(turnout * 100).toFixed(1)}%`], ["同意", `${(yes / 10000).toFixed(0)} 萬`], ["不同意", `${(no / 10000).toFixed(0)} 萬`]],
    gap: "", lead: pass ? "罷免通過" : "罷免不通過", impact: pass ? "總統去職，依法由副總統繼任。" : "罷免失敗，總統正當性與支持率回升。", next: pass ? ["處理繼任與內閣"] : ["趁勢推動政策", "修補與反對陣營的關係"] });
  if (pass) removePresident(S, "罷免案通過", "recall");
  else { p.recall = null; applyEffects(S, { legitimacy: 3, approval: 3 }); }
}

// ───────── 事件可呼叫的動作（choice.acts）─────────
export const ACT_TYPES = ["appointPremier", "replacePremier", "lobby", "ncVote", "dissolve", "campaignBoost", "reconsider", "budgetDeadlock", "citizenInitiative", "emergencyDecree", "coalitionBreak", "coalitionPatch", "warElection", "warPhase", "caucus", "procure", "warGauge", "csRespond", "warTalks", "warCmd"];

export function runActs(S, acts = []) {
  const texts = []; let chain = null;
  for (const a of acts) {
    const p = P(S);
    let r = ok();
    switch (a.type) {
      case "appointPremier": r = appointPremier(S, a.stance); break;
      case "replacePremier": p.nc = null; p.lobby = 0; r = appointPremier(S, a.stance); break;
      case "lobby": p.lobby = clampN(p.lobby + (a.value ?? 0), 0, 1); break;
      case "ncVote": r = resolveNoConfidence(S); break;
      case "dissolve": r = dissolveLegislature(S); break;
      case "campaignBoost": p.campaignBoost = clampN(p.campaignBoost + (a.value ?? 0), -8, 8); break;
      case "reconsider": r = reconsiderBill(S); break;
      case "budgetDeadlock": p.budgetDeadlock = clampN(p.budgetDeadlock + (a.delta ?? 0), 0, 3); break;
      case "citizenInitiative": r = citizenInitiative(S, a.template); break;
      case "emergencyDecree": r = issueEmergencyDecree(S, a.kind); break;
      case "coalitionBreak": dissolveCoalition(S, a.why); break;
      case "warElection": r = warElectionAct(S, a.option); break;
      case "warPhase": r = warPhaseAct(S, a.to); break;
      case "warTalks": warTalksAct(S); break;
      case "warCmd": if (S.wartime) for (const [k, v] of Object.entries(a.set ?? {})) if (k in CMD_START) S.wartime[k] = v; break;
      case "procure": { const t = shiftProcurement(S, a.turns); if (t) texts.push(t); break; }
      case "csRespond": { // 兩岸前因後果：你的選擇改變對岸態度，對岸的回應寫進國情簡報
        const cs = S.crossStrait ??= { attitude: 50, response: "", turn: 0 };
        cs.attitude = clampN(cs.attitude + (a.delta ?? 0), 0, 100);
        if (a.text) { cs.response = a.text; cs.turn = S.turn; }
        if (S.player === "taiwan" && a.delta) applyEffects(S, { "relations.china": Math.round(a.delta / 3) });
        break;
      }
      case "warGauge": if (S.wartime) for (const [k, d] of Object.entries(a.gauges)) S.wartime[k] = clampN(Math.round((S.wartime[k] + d) * 10) / 10, 0, k === "supply" ? 12 : 100); break;
      case "caucus": if (S.caucus) { S.caucus.influence = clampN(S.caucus.influence + (a.influence ?? 0), 0, 100); S.caucus.momentum = clampN(S.caucus.momentum + (a.momentum ?? 0), -5, 5); } if (a.unity) p.unity = clampN((p.unity ?? 60) + a.unity, 0, 100); break;
      case "coalitionPatch": if (p.coalition) { p.coalition.stability = clampN(p.coalition.stability + (a.stability ?? 0), 0, 100); p.coalition.consensus = clampN(p.coalition.consensus + (a.consensus ?? 0), 0, 100); } break;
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
  if (now >= p.local.nextAbs) holdLocalElections(S);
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

  // 距離下一次全國性選舉的回合數（季）
  const nexts = [pr.pending ? null : pr.termStart + PRES_ELECTION_OFFSET, ly.status === "sitting" && !ly.pending ? ly.termStart + LY_ELECTION_OFFSET : null, ly.snapElectionAbs].filter((x) => x != null && x >= now);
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
      recallBarred: now - pr.termStart < 12,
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
