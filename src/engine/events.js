import { verdictIs } from "./trial.js";
import { turnoutText } from "./turnout.js";
import { seatIs, signText } from "./seat.js";
import { kmIs } from "./kinmen.js";
import { SEQUELS } from "../data/events/sequels.js";
import { fiscView } from "./fiscal.js";
import { EVENTS } from "../data/events/index.js";
import { doctrineEventMult } from "./doctrine.js";
import { intelMargin, confidenceOf } from "./intel.js";
import { styleEventMult, partyFits } from "./party_style.js";
import { statLabel } from "../data/labels.js";
import { modEventMult, hasSpirit } from "./spirits.js";
import { allyValue } from "./alliance.js";
import { SPIRITS } from "../data/spirits.js";
import { country, easeSpend, bookBudget, mem, addLog, applyEffects, ok, fail, GLOBAL_KEYS, monthsToTurns, quarterOf } from "./state.js";
import { nextFloat } from "./rng.js";
import { pollValue } from "./polls.js";
import { moodNote } from "./yearlyPoll.js";
import { polFields, runActs, ncMath, recallWord } from "./politics.js";
import { POLL_DEFS } from "../data/politics.js";
import { axisName, cabinetBlock, cabinetNote, mainlineOnChoice, mainState } from "./mainline.js";
import { ADVISOR_MAP } from "../data/advisors.js";
import { BILLS, billTitle, billPasses } from "../data/bills.js";
import { PRESSURE_AGAIN } from "../data/events/pressure_again.js";
import { TW_BRIEFS } from "../data/events/tw_briefs.js";
const BILL_MAP = Object.fromEntries(BILLS.map((b) => [b.id, b]));
import { storyValue, storyOnChoice, GROUPS, caseStale } from "./story.js";
import { STORYLET_LINKS, STORYLET_THEMES, FLAG_SOURCES, LINK_WINDOW } from "../data/storylets.js";
import { openBeats, beatFor, BEAT_EVENTS } from "./narrative.js";
import { DRILL_EVENTS, PRELUDE_EVENTS, PRELUDE_WINDOW } from "../data/narrative.js";
import { pickReport, reportEvent } from "../data/events/reports.js";
import { rivalEvent } from "../data/events/rivals.js";
import { twEvent, SAME } from "../data/events/tw_more.js"; // 台灣開局的文字層：第二次、第三次、打仗時的寫法
import { CN_SKIP, cnEvent, cnMisfit } from "../data/events/cn_view.js";
import { cnOf, cnValue, twParty, twWinner, twDid, taipei } from "./cnstory.js";
import { castEvent, castText, focusNow, gone } from "./cast.js";
import { SIDE_NODE_EVENTS } from "../data/sidelines.js";
import { briefNode } from "./sidelines.js";
import { roleOf, eventAllowed, ownGov, partnerOf } from "./roles.js";
import { coalitionCost } from "./parliament.js";
import { refOpen } from "./referendum.js";
import { MARKS } from "../data/marks.js";
import { stamp, findMark, lastRow, ledgerOf } from "./ledger.js";
import { reefIs, reefText, nightStep } from "./reef.js";
import { PLANS } from "./postwar.js";
import { chainText, chainSpoken, chainBusy } from "./chains.js";
import { govLine, presName, seatLine, replaced, addLater, SCRIPT_FIRST } from "./oppstory.js";
import { LATER_HOT } from "../data/events/later_hot.js";

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
/** 旗標 → 會設定它的事件（找「因為」的來源用）。 */
const FLAG_SETTERS = {};
for (const e of EVENTS) for (const ch of e.choices) for (const f of [...(ch.setFlags ?? []), ...(ch.random ?? []).flatMap((o) => o.setFlags ?? [])]) (FLAG_SETTERS[f] ??= new Set()).add(e.id);
const THEME_OF = {};
for (const g of STORYLET_THEMES) for (const id of g) THEME_OF[id] = g;

/** 預設冷卻（月；執行時換算成季）：同一事件在冷卻期內不會再被隨機抽到。資料檔的 cooldown、trigger.delay、within 都以「月」書寫。 */
export const DEFAULT_COOLDOWN = 12;
export const DEFAULT_WEIGHT = 10;
/** 本回合發生隨機事件的機率 = BASE + PER_TENSION × 緊張度（後續事件不受影響，一定觸發）。 */
export const EVENT_BASE_CHANCE = 0.8;
export const EVENT_TENSION_CHANCE = 0.003;

// ───────── 條件 ─────────
const COMPARATORS = {
  lt: (a, b) => a < b, lte: (a, b) => a <= b,
  gt: (a, b) => a > b, gte: (a, b) => a >= b, eq: (a, b) => a === b,
};
export const COMPARATOR_KEYS = Object.keys(COMPARATORS);

function compare(value, cond) {
  if (typeof value !== "number") return false; // 取不到數值（例如玩自己國家的「對自己關係」）視為不成立
  let any = false;
  for (const [op, fn] of Object.entries(COMPARATORS)) {
    if (op in cond) { any = true; if (!fn(value, cond[op])) return false; }
  }
  return any;
}

/** 最大的那幾個決定做過沒有、結果是哪一種（src/data/extremes.js）；舊存檔只記得宣布獨立成功的那一次。 */
export const extOf = (S, id) => S.extreme?.did?.[id] ?? (id === "declare_independence" && S.extreme?.independence ? { turn: S.extreme.independence.turn, end: "ok" } : null);

/** 單一條件。形式見 docs/EVENTS.md。 */
export function checkCondition(S, cond) {
  const c = country(S), m = mem(S);
  if ("anyOf" in cond) return cond.anyOf.some((x) => checkCondition(S, x));
  if ("allOf" in cond) return cond.allOf.every((x) => checkCondition(S, x));
  if ("not" in cond) return !checkCondition(S, cond.not);
  if ("flag" in cond) return cond.flag in m.flags;
  if ("since" in cond) { const t = m.flags[cond.since]; return t != null && S.turn - t <= monthsToTurns(cond.within); } // 引擎記下的時點（就職、政黨輪替）距今多久
  if ("passed" in cond) return billPasses(S.politics, cond.passed) > 0;
  if ("noFlag" in cond) return !(cond.noFlag in m.flags);
  if ("seen" in cond) {
    const s = m.seen[cond.seen];
    return !!s && (cond.within == null || S.turn - s.turn <= monthsToTurns(cond.within));
  }
  if ("notSeen" in cond) return !m.seen[cond.notSeen];
  if ("chose" in cond) return m.seen[cond.chose]?.choice === cond.choice;
  if ("ext" in cond) { const x = extOf(S, cond.ext); return !!x && (cond.end == null || x.end === cond.end) && (cond.within == null || S.turn - x.turn <= monthsToTurns(cond.within)); } // 最大的那幾個決定
  if ("byGov" in cond) return !!m.seen[cond.byGov]?.brief; // 那件事是前一任政府處理的，你當時不在這張桌子上
  if ("relation" in cond) return compare(c.relations[cond.relation], cond);
  // 民調條件只讀「顯示值」（含誤差），不讀隱藏的真實民意
  if ("poll" in cond) return compare(pollValue(S, cond.poll), cond);
  // 憲政條件（僅玩家為台灣時有意義）：席次、解散窗口、任期、公投統計等，欄位見 politics.js 的 POL_FIELD_KEYS
  if ("pol" in cond) return S.player === "taiwan" && compare(polFields(S)[cond.pol], cond);
  if ("stat" in cond) {
    const v = cond.stat === "turn" ? S.turn
      : cond.stat === "month" ? S.month
      : cond.stat === "year" ? S.year
      : cond.stat === "electionIn" ? S.electionIn
      : GLOBAL_KEYS.includes(cond.stat) ? S[cond.stat]
      : c[cond.stat];
    return compare(v, cond);
  }
  if ("cs" in cond) return compare((S.crossStrait?.attitude ?? 50), cond);
  if ("fisc" in cond) return compare(fiscView(c)[cond.fisc], cond);
  if ("spirit" in cond) return hasSpirit(c, cond.spirit);
  if ("law" in cond) return compare(c.laws?.[cond.law] ?? 0, cond);
  if ("focus" in cond) return !!S.focus?.done.includes(cond.focus);
  if ("stock" in cond) return compare(c.stocks?.[cond.stock] ?? 50, cond);
  if ("ally" in cond) return compare(allyValue(c, cond.ally) ?? 0, cond);
  if ("ruling" in cond) return S.player === "taiwan" && S.politics?.presidentParty === cond.ruling;
  if ("phase" in cond) return cond.phase.includes(S.phase ?? "peace");
  if ("war" in cond) return !!S.wartime && compare(S.wartime[cond.war], cond);
  if ("cab" in cond) { const id = c.cabinet?.[cond.cab]; return !!ADVISOR_MAP[id] && compare(c.cabMood?.[id] ?? 60, cond); }
  if ("main" in cond) return compare(mainState(S).axes[cond.main], cond);
  if ("story" in cond) return compare(storyValue(S, cond.story), cond);
  if ("usType" in cond) return S.story?.us.type === cond.usType;
  if ("mark" in cond) { if (!MARKS[cond.mark]) throw new Error(`未知的印記 ${cond.mark}`); return !!findMark(S, cond.mark, cond.by); } // 登記簿上有沒有這枚印記
  if ("rerun" in cond) return cond.rerun === (roleOf(S) === "president" && (S.politics.president.termsServed ?? 1) < 2); // 還能競選連任的總統
  if ("reef" in cond) return S.player === "taiwan" && reefIs(S, cond.reef); // 北礁之夜你手上有什麼
  if ("role" in cond) return S.player === "taiwan" && roleOf(S) === cond.role;
  if ("verdict" in cond) return verdictIs(S, cond.verdict); // 創黨主席的案子宣判了沒有、是哪一種
  if ("seat" in cond) return seatIs(S, cond.seat); // 對岸主位的狀態與會議室的傾向
  if ("km" in cond) return kmIs(S, cond.km); // 金門的狀態、走哪一條線、怎麼收
  if ("mine" in cond) return S.goals?.party === cond.mine; // 你是哪一黨
  if ("my" in cond) return compare(myValue(S, cond.my), cond);
  if ("cn" in cond) return compare(cnValue(S, cond.cn), cond); // 中國玩家：會議室的真話 V、急迫感 W
  if ("twp" in cond) return twParty(S) === cond.twp; // 中國玩家：台北現在誰執政
  if ("twwon" in cond) return twWinner(S) === cond.twwon; // 中國玩家：台灣最近一次大選誰贏
  if ("here" in cond) return !gone(S, cond.here); // 中國玩家：這個人還坐在會議室裡（src/engine/cast.js）
  if ("gone" in cond) return gone(S, cond.gone);
  if ("did" in cond) return twDid(S, cond.did) === cond.choice; // 中國玩家：共用年表上的那件事，台北怎麼選
  if ("govChose" in cond) return S.story?.gov?.[cond.govChose] === cond.choice; // 在野時，政府在那件事上選了什麼
  if ("intel" in cond) { const conf = confidenceOf(intelMargin(S)); return cond.intel === "high" ? conf === "高" : cond.intel === "low" ? conf === "低" : conf !== "低"; }
  throw new Error(`未知的條件：${JSON.stringify(cond)}`);
}

