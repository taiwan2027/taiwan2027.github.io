import { fiscView } from "./fiscal.js";
import { EVENTS } from "../data/events/index.js";
import { doctrineEventMult } from "./doctrine.js";
import { eventAllowed } from "./roles.js";
import { intelMargin, confidenceOf } from "./intel.js";
import { styleEventMult, partyFits } from "./party_style.js";
import { STAT_LABELS } from "../data/labels.js";
import { modEventMult, hasSpirit } from "./spirits.js";
import { allyValue } from "./alliance.js";
import { SPIRITS } from "../data/spirits.js";
import { country, mem, addLog, applyEffects, ok, fail, GLOBAL_KEYS, monthsToTurns, quarterOf } from "./state.js";
import { nextFloat } from "./rng.js";
import { pollValue } from "./polls.js";
import { polFields, runActs } from "./politics.js";
import { POLL_DEFS } from "../data/politics.js";
import { AXES as MAIN_AXES } from "../data/mainline.js";
import { cabinetBlock, cabinetNote, mainlineOnChoice, mainState } from "./mainline.js";
import { ADVISOR_MAP } from "../data/advisors.js";

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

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
  if ("intel" in cond) { const conf = confidenceOf(intelMargin(S)); return cond.intel === "high" ? conf === "高" : cond.intel === "low" ? conf === "低" : conf !== "低"; }
  throw new Error(`未知的條件：${JSON.stringify(cond)}`);
}

export const checkAll = (S, conds = []) => conds.every((c) => checkCondition(S, c));

// ───────── 選事件 ─────────
/** 緊張度高於此值時，危機類事件權重乘上 CRISIS_TENSION_MULT。 */
export const CRISIS_TENSION = 50, CRISIS_TENSION_MULT = 2;

export function eventWeight(S, ev) {
  let w = ev.weight ?? DEFAULT_WEIGHT;
  if (ev.category === "crisis" && S.tension > CRISIS_TENSION) w *= CRISIS_TENSION_MULT;
  for (const mod of ev.weightMods ?? []) if (checkAll(S, mod.if)) w *= mod.mult;
  const path = S.main?.path, r = S.main?.results ?? {}; // 主線回頭影響支線：選定的主路相關事件較常出現；第二章韌性未達成時危機較常出現
  if (path === "backing" && ["diplomacy", "country", "institution"].includes(ev.category)) w *= 1.3;
  if (path === "channel" && /^(cs_|cross)/.test(ev.id)) w *= 1.3;
  if (r[2] === false && ev.category === "crisis") w *= 1.2;
  return w * doctrineEventMult(S, ev.category) * styleEventMult(S, ev.category) * modEventMult(country(S), ev.category);
}

/** 目前可被隨機抽到的事件（不含只能由連鎖觸發的 weight: 0 事件）。 */
export function passesCommonFilters(S, ev) {
  if (ev.countries && !ev.countries.includes(S.player)) return false;
  if (!eventAllowed(S, ev) || !partyFits(S, ev)) return false; // 身分：在野與當選人看不到行政部門的決策事件
  const seen = mem(S).seen[ev.id];
  if (seen) {
    if (ev.once) return false;
    if (S.turn - seen.turn < monthsToTurns(ev.cooldown ?? DEFAULT_COOLDOWN)) return false;
  }
  return checkAll(S, ev.conditions);
}

