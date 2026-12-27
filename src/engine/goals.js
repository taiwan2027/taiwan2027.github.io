// 三黨各自的勝利條件（台灣玩家）：進度紀錄、選後結算與結局評價。規則見 docs/ENDINGS.md §1.5。
// 只讀其他系統的狀態並寫入 S.goals；達成的項目永久保留。不使用亂數。
import { addLog, recordChoice } from "./state.js";
import { nowAbs, T } from "./constitution.js";
import { PRES_ELECTION_OFFSET, LY_ELECTION_OFFSET } from "./politics.js";
import { roleOf } from "./roles.js";
import { reportResult } from "./election_report.js";
import { scheduleEvent } from "./events.js";
import { PARTIES } from "../data/politics.js";
import { BILLS } from "../data/bills.js";
import { PARTY_GOALS, GOAL_N as N, DEP_ACTIONS } from "../data/goals.js";

const AREA = Object.fromEntries(BILLS.map((b) => [b.id, b.area]));
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const seatsOf = (S) => S.politics.ly.seats[S.goals.party] ?? 0;
const governs = (S) => S.politics.presidentParty === S.goals.party && roleOf(S) !== "caucus";
/** 溝通管道：與主軸的「兩岸溝通」同一公式（對岸態度與緊張度）。 */
const channel = (S) => Math.round((S.crossStrait?.attitude ?? 50) * 0.6 + (100 - S.tension) * 0.4);

/** chair：以在野黨主席開局（藍、白）；本黨勝選即就任總統，敗選直接回到在野。 */
export const initGoals = (S, party, chair = false) => ({
  party, chair, done: {}, ach: [], lyTerm: S.politics.ly.termNo, maj: 0, termStart: S.politics.president.termStart, personNo: S.politics.president.personNo, gov: S.politics.presidentParty,
  term: false, governed: party === S.politics.presidentParty, warGov: null, jointAsked: false,
  dep: N.depStart, chan: null, co: null, breakups: 0, frame: null,
});

const mark = (S, key) => {
  const g = S.goals;
  if (g.done[key]) return;
  g.done[key] = S.turn;
  const row = PARTY_GOALS[g.party].rows.find((r) => r.key === key);
  if (row) { addLog(S, `目標達成（永久保留）：${row.label}`); recordChoice(S, `目標達成：${row.label}`); }
};
const achieve = (S, name) => { if (!S.goals.ach.includes(name)) { S.goals.ach.push(name); addLog(S, `成就：${name}`); recordChoice(S, `成就：${name}`); } };

/** 行動對「對中經濟依賴」的影響（actions.js 執行後呼叫）。 */
export function goalsOnAction(S, id) {
  if (S.goals && DEP_ACTIONS[id]) S.goals.dep = clampN(S.goals.dep + DEP_ACTIONS[id], 0, 100);
}

/** 開戰當下由誰執政（wartime.js 的 startWar 呼叫）。 */
export function goalsOnWar(S) { if (S.goals) { S.goals.warGov ??= governs(S); askJoint(S); } }
/** 封鎖或開戰時請在野表態一次：朝野共同聲明。 */
function askJoint(S) {
  if (roleOf(S) !== "caucus" || !["blockade", "war"].includes(S.phase) || S.goals.jointAsked) return;
  S.goals.jointAsked = true; scheduleEvent(S, "war_opp_joint", 0);
}

const windowsClosed = (S) => Object.values(S.story?.windows ?? {}).filter((w) => w.state === "closed" || w.how === "step").length;

/** 藍的執政條件（選後結算與結局時檢查）。 */
function blueRecord(S) {
  const g = S.goals, c = S.countries.taiwan;
  return [
    ["執政過", g.governed], ["執政時沒有開戰", g.warGov !== true],
    ["溝通管道撐過總統換人，或安排經國會與公民複決通過", !!(g.done.chan || g.done.deal)],
    [`對中經濟依賴 ${Math.ceil(g.dep)}（≤ ${N.depMax}）`, g.dep <= N.depMax], [`戰備 ${c.readiness}（≥ ${N.caReady}）`, c.readiness >= N.caReady],
  ];
}