/** 你自己這一黨的數字：席次、在野合計席次、國會影響力、黨內團結、沒有回答的題數、聯合政府撐了幾季、散過幾次。 */
export const MY_KEYS = ["seats", "votes", "influence", "unity", "unanswered", "coQuarters", "breakups", "coMax", "coAgain", "governed", "counties"];
function myValue(S, k) {
  const g = S.goals, p = S.politics;
  if (!g || !p) return undefined;
  const gov = [p.presidentParty, ...(p.coalition?.partners ?? [])];
  return { seats: p.ly.seats[g.party] ?? 0, votes: Object.entries(p.ly.seats).reduce((a, [id, n]) => a + (gov.includes(id) ? 0 : n), 0), influence: S.caucus?.influence ?? 0, unity: p.unity ?? 60, unanswered: S.story?.unanswered ?? 0, coQuarters: g.co?.q ?? 0, breakups: g.breakups, coMax: S.story?.coMax ?? 0, coAgain: p.coAgain ?? 0, governed: g.governed ? 1 : 0, counties: p.local?.held?.[g.party] ?? 0 }[k];
}

export const checkAll = (S, conds = []) => conds.every((c) => checkCondition(S, c));

// ───────── 選事件 ─────────
/** 緊張度高於此值時，危機類事件權重乘上 CRISIS_TENSION_MULT。 */
export const CRISIS_TENSION = 50, CRISIS_TENSION_MULT = 2;
/** 同一個隨機事件每多出現一次，權重乘上這個值。 */
export const REPEAT_DECAY = 0.25;

// ───────── 劇情片段（storylet）：前後文與顯著性 ─────────
/** 接續劇情被優先抽到的機率（StoryletManager 的 priority 分層；其餘情況照權重從全部可抽事件中抽）。 */
export const FOLLOW_CHANCE = 0.8;
/** 隨機事件再次出現的最短間隔（月）。 */
export const MIN_REPEAT_GAP = 24;

/** 這件事當時叫什麼：中國開局照會議紀錄寫的標題（同一件事第二次來，標題不一樣），沒有紀錄就用中國的說法。 */
export const titleOf = (S, id, row) => (S.player === "china" && EVENT_MAP[id] ? (row ?? lastRow(S, id))?.say?.[0] ?? cnEvent(EVENT_MAP[id]).title : EVENT_MAP[id]?.title) ?? id;

/** 事件的前因參照：STORYLET_LINKS 加上條件與權重修正裡引用的 seen／chose／flag。 */
function causeRefs(ev) {
  const out = [...(STORYLET_LINKS[ev.id] ?? [])];
  const walk = (cs = []) => { for (const c of cs) {
    if (c.seen) out.push(c.seen); if (c.chose) out.push(c.chose); if (c.flag) out.push(`flag:${c.flag}`);
    walk(c.anyOf); walk(c.allOf);
  } };
  walk(ev.conditions); for (const m of ev.weightMods ?? []) walk(m.if);
  return out;
}

/** 最近（LINK_WINDOW 內）發生過的前因：{ turn, title, id? }；沒有就回傳 null。 */
export function storyletCause(S, ev) {
  const m = mem(S), win = monthsToTurns(LINK_WINDOW);
  let best = null;
  for (const ref of causeRefs(ev)) {
    let hit = null;
    if (ref.startsWith("flag:")) {
      const f = ref.slice(5), t = m.flags[f];
      if (t == null) continue;
      const setter = [...(FLAG_SETTERS[f] ?? [])].filter((id) => m.seen[id]).sort((a, b) => m.seen[b].turn - m.seen[a].turn)[0];
      hit = setter ? { turn: t, id: setter, title: titleOf(S, setter) } : FLAG_SOURCES[f] ? { turn: t, title: FLAG_SOURCES[f] } : null;
    } else if (m.seen[ref] && ref !== ev.id) hit = { turn: m.seen[ref].turn, id: ref, title: titleOf(S, ref) };
    if (hit && S.turn - hit.turn <= win && (!best || hit.turn > best.turn)) best = hit;
  }
  return best;
}

export function eventWeight(S, ev) {
  let w = ev.weight ?? DEFAULT_WEIGHT;
  if (ev.category === "crisis" && S.tension > CRISIS_TENSION) w *= CRISIS_TENSION_MULT;
  for (const mod of ev.weightMods ?? []) if (checkAll(S, mod.if)) w *= mod.mult;
  const path = S.main?.path, r = S.main?.results ?? {}; // 主線回頭影響支線：選定的主路相關事件較常出現；第二章韌性未達成時危機較常出現
  if (path === "backing" && ["diplomacy", "country", "institution"].includes(ev.category)) w *= 1.3;
  if (path === "channel" && /^(cs_|cross)/.test(ev.id)) w *= 1.3;
  if (r[2] === false && ev.category === "crisis") w *= 1.2;
  w *= REPEAT_DECAY ** (mem(S).times?.[ev.id] ?? 0); // 減少重複
  if (BEAT_EVENTS.has(ev.id) && !beatFor(S, ev)) w *= OFF_BEAT_MULT; // 劇情線：時機未到（或這一步已演過）的事件少出現，維持現實順序
  return w * doctrineEventMult(S, ev.category) * styleEventMult(S, ev.category) * modEventMult(country(S), ev.category);
}