export function eligibleEvents(S) {
  return EVENTS.filter((ev) => !ev.schedule && (ev.weight ?? DEFAULT_WEIGHT) > 0 && passesCommonFilters(S, ev));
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
export function eventSource(S, ev) {
  if (S.pendingFrom && EVENT_MAP[S.pendingFrom]) return EVENT_MAP[S.pendingFrom];
  const seen = mem(S).seen;
  const best = seenRefs(ev.conditions).filter((id) => seen[id]).sort((a, b) => seen[b].turn - seen[a].turn)[0];
  return best ? EVENT_MAP[best] : null;
}

/** 電報與紀錄的標題：［因為：來源事件］標題（換行）內文。 */
export function eventHeadline(S, ev) {
  const src = eventSource(S, ev);
  return `${src ? `［因為：${src.title}］` : ""}${ev.title}\n${eventText(S, ev)}`;
}

/** 事件內文：textVariants 依序取第一個條件成立的版本，否則用 text。 */
export function eventText(S, ev) {
  return (ev.textVariants?.find((v) => checkAll(S, v.if))?.text ?? ev.text).replace("{warReport}", S.wartime?.report ? S.wartime.report + "。" : "")
    .replace("{minister}", S.main?.focus ? `${S.main.focus.name}` : "一位閣員")
    .replace("{recap}", S.main?.recap?.length ? `前情提要：${S.main.recap.slice(-2).map((r) => r.text).join("；")}。` : "");
}

/** 行事曆事件在局勢平穩時只寫成情報摘要：緊張度 < BRIEF_TENSION、事件沒有 alwaysAsk、briefUnless 條件都不成立。 */
export const BRIEF_TENSION = 50;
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
  for (const ev of scheduledEvents(S).sort((a, b) => a.schedule.month - b.schedule.month)) {
    if (isBriefOnly(S, ev)) {
      m.seen[ev.id] = { turn: S.turn, choice: null };
      addLog(S, `情報摘要｜${ev.title}：${eventText(S, ev)}`);
      continue;
    }
    if (!m.queue.some((q) => q.event === ev.id)) m.queue.push({ event: ev.id, due: S.turn });
  }
  // 危機階梯前段（灰色地帶、封鎖演練）每局都會出現：到期限還沒遇到就排入
  for (const ev of EVENTS.filter((e) => e.guaranteeBy || e.id === "gray_zone_pressure")) {
    const by = ev.guaranteeBy ?? 4;
    if (S.turn >= by && !m.seen[ev.id] && !(m.guaranteed ??= {})[ev.id] && (!ev.countries || ev.countries.includes(S.player)) && eventAllowed(S, ev)) { m.guaranteed[ev.id] = S.turn; m.queue.push({ event: ev.id, due: S.turn }); }
  }
  // 本季的隨機事件（依機率）也排進佇列，與到期的後續事件、排程事件一起依序處理
  if (nextFloat(S) < EVENT_BASE_CHANCE + EVENT_TENSION_CHANCE * S.tension) {
    const ev = weightedPick(S, eligibleEvents(S).filter((e) => !m.queue.some((q) => q.event === e.id)), (e) => eventWeight(S, e));
    if (ev) m.queue.push({ event: ev.id, due: S.turn });
  }
  S.eventsThisTurn = 0;
  return takeDue(S);
}

/** 每季最多處理的事件數；超過的到期事件順延到下一季（不會遺失）。 */
export const MAX_EVENTS_PER_TURN = 3;

/** 取出最早到期的一個佇列事件（設定 S.pendingFrom 供「因為」顯示）。沒有就回傳 null。 */
export function takeDue(S) {
  const m = mem(S);
  S.pendingFrom = null;
  for (;;) {
    // 戰時決策與談判優先（每季至少一件戰時決策不被其他順延事件擠掉）
    const prio = (q) => (EVENT_MAP[q.event]?.warPool || /^(war_|cn_war_)/.test(q.event) ? -1e6 : q.due + (/^(main_|cab_)/.test(q.event) ? 0.5 : 0)); // 主線與內閣事件排在同季其他事件之後
    const dueIdx = m.queue.map((q, i) => [q, i]).filter(([q]) => q.due <= S.turn).sort((a, b) => prio(a[0]) - prio(b[0]))[0]?.[1];
    if (dueIdx === undefined) return null;
    const [q] = m.queue.splice(dueIdx, 1);
    const ph = (EVENT_MAP[q.event]?.conditions ?? []).find((c) => "phase" in c)?.phase;
    if (ph && !ph.includes(S.phase ?? "peace")) continue; // 階段已變（例如停火後才輪到的戰時事件）就作廢
    if (EVENT_MAP[q.event]?.warPool && !["blockade", "war"].includes(S.phase)) continue;
    if (EVENT_MAP[q.event] && eventAllowed(S, EVENT_MAP[q.event]) && partyFits(S, EVENT_MAP[q.event])) { S.pendingFrom = q.from ?? null; S.eventsThisTurn = (S.eventsThisTurn ?? 0) + 1; return EVENT_MAP[q.event]; }
  }
}

