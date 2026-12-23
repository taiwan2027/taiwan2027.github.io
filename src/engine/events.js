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
import { STAT_LABELS } from "../data/labels.js";
import { modEventMult, hasSpirit } from "./spirits.js";
import { allyValue } from "./alliance.js";
import { SPIRITS } from "../data/spirits.js";
import { country, easeSpend, bookBudget, mem, addLog, applyEffects, ok, fail, GLOBAL_KEYS, monthsToTurns, quarterOf } from "./state.js";
import { nextFloat } from "./rng.js";
import { pollValue } from "./polls.js";
import { moodNote } from "./yearlyPoll.js";
import { polFields, runActs } from "./politics.js";
import { POLL_DEFS } from "../data/politics.js";
import { AXES as MAIN_AXES } from "../data/mainline.js";
import { cabinetBlock, cabinetNote, mainlineOnChoice, mainState } from "./mainline.js";
import { ADVISOR_MAP } from "../data/advisors.js";
import { BILLS, billTitle, billPasses } from "../data/bills.js";
import { PRESSURE_AGAIN } from "../data/events/pressure_again.js";
const BILL_MAP = Object.fromEntries(BILLS.map((b) => [b.id, b]));
import { storyValue, storyOnChoice, GROUPS, caseStale } from "./story.js";
import { STORYLET_LINKS, STORYLET_THEMES, FLAG_SOURCES, LINK_WINDOW } from "../data/storylets.js";
import { openBeats, beatFor, BEAT_EVENTS } from "./narrative.js";
import { DRILL_EVENTS, PRELUDE_EVENTS, PRELUDE_WINDOW } from "../data/narrative.js";
import { pickReport, reportEvent } from "../data/events/reports.js";
import { rivalEvent } from "../data/events/rivals.js";
import { SIDE_NODE_EVENTS } from "../data/sidelines.js";
import { briefNode } from "./sidelines.js";
import { roleOf, eventAllowed, ownGov } from "./roles.js";
import { MARKS } from "../data/marks.js";
import { stamp, findMark } from "./ledger.js";
import { reefIs, reefText, nightStep } from "./reef.js";
import { chainText, chainSpoken, chainBusy } from "./chains.js";
import { govLine, presName, seatLine, replaced, addLater, SCRIPT_FIRST } from "./oppstory.js";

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
  if ("govChose" in cond) return S.story?.gov?.[cond.govChose] === cond.choice; // 在野時，政府在那件事上選了什麼
  if ("intel" in cond) { const conf = confidenceOf(intelMargin(S)); return cond.intel === "high" ? conf === "高" : cond.intel === "low" ? conf === "低" : conf !== "低"; }
  throw new Error(`未知的條件：${JSON.stringify(cond)}`);
}

/** 你自己這一黨的數字：席次、在野合計席次、國會影響力、黨內團結、沒有回答的題數、聯合政府撐了幾季、散過幾次。 */
export const MY_KEYS = ["seats", "votes", "influence", "unity", "unanswered", "coQuarters", "breakups", "coMax", "governed"];
function myValue(S, k) {
  const g = S.goals, p = S.politics;
  if (!g || !p) return undefined;
  const gov = [p.presidentParty, ...(p.coalition?.partners ?? [])];
  return { seats: p.ly.seats[g.party] ?? 0, votes: Object.entries(p.ly.seats).reduce((a, [id, n]) => a + (gov.includes(id) ? 0 : n), 0), influence: S.caucus?.influence ?? 0, unity: p.unity ?? 60, unanswered: S.story?.unanswered ?? 0, coQuarters: g.co?.q ?? 0, breakups: g.breakups, coMax: S.story?.coMax ?? 0, governed: g.governed ? 1 : 0 }[k];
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
      hit = setter ? { turn: t, id: setter, title: EVENT_MAP[setter].title } : FLAG_SOURCES[f] ? { turn: t, title: FLAG_SOURCES[f] } : null;
    } else if (m.seen[ref] && ref !== ev.id) hit = { turn: m.seen[ref].turn, id: ref, title: EVENT_MAP[ref]?.title ?? ref };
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