/** 台灣玩家：打起來以後，沒有戰時寫法的平時事件不再演（還沒開的會、沒辦成的訪問、支線的下一步）；把政府當成別黨的事件，本黨執政時不演。 */
const PEACE_ONLY = new Set(["sv_c03", "gray_zone_pressure", "airspace_incident", "ladder_admin_pressure", "km_b3", "opp_km_b3"]);
/** 沒有另寫戰時版、但打仗也照樣會發生的事：選舉與憲政程序、內閣、財政、對岸換人、金門、盟友國內的辯論、天災。 */
const WAR_TOO = /^(war_|opp_|cn_h|km_|main_|focus_|case_|trans_|to_|cab|adv_|fin_|debt_|financial_stress|inflation_|energy_vol|intel_|all_(abandon|us_iso|jp_|summit)|tw_(nc|snap|impeachment|recall|bill|court|ref_after|l38|emergency|post_|poll_(support|high|dispute|usa))|sv_(t_[2di]|t_pre|us_|d_|e08|e11|a03|tutorial)|(ally_wavering|disinformation_campaign|ai_deepfake_crisis|cyber_incident|natural_disaster|nationals_abroad_crisis|unsc_lobbying|protest_wave|civil_unrest_escalation|sc_war_weary|sc_austerity|party_budget_tradeoff)$)/;
const phasesIn = (conds = []) => conds.flatMap((c) => c.phase ?? (c.anyOf ? phasesIn(c.anyOf) : []));
const warFit = new Map();
export function fitsWar(id) {
  if (!warFit.has(id)) {
    const e = twEvent(EVENT_MAP[id]);
    warFit.set(id, !PEACE_ONLY.has(id) && (!e || WAR_TOO.test(id) || !!e.warPool || phasesIn(e.conditions).includes("war") || (e.textVariants ?? []).some((v) => phasesIn(v.if).includes("war"))));
  }
  return warFit.get(id);
}
/** 宣布獨立以後：對岸的論壇、惠台名單、官方的桌子，不會再像沒事一樣地來；選前不會再吵要不要寫「和平協議」，辯論會也不會再問「九二共識」。沒有成功的那一次，兩年內也不會。 */
const NO_TABLE = new Set(["sv_e01", "sv_e02", "sv_e03", "sv_e06", "sv_e10", "sv_e12", "sv_m1_06", "sv_m1_07", "sv_m1_l1", "cs_official_contact", "cs_trade_talks", "cs_youth_exchange", "tk_table", "tk_phrase", "tk_date", "tk_list", "tk_sign", "tw_status_debate", "bj_factory", "opp_g_port"]);
const declared = (S) => { const x = extOf(S, "declare_independence"); return !!x && (x.end === "ok" || S.turn - x.turn <= 8); };
/** 宣布獨立還不到一年，也沒有把宣布收回來：緊張度降下來，也還不能當作沒事。 */
export const newlyDeclared = (S) => { const x = extOf(S, "declare_independence"); return !!x && S.turn - x.turn <= 4 && mem(S).seen.x_ind_alone?.choice !== 0; };
export const noTable = (S, id) => NO_TABLE.has(id) && declared(S);
/** 圍海、打仗時都不會發生的事：去對岸開論壇、返鄉包機、對岸的大單、做給選民看的軍演、選後的賀電、「六個禮拜沒有人想吵架」、船走了才吵的責任歸屬、水果禁令和惠台措施、彈藥車沒有出營區的演習、金門還沒有人說這叫封鎖的那幾幕。 */
const CALM_ONLY = new Set(["sv_e01", "sv_e02", "sv_e03", "sv_e04", "cs_election_reaction", "sv_c03", "party_crisis_blame", "sv_m1_04", "sv_m1_06", "sv_m1_07", "sv_m1_l1", ...["cn_h4", "km_a1", "km_b1", "km_b2"].flatMap((id) => [id, `opp_${id}`])]);
/** 停火一年內、解圍半年內：論壇、包機、大單、做給選民看的軍演，都還不會來。 */
const TOO_SOON = new Set(["sv_e01", "sv_e02", "sv_e03", "sv_e04"]);
const tooSoon = (S, id) => { if (!TOO_SOON.has(id)) return false; const t = S.wartime?.truceAt, l = S.phaseLog?.findLast((x) => x.from === "blockade" && x.to !== "war")?.turn; return t != null && S.turn - t < 4 || l != null && S.turn - l < 2; };
const VS_GOV = new Set(["opp_gov_offer", "opp_strategy", "opp_coalition_offer", "opp_coalition_rift", "opp_party_alliance", "opp_media_war", "opp_party_review", "opp_probe", "opp_budget_showdown", "opp_gov_bill", "opp_gov_report", "opp_defense_line", "opp_status_debate", "opp_us_visit", "opp_own_scandal"]);
/** 你的黨坐在內閣裡：影子內閣、在野整合、彈劾總統、執政黨來談條件，這些都是外面的人才做的事。 */
const OUTSIDE = new Set(["opp_gov_offer", "opp_strategy", "opp_media_war", "opp_probe", "opp_party_alliance", "opp_x_shadow1", "opp_x_shadow2", "opp_x_shadow3", "opp_c_sign", "opp_c_impeach"]);
export const outsideOnly = (S, id) => OUTSIDE.has(id) && partnerOf(S);
/** 排進來以後，內閣的事變了：已經退出，就不演夥伴鬧翻和入閣以後的場次；又入閣了，就不演搬回黨部的那一場。 */
const coOver = (S, id) => (id === "opp_coalition_rift" ? !partnerOf(S) : !!EVENT_MAP[id]?.scene?.co && !checkAll(S, [EVENT_MAP[id].scene.if[0]]));
/** 選前才說得通的事：離下一次全國選舉超過幾季就不演（剛開完票、或在佇列裡排到選後的，都算過期）。 */
const CAMPAIGN = { pre_election_pressure: 3, inf_politicized_probe: 3, opp_campaign_fund: 4, party_election_depoliticize_defense: 6, inf_election_interference: 6, inf_deepfake_election: 6, side_elec_primary: 6, opp_party_alliance: 8, opp_poll_dispute: 14, opp_status_debate: 15, opp_livelihood: 15 };
/** 縣市長選舉這一季剛開完票：選前才說得通的「又到選舉」不演。 */
const justVoted = (S, id) => id === "party_election_depoliticize_defense" && S.politics?.local?.last?.turn === S.turn;
/** 中國開局：開戰或停火以後過了幾季（看最近的那一次）；沒打過是 null。 */
const sinceWar = (S) => { const f = mem(S).flags, at = Math.max(f.fought ?? -1, f.truce ?? -1); return at < 0 ? null : S.turn - at; };
/** 跟著雨季和颱風走的事：第一季不演。 */
const WET = new Set(["mil_disaster_conflict", "natural_disaster"]);
export const misfit = (S, id) => S.month === 1 && WET.has(id) || (S.player === "taiwan" ? S.electionIn > (CAMPAIGN[id] ?? Infinity) || justVoted(S, id) || S.phase === "war" && !fitsWar(id) || ["blockade", "war"].includes(S.phase) && CALM_ONLY.has(id) || tooSoon(S, id) || noTable(S, id) || VS_GOV.has(id) && ownGov(S) || outsideOnly(S, id) || coOver(S, id) || refStale(S, id) : S.player === "china" && (cnMisfit(id, S.phase ?? "peace", sinceWar(S), mem(S).flags.lifted != null ? S.turn - mem(S).flags.lifted : null) || id === "all_sanction_coord" && !!mem(S).seen.war_sanctions));
/** 公民團體要送的那一題還在跑，或兩年內剛投過：依公投法不能再送，這場就不演。 */
const petition = (id) => EVENT_MAP[id]?.choices.flatMap((c) => c.acts ?? []).find((a) => a.type === "citizenInitiative")?.template;
const refStale = (S, id) => { const t = petition(id); return !!t && !refOpen(S, t); };
/** 只在某幾個月才有的事（六月的海峽論壇、清明、年終）：那一季名額滿了，延到下一季才輪到的，就不演了。 */
const byMonth = (c) => c.stat === "month" || !!c.anyOf?.every(byMonth);
const outOfSeason = (S, ev) => [...(ev?.story?.cond ?? []), ...(ev?.scene?.if ?? []), ...(ev?.cn?.if ?? [])].some((c) => byMonth(c) && !checkAll(S, [c]));
/** 中國開局：一件事有幾種寫法，同一局最多就演幾次。 */
const spent = (S, ev) => !!S.cn && !ev.schedule && !ev.cn && (mem(S).times?.[ev.id] ?? 0) > (cnEvent(ev).again?.length ?? 0);
/** 台灣開局的文字層裡，這件事有幾種寫法（0＝沒有另外寫，不設上限）。最大的那幾個決定做完才有的說法不算。 */
const versions = (e) => e.max ?? (e.layer ? 1 + (e.again?.length ?? 0) + (e.textVariants?.filter((v) => v.top && !v.if.some((c) => "ext" in c)).length ?? 0) : 0);
/** 目前可被隨機抽到的事件（不含只能由連鎖觸發的 weight: 0 事件）。 */
export function passesCommonFilters(S, ev) {
  if (ev.countries && !ev.countries.includes(S.player)) return false;
  if (!eventAllowed(S, ev) || !partyFits(S, ev)) return false; // 身分：在野與當選人看不到行政部門的決策事件
  if (misfit(S, ev.id) || S.player === "china" && CN_SKIP.has(ev.id)) return false;
  if (replaced(S, ev.id)) return false; // 劇本版還會演，或兩年內剛演過：舊版先不出場
  const seen = mem(S).seen[ev.id];
  if (seen) {
    if (ev.once) return false;
    if (S.turn - seen.turn < monthsToTurns(ev.cooldown ?? DEFAULT_COOLDOWN)) return false;
    if (spent(S, ev)) return false;
    const max = S.player === "taiwan" && versions(twEvent(ev)); // 台灣開局：寫了幾種，同一局最多就演幾次
    if (max && (mem(S).times?.[ev.id] ?? 0) >= max) return false;
  }
  return checkAll(S, ev.conditions);
}

export function eligibleEvents(S) {
  const seen = mem(S).seen, gap = monthsToTurns(MIN_REPEAT_GAP);
  const recent = (id) => seen[id] && S.turn - seen[id].turn < gap;
  return EVENTS.filter((ev) => !ev.schedule && (ev.weight ?? DEFAULT_WEIGHT) > 0 && passesCommonFilters(S, ev)
    && !recent(ev.id) && !(THEME_OF[ev.id] ?? []).some((id) => id !== ev.id && recent(id)) // 劇情片段：兩年內不重複，同主題的近似事件也不接連出現
    && !(DRILL_EVENTS.includes(ev.id) && !hasPrelude(S))); // 危機升級不跳級：兩年內沒有灰色地帶／海警執法就不會有隨機軍演
}

/** 抽隨機事件：有接續劇情（前因在兩年內發生過、本局還沒演過）時優先從中抽，否則照權重從全部抽。 */
/** 劇情線節點（選舉、危機升級、美國政權交替、預算）到了時機時，優先抽能推進它的事件的機率。 */
/** 屬於劇情線、但目前不在開啟節點上的事件，權重乘上此值。 */
export const OFF_BEAT_MULT = 0.5;
export const BEAT_CHANCE = 0.35;
/** 危機升級線優先於其他劇情線：它有開啟節點時先以此機率推它。 */
export const LADDER_CHANCE = 0.45;
/** 本黨執政專屬的場面還沒演過時，優先抽到的機率（以前每十局只遇得到一次）。 */
export const OWN_CHANCE = 0.2;
export const hasPrelude = (S) => PRELUDE_EVENTS.some((id) => { const s = mem(S).seen[id]; return s && S.turn - s.turn <= PRELUDE_WINDOW; });
/** 自己做的決定帶來的後果：漲了電價、開了特別稅、接了援助、加了關稅、多賣了地。條件成立、本局還沒演過的，當季就排進來；不然加了關稅，一整局都等不到人反制。 */
const DEEDS = new Set(["aid", "tariff", "soe", "land", "special", "refCross", "refVote"]); // 公投排定了日子，公車上的標語和對岸的反應也一樣：當季就來
const ownDoing = (ev) => (ev?.conditions ?? []).some((c) => [c, ...(c.anyOf ?? [])].some((x) => DEEDS.has(x.fisc ?? x.pol)));
export function pickStorylet(S, pool) {
  const beats = openBeats(S), ladder = beats.filter((x) => x.thread.id === "ladder");
  const lad = pool.filter((e) => !mem(S).seen[e.id] && beatFor(S, e, ladder));
  if (lad.length && nextFloat(S) < LADDER_CHANCE) return weightedPick(S, lad, (e) => eventWeight(S, e));
  const own = pool.filter((e) => e.party && !mem(S).seen[e.id]); // 本黨執政才有的場面：先演過一輪，三個黨當家才看得出差別
  if (own.length && nextFloat(S) < OWN_CHANCE) return weightedPick(S, own, (e) => eventWeight(S, e));
  const onBeat = pool.filter((e) => beatFor(S, e, beats)), fresh = onBeat.filter((e) => !mem(S).seen[e.id]);
  if (fresh.length && nextFloat(S) < BEAT_CHANCE) return weightedPick(S, fresh, (e) => eventWeight(S, e)); // 只推本局沒演過的事件：同一節點下次換不同事件演，不靠劇情線製造重複
  const follow = pool.filter((e) => !mem(S).seen[e.id] && storyletCause(S, e)); // 接續劇情只給還沒演過的片段（避免互為前因的事件輪流重演）
  const items = follow.length && nextFloat(S) < FOLLOW_CHANCE ? follow : pool;
  return weightedPick(S, items, (e) => eventWeight(S, e));
}

/** 本季固定發生的排程事件（例如年度會議；schedule.month 落在本季的三個月內）。不受隨機機率影響，但仍受國家、條件與冷卻限制。 */
export function scheduledEvents(S) {
  return EVENTS.filter((ev) => ev.schedule && quarterOf(ev.schedule.month) === quarterOf(S.month) && passesCommonFilters(S, ev));
}

function weightedPick(S, items, weightOf) {
  const weights = items.map(weightOf);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let r = nextFloat(S) * total;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r < 0) return items[i]; }
  return items[items.length - 1];
}

/** 把 id 排進後續事件佇列，delay 回合後觸發；from：引發它的事件 id（電報與紀錄會顯示「因為」）。 */
export function scheduleEvent(S, id, delay = 1, from = null) {
  mem(S).queue.push({ event: id, due: S.turn + delay, ...(from ? { from } : {}), ...(NAMES_ONE.test(id) && S.main?.focus ? { who: { ...S.main.focus } } : {}) });
}
/** 點名某一位首長的事：排進來的時候就記下是誰；輪到它時，這個人已經不在那個位子上，就不演了。 */
const NAMES_ONE = /^(cab_(dissent|resign|initiative)|party_cab_demand)$/;
function stillThere(S, q) {
  const f = q.who ?? S.main?.focus, c = country(S);
  if (!f) return true;
  if (c.cabinet && c.cabinet[f.slot] !== f.id) return false;
  S.main.focus = f; c.leaker = f.slot;
  return true;
}

/** 條件裡引用過的事件 id（seen／chose），用來推斷「因為哪個事件」。 */
function seenRefs(conds = [], out = []) {
  for (const c of conds) {
    if (c.seen) out.push(c.seen);
    if (c.chose) out.push(c.chose);
    for (const k of ["anyOf", "allOf"]) if (c[k]) seenRefs(c[k], out);
  }
  return out;
}