export const getPendingEvent = (S) => EVENT_MAP[S.pendingEvent] ?? null;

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
  if (S.gameOver) return fail("遊戲已結束。");
  const event = getPendingEvent(S);
  const choice = event?.choices[choiceIndex];
  if (!choice) return fail("沒有待處理的事件或選項無效。");
  if (!checkAll(S, choice.requires)) return fail(choice.requiresText ?? "尚未滿足此選項的條件。");
  const blk = blockOf(S, event, choice);
  if (blk && !blk.ok) return fail(`${blk.names.join("、")}反對，需要 ${blk.cost} 政治資本說服。`);
  if (blk) country(S).pc -= blk.cost;
  const preEffects = { ...choice.effects }; // 閣員表態依選前的內閣判斷

  applyEffects(S, choice.effects);
  applyConsequences(S, choice, event.id);
  // 憲政動作（任命閣揆、不信任案表決、解散立法院、覆議…）；失敗訊息併入結果文字
  const acted = runActs(S, choice.acts);
  let chain = acted.chain;

  let outcomeText = acted.texts.join(" ");
  if (choice.random?.length) {
    const outcome = weightedPick(S, choice.random, (o) => o.weight ?? 1);
    applyEffects(S, outcome.effects);
    applyConsequences(S, outcome, event.id);
    const more = runActs(S, outcome.acts);
    chain ??= more.chain;
    outcomeText = [outcomeText, outcome.text ?? "", ...more.texts].filter(Boolean).join(" ");
  }

  mainlineOnChoice(S, event, choice, preEffects);
  mem(S).seen[event.id] = { turn: S.turn, choice: choiceIndex };
  addLog(S, `${event.title}｜選：${choice.label}｜${[describeEffects(S, choice.effects), outcomeText].filter(Boolean).join("｜")}`); // 日誌三要素：發生什麼、選了什麼、帶來什麼
  S.lastEvent = `${event.title}｜${choice.label}${outcomeText ? `（${outcomeText}）` : ""}`;
  S.pendingEvent = null;
  S.pendingFrom = null;
  // 立即連鎖（例如不信任案通過 → 必須當場決定是否解散立法院；法定期限只有十日，不能等到下個月）
  if (chain && EVENT_MAP[chain] && !S.gameOver) { S.pendingEvent = chain; S.pendingFrom = event.id; S.lastEvent = eventHeadline(S, EVENT_MAP[chain]); }
  else if (!S.gameOver && (S.eventsThisTurn ?? 0) < MAX_EVENTS_PER_TURN) {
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
const INTEL_KEYS_FX = (k) => k === "tension" || k === "world" || k.startsWith("relations.");
const fuzzy = (d, conf) => conf === "高" ? sign(d) : conf === "中" ? `${d > 0 ? "↑" : "↓"}${Math.max(1, Math.abs(d) - 2)}–${Math.abs(d) + 2}` : "（不明）";
export function describeEffects(S, effects = {}, conf = "高") {
  return Object.entries(effects).filter(([, d]) => d !== 0).map(([k, d]) => {
    const sg = INTEL_KEYS_FX(k) ? fuzzy(d, conf) : sign(d);
    if (k.startsWith("relations.")) {
      const t = k.slice("relations.".length);
      return `對${S.countries[t]?.name ?? t}${sg}`;
    }
    if (k.startsWith("opinion.")) return `${POLL_DEFS[k.slice(8)]?.label ?? k}${sign(d)}`;
    if (k.startsWith("spirit.")) return `${d > 0 ? "取得" : "移除"}國家精神「${SPIRITS[k.slice(7)]?.name ?? k}」`;
    if (k === "cabinet.fire") return "撤換該閣員";
    if (k.startsWith("main.path.")) return `主路：${MAIN_AXES[k.slice(10)]}`;
    if (k === "main.focus") return `主線（該閣員偏好的軸）${sign(d)}`;
    if (k.startsWith("main.")) return `主線・${MAIN_AXES[k.slice(5)] ?? k}${sign(d)}`;
    if (k === "cab.focus") return `${S.main?.focus?.name ?? "該閣員"}信任度${sign(d)}`;
    if (k === "cab.bonus") return "方案成效（依職位）";
    return `${STAT_LABELS[k] ?? k}${sg}`;
  }).join("｜");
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
    preview: describeEffects(S, ch.effects, conf),
    intelNote: hit && conf !== "高" ? `受情報影響：對外影響精度${conf}` : "",
    uncertain: !!ch.random?.length || (ch.trigger ?? []).length > 0 || (ch.acts ?? []).some((a) => ["ncVote", "reconsider", "dissolve"].includes(a.type)),
  }));
}