/** 台灣玩家：承平時期的事件，打仗時不演；把政府當成別黨的事件，本黨執政時不演。 */
const PEACE_ONLY = new Set(["sv_c03", "gray_zone_pressure", "airspace_incident", "ladder_admin_pressure"]);
const VS_GOV = new Set(["opp_gov_offer", "opp_strategy", "opp_coalition_offer", "opp_coalition_rift", "opp_party_alliance", "opp_media_war", "opp_party_review", "opp_probe", "opp_budget_showdown", "opp_gov_bill", "opp_gov_report", "opp_defense_line", "opp_status_debate", "opp_us_visit", "opp_own_scandal"]);
export const misfit = (S, id) => S.player === "taiwan" && (S.phase === "war" && PEACE_ONLY.has(id) || VS_GOV.has(id) && ownGov(S));
/** 目前可被隨機抽到的事件（不含只能由連鎖觸發的 weight: 0 事件）。 */
export function passesCommonFilters(S, ev) {
  if (ev.countries && !ev.countries.includes(S.player)) return false;
  if (!eventAllowed(S, ev) || !partyFits(S, ev)) return false; // 身分：在野與當選人看不到行政部門的決策事件
  if (misfit(S, ev.id)) return false;
  if (replaced(S, ev.id)) return false; // 劇本版還會演，或兩年內剛演過：舊版先不出場
  const seen = mem(S).seen[ev.id];
  if (seen) {
    if (ev.once) return false;
    if (S.turn - seen.turn < monthsToTurns(ev.cooldown ?? DEFAULT_COOLDOWN)) return false;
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
export const hasPrelude = (S) => PRELUDE_EVENTS.some((id) => { const s = mem(S).seen[id]; return s && S.turn - s.turn <= PRELUDE_WINDOW; });
export function pickStorylet(S, pool) {
  const beats = openBeats(S), ladder = beats.filter((x) => x.thread.id === "ladder");
  const lad = pool.filter((e) => !mem(S).seen[e.id] && beatFor(S, e, ladder));
  if (lad.length && nextFloat(S) < LADDER_CHANCE) return weightedPick(S, lad, (e) => eventWeight(S, e));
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
  mem(S).queue.push({ event: id, due: S.turn + delay, ...(from ? { from } : {}) });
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
export const eventSource = (S, ev) => eventFor(S, sourceOf(S, ev));
function sourceOf(S, ev) {
  if (S.pendingFrom && EVENT_MAP[S.pendingFrom]) return EVENT_MAP[S.pendingFrom];
  const seen = mem(S).seen;
  const best = seenRefs(ev.conditions).filter((id) => seen[id]).sort((a, b) => seen[b].turn - seen[a].turn)[0];
  if (best) return EVENT_MAP[best];
  const b = beatFor(S, ev); // 劇情線：時機（＋前一步）
  if (b) return { title: b.prev ? `${b.beat.why}（前一步：${EVENT_MAP[b.prev.id].title}）` : b.beat.why };
  return storyletCause(S, ev); // 劇情片段的前因（只用到 title）
}

/** 電報與紀錄的標題：［因為：來源事件］標題（換行）內文。 */
export function eventHeadline(S, ev) {
  const src = eventSource(S, ev);
  return `${src ? `［因為：${src.title}］` : ""}${ev.title}\n${eventText(S, ev)}`;
}

/** 回收：前面的選擇在這一場被人提起。一場最多 MAX_RECALL 段。 */
export const MAX_RECALL = 2;
export const recallsFor = (S, ev) => (S.player === "taiwan" ? (ev.recall ?? []).filter((x) => checkAll(S, x.if)).slice(0, ev.recallMax ?? MAX_RECALL) : []);
/** 事件內文：textVariants 依序取第一個條件成立的版本，否則用 text；後面接回收的段落。 */
export function eventText(S, ev) {
  const [open, back] = chainText(S, ev);
  return [open, baseText(S, ev), ...recallsFor(S, ev).map((x) => x.text), back].filter(Boolean).join("\n\n").replace("{gov}", () => govLine(S, ev)).replaceAll("{pres}", presName(S)).replace("{turnout}", () => turnoutText(S)).replace("{sign}", () => signText(S)).replace("{sign2}", () => signText(S, true)).replaceAll("{you}", roleOf(S) === "president" ? "總統" : "主席").replace("{unanswered}", S.story?.unanswered ?? 0).replace("{seats}", () => seatLine(S)).replace("{days}", () => Math.max(3, Math.round((country(S).stocks?.energy ?? 50) * 0.22))).replace("{reef}", () => reefText(S, roleOf(S) === "caucus"));
}
function baseText(S, ev) {
  const again = S.story?.used?.[ev.id] ? PRESSURE_AGAIN[ev.id] : null;
  if (again && ev.againFirst) return again;
  return (ev.textVariants?.find((v) => checkAll(S, v.if))?.text ?? again ?? ev.text).replace("{warReport}", S.wartime?.report ? S.wartime.report + "。" : "")
    .replace("{bill}", S.politics?.bill ? `「${billTitle(S.politics.bill)}」（${BILL_MAP[S.politics.bill.id].clauses[S.politics.bill.clause].label}）` : "政府法案")
    .replace("{minister}", S.main?.focus ? `${S.main.focus.name}` : "一位閣員")
    .replace("{recap}", S.main?.recap?.length ? `前情提要：${S.main.recap.slice(-2).map((r) => r.text).join("；")}。` : "");
}

/** 行事曆事件在局勢平穩時只寫成情報摘要：緊張度 < BRIEF_TENSION、事件沒有 alwaysAsk、briefUnless 條件都不成立。 */
export const BRIEF_TENSION = 58;
/** 每季最多一件行事曆事件需要決策，其餘只寫成情報摘要（避免年度會議洗版）。 */
export const MAX_CALENDAR_DECISIONS = 1;
/** 沒有 alwaysAsk 的行事曆事件，每年最多一件要決策。 */
export const MAX_CALENDAR_PER_YEAR = 1;
export function isBriefOnly(S, ev) {
  if (ev.category !== "calendar" || ev.alwaysAsk) return false;
  if (S.tension >= BRIEF_TENSION) return false;
  return !(ev.briefUnless ?? []).some((c) => checkCondition(S, c));
}

/** 回合結算時抽事件：先處理到期的後續事件，否則依機率與權重隨機抽。可能回傳 null（平靜的一回合）。 */
export function pickEvent(S) {
  const m = mem(S);
  // 本月的排程事件一律排入佇列（同月多個時依序處理，來不及的順延到下一回合，不會遺失）；
  // 局勢平穩時，行事曆事件只寫進紀錄的情報摘要，不需要決策
  let calAsk = m.queue.filter((q) => q.due <= S.turn && EVENT_MAP[q.event]?.category === "calendar").length; // 上季順延的也算
  for (const ev of scheduledEvents(S).sort((a, b) => !!b.alwaysAsk - !!a.alwaysAsk || a.schedule.month - b.schedule.month)) {
    const yearCap = ev.category === "calendar" && !ev.alwaysAsk && m.calYear?.year === S.year && m.calYear.n >= MAX_CALENDAR_PER_YEAR;
    if (isBriefOnly(S, ev) || yearCap || (ev.category === "calendar" && calAsk >= MAX_CALENDAR_DECISIONS)) {
      m.seen[ev.id] = { turn: S.turn, choice: null };
      addLog(S, `情報摘要｜${ev.title}：${eventText(S, ev)}`);
      continue;
    }
    if (ev.category === "calendar") calAsk++;
    if (ev.category === "calendar" && !ev.alwaysAsk) m.calYear = { year: S.year, n: (m.calYear?.year === S.year ? m.calYear.n : 0) + 1 };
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
    if (S.turn >= by && !m.seen[ev.id] && !(m.guaranteed ??= {})[ev.id] && (!ev.countries || ev.countries.includes(S.player)) && eventAllowed(S, ev)
      && !(DRILL_EVENTS.includes(ev.id) && !hasPrelude(S))) { /* 保底軍演也要等灰色地帶鋪陳過 */ m.guaranteed[ev.id] = S.turn; m.queue.push({ event: ev.id, due: S.turn }); }
  }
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
export const maxEventsPerTurn = (S) => MAX_EVENTS_PER_TURN + (S.story ? 1 : 0);

/** 你在野時由執政政府處理的危機與談判決策 → 選項序號：先求降溫；民心撐得住就再談條件，撐不住就接受停火；選舉照常舉行。 */
/** 在野時執政政府接受停火的機率：社會意志、補給、交戰季數、對方是否撐不住（提案較寬），加上你在國會的和平決議、對談判的支持與朝野共同聲明。 */
export function govTruceChance(S, ev) {
  const w = S.wartime, f = mem(S).flags, recent = (k) => f[k] != null && S.turn - f[k] <= 6;
  if (S.phase === "blockade" || w.will < 6) return 1;
  if (w.sueAt) return 0; // 對岸已放出求和口風：先等正式提案
  const x = TRUCE.base + 0.055 * Math.max(0, 55 - w.will) + (w.supply < 3 ? 0.4 : 0) + 0.06 * Math.max(0, w.warTurns - 4) + 0.02 * (50 - w.enemy)
    + (ev.id === "war_ceasefire_talks" ? 0 : 0.3) + (recent("opp_peace_motion") ? 1.3 : 0) + (recent("opp_back_talks") ? 0.7 : 0) + (f.opp_joint_statement != null ? 0.6 : 0)
    - (w.enemy <= TRUCE.wait && w.will > Math.max(w.enemy, TRUCE.spent) ? TRUCE.hold : 0); // 對方快撐不住、我方還撐得住：改為等對岸求和
  return Math.min(0.6, 1 / (1 + Math.exp(-x)));
}
export const TRUCE = { base: -7, wait: 40, spent: 20, hold: 3 };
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
  tw_local_campaign: { wait: 0 }, tw_l38_local_campaign: { wait: 0 }, opp_local_campaign: { wait: 0 }, tw_local_election_aftermath: { wait: 1 }, cs_election_reaction: { wait: 1 }, opp_gov_report: { wait: 2 },
  side_elec_primary: { wait: 1 }, side_elec_draft: { wait: 1 }, side_elec_climax: { wait: 0 }, tw_budget_review: { wait: 0, settle: 0 },
  sv_t_pre2028: { wait: 0 }, sv_t_pre2032: { wait: 0 }, sv_t_pre2036: { wait: 0 }, sv_t_pre2040: { wait: 1 }, sv_t_double: { wait: 0 }, sv_us_cand: { wait: 0 }, case_3: { wait: 0 }, case_3w: { wait: 0 }, tw_post_election_cabinet: { wait: 1 }, tw_ref_aftermath: { wait: 1 },
  opp_e_unity: { wait: 0 }, opp_e_audio: { wait: 0 }, opp_e_after: { wait: 1 }, opp_l_local: { wait: 0 }, opp_coalition_offer: { wait: 1 }, opp_w_first: { wait: 1 }, opp_war_01: { wait: 0 }, opp_war_06: { wait: 0 },
};
export const deadlineOf = (S, ev) => (S.player !== "taiwan" ? null : DEADLINES[ev?.id] ?? (ev?.schedule ? { wait: 0 } : null)); // 中國玩家照舊順延
/** 過期的事件不再演出；帶有必要效果的照預設選項結算。 */
function lapse(S, ev, d) {
  (mem(S).lapsed ??= {})[ev.id] = S.turn;
  if (d.settle == null || !eventAllowed(S, ev)) return addLog(S, `情報摘要｜${ev.title}：時機已過，沒有另外開會決定。`);
  const c = ev.choices[d.settle];
  applyEffects(S, c.effects); applyConsequences(S, c, ev.id); runActs(S, c.acts);
  mem(S).seen[ev.id] = { turn: S.turn, choice: d.settle };
  stamp(S, ev, d.settle, "you");
  addLog(S, `情報摘要｜${ev.title}：時程已過，由幕僚照慣例處理（${c.label}）。`);
}

/** 總統的劇本新場次（議長來訪、撤離…）是另外多一場，不佔這一季的名額，免得把原本排好的事件擠到後面；一季最多多一場。 */
function extraScene(S, id) {
  if (roleOf(S) !== "president" || S.story?.extraAt === S.turn || !EVENT_MAP[id]?.scene || EVENT_MAP[id].scene.both) return false;
  S.story.extraAt = S.turn;
  return true;
}
/** 取出最早到期的一個佇列事件（設定 S.pendingFrom 供「因為」顯示）。沒有就回傳 null。 */
export function takeDue(S) {
  const m = mem(S);
  const held = (q) => SIDE_NODE_EVENTS.has(q.from) && eventAllowed(S, EVENT_MAP[q.event]) && (m.queue.some((x) => x.event === q.from) || m.seen[q.from]?.turn === S.turn)
    || !q.from && !DEADLINES[q.event] && !SIDE_NODE_EVENTS.has(q.event) && chainBusy(S, EVENT_MAP[q.event]); // 同一季不從同一條因果鏈抽兩件。支線：前一段還沒演，或這一季才剛演完，後一段先等
  S.pendingFrom = null;
  for (;;) {
    // 戰時主位的那一通電話最先；戰時決策與談判其次（每季至少一件戰時決策不被其他順延事件擠掉）
    const prio = (q) => /^sv_(tutorial|m0_01)$/.test(q.event) ? -3e6 : /^(opp_)?cn_h[56]$|^to_eve$/.test(q.event) ? -2e6 : (EVENT_MAP[q.event]?.warPool || /^(war_|cn_war_|opp_war_)/.test(q.event) ? -1e6 : S.player === "taiwan" && q.from && EVENT_MAP[q.event] && !EVENT_MAP[q.event].schedule && S.turn >= q.due + 2 ? -1.5e5 + q.due : /^(sv_|side_elec_climax|trans_handover)/.test(q.event) || SCRIPT_FIRST(q.event) || /^tk_(sign|exit)/.test(q.event) ? -1e5 + q.due : S.player !== "taiwan" ? q.due + (/^(main_|cab_)/.test(q.event) ? 0.5 : 0) : DEADLINES[q.event] && !EVENT_MAP[q.event].schedule && S.turn >= q.due + DEADLINES[q.event].wait ? -6e4 : q.top ? q.due - 3.5 : DEADLINES[q.event] ? q.due - 1 : SIDE_NODE_EVENTS.has(q.event) ? q.due - 2 : q.from ? q.due - 3 : q.due + (/^(main_|cab_|tk_)/.test(q.event) ? 0.5 : 0)); // 戰時決策優先，其次拖了兩季還沒回來的「你先前選擇的後果」，再來是主軸 v2（照時程，不被順延）與再不演就過期的事件；有時效的事件、你先前選擇的後果與支線節點比同季的其他事件早一點，主線與內閣事件排在同季其他事件之後
    const dueIdx = m.queue.map((q, i) => [q, i]).filter(([q]) => q.due <= S.turn && !held(q)).sort((a, b) => prio(a[0]) - prio(b[0]))[0]?.[1];
    if (dueIdx === undefined) return null;
    const [q] = m.queue.splice(dueIdx, 1);
    if (S.player === "taiwan" && SEQUELS[q.event] && m.seen[q.event]) { q.event = SEQUELS[q.event].find((id) => !m.seen[id]); if (!q.event) continue; } // 同一局不演第二次一樣的：換後續版本，都演過就跳過
    const ph = (EVENT_MAP[q.event]?.conditions ?? []).find((c) => "phase" in c)?.phase;
    if (ph && !ph.includes(S.phase ?? "peace")) continue; // 階段已變（例如停火後才輪到的戰時事件）就作廢
    if (DRILL_EVENTS.includes(q.event) && !q.from && !hasPrelude(S)) { delete m.guaranteed?.[q.event]; continue; } // 排隊太久、鋪陳已過兩年的軍演作廢（保底可再排）
    if (!q.from && replaced(S, q.event)) { delete m.guaranteed?.[q.event]; continue; } // 保底排進來的舊版事件：劇本版優先
    if (misfit(S, q.event) || caseStale(S, q.event)) continue; // 局勢或身分已經對不上，或那次選舉已經投完
    const limit = deadlineOf(S, EVENT_MAP[q.event]);
    if (limit && S.turn > q.due + limit.wait) { lapse(S, EVENT_MAP[q.event], limit); continue; }
    if (q.event === "to_eve" && (q.due < S.turn || S.politics.president.pending)) continue; // 選舉過了，不用再估投票率
    if (q.event === "opp_gov_bill" && S.politics?.bill?.by !== "gov") continue; // 法案已有結果，不用再表態
    if (EVENT_MAP[q.event]?.warPool && !["blockade", "war"].includes(S.phase)) continue;
    if (SIDE_NODE_EVENTS.has(q.event) && !eventAllowed(S, EVENT_MAP[q.event])) { briefNode(S, EVENT_MAP[q.event]); continue; } // 排入後換了身分：支線節點改由政府處理
    if (GOV_DECIDES[q.event] && !eventAllowed(S, EVENT_MAP[q.event])) { govDecide(S, EVENT_MAP[q.event]); continue; } // 你不是總統：戰與和由執政的政府決定
    if (EVENT_MAP[q.event] && eventAllowed(S, EVENT_MAP[q.event]) && partyFits(S, EVENT_MAP[q.event])) { S.pendingFrom = m.seen[q.from] ? q.from : null; S.eventsThisTurn = (S.eventsThisTurn ?? 0) + (extraScene(S, q.event) ? 0 : 1); return EVENT_MAP[q.event]; }
  }
}

/** 這一局看到的版本：黨內對手依玩家帶的黨換人。party 可指定（政府處理的事看執政黨）。 */
export const eventFor = (S, ev, party = S.player === "taiwan" ? S.goals?.party : null) => rivalEvent(ev, party);
export const getPendingEvent = (S) => (S.pendingEvent === "opp_gov_report" && S.story ? reportNow(S) : eventFor(S, EVENT_MAP[S.pendingEvent]) ?? null);
/** 施政報告：第一次打開時依局勢選定版本，記在 S.story.reports，之後同一季不再變。 */
function reportNow(S) {
  const done = (S.story.reports ??= []), c = country(S), cc = S.caucus ?? {}, seat = S.story.seat;
  if (done.at(-1)?.turn !== S.turn) {
    const x = { phase: S.phase, year: S.year, tension: S.tension, budget: c.budget, approval: c.approval,
      sinceGov: S.turn - (cc.govSince ?? (cc.since > 1 ? cc.since : -99)), newSeat: seat?.state === "new" && S.turn - seat.since <= 6 };
    done.push({ turn: S.turn, key: pickReport(x, done.map((r) => r.key)) });
  }
  return reportEvent(EVENT_MAP.opp_gov_report, done.at(-1).key);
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
  const from = country(S).budget, title = getPendingEvent(S)?.title, heat = S.tension, r = settleEvent(S, choiceIndex);
  moodNote(S, title, Math.abs(S.tension - heat));
  if (title) bookBudget(S, title, from, true);
  return r;
}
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

  const nth = mem(S).times?.[event.id] ?? 0, said = nth && choice.outs ? choice.outs[(nth - 1) % choice.outs.length] : choice.out; // 重演時換一種說法
  let outcomeText = [cases[0]?.out ?? said, ...acted.texts].filter(Boolean).join(" ");
  for (const x of [...recalls, ...cases]) { applyEffects(S, x.effects); applyConsequences(S, x, event.id); runActs(S, x.acts); }
  if (choice.random?.length) {
    const outcome = weightedPick(S, choice.random, (o) => o.weight ?? 1);
    applyEffects(S, easeSpend(S, outcome.effects, true));
    applyConsequences(S, outcome, event.id);
    const more = runActs(S, outcome.acts);
    chain ??= more.chain;
    outcomeText = [outcomeText, outcome.text ?? "", ...more.texts].filter(Boolean).join(" ");
  }

  mainlineOnChoice(S, event, choice, preEffects);
  const storyText = storyOnChoice(S, event, choice); // 主軸 v2：加壓成敗、討價還價
  if (storyText) outcomeText = [outcomeText, storyText].filter(Boolean).join(" ");
  chainSpoken(S, event);
  mem(S).seen[event.id] = { turn: S.turn, choice: choiceIndex };
  stamp(S, event, choiceIndex, "you", [...(cases[0]?.marks ?? []), ...(S.story?.markNow ?? [])]); if (S.story) delete S.story.markNow;
  for (const x of [choice, ...cases]) for (const l of x.later ?? []) addLater(S, l, event.id, choiceIndex);
  const tm = (mem(S).times ??= {}); tm[event.id] = (tm[event.id] ?? 0) + 1; // 出現次數：隨機事件越常出現，之後越少被抽到
  addLog(S, `${event.title}｜選：${choice.label}｜${[describeEffects(S, chosen), outcomeText].filter(Boolean).join("｜")}`); // 日誌三要素：發生什麼、選了什麼、帶來什麼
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
const INTEL_KEYS_FX = (k) => k === "tension" || k === "world" || k.startsWith("relations.") || k === "story.W" || k === "story.M";
const STORY_LABELS = { "story.P": "統一壓力", "story.W": "對岸急迫感", "story.M": "誤判風險", "story.C": "兩岸溝通", "story.push": "催談壓力", "us.deal": "美中交易意願", "us.room": "美國國內政治空間" };
const fuzzy = (d, conf) => conf === "高" ? sign(d) : conf === "中" ? `${d > 0 ? "↑" : "↓"}${Math.max(1, Math.abs(d) - 2)}–${Math.abs(d) + 2}` : "（不明）";
/** 選項預覽要先給玩家看的：所有壞處、不可逆的變化和方向不明的，再用變化最大的補到 3 項。 */
const UP_IS_BAD = /^(tension|debt|fisc\.localDebt|story\.(P|W|M|push)|us\.deal|ally\..+\.(sanction|pressure))$/;
const mustShow = (k, d) => /^(cabinet|spirit|opinion|fisc|main\.path)\b/.test(k) || (UP_IS_BAD.test(k) ? d > 0 : d < 0);
function effectItems(S, effects = {}, conf = "高") {
  return Object.entries(effects).filter(([, d]) => d !== 0).map(([k, d]) => ({ must: mustShow(k, d), size: Math.abs(d), text: (() => {
    const sg = INTEL_KEYS_FX(k) ? fuzzy(d, conf) : sign(d);
    if (k.startsWith("relations.")) {
      const t = k.slice("relations.".length);
      return `對${S.countries[t]?.name ?? t}${sg}`;
    }
    if (k.startsWith("opinion.")) return `${POLL_DEFS[k.slice(8)]?.label ?? k}${sign(d)}`;
    if (k.startsWith("spirit.")) return `${d > 0 ? "取得" : "移除"}國家精神「${SPIRITS[k.slice(7)]?.name ?? k}」`;
    if (k === "cabinet.fire") return "撤換該閣員";
    if (k === "cabinet.replace") return "換上黨推薦的人選";
    if (k === "cabinet.reshuffle") return "內閣改組（撤換兩位）";
    if (k.startsWith("main.path.")) return `主路：${MAIN_AXES[k.slice(10)]}`;
    if (k === "main.focus") return `主線（該閣員偏好的軸）${sign(d)}`;
    if (k.startsWith("main.")) return `主線・${MAIN_AXES[k.slice(5)] ?? k}${sign(d)}`;
    if (k === "cab.focus") return `${S.main?.focus?.name ?? "該閣員"}信任度${sign(d)}`;
    if (k === "cab.bonus") return "方案成效（依職位）";
    if (STORY_LABELS[k]) return `${STORY_LABELS[k]}${sg}`;
    if (k.startsWith("vote.")) return `${GROUPS[k.slice(5)] ?? k}支持${sg}`;
    return `${STAT_LABELS[k] ?? k}${sg}`;
  })() }));
}
export const describeEffects = (S, effects, conf) => effectItems(S, effects, conf).map((x) => x.text).join("｜");
export function splitPreview(items, max = 3) {
  const keep = new Set(items.filter((x) => x.must));
  for (const x of [...items].sort((a, b) => b.size - a.size)) if (keep.size < max) keep.add(x);
  return { main: items.filter((x) => keep.has(x)).map((x) => x.text), rest: items.filter((x) => !keep.has(x)).map((x) => x.text) };
}

/** 事件選項在畫面上的呈現：是否可選、不可選的原因、效果預覽。 */
export function choiceViews(S, event) {
  const conf = confidenceOf(intelMargin(S)), hit = event.choices.some((ch) => Object.keys(ch.effects ?? {}).some(INTEL_KEYS_FX));
  return event.choices.map((ch, index) => ({
    index,
    label: ch.label,
    available: checkAll(S, ch.requires) && blockOf(S, event, ch)?.ok !== false,
    requiresText: checkAll(S, ch.requires) ? `${blockOf(S, event, ch)?.names.join("、")}反對，政治資本不足以說服` : ch.requiresText ?? "尚未滿足條件",
    cabinet: cabinetNote(S, ch.effects),
    blockCost: blockOf(S, event, ch)?.cost ?? 0,
    preview: describeEffects(S, easeSpend(S, ch.effects, true), conf),
    previewSplit: splitPreview(effectItems(S, easeSpend(S, ch.effects, true), conf)),
    intelNote: hit && conf !== "高" ? `受情報影響：對外影響精度${conf}` : "",
    uncertain: !!ch.random?.length || (ch.trigger ?? []).length > 0 || (ch.acts ?? []).some((a) => ["ncVote", "reconsider", "dissolve"].includes(a.type)),
  })).filter((v) => checkAll(S, event.choices[v.index].showIf));
}