/** 事件的來源：連鎖事件記錄的 from；否則取條件中最近發生過的事件。 */
export const eventSource = (S, ev) => { const e = sourceOf(S, ev); return S.player === "china" && EVENT_MAP[e?.id] ? { ...e, title: titleOf(S, e.id) } : eventFor(S, e); };
function sourceOf(S, ev) {
  if (S.pendingFrom && EVENT_MAP[S.pendingFrom]) return EVENT_MAP[S.pendingFrom];
  const seen = mem(S).seen;
  const best = seenRefs(ev.conditions).filter((id) => seen[id]).sort((a, b) => seen[b].turn - seen[a].turn)[0];
  if (best) return EVENT_MAP[best];
  const b = beatFor(S, ev); // 劇情線：時機（＋前一步）
  if (b) return { title: b.prev ? `${b.beat.why}（前一步：${titleOf(S, b.prev.id)}）` : b.beat.why };
  return storyletCause(S, ev); // 劇情片段的前因（只用到 title）
}

/** 電報與紀錄的標題：［因為：來源事件］標題（換行）內文。 */
export function eventHeadline(S, ev0) {
  const ev = eventFor(S, ev0);
  const src = eventSource(S, ev);
  return `${src ? `［因為：${src.title}］` : ""}${ev.title}\n${eventText(S, ev)}`;
}

/** 回收：前面的選擇在這一場被人提起。一場最多 MAX_RECALL 段。 */
export const MAX_RECALL = 2;
export const recallsFor = (S, ev) => (S.player === "taiwan" || S.cn ? (ev.recall ?? []).filter((x) => checkAll(S, x.if)).slice(0, ev.recallMax ?? MAX_RECALL) : []);
/** 同一件事第二次以後，提起的那一段也換一種說法。 */
const recallLine = (S, ev, x) => { const n = mem(S).times?.[ev.id] ?? 0; return n && x.again ? x.again[(n - 1) % x.again.length] : x.text; };
/** 事件內文：textVariants 依序取第一個條件成立的版本，否則用 text；後面接回收的段落。 */
export function eventText(S, ev) {
  const [open, back] = chainText(S, ev), body = [baseText(S, ev), ...recallsFor(S, ev).map((x) => recallLine(S, ev, x))].filter(Boolean).join("\n\n"); // 開場和「上次您選了」裡的人名，chainText 自己換
  return [open, S.player === "taiwan" ? castText(S, fillText(S, ev, body), ev.id) : fillText(S, ev, body), back && fillText(S, ev, back)].filter(Boolean).join("\n\n");
}
/** 內文裡的 {欄位}。 */
const fillText = (S, ev, t) => t.replace("{gov}", () => govLine(S, ev)).replaceAll("{pres}", presName(S)).replaceAll("{tp}", () => taipei(S)).replace("{turnout}", () => turnoutText(S)).replace("{sign}", () => signText(S)).replace("{sign2}", () => signText(S, true)).replaceAll("{you}", roleOf(S) === "president" ? "總統" : "主席").replace("{unanswered}", S.story?.unanswered ?? 0).replace("{seats}", () => seatLine(S)).replace("{days}", () => Math.max(3, Math.round((country(S).stocks?.energy ?? 50) * 0.22))).replace("{reef}", () => reefText(S, roleOf(S) === "caucus")).replace(/\{nc(They|Mine|Gap|With)\}/g, (_, k) => ncMath(S)[k.toLowerCase()]).replace(/\{rc(Yes|Gap|NcGap|Turn|Agree|Against)\}/g, (_, k) => recallWord(S, k)).replace(/\{am(Turn|Yes|Gap|Seats|Short)\}/g, (_, k) => S.extreme?.independence?.words?.[k] ?? "");
/** 圍海或打仗：平常日子的事換成當時的說法（choice.hot）。一串寫法就依演過的次數輪流。 */
const hotNow = (S) => ["blockade", "war"].includes(S.phase);
const turnOf = (x, n) => (Array.isArray(x) ? x[n % x.length] : x);
/** 這件事在這一局發生過幾次：對岸的加壓，前一任政府處理過的也算，寫法才接得上。 */
const timesOf = (S, id) => Math.max(mem(S).times?.[id] ?? 0, S.player === "taiwan" ? S.story?.used?.[id] ?? 0 : 0);
function baseText(S, ev) {
  const times = mem(S).times?.[ev.id] ?? 0, nth = ev.again ? timesOf(S, ev.id) : 0; // 同一件事第二次來：換一種說法
  const again = nth ? ev.again[(nth - 1) % ev.again.length] : S.story?.used?.[ev.id] ? PRESSURE_AGAIN[ev.id] : null;
  if (again && ev.againFirst) return again;
  const top = ev.textVariants?.find((v) => v.top && checkAll(S, v.if)); // 局勢或前面的選擇換掉整段內文的，比「第二次來」優先
  return (turnOf(top?.text, times) ?? (S.player === "taiwan" && ev.layer ? again : null) ?? ev.textVariants?.find((v) => checkAll(S, v.if))?.text ?? again ?? ev.text).replace("{warReport}", S.wartime?.report ? S.wartime.report + "。" : "")
    .replace("{bill}", S.politics?.bill ? `「${billTitle(S.politics.bill)}」（${BILL_MAP[S.politics.bill.id].clauses[S.politics.bill.clause].label}）` : "政府法案")
    .replace("{minister}", focusNow(S)?.name ?? (S.player === "china" ? "一位主管" : "一位閣員"))
    .replace("{recap}", S.main?.recap?.length ? `前情提要：${S.main.recap.slice(-2).map((r) => r.text).join("；")}。` : "");
}

/** 行事曆事件在局勢平穩時只寫成情報摘要：緊張度 < BRIEF_TENSION、事件沒有 alwaysAsk、briefUnless 條件都不成立。 */
export const BRIEF_TENSION = 58;
/** 每季最多一件行事曆事件需要決策，其餘只寫成情報摘要（避免年度會議洗版）。 */
export const MAX_CALENDAR_DECISIONS = 1;
/** 沒有 alwaysAsk 的行事曆事件，每年最多一件要決策。 */
export const MAX_CALENDAR_PER_YEAR = 1;
export function isBriefOnly(S, ev) {
  if (S.cn && cnEvent(ev).ask) { // 中國開局：年度會議只在寫了新戲的那幾年開會決定，其餘寫成一行摘要；圍海、打仗、停火以後的版本，同一局各演一次
    const e = cnEvent(ev), v = e.ask.includes(S.year) && e.textVariants?.find((x) => checkAll(S, x.if));
    return !e.ask.includes(S.year) || (!!v?.once && ledgerOf(S).some((r) => r.ev === ev.id && r.say?.[0] === v.title));
  }
  if (ev.category !== "calendar" || ev.alwaysAsk) return false;
  if (S.tension >= BRIEF_TENSION) return false;
  return !(ev.briefUnless ?? []).some((c) => checkCondition(S, c));
}

/** 沒有另外開會的年份：一行會議紀錄。圍海或打仗的那一年有另外的說法。 */
const briefLine = (S, e, year = S.year) => { const b = e.hotBriefs && ["blockade", "war"].includes(S.phase) ? e.hotBriefs : e.briefs; return `會議紀錄｜${b[(year - 2027) % b.length]}`; };
/** 玩台灣時，沒有另外請你決定的年度活動：一行情報摘要，依年份輪流（data/events/tw_briefs.js）。 */
const twBrief = (S, id, year = S.year) => {
  const b = S.player === "taiwan" ? TW_BRIEFS[id] : null;
  const l = b && (hotNow(S) && b.hot || newlyDeclared(S) && b.after || S.tension >= 60 && b.tense || b.calm);
  return l ? l[(year - 2027) % l.length] : null;
};
/** 上一季是哪一年：過了那一季才輪到的年度活動，照它原本該開的那一年寫。 */
const lastQYear = (S) => Math.floor((S.year * 4 + quarterOf(S.month) - 2) / 4);

/** 回合結算時抽事件：先處理到期的後續事件，否則依機率與權重隨機抽。可能回傳 null（平靜的一回合）。 */
export function pickEvent(S) {
  const m = mem(S);
  // 本月的排程事件一律排入佇列（同月多個時依序處理，來不及的順延到下一回合，不會遺失）；
  // 局勢平穩時，行事曆事件只寫進紀錄的情報摘要，不需要決策
  let calAsk = m.queue.filter((q) => q.due <= S.turn && EVENT_MAP[q.event]?.category === "calendar").length; // 上季順延的也算
  for (const ev of scheduledEvents(S).sort((a, b) => !!b.alwaysAsk - !!a.alwaysAsk || a.schedule.month - b.schedule.month)) {
    const own = S.cn && cnEvent(ev).ask; // 中國開局：哪幾年開會決定，寫在會議自己的 ask 裡，不受「一年一件」的限制
    const yearCap = !own && ev.category === "calendar" && !ev.alwaysAsk && m.calYear?.year === S.year && m.calYear.n >= MAX_CALENDAR_PER_YEAR;
    if (isBriefOnly(S, ev) || yearCap || (ev.category === "calendar" && calAsk >= MAX_CALENDAR_DECISIONS)) {
      m.seen[ev.id] = { turn: S.turn, choice: null };
      const e = S.player === "china" ? eventFor(S, ev) : ev;
      addLog(S, e.briefs ? briefLine(S, e) : `情報摘要｜${e.title}：${twBrief(S, ev.id) ?? eventText(S, e)}`);
      continue;
    }
    if (ev.category === "calendar") calAsk++;
    if (!own && ev.category === "calendar" && !ev.alwaysAsk) m.calYear = { year: S.year, n: (m.calYear?.year === S.year ? m.calYear.n : 0) + 1 };
    if (!m.queue.some((q) => q.event === ev.id)) m.queue.push({ event: ev.id, due: S.turn });
  }
  if (S.story) { // 年度活動只能當季演：每季最多保留一件給兩年內沒演過的，其餘排不進來就只留摘要
    const last = (q) => { const t = m.seen[q.event]?.turn; return t == null || t === m.lapsed?.[q.event] ? -99 : t; }; // 過期由幕僚處理的不算演過
    const fresh = m.queue.filter((q) => q.due === S.turn && EVENT_MAP[q.event]?.schedule && S.turn - last(q) >= SCHEDULE_GAP).sort((a, b) => last(a) - last(b) || (m.lapsed?.[b.event] ?? 0) - (m.lapsed?.[a.event] ?? 0))[0];
    if (fresh) fresh.top = true;
  }
  // 危機階梯前段（灰色地帶、封鎖演練）每局都會出現：到期限還沒遇到就排入
  for (const ev of EVENTS.filter((e) => e.guaranteeBy || e.id === "gray_zone_pressure")) {
    const by = ev.guaranteeBy ?? 4;
    if (S.player === "china" && CN_SKIP.has(ev.id)) continue;
    if (S.turn >= by && !m.seen[ev.id] && !m.queue.some((q) => q.event === ev.id) && !(m.guaranteed ??= {})[ev.id] && (!ev.countries || ev.countries.includes(S.player)) && eventAllowed(S, ev)
      && !(DRILL_EVENTS.includes(ev.id) && !hasPrelude(S))) { /* 保底軍演也要等灰色地帶鋪陳過 */ m.guaranteed[ev.id] = S.turn; m.queue.push({ event: ev.id, due: S.turn }); }
  }
  const deed = eligibleEvents(S).find((e) => ownDoing(e) && !m.seen[e.id] && !m.queue.some((q) => q.event === e.id));
  if (deed) m.queue.push({ event: deed.id, due: S.turn });
  // 本季的隨機事件（依機率）也排進佇列，與到期的後續事件、排程事件一起依序處理
  if (!S.story?.busy && nextFloat(S) < EVENT_BASE_CHANCE + EVENT_TENSION_CHANCE * S.tension) { // 主軸事件已排三件時不再抽隨機事件
    const ev = pickStorylet(S, eligibleEvents(S).filter((e) => !chainBusy(S, e) && !m.queue.some((q) => q.event === e.id)));
    if (ev) m.queue.push({ event: ev.id, due: S.turn });
  }
  S.eventsThisTurn = 0;
  return takeDue(S);
}