/** 每季推進（turn.js 在政治結算後呼叫）。 */
export function goalsTick(S) {
  const g = S.goals, p = S.politics;
  if (!g || !p) return;
  const pr = p.president, seats = seatsOf(S), pid = g.party;

  // 對中經濟依賴：跟著兩岸關係走，靠分散市場的行動往下壓
  const target = N.depBase + S.countries.taiwan.relations.china * N.depChina;
  g.dep = clampN(g.dep + (target - g.dep) * N.depRate, 0, 100);

  // 總統任期：本黨贏來的任期做滿，才算「做完一任」
  const newTerm = pr.termStart !== g.termStart;
  if (newTerm) {
    if (g.term) mark(S, "term");
    g.term = p.presidentParty === pid;
    if (g.term) { g.governed = true; if (S.year < 2040) mark(S, "president"); } // 2040 年的大選不算「2040 年前」
    if (pr.personNo !== g.personNo && g.gov === pid && channel(S) >= N.chanStart) g.chan = { turn: S.turn };
    if (g.term && pid === "ca" && seats >= T.reconsiderMaintain && S.year === 2028) achieve(S, "完全執政");
  } else if (pr.personNo !== g.personNo && p.presidentParty === pid) g.term = false; // 任內被罷免或彈劾：這一任不算做完
  g.termStart = pr.termStart; g.personNo = pr.personNo;
  if (g.chan && S.turn - g.chan.turn >= N.chanQuarters) { if (channel(S) >= N.chanHold) g.done.chan ??= S.turn; g.chan = null; }
  const ref = p.referendum.proposals.find((x) => x.template === "cross_strait_arrangement" && x.result?.turn === S.turn);
  if (ref?.result.pass && ref.source !== "citizen" && governs(S) && channel(S) >= N.dealChan) g.done.deal ??= S.turn;

  // 國會
  if (p.ly.termNo !== g.lyTerm) { // 新一屆就職才算（開局的席次不算），沒過半就重新計算
    g.maj = seats >= T.reconsiderMaintain ? (g.maj ?? 0) + 1 : 0;
    if (g.maj >= N.majTerms) mark(S, "majority");
  }
  if (seats >= T.reconsiderMaintain && pid === "xs") achieve(S, "第三條路");
  if (seats >= N.xsSeats) mark(S, "seats");

  // 聯合政府：合計過半的季數與跨黨法案；不是因為改朝換代而結束就算散了一次
  const co = p.coalition, mine = co && (p.presidentParty === pid || co.partners.includes(pid));
  if (g.co && !mine && g.gov === p.presidentParty) g.breakups++;
  if (!mine) g.co = null;
  else {
    if (!g.co || g.co.since !== co.since) g.co = { since: co.since, q: 0, bills: 0, def: 0 };
    if ([p.presidentParty, ...co.partners].reduce((a, id) => a + (p.ly.seats[id] ?? 0), 0) >= T.reconsiderMaintain) g.co.q++;
    for (const b of (p.billsDone ?? []).filter((x) => x.turn === S.turn && x.cross)) { g.co.bills++; if (AREA[b.id] === "defense") g.co.def++; }
    if (g.co.q >= N.coQuarters && g.co.bills >= N.coBills && g.co.def >= 1) mark(S, "coalition");
  }
  g.gov = p.presidentParty;

  // 化解路線（談判框架）成立時，記下是誰執政、本黨是不是關鍵票
  if (S.story?.resolved && !g.frame) g.frame = { own: governs(S), key: keyVote(S) };

  askJoint(S); // 封鎖，或開戰後才轉為在野

  // 選後結算：新國會或新總統就職的這一季
  if (newTerm || p.ly.termNo !== g.lyTerm) { const soon = !newTerm && !!pr.pending; g.lyTerm = p.ly.termNo; settle(S, soon); } // 總統再過一季才就職：那時一起結算，不連開兩張
}

/** 本黨是不是國會的關鍵票：在聯合政府裡，而且沒有本黨就不過半。 */
function keyVote(S) {
  const p = S.politics, co = p.coalition, pid = S.goals.party, seats = p.ly.seats;
  if (!co || !(p.presidentParty === pid || co.partners.includes(pid))) return false;
  const total = [p.presidentParty, ...co.partners].reduce((a, id) => a + (seats[id] ?? 0), 0);
  return total >= T.reconsiderMaintain && total - (seats[pid] ?? 0) < T.reconsiderMaintain;
}

function settle(S, soon = false) {
  if (S.goals.party === "ca" && blueRecord(S).every(([, okd]) => okd)) mark(S, "record");
  if (soon) return;
  const v = goalsView(S);
  addLog(S, `選後目標結算（${v.title}）：${tally(v)}。`);
  reportResult(S, { title: `選後目標結算：${v.title}`, lead: tally(v), rows: v.rows.map((r) => [r.label, `${r.prov ? "◐ 達成（暫計）" : r.done ? "✓ 達成" : r.lost ? "✗ 做不到了" : "○ 未達成"}｜${r.now}`]), gap: "",
    impact: v.warn || "已達成的項目永久保留，之後選舉失利也不會收回。", next: [v.rows.find((r) => !r.done && !r.lost)?.how ?? "守住共同底線，走到 2040 年"] });
}