/** 每季最多處理的事件數；超過的到期事件順延到下一季（不會遺失）。 */
export const MAX_EVENTS_PER_TURN = 3;
/** 台灣的年度活動至少隔幾季才保留名額再演一次。 */
export const SCHEDULE_GAP = 8;
/** 台灣走主軸 v2 時多一個名額，給主軸與人物線（不擠掉一般事件與連鎖）。 */
export const maxEventsPerTurn = (S) => MAX_EVENTS_PER_TURN + (S.story || S.cn ? 1 : 0);

/** 你在野時由執政政府處理的危機與談判決策 → 選項序號：先求降溫；民心撐得住就再談條件，撐不住就接受停火；選舉照常舉行。 */
/** 在野時執政政府接受停火的機率：社會意志、補給、交戰季數、對方是否撐不住（提案較寬），加上你在國會的和平決議、對談判的支持與朝野共同聲明。 */
export function govTruceChance(S, ev) {
  const w = S.wartime, f = mem(S).flags, recent = (k) => f[k] != null && S.turn - f[k] <= 8;
  if (S.phase === "blockade" || w.will < 6) return 1;
  if (w.sueAt) return 0; // 對岸已放出求和口風：先等正式提案
  const x = TRUCE.base + 0.055 * Math.max(0, 55 - w.will) + (w.supply < 3 ? 0.4 : 0) + 0.06 * Math.max(0, w.warTurns - 4) + 0.02 * (50 - w.enemy)
    + (ev.id === "war_ceasefire_talks" ? 0 : 0.3) + (recent("opp_peace_motion") ? TRUCE.motion : 0) + (recent("opp_back_talks") ? TRUCE.back : 0) + (f.opp_joint_statement != null ? TRUCE.joint : 0)
    - (w.enemy <= TRUCE.wait && w.will > Math.max(w.enemy, TRUCE.spent) ? TRUCE.hold : 0); // 對方快撐不住、我方還撐得住：改為等對岸求和
  return Math.min(0.6, 1 / (1 + Math.exp(-x)));
}
export const TRUCE = { base: -6.9, wait: 40, spent: 20, hold: 3, motion: 1.8, back: 1.1, joint: 0.6 };
function talks(S, ev) {
  const w = S.wartime, f = mem(S).flags;
  if (nextFloat(S) < govTruceChance(S, ev)) return [0, f.opp_peace_motion != null || f.opp_back_talks != null || f.opp_joint_statement != null ? "在野黨的支持讓政府有了談判的餘地" : "社會與補給已經撐不起更長的戰爭"];
  const n = (w.declined = (w.declined ?? 0) + 1), last = ev.choices.length - 1;
  if (ev.id === "war_mediation_round2") return [last, "修正後的條件仍然沒有保證"];
  if (n === 1) return [1, "停火的保證條款還沒談清楚"]; // 附加條件只開一次，之後不逐季重複
  return [null, w.sueAt || (w.enemy <= TRUCE.wait && w.will > Math.max(w.enemy, TRUCE.spent)) ? "政府判斷對方快要撐不住，等對岸先開口" : w.will < 35 ? "內閣對條件意見分裂，沒有結論" : w.supply < 3 ? "補給吃緊，但對方要求的讓步更大" : "雙方的條件沒有變動"];
}
/** 回傳選項序號，或 [序號（null＝沒有新決定）, 理由]。 */
const GOV_DECIDES = { war_crisis_onset: () => 0, war_blockade_begins: () => 0, war_election_decision: () => 0, war_ceasefire_talks: talks, war_blockade_talks: () => 0, war_mediation_plan: talks, war_mediation_round2: talks };
function govDecide(S, ev) {
  const [i, why] = [GOV_DECIDES[ev.id](S, ev)].flat(), choice = ev.choices[i];
  if (!choice) { // 談判沒有進展：一年最多記一次
    const w = S.wartime;
    if (S.turn - (w.stallLog ?? -99) >= 4) { w.stallLog = S.turn; addLog(S, `談判沒有進展｜${ev.title}：${why}。`); }
    return;
  }
  applyEffects(S, choice.effects);
  applyConsequences(S, choice, ev.id);
  runActs(S, choice.acts);
  mem(S).seen[ev.id] = { turn: S.turn, choice: i };
  stamp(S, ev, i, "gov");
  addLog(S, `政府決策｜${ev.title}：${choice.label}${why ? `（${why}）` : ""}。`);
}

/** 有時效的事件：到期後最多再等幾季，過了就取消（年度排程事件一律只能當季演）。settle：取消時仍要結算的選項。 */
export const DEADLINES = {
  side_elec_honeymoon: { wait: 2 }, side_party_purge: { wait: 2, settle: 1 }, opp_party_review: { wait: 2, settle: 1 }, sl_turnover_100: { wait: 1 }, sl_turnover_own: { wait: 1 },
  to_after_low: { wait: 1 }, to_after_high: { wait: 1 },
  tw_local_campaign: { wait: 0 }, tw_l38_local_campaign: { wait: 0 }, opp_local_campaign: { wait: 0 }, tw_local_election_aftermath: { wait: 1 }, cs_election_reaction: { wait: 1 }, opp_gov_report: { wait: 2 },
  side_elec_primary: { wait: 0 }, side_elec_draft: { wait: 0 }, side_elec_climax: { wait: 0 }, tw_budget_review: { wait: 0, settle: 0 },
  tw_nc_filed: { wait: 0 }, tw_nc_passed: { wait: 0 }, opp_nc_vote: { wait: 0 }, opp_nc_hold: { wait: 0 }, tw_recall_filed: { wait: 0 }, tw_impeachment_filed: { wait: 0 }, // 法定期限只有幾天到兩個月，排到就先演
  opp_x_rc_days: { wait: 0 }, opp_x_rc_pass: { wait: 1 }, opp_x_rc_lost: { wait: 1 }, opp_x_rc_floor: { wait: 1 }, tw_rc_kept: { wait: 1 }, x_fs_ask: { wait: 1 }, x_ind_calls: { wait: 1 }, x_ind_alone: { wait: 1 }, x_uni_paper: { wait: 1 }, x_ind_amend: { wait: 1 }, x_ind_short: { wait: 1 }, x_ind_yes: { wait: 1 }, x_ind_no: { wait: 1 },
  sv_t_pre2028: { wait: 0 }, sv_t_pre2032: { wait: 0 }, sv_t_pre2036: { wait: 0 }, sv_t_pre2040: { wait: 1 }, sv_t_double: { wait: 0 }, sv_us_cand: { wait: 0 }, sv_c01: { wait: 0 }, sv_c02: { wait: 0 }, sv_c03: { wait: 0 }, case_3: { wait: 0 }, case_3w: { wait: 0 }, tw_post_election_cabinet: { wait: 1 }, tw_ref_aftermath: { wait: 1 },
  opp_e_unity: { wait: 0 }, opp_e_audio: { wait: 0 }, opp_e_after: { wait: 1 }, opp_l_local: { wait: 0 }, opp_coalition_offer: { wait: 1 }, opp_w_first: { wait: 1 }, opp_war_01: { wait: 0 }, opp_war_06: { wait: 0 },
};
/** 就職那一季：先交接，再組閣，再談蜜月期要做哪一件事，其他的事排在後面。 */
const TAKEOVER = { trans_handover: 2, tw_post_election_cabinet: 1, side_elec_honeymoon: 0.5 };
const CN_KEEP = /^(main_|cab_|war_|cn_war_)/;
/** 只能在當季開的年度會議：四月的會不會開到七月，APEC 領袖週也不會等到隔年。 */
const inSeason = (e) => e?.category === "calendar" || e?.id === "apec_trade_facilitation";
const cnDeadline = (S, ev, q) => (!S.cn || !ev || ev.cn || ev.warPool || CN_KEEP.test(ev.id) || ev.countries && !ev.countries.includes("china") ? null : { wait: inSeason(ev) ? 0 : ev.schedule ? 1 : q?.from ? 4 : 2 }); // 中國開局：年度會議只在當季開；聯大開到年底，可以隔一季；隨機事件隔兩季，連鎖隔四季還排不進來，就不再演
export const deadlineOf = (S, ev, q = null) => (S.player !== "taiwan" ? cnDeadline(S, ev, q) : DEADLINES[ev?.id] ?? (ev?.schedule ? { wait: 0 } : null));
/** 開戰以後先放下的事：一季併成一行，不要一件一行把紀錄洗掉。開戰那一季才說「打起來了」。 */
const ASIDE = "情報摘要｜打起來了，桌上的事先收起來：", STILL = "情報摘要｜仗還在打，先放著的事：";
function putAside(S, title) {
  const said = S.turn > (S.wartime?.warStart ?? S.turn) ? STILL : ASIDE, head = `第 ${S.turn} 回合｜${said}`, i = S.log.findIndex((x) => x.startsWith(head));
  if (i < 0) return addLog(S, `${said}${title}。`);
  const [, names, n] = S.log[i].slice(head.length).match(/^(.*?)(?:，一共 (\d+) 件)?。$/), list = names.split("、");
  if (!list.includes(title)) S.log[i] = `${head}${n || list.length >= 4 ? `${names}，一共 ${(+n || list.length) + 1} 件。` : `${[...list, title].join("、")}。`}`;
}
/** 過期的事件不再演出；帶有必要效果的照預設選項結算。日誌只留看得懂的：年度會議一行紀錄，選舉、就職這些大家都知道的日子一行摘要（data/events/tw_briefs.js）；沒有人跟你提過的事，不留一個沒頭沒尾的標題。 */
function lapse(S, ev, d, war = false, year = lastQYear(S)) {
  (mem(S).lapsed ??= {})[ev.id] = S.turn;
  if (S.player !== "taiwan") { if (S.player === "china" && cnEvent(ev).briefs) addLog(S, briefLine(S, eventFor(S, ev), year)); return; } // 過了那一季才輪到的年度會議：照沒有開會的年份，寫成一行紀錄
  const brief = twBrief(S, ev.id, year);
  if (d.settle == null || !eventAllowed(S, ev)) { if (brief) addLog(S, `情報摘要｜${ev.title}：${brief}`); else if (war) putAside(S, ev.title); return; }
  const c = ev.choices[d.settle];
  applyEffects(S, c.effects); applyConsequences(S, c, ev.id); runActs(S, c.acts);
  mem(S).seen[ev.id] = { turn: S.turn, choice: d.settle };
  stamp(S, ev, d.settle, "you");
  addLog(S, `情報摘要｜${ev.title}：${brief ?? `時程已過，由幕僚照慣例處理（${c.label}）。`}`);
}

/** 總統的劇本新場次（議長來訪、撤離…）是另外多一場，不佔這一季的名額，免得把原本排好的事件擠到後面；一季最多多一場。中國開局：打仗或圍海的時候，台灣照常投票的那一場也是。 */
function extraScene(S, id) {
  if (S.cn) return !!EVENT_MAP[id]?.cn?.extra;
  if (roleOf(S) !== "president" || S.story?.extraAt === S.turn || !EVENT_MAP[id]?.scene || EVENT_MAP[id].scene.both) return false;
  S.story.extraAt = S.turn;
  return true;
}
/** 中國開局一季裡的先後：停火的第一個早上（top）、同一個晚上的下一幕、章節的開場與收尾、緊張度剛升高時的那一次決定、要開會決定的年度會議、主線與老百姓的場次，其餘照到期先後；班子裡的事排在同季其他事件之後。 */
const cnPrio = (S, q) => { const e = EVENT_MAP[q.event]; return (e?.cn?.top ? -1.06e6 : e?.cn?.extra ? -1.05e6 : e?.cn?.with && mem(S).seen[e.cn.with]?.turn === S.turn ? -3e5 : /^main_c\d_/.test(q.event) ? -2e5 : q.event === "cn_ladder_decision" ? -1.5e5 : inSeason(e) ? -1.2e5 : e?.cn ? -1e5 : e?.schedule ? -5e4 : !q.from && ownDoing(e) ? -4e4 : 0) + q.due + (/^cab_/.test(q.event) ? 0.5 : 0); };
/** 中國開局的場次：排進來以後局勢變了（圍上去、打起來、停火），就先收起來，等合適的時候再排。同一個晚上的下一幕，要等領頭那一場演過。 */
function sceneOff(S, id) {
  const c = S.cn && EVENT_MAP[id]?.cn, p = S.phase ?? "peace";
  if (!c || c.queued) return false;
  return c.with ? !mem(S).seen[c.with] : c.war ? p !== "war" : c.block ? p !== "blockade" : !c.any && (p === "war" || p === "blockade");
}
/** 由別的事牽出來的同一件事，至少隔幾季再演；戰時決策、法案與表決照自己的時程。 */
const REPLAY_GAP = 4, OFTEN = /^(war_(?!story_)|opp_war_|opp_nc_|tw_nc_|opp_gov_|to_|sv_)/;
/** 這件事剛演過（n 季內），或已經排著：先不要再排。 */
export const lately = (S, id, n = REPLAY_GAP) => { const x = mem(S).seen[id]; return !!x && !x.brief && S.turn - x.turn < n || mem(S).queue.some((q) => q.event === id); };
/** 一季結束：這一季該開的會、該過的日子，沒有輪到的就在這一季記一行，不等到下一季、下下季才寫。玩台灣時，有期限的事（登記、開票、就職）到了最後一季也在這裡收掉。 */
export function closeSeason(S) {
  const m = mem(S), late = (q) => { const ev = EVENT_MAP[q.event], d = ev && q.due <= S.turn && (ev.schedule || S.player === "taiwan") ? deadlineOf(S, ev, q) : null; return d && d.settle == null && (S.player === "taiwan" ? q.due + d.wait <= S.turn : d.wait === 0) ? d : null; };
  const over = m.queue.filter(late);
  if (!over.length) return;
  m.queue = m.queue.filter((q) => !over.includes(q));
  for (const q of over) {
    const ev = EVENT_MAP[q.event], war = S.player === "taiwan" && S.phase === "war" && !fitsWar(ev.id);
    if (!eventAllowed(S, ev) || !war && (misfit(S, ev.id) || replaced(S, ev.id))) continue;
    lapse(S, ev, late(q), war, S.year);
  }
}
/** 只在那個局面裡才說得通的事：排進來以後已經停火、解圍，或打起來了，就不演。 */
const ONLY_IN = { war_blockade_talks: ["blockade"], war_ceasefire_talks: ["war"], war_sue_call: ["war"], war_rival_fracture: ["war"], opp_war_06: ["war"], war_opp_joint: ["blockade", "war"], war_story_aftermath: ["peace", "crisis", "ceasefire"] };
/** 那一通求和的電話已經答應了，或對面已經沒有人接電話：同一季不再問要不要談。 */
const TRUCE_ASK = new Set(["war_ceasefire_talks", "war_mediation_plan", "war_mediation_round2"]);
const settled = (S) => { const w = S.wartime; return w?.fracture != null || !!w?.sueReply && w.sueReply !== "refuse"; };
const tooLate = (S, id) => ONLY_IN[id] && !ONLY_IN[id].includes(S.phase ?? "peace") || TRUCE_ASK.has(id) && settled(S);
/** 取出最早到期的一個佇列事件（設定 S.pendingFrom 供「因為」顯示）。沒有就回傳 null。 */
export function takeDue(S) {
  const m = mem(S);
  const held = (q) => SIDE_NODE_EVENTS.has(q.from) && eventAllowed(S, EVENT_MAP[q.event]) && (m.queue.some((x) => x.event === q.from) || m.seen[q.from]?.turn === S.turn)
    || !q.from && !DEADLINES[q.event] && !SIDE_NODE_EVENTS.has(q.event) && chainBusy(S, EVENT_MAP[q.event]); // 同一季不從同一條因果鏈抽兩件。支線：前一段還沒演，或這一季才剛演完，後一段先等
  S.pendingFrom = null;
  for (;;) {
    // 戰時主位的那一通電話最先；戰時決策與談判其次（每季至少一件戰時決策不被其他順延事件擠掉）
    const prio = (q) => /^sv_(tutorial|m0_01)$/.test(q.event) ? -3e6 : /^(opp_)?cn_h[56]$|^to_eve$/.test(q.event) ? -2e6 : (S.cn && /^war_(outbreak|blockade_begins)$/.test(q.event) ? -1.1e6 : S.cn && /^war_(blockade|ceasefire)_talks$/.test(q.event) ? -9.9e5 : EVENT_MAP[q.event]?.warPool || /^(war_|cn_war_|opp_war_)/.test(q.event) ? -1e6 : S.player === "taiwan" && q.from && EVENT_MAP[q.event] && !EVENT_MAP[q.event].schedule && S.turn >= q.due + 2 ? -1.5e5 + q.due : S.player === "taiwan" && !q.from && ownDoing(EVENT_MAP[q.event]) ? -1.15e5 : /^(sv_|side_elec_climax)/.test(q.event) || SCRIPT_FIRST(q.event) || /^tk_(sign|exit)/.test(q.event) ? -1e5 + q.due : TAKEOVER[q.event] ? -1.2e5 - TAKEOVER[q.event] : S.player !== "taiwan" ? cnPrio(S, q) : DEADLINES[q.event] && !EVENT_MAP[q.event].schedule && S.turn >= q.due + DEADLINES[q.event].wait ? -6e4 : q.top ? q.due - 3.5 : DEADLINES[q.event] ? q.due - 1 : SIDE_NODE_EVENTS.has(q.event) ? q.due - 2 : q.from ? q.due - 3 : q.due + (/^(main_|cab_|tk_)/.test(q.event) ? 0.5 : 0)); // 戰時決策優先，其次拖了兩季還沒回來的「你先前選擇的後果」，再來是主軸 v2（照時程，不被順延）與再不演就過期的事件；有時效的事件、你先前選擇的後果與支線節點比同季的其他事件早一點，主線與內閣事件排在同季其他事件之後
    const dueIdx = m.queue.map((q, i) => [q, i]).filter(([q]) => q.due <= S.turn && !held(q)).sort((a, b) => prio(a[0]) - prio(b[0]))[0]?.[1];
    if (dueIdx === undefined) return null;
    const [q] = m.queue.splice(dueIdx, 1);
    if (S.player === "taiwan" && SEQUELS[q.event] && m.seen[q.event]) { q.event = SEQUELS[q.event].find((id) => !m.seen[id]); if (!q.event) continue; } // 同一局不演第二次一樣的：換後續版本，都演過就跳過
    const prev = S.player === "taiwan" && !OFTEN.test(q.event) && !m.seen[q.event]?.brief ? m.seen[q.event] : null;
    if (prev && !q.from && prev.turn >= q.due) continue; // 排著的時候，同一件事已經由別的事牽出來演過了
    if (prev && q.from && S.turn - prev.turn < REPLAY_GAP) { q.due = prev.turn + REPLAY_GAP; if (!m.queue.some((x) => x.event === q.event)) m.queue.push(q); continue; } // 別的事又牽出同一件：一年內剛演過，晚一點再演
    const ph = (EVENT_MAP[q.event]?.conditions ?? []).find((c) => "phase" in c)?.phase;
    if (ph && !ph.includes(S.phase ?? "peace")) continue; // 階段已變（例如停火後才輪到的戰時事件）就作廢
    if (tooLate(S, q.event)) continue; // 打起來那一季不再談怎麼解圍；停火談成了，同一季不再問要不要停火
    if (NAMES_ONE.test(q.event) && !stillThere(S, q)) continue;
    if (sceneOff(S, q.event) || EVENT_MAP[q.event] && spent(S, EVENT_MAP[q.event]) && (q.from || !CN_KEEP.test(q.event))) continue;
    if (DRILL_EVENTS.includes(q.event) && !q.from && !hasPrelude(S)) { delete m.guaranteed?.[q.event]; continue; } // 排隊太久、鋪陳已過兩年的軍演作廢（保底可再排）
    if (!q.from && replaced(S, q.event)) { delete m.guaranteed?.[q.event]; continue; } // 保底排進來的舊版事件：劇本版優先
    if (S.player === "taiwan" && S.phase === "war" && !fitsWar(q.event)) { if (EVENT_MAP[q.event] && eventAllowed(S, EVENT_MAP[q.event])) lapse(S, eventFor(S, EVENT_MAP[q.event]), DEADLINES[q.event] ?? {}, true); continue; }
    if (misfit(S, q.event) || outOfSeason(S, EVENT_MAP[q.event]) || !q.from && ownDoing(EVENT_MAP[q.event]) && !checkAll(S, EVENT_MAP[q.event].conditions) || caseStale(S, q.event) || S.player === "china" && CN_SKIP.has(q.event)) continue; // 局勢或身分已經對不上，或那次選舉已經投完
    const limit = deadlineOf(S, EVENT_MAP[q.event], q);
    if (limit && S.turn > q.due + limit.wait) { lapse(S, EVENT_MAP[q.event], limit); continue; }
    if (q.event === "to_eve" && (q.due < S.turn || S.politics.president.pending)) continue; // 選舉過了，不用再估投票率
    if (q.event === "opp_gov_bill" && S.politics?.bill?.by !== "gov") continue; // 法案已有結果，不用再表態
    if (EVENT_MAP[q.event]?.warPool && !["blockade", "war"].includes(S.phase)) continue;
    if (SIDE_NODE_EVENTS.has(q.event) && !eventAllowed(S, EVENT_MAP[q.event])) { briefNode(S, EVENT_MAP[q.event]); continue; } // 排入後換了身分：支線節點改由政府處理
    if (GOV_DECIDES[q.event] && !eventAllowed(S, EVENT_MAP[q.event])) { govDecide(S, EVENT_MAP[q.event]); continue; } // 你不是總統：戰與和由執政的政府決定
    if (EVENT_MAP[q.event] && eventAllowed(S, EVENT_MAP[q.event]) && partyFits(S, EVENT_MAP[q.event])) { S.pendingFrom = m.seen[q.from] ? q.from : null; S.eventsThisTurn = (S.eventsThisTurn ?? 0) + (extraScene(S, q.event) ? 0 : 1); return EVENT_MAP[q.event]; }
  }
}