/** 要到結局才定案的項目：平時照目前狀況算，並標「暫計」。 */
const AT_END = ["strength", "noStart", "record"];
/** 已經沒有機會的那一項，說明為什麼：打過仗以後窗口不再算；仗是你開的；你執政時開過戰。 */
const LOST = {
  windows: (S) => !!S.wartime?.warStart && "打過仗以後，剩下的窗口不再算，這一項做不到了",
  noStart: (S) => !!S.wartime?.warStart && S.wartime.by === "player" && "是你先開的仗，這一項做不到了",
  record: (S) => S.goals.warGov === true && "你執政的時候開過戰，這一項做不到了",
};
/** 三項目標的現況。選後結算、畫面與結局都用這一套算法。 */
function rowState(S, key) {
  const g = S.goals, c = S.countries.taiwan, d = g.done, seats = seatsOf(S);
  switch (key) {
    case "windows": { const n = windowsClosed(S); return [n >= N.windows, `已關上 ${n}／${N.windows} 個${n < N.windows && LOST.windows(S) ? "，打過仗以後不再算" : "（共 6 個）"}`]; }
    case "strength": { const u = c.relations.usa; return [c.readiness >= N.hcReady && u >= N.hcUsa, `戰備 ${c.readiness}、對美 ${u}（結局時都要 ≥ ${N.hcReady}）`]; }
    case "noStart": { const by = S.wartime?.warStart && S.wartime.by === "player"; return [!by, by ? "戰爭由你開啟" : "沒有主動開戰"]; }
    case "term": return [!!d.term, d.term ? "已做滿一任" : d.president ? (g.term ? "已勝選，任期進行中" : "贏過大選，還沒做滿一任") : "尚未贏得總統大選"];
    case "majority": return [!!d.majority, `${d.majority ? "已達成" : g.maj ? `已過半 ${g.maj} 屆，再贏下一次就達成` : `連續過半 0／${N.majTerms} 屆`}，目前 ${seats}／${T.reconsiderMaintain} 席`];
    case "record": { const r = blueRecord(S); return [!!d.record || r.every(([, okd]) => okd), r.map(([t, okd]) => `${okd ? "✓" : "✗"}${t}`).join("、")]; }
    case "seats": return [!!d.seats, `${d.seats ? "曾達標，" : ""}目前 ${seats}／${N.xsSeats} 席`];
    case "coalition": return [!!d.coalition, g.co ? `已撐 ${g.co.q}／${N.coQuarters} 季，跨黨法案 ${g.co.bills}／${N.coBills}（國防 ${g.co.def}／1）` : "目前不在聯合政府"];
    case "president": return [!!d.president, d.president ? "已勝選並就職" : S.politics.president.pending?.party === g.party ? "已勝選，等待就職" : "尚未贏得總統大選"];
  }
}

/** 專屬失敗：綠「孤軍」、藍「溫水」、白「被吃掉」。 */
function ownFailure(S) {
  const g = S.goals, c = S.countries.taiwan, commit = c.allies?.usa?.commit ?? 50;
  if (g.party === "hc") return c.readiness >= N.hcReady && commit < N.aloneCommit && (S.wartime?.by === "player" || S.tension >= N.aloneTension);
  if (g.party === "ca") return g.governed && !S.wartime?.warStart && g.dep >= N.warmDep && c.readiness < N.warmReady;
  return seatsOf(S) <= N.eatenSeats || g.breakups >= N.eatenBreakups;
}

/** 「2／3 項達成（其中 1 項暫計）」 */
const tally = (v) => { const n = v.rows.filter((r) => r.done).length, k = v.rows.filter((r) => r.prov).length; return `${n}／3 項達成${k ? `（其中 ${k} 項暫計，結局時定案）` : ""}`; };
/** 給畫面：目標名稱、三項進度、警告。final：結局已定，不再有暫計。 */
export function goalsView(S, final = false) {
  const g = S.goals;
  if (!g) return null;
  const def = PARTY_GOALS[g.party];
  return { party: g.party, title: `${PARTIES[g.party].short}「${def.name}」`, name: def.name, level: def.level, ach: g.ach,
    rows: def.rows.map((r) => { const [done, now] = rowState(S, r.key), lost = (!done && LOST[r.key]?.(S)) || false; return { key: r.key, label: r.label, how: lost || r.how, done, now, lost: !!lost, prov: !final && done && !g.done[r.key] && AT_END.includes(r.key) }; }),
    warn: ownFailure(S) ? `有「${def.fail.name}」的危險：${def.fail.text}` : "" };
}