/** 標題跟著內文換：同一件事第二次來有第二次的標題；用了當年專屬的內文，就用那一段自己的標題。 */
function named(S, ev) {
  if (!ev?.titles && !ev?.textVariants) return ev;
  const n = ev.titles ? mem(S).times?.[ev.id] ?? 0 : 0, v = n && ev.againFirst ? null : ev.textVariants?.find((x) => checkAll(S, x.if));
  const title = v ? v.title : n ? ev.titles[(n - 1) % ev.titles.length] : null;
  return title ? { ...ev, title } : ev;
}
/** 這一局看到的版本：黨內對手依玩家帶的黨換人。party 可指定（政府處理的事看執政黨）。 */
/** 選項的說法跟著處境換（choice.labels：[{ if, label }]）：同一個立場，過半和沒過半時做的事不一樣。was 是原本的標籤。 */
const relabel = (S, ev) => {
  const as = ev?.choices?.map((c) => c.labels?.find((x) => checkAll(S, x.if)));
  return as?.some(Boolean) ? { ...ev, choices: ev.choices.map((c, i) => (as[i] ? { ...c, label: as[i].label, was: c.label } : c)) } : ev;
};
export const eventFor = (S, ev, party = S.player === "taiwan" ? S.goals?.party : null) => (S.player === "china" ? named(S, castEvent(S, cnEvent(ev))) : S.player === "taiwan" ? relabel(S, rivalEvent(twEvent(ev), party)) : rivalEvent(ev, party));
export const getPendingEvent = (S) => (S.pendingEvent === "opp_gov_report" && S.story ? reportNow(S) : eventFor(S, EVENT_MAP[S.pendingEvent]) ?? null);
/** 這一年海上沒有事：四季以內緊張沒有超過 45，也沒有演過外島、北礁、金門和選前軍演。 */
const LOUD = /^(sv_m1_01|sv_e04|sv_m2_(0[1-4]|l1|l3)|sv_m3_|opp_m1_(hai|huang)|opp_m2_0[123]|opp_m3_|km_|opp_km_)/;
const quietYear = (S) => (S.history ?? []).slice(-4).every((h) => h.tension <= 45) && !Object.entries(mem(S).seen).some(([id, r]) => LOUD.test(id) && S.turn - r.turn <= 4);
/** 施政報告：第一次打開時依局勢選定版本，記在 S.story.reports，之後同一季不再變。 */
function reportNow(S) {
  const done = (S.story.reports ??= []), c = country(S), cc = S.caucus ?? {}, seat = S.story.seat;
  if (done.at(-1)?.turn !== S.turn) {
    const x = { phase: S.phase, year: S.year, month: S.month, tension: S.tension, budget: c.budget, approval: c.approval,
      truce: S.wartime?.truceAt != null ? S.turn - S.wartime.truceAt : null, sinceGov: S.turn - (cc.govSince ?? (cc.since > 1 ? cc.since : -99)), newSeat: seat?.state === "new" && S.turn - seat.since <= 6, inCo: partnerOf(S) && S.politics.coalition.since < S.turn, quiet: quietYear(S) };
    done.push({ turn: S.turn, key: pickReport(x, done.map((r) => r.key)) });
  }
  return relabel(S, reportEvent(EVENT_MAP.opp_gov_report, done.at(-1).key));
}

// ───────── 選項結算 ─────────
function applyConsequences(S, obj, source = null) {
  const m = mem(S);
  for (const f of obj.setFlags ?? []) m.flags[f] = S.turn;
  for (const f of obj.clearFlags ?? []) delete m.flags[f];
  for (const t of obj.trigger ?? []) {
    if (t.if && !checkAll(S, t.if)) continue; // 條件式連鎖：旗標等條件不符就不排入
    const chance = t.chance ?? 1;
    if (chance >= 1 || nextFloat(S) < chance) scheduleEvent(S, t.event, Math.max(1, monthsToTurns(t.delay ?? 1)), source);
  }
}

export function resolveEvent(S, choiceIndex) {
  const from = country(S).budget, { id, title } = getPendingEvent(S) ?? {}, heat = S.tension, r = settleEvent(S, choiceIndex);
  moodNote(S, title, Math.abs(S.tension - heat), id);
  if (title) bookBudget(S, title, from, true);
  return r;
}
/** 這一項以前選過幾次。中國開局的第二種寫法是另一件事，照出現次數算；舊存檔沒有記，看上一次選了什麼。 */
const tookOf = (S, id, index, nth) => S.player !== "taiwan" ? nth : mem(S).took?.[id]?.[index] ?? (mem(S).seen[id]?.choice === index && !mem(S).seen[id].brief ? 1 : 0);
/** 把幾段結果接成一段：前一段已經用句號、問號或引號收尾，中間就不空格。 */
const glue = (parts) => parts.filter(Boolean).reduce((a, b) => a + (!a || /[。！？」』）…]$/.test(a) ? "" : " ") + b, "");
function settleEvent(S, choiceIndex) {
  if (S.gameOver) return fail("遊戲已結束。");
  const event = getPendingEvent(S);
  const choice = event?.choices[choiceIndex];
  if (!choice || !checkAll(S, choice.showIf)) return fail("沒有待處理的事件或選項無效。");
  if (!checkAll(S, choice.requires)) return fail(choice.requiresText ?? "尚未滿足此選項的條件。");
  const blk = blockOf(S, event, choice);
  if (blk && !blk.ok) return fail(`${blk.names.join("、")}反對，需要 ${blk.cost} 政治資本說服。`);
  if (blk) country(S).pc -= blk.cost;
  const chosen = easeSpend(S, choice.effects, true);
  const preEffects = { ...choice.effects }; // 閣員表態依選前的內閣判斷
  const party = actItems(S, choice).filter((x) => x.party).map((x) => x.text); // 對自己這一黨的影響，也記進會議紀錄
  const recalls = recallsFor(S, event), cases = (choice.cases ?? []).filter((x) => checkAll(S, x.if)).slice(0, 1); // 依前面的選擇決定的結果（先判斷，再結算）

  if (choice.prep) { // 先做的一步（北礁之夜）：記下來，同一件事還在桌上，內文與可選項跟著變
    applyEffects(S, chosen);
    nightStep(S, choice.prep);
    stamp(S, event, choiceIndex, "you");
    for (const x of [choice, ...cases]) for (const l of x.later ?? []) addLater(S, l, event.id, choiceIndex);
    const said = cases[0]?.out ?? choice.out;
    addLog(S, `${event.title}｜先做：${choice.label}｜${said}`);
    S.lastEvent = `${event.title}｜${choice.label}（${said}）`;
    return ok({ outcomeText: said, chain: event.id });
  }
  applyEffects(S, chosen);
  applyConsequences(S, choice, event.id);
  // 憲政動作（任命閣揆、不信任案表決、解散立法院、覆議…）；失敗訊息併入結果文字
  const acted = runActs(S, choice.acts);
  let chain = acted.chain;

  const nth = timesOf(S, event.id), took = tookOf(S, event.id, choiceIndex, nth);
  const hot = !!choice.hot && hotNow(S), nthOf = (l) => (nth && l ? l[(nth - 1) % l.length] : null), nextOut = hot ? turnOf(choice.hot, nth) : nthOf(choice.outs), nextEcho = nthOf(choice.lts); // 重演、或圍海打仗的時候，換一種說法
  const first = !!nth && !took && [nextOut, nextEcho].some((t) => SAME.test(t ?? "")); // 這件事演過，這一項卻是第一次選：當下和日後那兩句一起用第一次的寫法，不說「又做了一次」
  const said = first ? (hot ? turnOf(choice.hot, 0) : choice.fresh ?? choice.out) : nextOut ?? choice.out;
  const inCase = (x) => { const t = turnOf(x, nth); return Array.isArray(x) && nth && !took && SAME.test(t ?? "") ? x[0] : t; }; // 依處境換過的結果也一樣：第一次選這一項，不說「又」
  let outcomeText = glue([inCase(cases[0]?.out) ?? said, ...acted.texts]);
  for (const x of [...recalls, ...cases]) { applyEffects(S, x.effects); applyConsequences(S, x, event.id); runActs(S, x.acts); }
  if (choice.random?.length) {
    const outcome = weightedPick(S, choice.random, (o) => o.weight ?? 1);
    applyEffects(S, easeSpend(S, outcome.effects, true));
    applyConsequences(S, outcome, event.id);
    const more = runActs(S, outcome.acts);
    chain ??= more.chain;
    outcomeText = glue([outcomeText, outcome.text, ...more.texts]);
  }

  mainlineOnChoice(S, event, choice, preEffects);
  const storyText = storyOnChoice(S, event, choice); // 主軸 v2：加壓成敗、討價還價
  if (storyText) outcomeText = glue([outcomeText, storyText]);
  if (S.player === "taiwan") outcomeText = castText(S, outcomeText, event.id); // 已經離開的人不再出面
  chainSpoken(S, event);
  mem(S).seen[event.id] = { turn: S.turn, choice: choiceIndex };
  stamp(S, event, choiceIndex, "you", [...(cases[0]?.marks ?? []), ...(S.story?.markNow ?? [])]); if (S.story) delete S.story.markNow;
  const hotEcho = hot && S.player === "taiwan" && !cases[0]?.out ? turnOf(LATER_HOT[event.id]?.[choiceIndex], first ? 0 : nth) : null; // 圍海、打仗時做的決定：日後那一句接著當時的結果寫
  const again = typeof hotEcho === "string" ? hotEcho : first ? choice.later?.[0]?.text : nextEcho; // 同一件事第二次以後，日後翻回來的那一句也換一種
  const echo = inCase(cases[0]?.echo) ?? again; // 結果依處境換過的，日後那一句也跟著換
  for (const x of [choice, ...cases]) for (const [i, l] of (x.later ?? []).entries()) addLater(S, { ...l, ...(echo && x === choice && !i && { text: echo }), ...(hot && { hot: true }) }, event.id, choiceIndex);
  if (S.player === "taiwan") ((mem(S).took ??= {})[event.id] ??= {})[choiceIndex] = took + 1;
  const tm = (mem(S).times ??= {}); tm[event.id] = (tm[event.id] ?? 0) + 1; // 出現次數：隨機事件越常出現，之後越少被抽到
  addLog(S, `${event.title}｜選：${choice.label}｜${[describeEffects(S, chosen), ...party, outcomeText].filter(Boolean).join("｜")}`); // 日誌三要素：發生什麼、選了什麼、帶來什麼
  S.lastEvent = `${event.title}｜${choice.label}${outcomeText ? `（${outcomeText}）` : ""}`;
  S.pendingEvent = null;
  S.pendingFrom = null;
  // 立即連鎖（例如不信任案通過 → 必須當場決定是否解散立法院；法定期限只有十日，不能等到下個月）
  if (chain && EVENT_MAP[chain] && !S.gameOver) { S.pendingEvent = chain; S.pendingFrom = event.id; S.lastEvent = eventHeadline(S, getPendingEvent(S)); }
  else if (!S.gameOver && (S.eventsThisTurn ?? 0) < maxEventsPerTurn(S)) {
    // 同一季還有到期的事件：接著處理（一季最多 MAX_EVENTS_PER_TURN 件）
    const next = takeDue(S);
    if (next) { S.pendingEvent = next.id; S.lastEvent = eventHeadline(S, next); }
  }
  return ok({ outcomeText, chain: S.pendingEvent });
}

/** 閣員反對的說服成本；若所有可選項都被擋，就不擋（避免卡死）。 */
function blockOf(S, event, choice) {
  const blk = cabinetBlock(S, choice.effects);
  if (!blk || blk.ok) return blk;
  const open = event.choices.filter((ch) => checkAll(S, ch.requires) && cabinetBlock(S, ch.effects)?.ok !== false);
  return open.length ? blk : null;
}

// ───────── 給畫面用 ─────────
const sign = (d) => (d > 0 ? `↑${d}` : `↓${Math.abs(d)}`);

/** 對外判斷類的影響（緊張、國際、對他國關係）的預覽精度受情報可信度影響：高＝精確，中＝範圍，低＝不明。 */
const INTEL_KEYS_FX = (k) => k === "tension" || k === "world" || k.startsWith("relations.") || k === "story.W" || k === "story.M"; // cn.V、cn.W 是自己會議室裡的事，看得準
const STORY_LABELS = { "story.P": "統一壓力", "story.W": "對岸急迫感", "story.M": "誤判風險", "story.C": "兩岸溝通", "story.push": "催談壓力", "us.deal": "美中交易意願", "us.room": "美國國內政治空間", "cn.V": "真話", "cn.W": "急迫感" };
const fuzzy = (d, conf) => conf === "高" ? sign(d) : conf === "中" ? `${d > 0 ? "↑" : "↓"}${Math.max(1, Math.abs(d) - 2)}–${Math.abs(d) + 2}` : "（不明）";
/** 選項預覽要先給玩家看的：所有壞處、不可逆的變化和方向不明的，再用變化最大的補到 3 項。 */
const UP_IS_BAD = /^(tension|debt|fisc\.localDebt|cn\.W|story\.(P|W|M|push)|us\.deal|ally\..+\.(sanction|pressure))$/;
const mustShow = (k, d) => /^(cabinet|spirit|opinion|fisc|main\.path)\b/.test(k) || (UP_IS_BAD.test(k) ? d > 0 : d < 0);
function effectItems(S, effects = {}, conf = "高") {
  return Object.entries(effects).filter(([, d]) => d !== 0).map(([k, d]) => ({ must: mustShow(k, d) && !(k === "approval" && roleOf(S) === "caucus" && !ownGov(S)), size: Math.abs(d), text: (() => { // 真正在野時，政府民調掉不是你的壞處
    const sg = INTEL_KEYS_FX(k) ? fuzzy(d, conf) : sign(d);
    if (k.startsWith("relations.")) {
      const t = k.slice("relations.".length);
      return `對${S.countries[t]?.name ?? t}${sg}`;
    }
    if (k.startsWith("opinion.")) return `${POLL_DEFS[k.slice(8)]?.label ?? k}${sign(d)}`;
    if (k.startsWith("spirit.")) return `${d > 0 ? "取得" : "移除"}國家精神「${SPIRITS[k.slice(7)]?.name ?? k}」`;
    if (k === "cabinet.fire") return S.player === "china" ? "換掉這位主管" : "撤換該閣員";
    if (k === "cabinet.replace") return "換上黨推薦的人選";
    if (k === "cabinet.reshuffle") return S.player === "china" ? "換掉兩位主管" : "內閣改組（撤換兩位）";
    if (k.startsWith("main.path.")) return `主路：${axisName(S, k.slice(10))}`;
    if (k === "main.focus") return `主線（${S.player === "china" ? "這位主管" : "該閣員"}偏好的軸）${sign(d)}`;
    if (k.startsWith("main.")) return `主線・${axisName(S, k.slice(5)) ?? k}${sign(d)}`;
    if (k === "cab.focus") return `${focusNow(S)?.name ?? (S.player === "china" ? "這位主管" : "該閣員")}信任度${sign(d)}`;
    if (k === "cab.bonus") return "方案成效（依職位）";
    if (STORY_LABELS[k]) return `${STORY_LABELS[k]}${sg}`;
    if (k.startsWith("vote.")) return `${GROUPS[k.slice(5)] ?? k}支持${sg}`;
    return `${statLabel(S, k) ?? k}${sg}`;
  })() }));
}
export const describeEffects = (S, effects, conf) => effectItems(S, effects, conf).map((x) => x.text).join("｜");
/** 不在 effects 裡、但玩家該先知道的影響：黨主席看得到影響力、黨內團結與動能（太小的動能不列），重建財源寫出一句差別。 */
export function actItems(S, choice) {
  const t = { 影響力: 0, 黨內團結: 0, 動能: 0 }, out = [];
  for (const a of choice.acts ?? []) {
    if (a.type === "rebuildPlan") out.push({ must: true, size: 3, text: PLANS[a.plan].hint });
    if (a.type === "recall" || a.type === "amend") for (const [k, w] of [["turnout", "投票率"], ["share", "同意票"]]) if (a[k]) out.push({ must: true, size: 9, text: `${w}${a[k] > 0 ? "↑" : "↓"}${Math.round(Math.abs(a[k]) * 1000) / 10} 個百分點` });
    if (a.type === "lean") out.push({ must: true, size: 9, text: `對面下次大選換人的機會${a.d > 0 ? "↑" : "↓"}` });
    if (a.type === "caucus" && roleOf(S) === "caucus") { t.影響力 += a.influence ?? 0; t.黨內團結 += a.unity ?? 0; t.動能 += a.momentum ?? 0; }
  }
  t.動能 = Math.abs(t.動能) < 0.15 ? 0 : (Math.sign(t.動能) * Math.round(Math.abs(t.動能) * 10)) / 10;
  for (const [k, d] of Object.entries(t)) if (d) out.push({ party: true, must: d < 0, size: k === "動能" ? Math.abs(d) * 10 : Math.abs(d), text: `${k}${sign(d)}` });
  const co = coalitionCost(S, choice.acts); // 你的黨在內閣裡：這樣選，夥伴怎麼想
  if (co?.leave) out.push({ party: true, must: true, size: 20, text: "退出聯合政府" });
  else if (co?.d) out.push({ party: true, must: co.d < 0, size: Math.abs(co.d) / 3, text: `聯盟穩定度${sign(co.d)}` });
  return out;
}
export function splitPreview(items, max = 3) {
  const keep = new Set(items.filter((x) => x.must));
  for (const x of [...items].sort((a, b) => b.size - a.size)) if (keep.size < max || [...keep].every((k) => k.must)) keep.add(x); // 至少列一項好處，不會整排都是壞處
  if (items.length - keep.size === 1) items.forEach((x) => keep.add(x)); // 只剩一項就直接寫出來，不另外放按鈕
  return { main: items.filter((x) => keep.has(x)).map((x) => x.text), rest: items.filter((x) => !keep.has(x)).map((x) => x.text) };
}

/** 事件選項在畫面上的呈現：是否可選、不可選的原因、效果預覽。 */
export function choiceViews(S, event) {
  const conf = confidenceOf(intelMargin(S)), hit = event.choices.some((ch) => Object.keys(ch.effects ?? {}).some(INTEL_KEYS_FX));
  const itemsOf = (ch) => [...effectItems(S, easeSpend(S, ch.effects, true), conf), ...actItems(S, ch)];
  return event.choices.map((ch, index) => ({
    index,
    label: ch.label,
    available: checkAll(S, ch.requires) && blockOf(S, event, ch)?.ok !== false,
    requiresText: checkAll(S, ch.requires) ? `${blockOf(S, event, ch)?.names.join("、")}反對，政治資本不足以說服` : ch.requiresText ?? "尚未滿足條件",
    cabinet: cabinetNote(S, ch.effects),
    blockCost: blockOf(S, event, ch)?.cost ?? 0,
    preview: itemsOf(ch).map((x) => x.text).join("｜"),
    previewSplit: splitPreview(itemsOf(ch)),
    intelNote: hit && conf !== "高" ? `受情報影響：對外影響精度${conf}` : "",
    uncertain: !!ch.random?.length || (ch.trigger ?? []).length > 0 || (ch.acts ?? []).some((a) => ["ncVote", "reconsider", "dissolve"].includes(a.type)),
  })).filter((v) => checkAll(S, event.choices[v.index].showIf));
}