const FLOOR = {
  annexation_accepted: "被迫統一", war_annexation: "被迫統一", tw_surrender_without_war: "被迫統一", tw_blockade_capitulation: "封鎖屈服",
  tw_political_collapse: "政府崩解", war_mutual_ruin: "戰火慘敗",
};
/** 凍結的選舉到結局時仍沒有舉行。 */
export function electionsStopped(S) {
  const p = S.politics, now = nowAbs(S);
  return !!p.frozeElection && ((!p.president.pending && now >= p.president.termStart + PRES_ELECTION_OFFSET) || (!p.ly.pending && now >= p.ly.termStart + LY_ELECTION_OFFSET));
}

/** 特定結局的評價（docs/ENDINGS.md §1.5 的對照表）；回傳 null 表示只看三項目標。 */
function endingGrade(S, id) {
  const g = S.goals, pid = g.party, w = S.wartime;
  if (id === "war_rival_sues_for_peace" || id === "war_regime_collapse_rival") {
    if (pid === "hc") return ["慘勝", "守住了自主，但付出了戰爭的代價"];
    if (pid === "ca") return g.warGov ? ["平", "戰爭發生在你執政的時候"] : S.countries.taiwan.mem.flags.opp_joint_statement != null ? ["慘勝", "開戰時你在野，並支持朝野共同聲明"] : ["平", "開戰時你在野，但沒有支持共同聲明"];
    return S.politics.coalition && g.co && g.co.since <= w.warStart ? ["慘勝", "聯合政府在戰時沒有散"] : ["平", "戰時沒有撐住一個聯合政府"];
  }
  const frame = id === "war_negotiated_framework" ? { own: governs(S), key: keyVote(S) } : id === "frozen_stalemate" ? g.frame : null;
  if (frame) {
    if (pid === "hc") return S.countries.taiwan.readiness >= N.frameReady ? ["慘勝", "談成框架，戰備沒有降"] : ["平", "談成框架，但戰備降了下來"];
    if (pid === "ca") return frame.own ? ["勝", "框架由你執政時簽成"] : ["平", "框架由別人執政時簽成"];
    return frame.key || frame.own ? ["慘勝", "框架成立時你握有關鍵票"] : ["平", "框架成立時你不是關鍵票"];
  }
  if (id === "tw_independence_secured") return pid === "hc" ? ["慘勝", "地位確立，但代價與後續風險都在"] : ["平", "地位改變不是本黨的目標"];
  return null;
}

const ORDER = ["慘敗", "敗", "平", "慘勝", "勝"];
/** 結局評價：先看共同底線，再看專屬失敗，最後看目標與結局對照。任期結束（可繼續）只列進度。 */
export function partyVerdict(S, id) {
  if (!S.goals) return null;
  const v = goalsView(S, true), n = v.rows.filter((r) => r.done).length, pid = v.party, def = PARTY_GOALS[pid];
  if (id.startsWith("tw_term_end_")) return { grade: null, n, text: `${v.title}：目前 ${tally(goalsView(S))}。` };
  const floor = FLOOR[id] ?? (electionsStopped(S) ? "選舉無限期停止" : null);
  let grade, why;
  const byGoals = n === 3 ? "勝" : n === 2 ? "慘勝" : n === 1 && pid !== "hc" ? "平" : "敗";
  const e = endingGrade(S, id);
  if (floor) { grade = ["政府崩解", "選舉無限期停止"].includes(floor) ? "敗" : "慘敗"; why = `跌破共同底線（${floor}），三項目標不再計算`; }
  else if (ownFailure(S)) { grade = "敗"; why = `「${def.fail.name}」：${def.fail.text}`; }
  else if (id === "frozen_stalemate") {
    grade = e && ORDER.indexOf(e[0]) > ORDER.indexOf(byGoals) ? e[0] : byGoals; why = grade === byGoals ? `三項目標達成 ${n} 項` : e[1];
    if (S.phase === "war" && grade === "勝") { grade = "慘勝"; why = "目標都達成了，但戰爭到 2040 年還沒有結束"; }
  } else if (e) [grade, why] = e;
  else { grade = byGoals; why = `三項目標達成 ${n} 項`; }
  return { grade, n, floor, text: `${v.title}：${grade}。${why}。` };
}
