// 主軸故事 v2（台灣玩家）：北京每季都在推，玩家決定它推不推得動。設計見 docs/STORY-V2.md。
// 三個主線值：統一壓力 P（對岸加壓的累積成果，決定第幾幕）、急迫感 W 與誤判風險 M（半隱藏，靠情報看）。
// 每季：對岸從本幕的加壓清單抽一個動作 → 玩家回應 → 依韌性 R、外部支持 S、團結 U、溝通 C 判定得手或受挫。
// 開戰只在六個窗口（2028 Q4、2030、2032、2034、2037、2039–40）正常計算；窗口外極低機率；2028 Q4 以前不會開戰。
// 例外：宣布獨立以後，還沒有站穩以前，每一季都算，也不管統一壓力到了沒有（依據：CSIS 2022 年問卷，64 位專家有 77% 認為對岸會在半年內動武）。
import { openBeats } from "./narrative.js";
import { SIDE_HOLD, SIDE_HOLD_P } from "../data/narrative.js";
import { initSides, sideTick, sideBonus, intelSteady } from "./sidelines.js";
import { STORY_EVENTS } from "../data/events/story.js";
import { country, mem, addLog, quote, applyEffects, recordChoice, quarterOf } from "./state.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { scheduleEvent, lately, checkAll, misfit, extOf, EVENT_MAP } from "./events.js";
import { startWar, warAlert } from "./wartime.js";
import { endGame } from "./endings.js";
import { intelMargin, confidenceOf } from "./intel.js";
import { roleOf } from "./parliament.js";
import { reportResult } from "./election_report.js";
import { LATE_EVENTS } from "../data/events/late.js";
import { govStance, scriptTick, plain, UNANSWERED } from "./oppstory.js";
import { lastRow } from "./ledger.js";
import { drawTrial, trialTick } from "./trial.js";
import { moodTick } from "./turnout.js";
import { drawSeat, seatTick, seatWarMult } from "./seat.js";
import { drawKm, kmTick } from "./kinmen.js";
import { moodNote } from "./yearlyPoll.js";
import { stanceOn, stanceTick, waitMult, waitGate, pressBonus, talksInstead, indNow } from "./stance.js";
const PRESSURE_POOL = [...STORY_EVENTS, ...LATE_EVENTS];

const clampN = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v)));
const rnd = (s) => nextFloatOf(s);
export const ACTS = { 1: "第一幕：灰色地帶", 2: "第二幕：軍演與準封鎖", 3: "第三幕：危機邊緣", 4: "第四幕：戰爭" };
/** 畫面上的幕名：打起來的那一季就是「戰爭」；停火以後，不再叫「戰爭」；船圍上來的時候，不會還叫「灰色地帶」。 */
const actName = (S) => (S.phase === "war" ? ACTS[4] : S.story.act === 4 && S.wartime?.truceAt != null ? (S.phase === "blockade" ? "停火之後，船又圍上來" : "停火之後") : S.phase === "blockade" && S.story.act < 3 ? "船圍上來了" : ACTS[S.story.act]);
/** 在野時，政府替你答了一題：幕僚長在小簿子上記一筆（2039 年〈小簿子〉會翻出來），每次寫法不同。 */
const NOTED = [
  "幕僚長問你：「主席，這一題如果是我們，要怎麼答？」你沒有回答，他在小簿子上記了一筆。",
  "幕僚長這次沒有問，只把小簿子翻開，寫了日期和題目。答案那一格空著。",
  "幕僚長念完，等了四秒。你說再想想，他又記了一筆。",
  "你說：「先看他們怎麼做。」幕僚長把這一句也寫進小簿子，旁邊畫了一個圈。",
  "幕僚長問：「我們的答案呢？」會議室裡沒有人接話。小簿子又多了一行。",
  "幕僚長把上一題和這一題放在一起：「其實是同一題。」你還是沒有回答。",
  "你講了三個開頭，沒有一個講完。幕僚長都沒有記，只寫了題目。",
  "幕僚長換了一枝筆，題目寫得比上次整齊。答案那一格還是空的。",
  "這一題你想了一個晚上。第二天新聞已經換了，小簿子上那一格還是空的。",
  "幕僚長：「記者今天沒有問，我替他們問。」你笑了一下，沒有回答。他記下來了。",
  "幕僚長翻到小簿子的第一頁：「這一題，以前來過。」你說你記得，還是沒有答。",
  "你正要開口，電話響了。掛掉以後，誰也沒有再提這一題。幕僚長記了一筆。",
];
export const GROUPS = { auto: "自主優先", mid: "中間維持現狀", exch: "交流務實", econ: "經濟利益群體", youth: "青年首投族" };
const GROUP_W = { auto: 0.2, mid: 0.35, exch: 0.15, econ: 0.15, youth: 0.15 };
/** 各黨的基本盤：選項讓基本盤不滿時，本黨認同（黨內團結）跟著下降。 */
const PARTY_BASE = { hc: ["auto"], ca: ["exch", "econ"], xs: ["youth", "mid"], ot: ["mid"] };
const VOTER_START = {
  hc: { auto: 70, mid: 45, exch: 25, econ: 40, youth: 55 }, ca: { auto: 20, mid: 45, exch: 75, econ: 60, youth: 35 },
  xs: { auto: 35, mid: 55, exch: 45, econ: 45, youth: 65 }, ot: { auto: 40, mid: 50, exch: 40, econ: 45, youth: 45 },
};
export const US_TYPES = {
  trad: { name: "傳統嚇阻派", hint: "維持戰略模糊，同時嚇阻雙方；要你別改變現狀", cred: 60, deal: 30, cond: ["sv_uc_restraint", "sv_uc_arms"] },
  deal: { name: "交易派", hint: "每件事都要有回報；要你提高國防預算、赴美投資", cred: 50, deal: 60, cond: ["sv_uc_budget", "sv_uc_invest", "sv_uc_arms"] },
  iso: { name: "孤立優先派", hint: "國內優先、減少海外承諾；要你自己負責防衛", cred: 35, deal: 40, cond: ["sv_uc_budget", "sv_uc_restraint"] },
  hawk: { name: "對中強硬但避戰派", hint: "經濟科技全面施壓但不想打仗；要你配合出口管制", cred: 55, deal: 15, cond: ["sv_uc_export", "sv_uc_decouple"] },
};
const qIndex = (year, q) => year * 4 + q;
/** 四個開戰窗口（季）。peak 季的機率全額，其餘季 ×0.6。 */
export const WINDOWS = [
  { key: "w2028", label: "2028 年第四季窗口", from: qIndex(2028, 4), to: qIndex(2029, 1), peak: [qIndex(2028, 4)] },
  { key: "w2030", label: "2030 年窗口", from: qIndex(2030, 1), to: qIndex(2030, 4), peak: [qIndex(2030, 4)] },
  { key: "w2032", label: "2032 年窗口", from: qIndex(2032, 1), to: qIndex(2032, 4), peak: [qIndex(2032, 1), qIndex(2032, 4)], skip: [qIndex(2032, 2), qIndex(2032, 3)] }, // 黨代會前三季北京傾向維穩
  { key: "w2034", label: "2035 前夕窗口", from: qIndex(2034, 1), to: qIndex(2034, 4), peak: [qIndex(2034, 4)] },
  { key: "w2037", label: "2037 二十三大窗口", from: qIndex(2037, 3), to: qIndex(2037, 4), peak: [qIndex(2037, 4)], mult: 0.18 },
  { key: "w2040", label: "2040 大選窗口", from: qIndex(2039, 3), to: qIndex(2040, 1), peak: [qIndex(2039, 4)], mult: 0.18 }, // 後期窗口：2035 目標年過後，北京改打長期戰，冒險意願較低
];
export const FIRST_WAR_Q = qIndex(2028, 4);
export const WAR_P = 45, OUTSIDE_P = 85, OUTSIDE_W = 80, OUTSIDE_MULT = 0.1, WAR_K = 1.3;
/** 宣布獨立以後每一季的倍數：前兩季、之後。專家多半認為要動手會在半年內。 */
export const IND_WAR = [0.25, 0.1];
export const windowAt = (qi) => WINDOWS.find((w) => qi >= w.from && qi <= w.to && !w.skip?.includes(qi)) ?? null;
const TIMELINE = {
  "2027-3": ["sv_t_pla100"], "2027-4": ["sv_t_pre2028", "sv_t_21st"], "2028-2": ["sv_t_inaug"], "2028-3": ["sv_us_cand"], "2028-4": ["sv_t_dc"],
  "2029-1": ["sv_us_call"], "2030-3": ["sv_t_double"], "2030-4": ["sv_us_mid"], "2031-1": ["sv_t_16fyp"], "2031-4": ["sv_t_pre2032"], "2032-3": ["sv_us_cand"],
  "2032-4": ["sv_t_22nd"], "2033-1": ["sv_us_call"], "2034-4": ["sv_t_eve2035", "sv_us_mid"],
  "2035-1": ["sv_t_2035"], "2035-4": ["sv_t_pre2036"], "2036-3": ["sv_us_cand"], "2037-1": ["sv_us_call"], "2037-3": ["sv_t_pla110"], "2037-4": ["sv_t_23rd"],
  "2038-4": ["sv_us_mid"], "2039-3": ["sv_t_pre2040"], "2040-3": ["sv_us_cand"],
};
/** 選前案件：台灣選舉前兩季、美國選舉前一季、中共重要會議前一季。 */
const TW_CASE_Q = ["2027-3", "2027-4", "2030-2", "2030-3", "2031-3", "2031-4", "2034-2", "2034-3", "2035-3", "2035-4", "2038-2", "2038-3", "2039-3", "2039-4"];
const US_CASE_Q = ["2028-3", "2030-3", "2032-3", "2034-3", "2036-3", "2038-3", "2040-3"];
const CN_CASE_Q = { "2027-3": ["sv_c01"], "2032-3": ["sv_c01"], "2032-4": ["sv_c03"], "2037-3": ["sv_c01"], "2037-4": ["sv_c03"] };
const TW_CASES = ["sv_e01", "sv_e02", "sv_e03", "sv_e04", "sv_e05", "sv_e06", "sv_e07", "sv_e08", "sv_e09", "sv_e10", "sv_e12"];
/** 只在選前最後一季才說得通的案件（投票前幾天、幾週；縣市長在十一月底投票，第三季還太早，所以只在總統大選前演），與只有總統大選才有的案件。 */
const LAST_Q = ["sv_e05", "sv_e08"], PRES_ONLY = ["sv_e06", "sv_e10"];
/** 選前案件過了那兩季就不再演（投票已經結束）。 */
export const caseStale = (S, id) => (TW_CASES.includes(id) || id === "sv_e11") && !TW_CASE_Q.includes(`${S.year}-${quarterOf(S.month)}`);
const US_CASES = ["sv_u01", "sv_u02", "sv_u03"];
/** 一季最多排入的主線事件。 */
export const STORY_MAX_PER_Q = 2;
/** 加壓成敗對統一壓力的影響；LV_MID 是一般施政下四軸的大致水準（以模擬校準）。 */
export const PRESS_WIN = 6, PRESS_FAIL = 2, LV_MID = 60, P_START = 12;
/** 事前關窗：窗口開始時韌性、外部支持、兩岸溝通都達到這個水準。 */
export const CLOSE = { R: 62, S: 62, C: 55 };
const FAIL_FX = { intl_balancing: { "relations.usa": 1, "story.W": 1 }, cn_overreach: { "relations.japan": 1 }, cn_accountability: { "story.W": 2 }, cn_purge_pla: { "story.M": -2 }, cn_face_saved: { "story.C": 1 } };
const FAIL_TEXT = { intl_balancing: "周邊國家開始協調", cn_overreach: "對岸國際形象受損", cn_accountability: "對岸負責官員被究責", cn_purge_pla: "加壓失敗牽連軍方", cn_face_saved: "對岸保住面子" };

export function initStory(S, seed) {
  if (S.player !== "taiwan") return;
  const r = { rng: subSeed(seed, "story") };
  const keys = Object.keys(US_TYPES), type = keys[Math.floor(rnd(r) * keys.length)];
  S.story = { rng: r.rng, P: P_START, W: 40, M: 20, act: 1, maxAct: 1, opened: false, success: {}, recent: [], fails: 0, failStreak: 0, wins: 0,
    windows: {}, resolved: false, shifted: false, calm: 0, lowP: 0, streak: { surr: 0, collapse: 0 }, stepTurn: -1, busy: false, log: [],
    us: { type, deal: US_TYPES[type].deal, room: 55, next: null }, voters: null, vparty: null, vstart: 0 };
  S.story.sides = initSides(() => rnd(r)); // 六大支線抽三條
  S.story.mix = subSeed(seed, "opp_mix"); // 在野補充場次的出場順序
  S.story.trial = drawTrial(seed); S.story.seat = drawSeat(seed); S.story.km = drawKm(seed);
  country(S).allies && (country(S).allies.usa.commit = US_TYPES[type].cred);
}

const partyOf = (S) => (S.role === "caucus" ? S.caucus?.party : S.politics?.presidentParty) ?? "hc";
const wavg = (v) => Object.entries(GROUP_W).reduce((a, [g, w]) => a + v[g] * w, 0);
function voters(S) {
  const s = S.story, p = partyOf(S);
  if (s.vparty !== p) { s.voters = { ...(VOTER_START[p] ?? VOTER_START.ot) }; s.vparty = p; s.vstart = wavg(s.voters); }
  return s.voters;
}
/** 選前案件累積的群體支持，換算成本黨在選舉中的得票加減（−6…+6）。 */
export const storyVoteBonus = (S) => (S.story ? Math.max(-6, Math.min(6, (wavg(voters(S)) - S.story.vstart) / 6 + sideBonus(S, "vote"))) : 0); // 選舉支線走得越完整，選戰越有準備

/** 四條主軸的水準（0–100）：韌性 R、外部支持 S、兩岸溝通 C、內部團結 U，另附美方承諾可信度。 */
export function levels(S) {
  const c = country(S), st = c.stocks ?? {}, s = S.story;
  const cred = c.allies?.usa?.commit ?? 50;
  const usS = Math.min(100, cred * (0.5 + s.us.room / 200) * (1 - s.us.deal / 200) * 1.4);
  return {
    R: clampN((c.readiness + c.gdp + ((st.energy ?? 50) + (st.food ?? 50)) / 2) / 3 + sideBonus(S, "R")), // 支線進度：軍隊、內政加韌性
    S: clampN((usS + c.relations.usa + c.relations.japan) / 3 + sideBonus(S, "S")), // 外交加外部支持
    C: clampN((S.crossStrait?.attitude ?? 50) * 0.6 + (100 - S.tension) * 0.4),
    U: clampN((c.approval + c.stability + c.legitimacy) / 3 + sideBonus(S, "U")), // 黨政加團結
    cred,
  };
}
export function storyValue(S, k) {
  const s = S.story;
  if (!s) return undefined;
  if (k === "P" || k === "W" || k === "M") return s[k];
  if (k === "fails") return s.fails;
  if (k === "act") return s.act;
  if (k === "deal" || k === "room") return s.us[k];
  return levels(S)[k];
}

/** 效果鍵 story.P／W／M／C、vote.<群體>、us.deal／us.room（由 applyEffects 呼叫）。 */
export function applyStoryKey(S, key, d) {
  const s = S.story;
  if (!s) return;
  if (key === "story.push") { if (s.st) s.st.push = Math.max(0, Math.min(100, s.st.push + d)); }
  else if (key === "story.C") { const cs = S.crossStrait ??= { attitude: 50, response: "", turn: 0 }; cs.attitude = clampN(cs.attitude + d * 3); applyEffects(S, { tension: -d }); }
  else if (key.startsWith("story.")) { const k = key.slice(6); if (k in s && typeof s[k] === "number") s[k] = clampN(s[k] + d); }
  else if (key.startsWith("us.")) { const k = key.slice(3); s.us[k] = clampN(s.us[k] + d); }
  else if (key.startsWith("vote.")) {
    const g = key.slice(5), v = voters(S);
    if (!(g in v)) return;
    v[g] = clampN(v[g] + d);
    if (S.politics && (PARTY_BASE[partyOf(S)] ?? []).includes(g)) S.politics.unity = clampN((S.politics.unity ?? 60) + (d < 0 ? d : 1)); // 基本盤不滿 → 本黨認同下降
  }
}

const push = (list, id, cap = STORY_MAX_PER_Q) => { if (EVENT_MAP[id] && !list.includes(id) && list.length < cap) list.push(id); };
const note = (S, text) => { addLog(S, text); const s = S.story; s.log.push({ turn: S.turn, text }); s.log = s.log.slice(-8); };

function pickPressure(S, s, act) {
  const wait = new Set(mem(S).queue.map((q) => q.event)); // 上一季排不進來、還在等的那一件，不會這一季又抽到
  const pool = PRESSURE_POOL.filter((e) => e.story?.act === act && !s.recent.includes(e.id) && !wait.has(e.id) && !misfit(S, e.id) && checkAll(S, e.story.cond ?? []));
  const ws = pool.map((e) => (e.id === "sv_m1_07" ? (s.failStreak >= 2 ? 40 : 0) : e.story.w) * (1 + 0.3 * (s.success[e.story.kind] ?? 0)) * 0.35 ** (s.used?.[e.id] ?? 0) * (e.story.from && S.year < e.story.from ? 0 : 1)); // 用過的手段較少重複；後期手段到年份才出現
  let x = rnd(s) * ws.reduce((a, b) => a + b, 0);
  return pool.find((_, i) => (x -= ws[i]) < 0)?.id ?? null;
}

/** 非總統身分（黨團、當選人）看不到行政決策：對岸的加壓由現任政府自行處理，只結算成敗。 */
function autoPressure(S, s, id) {
  const ev = EVENT_MAP[id];
  const { c } = govStance(S, id, true); // 急迫感高時，政府會選擇給台階
  const text = resolvePressure(S, s, ev, ev.choices[c]);
  if (s.markNow) { const row = lastRow(S, id, "gov"); if (row) row.marks = [...row.marks, ...s.markNow]; delete s.markNow; }
  note(S, `對岸加壓${quote(ev.title)}：${text}`);
  moodNote(S, ev.title, 5);
  if (roleOf(S) === "caucus" && UNANSWERED.includes(id)) { s.unanswered = (s.unanswered ?? 0) + 1; addLog(S, `${ev.title}：政府選了${quote(plain(ev.choices[c].label))}。${NOTED[(s.unanswered - 1) % NOTED.length]}`); }
}

/** 加壓成敗：成功率 = 基礎值 − 拒止 − 盟友 − 團結 ± 溝通 − 選項的抵擋力道。 */
export function pressureChance(S, ev, choice) {
  const lv = levels(S);
  let p = ev.story.base - (choice.hold ?? 0) - (lv.R - LV_MID) / 150 - (lv.S - LV_MID) / 150 - (lv.U - LV_MID) / 150;
  if (lv.C >= 40 && lv.C <= 75) p -= 0.05; // 再保證：溝通中等時對岸較難得手
  else if (lv.C < 25) p -= 0.03;            // 溝通太低也擋得住，但失敗時急迫感額外上升
  else if (lv.R < 40) p += 0.08;            // 只有溝通沒有實力
  if (ev.story.kind === "econ" && mem(S).flags.cn_overreach != null) p -= 0.1; // 對岸形象受損後，經濟脅迫效果下降
  for (const [f, kinds] of Object.entries(SIDE_HOLD)) if (mem(S).flags[f] != null && kinds.includes(ev.story.kind)) p -= SIDE_HOLD_P; // 支線高潮：準備過的手段較難得手
  p += pressBonus(S);
  return Math.max(0.05, Math.min(0.95, p));
}

function resolvePressure(S, s, ev, choice) {
  const lv = levels(S), kind = ev.story.kind;
  s.recent = [...s.recent, ev.id].slice(-3); (s.used ??= {})[ev.id] = (s.used[ev.id] ?? 0) + 1;
  if (rnd(s) < pressureChance(S, ev, choice)) {
    s.P = clampN(s.P + PRESS_WIN + (s.act >= 2 ? 1 : 0)); s.success[kind] = (s.success[kind] ?? 0) + 1; s.failStreak = 0; s.wins++;
    return `對岸這一波得手，統一壓力上升（${s.P}）。`;
  }
  s.P = clampN(s.P - PRESS_FAIL); s.failStreak++; s.fails++;
  if (s.failStreak >= 2) s.markNow = ["blame"]; // 連續擋下加壓：對岸有人要負責〔問責〕
  if (choice.step) { s.W = clampN(s.W - 1); s.stepTurn = S.turn; mem(S).flags.cn_face_saved = S.turn; }
  else s.W = clampN(s.W + 3 + (lv.C < 25 ? 2 : 0)); // 展望理論：受挫會讓對岸進入損失框架，除非你給台階
  const flags = ev.story.failFlags ?? [], f = flags[Math.floor(rnd(s) * flags.length)];
  if (f) { mem(S).flags[f] = S.turn; applyEffects(S, FAIL_FX[f] ?? {}); }
  return `對岸這一波受挫${f ? `（${FAIL_TEXT[f]}）` : ""}${choice.step ? `；${roleOf(S) === "president" ? "你" : "政府"}給了台階，急迫感沒有上升` : "；對岸的急迫感上升"}。`;
}

/** 選項結算後（由 resolveEvent 呼叫）：加壓成敗、討價還價、台階。回傳附加在結果裡的文字。 */
export function storyOnChoice(S, event, choice) {
  const s = S.story;
  if (!s) return "";
  stanceOn(S, choice, event);
  if (choice.step) s.stepTurn = S.turn;
  if (event.story) return resolvePressure(S, s, event, choice);
  if (choice.bargain) {
    const lv = levels(S), seats = S.politics?.ly?.seats?.[partyOf(S)] ?? 0;
    const okd = rnd(s) < 0.3 + (lv.U - 50) / 100 + (seats >= 57 ? 0.15 : 0);
    applyEffects(S, { "ally.usa.commit": okd ? 4 : -4 });
    return okd ? "討價還價成功：美方接受較好的條件。" : "討價還價失敗：美方覺得你在拖延。";
  }
  return "";
}

/** 美國：政府類型、對中交易意願、國內政治空間；大選換類型，期中選舉改變國內空間；每年開條件。 */
function usTick(S, s, key, q, list) {
  const u = s.us, c = country(S);
  if (q === 4 && S.year % 4 === 0) { const ks = Object.keys(US_TYPES); u.next = ks[Math.floor(rnd(s) * ks.length)]; }
  if (q === 1 && S.year % 4 === 1 && u.next) {
    u.type = u.next; u.next = null;
    note(S, `美國新政府上任：${US_TYPES[u.type].name}（${US_TYPES[u.type].hint}）。`);
    if (c.allies) c.allies.usa.commit = clampN((c.allies.usa.commit + US_TYPES[u.type].cred) / 2);
  }
  if (q === 4 && S.year % 4 === 2) { u.room = clampN(u.room + (rnd(s) - 0.5) * 30); note(S, `美國期中選舉後國會改組，美方國內政治空間 ${u.room}。`); }
  const tt = US_TYPES[u.type];
  u.deal = clampN(u.deal + Math.sign(tt.deal - u.deal) * 2 + (rnd(s) - 0.5) * 4);
  u.room = clampN(u.room + Math.sign(55 - u.room));
  if (c.allies && rnd(s) < 0.5) c.allies.usa.commit = clampN(c.allies.usa.commit + Math.sign(tt.cred - c.allies.usa.commit));
  // 每年第二季開條件；交易意願高時可能把台灣放上談判桌；國內事件
  if (q === 2) push(list, tt.cond[Math.floor(rnd(s) * tt.cond.length)]);
  if (u.deal >= 55 && rnd(s) < 0.2 && S.turn - (s.aTurn ?? -99) >= 6) { s.aTurn = S.turn; push(list, ["sv_a01", "sv_a02", "sv_a03"][Math.floor(rnd(s) * 3)]); }
  const r = rnd(s), news = (id) => { if (!lately(S, id)) push(list, id); }; // 華府的同一種消息，一年內不連著來
  if (q === 4 && r < 0.25) { news("sv_d_shutdown"); u.room = clampN(u.room - 5); }
  else if (r > 0.94) { news("sv_d_debt"); u.room = clampN(u.room - 5); }
  else if (r > 0.88) { news("sv_d_theater"); s.W = clampN(s.W + 2); }
  else if (r > (S.year % 2 === 0 ? 0.74 : 0.8)) news("sv_d_bill");
}

/** 開戰判定：窗口季 P 過門檻（WAR_P）才計算；窗口外 P ≥ 85 且 W ≥ 80 才計算且 ×0.1；2028 Q4 以前不開戰。宣布獨立以後每一季都算（IND_WAR）；這一季給了台階，減半。 */
export function warChance(S, qi, ahead = false) { // ahead：提前一季估算，這一季給的台階不算
  const s = S.story, lv = levels(S), w = windowAt(qi), ind = indNow(S);
  if (qi < FIRST_WAR_Q && !ind) return 0;
  const deter = (0.5 + lv.R / 100) * (0.5 + (lv.cred * (0.6 + s.us.room / 250)) / 100), step = !ahead && s.stepTurn === S.turn;
  if (w || ind) {
    const odds = (a, b = 1) => (WAR_K * (s.P / 100) * Math.min(1, (s.W * 1.5) / 100) * (1 + s.M / 100) / deter) * a * b * seatWarMult(S) * waitMult(S);
    const inWin = !w || qi < FIRST_WAR_Q || s.windows[w.key]?.state === "closed" || step || s.P < WAR_P + waitGate(S) ? 0 : odds(w.peak.includes(qi) ? 1 : 0.6, w.mult ?? 1);
    return ind ? Math.max(inWin, odds(IND_WAR[S.turn - (extOf(S, "declare_independence")?.turn ?? 0) <= 2 ? 0 : 1], step ? 0.5 : 1)) : inWin;
  }
  if (s.P < OUTSIDE_P || s.W < OUTSIDE_W) return 0;
  return (WAR_K * (s.P / 100) * (s.W / 100) * (1 + s.M / 100) / deter) * OUTSIDE_MULT * seatWarMult(S) * waitMult(S);
}

/** 預警門檻放寬的倍數：寧可多報幾次，也不要漏掉下一季的開戰。 */
export const ALERT_MARGIN = 1.15;
function windowTick(S, s, qi, lv) {
  const w = windowAt(qi), ind = indNow(S);
  if (w) {
    const ws = (s.windows[w.key] ??= { state: "open", stepped: false });
    if (ws.state === "open" && qi === w.from && lv.R >= CLOSE.R && lv.S >= CLOSE.S && lv.C >= CLOSE.C) {
      ws.state = "closed";
      note(S, `關窗成功：${w.label}開始前，韌性、外部支持與兩岸溝通都在中等以上，對岸判斷這次不是時機。`);
      recordChoice(S, `${w.label}：事前關窗`);
    }
    if (s.stepTurn === S.turn) ws.stepped = true;
  }
  const calm = s.alertT; s.alertT = null; // 上一季預警前的緊張度
  const roll = s.warRoll ?? rnd(s); s.warRoll = rnd(s); // 開戰的骰子提前一季擲好：下一季可能開戰時先預警，機率本身不變
  const hit = roll < warChance(S, qi);
  if (hit && S.phase === "peace" && (ind || (w && qi < w.to))) { s.warRoll = 0; note(S, "開戰預警：情報單位判斷下一季可能爆發武裝衝突。"); warAlert(S); return; } // 上一季沒看出來：先進入危機，下一季條件仍在才開戰
  if (hit) {
    s.warBy = ind ? "ind" : w?.key ?? "outside";
    const warned = S.phase !== "peace";
    note(S, `${ind ? "宣布獨立以後，對岸沒有再等窗口，發動武裝衝突。" : w ? `${w.label}：對岸判斷時機成熟，發動武裝衝突。` : "窗口之外，對岸突然發動武裝衝突。"}${warned ? "" : "情報單位事前沒有發出預警，局勢從承平直接跳到戰爭。"}`);
    startWar(S, "escalation");
    return;
  }
  if (calm != null && s.warRoll >= warChance(S, qi + 1, true) * ALERT_MARGIN && S.phase === "crisis") { S.tension = Math.min(S.tension, calm + 3); note(S, "開戰預警解除：這一季沒有開戰，對岸的動員跡象逐步退去。"); }
  if (w && qi === w.to) { // 窗口過了沒開戰：急迫感回落，依關窗方式留下下一個窗口的難題
    const ws = s.windows[w.key];
    s.W = clampN(s.W - 10);
    if (ws.state === "closed") { s.W = clampN(s.W + 5); ws.how = "deter"; note(S, `${w.label}平安度過。靠嚇阻關窗：對岸覺得機會之窗正在關上，下一個窗口的急迫感不降反升。`); }
    else if (ws.stepped) { s.W = clampN(s.W - 5); ws.how = "step"; applyEffects(S, { approval: -2, "relations.usa": -1 }); note(S, `${w.label}平安度過。靠台階關窗：對岸的急迫感降低，但國內有人說${roleOf(S) === "president" ? "你" : "政府"}軟弱、盟友也有疑慮。`); }
    else { ws.how = "luck"; note(S, `${w.label}平安度過，但${roleOf(S) === "president" ? "不是因為你關上了它" : "不是因為政府關上了它，只是對岸這次沒有動手"}。`); }
    ws.state = ws.state === "closed" ? "closed" : "passed";
    recordChoice(S, `${w.label}：未開戰（${{ deter: "嚇阻關窗", step: "給台階", luck: "僥倖" }[ws.how]}）`);
  }
  if (s.warRoll < warChance(S, qi + 1, true) * ALERT_MARGIN) { note(S, "開戰預警：情報單位判斷下一季可能爆發武裝衝突。"); warAlert(S); }
}

function defeatTick(S, s, lv) {
  const c = country(S);
  s.streak.surr = s.P >= 90 && lv.S < 30 && lv.U < 30 ? s.streak.surr + 1 : 0;
  s.streak.collapse = lv.U < 15 && c.legitimacy < 15 ? s.streak.collapse + 1 : 0;
  if (s.streak.surr >= 2) return endGame(S, "tw_surrender_without_war", "不戰而屈", "外部支持流失、內部分裂，統一壓力壓到了頂點。沒有一艘船開火，政府在不利的框架下被迫坐上談判桌。代價是自主與制度，由下一代承擔。");
  if (s.streak.collapse >= 2) return endGame(S, "tw_political_collapse", "政治崩解", "團結與合法性雙雙見底，政府失去治理能力。制度被掏空，對岸不戰而接管了談判主導權。");
  if (S.phase === "blockade" && S.turn - S.phaseSince >= 4 && (c.stocks?.energy ?? 50) < 15 && c.gdp < 20) return endGame(S, "tw_blockade_capitulation", "封鎖屈服", "封鎖持續、能源與經濟一路崩落。沒有登陸，但社會撐不下去，政府被迫接受對岸的條件。");
  return null;
}

/** 每季推進（turn.js 在開戰判定與戰時結算前呼叫）。 */
export function storyTick(S) {
  const s = S.story;
  if (!s || S.gameOver) return;
  const q = quarterOf(S.month), key = `${S.year}-${q}`, qi = qIndex(S.year, q);
  const atWar = ["war", "ceasefire"].includes(S.phase) || !!S.wartime?.warStart;
  const exec = roleOf(S) === "president";
  const list = [];
  voters(S); trialTick(S);
  if (!s.opened) { s.opened = true; if (exec) push(list, "sv_tutorial"); push(list, "sv_m0_01"); }
  const usList = []; usTick(S, s, key, q, usList); // 美方的條件與國內事件最後排（優先順序較低）
  if (!atWar) {
    s.P = clampN(s.P + ((s.resolved || S.year >= 2035) && S.turn % 2 ? 0 : 1) + (s.W >= 70 ? 1 : 0)); // 固定加壓（2035 目標年後放慢）
    s.W = clampN(s.W + Math.sign(45 - s.W) + (s.us.deal >= 55 ? -1 : 0));
    const lv0 = levels(S);
    if (lv0.cred >= 70 && s.us.deal <= 25 && s.M >= 50) s.W = clampN(s.W + 2); // 承諾高、交易低又挑釁：機會之窗正在關上
    s.M = clampN(s.M + Math.sign(20 - s.M) * 2 - (confidenceOf(intelMargin(S)) === "高" ? 1 : 0) - (mem(S).flags.intel_shared != null || intelSteady(S) ? 1 : 0)); // 情報支線：與盟友交換預警，或情報線走過一半，誤判風險多降
  }
  // 幕：依統一壓力；第三幕降回第二幕需要兩岸溝通 ≥ 50
  const lv = levels(S), prev = s.act;
  let act = atWar ? 4 : s.P >= 50 ? 3 : s.P >= 25 ? 2 : 1;
  if (!atWar && prev === 3 && act < 3 && lv.C < 50) act = 3;
  if (!atWar && prev < 4 && act < prev && S.turn - (s.actSince ?? 0) < 3 && s.P >= (prev === 3 ? 44 : 19)) act = prev; // 才剛換幕，壓力只退回門檻下一點點，不算降溫，免得每一季換一幕
  if (act !== prev) {
    const again = act > prev && act <= s.maxAct; // 降溫後再升級：幕次的開場事件已演過，改演「降溫沒有守住」
    s.act = act; s.actSince = S.turn; s.maxAct = Math.max(s.maxAct, act);
    if (again && act < 4) push(list, "sl_reescalate");
    else if (act === 2 && prev === 1) { push(list, "sv_m1_99"); s.forceNext = "sv_m2_01"; }
    else if (act === 3 && prev < 3) { push(list, "sv_m2_99"); s.forceNext = "sv_m3_02"; }
    note(S, `主軸${act < prev ? "退回" : "進入"}${ACTS[act]}（統一壓力 ${s.P}）。`);
    if (act < prev && act < 4) recordChoice(S, `局勢降溫，回到${ACTS[act]}`);
  }
  for (const id of TIMELINE[key] ?? []) push(list, id);
  if (q === 1 && S.turn > 1) yearBrief(S, s, qi);
  if (!atWar) sideTick(S); // 六大支線（人物段落也在支線裡；在野時由政府處理）
  if (!atWar && !(s.resolved && S.turn % 2)) {
    if (!mem(S).seen.sv_m3_01 && !s.gov?.sv_m3_01 && (act === 3 || key === "2034-3")) s.forceNext ??= "sv_m3_01"; // 北礁之夜一定會演；壓力一路壓低的局，2034 年演小一號的
    const id = s.forceNext ?? (talksInstead(S) ? null : pickPressure(S, s, act)); // 對岸願意等的時候，這一季改用談的
    s.forceNext = null;
    if (id) { if (exec) push(list, id, STORY_MAX_PER_Q + 1); else autoPressure(S, s, id); }
  }
  const nw = windowAt(qi + 1);
  if (!atWar && nw && qi + 1 === nw.from && s.windows[nw.key]?.state !== "closed") push(list, "sv_window_warn");
  // 選前案件（一季最多 2 件，與其他主線事件合計不超過上限）
  const cases = [];
  if (TW_CASE_Q.includes(key)) { const pres = S.year % 4 === 3, last = pres && q === 4, seen = mem(S).seen;
    const ok = TW_CASES.filter((id) => (last || !LAST_Q.includes(id)) && (pres || !PRES_ONLY.includes(id)) && !misfit(S, id)), fresh = ok.filter((id) => !seen[id]);
    const pool = fresh.length || S.year < 2030 ? fresh : ok.sort((a, b) => seen[a].turn - seen[b].turn).slice(0, 4); // 都演過了：從最久以前的挑
    for (let i = 0; i < 2 && pool.length; i++) cases.push(pool.splice(Math.floor(rnd(s) * pool.length), 1)[0]); }
  if (key === "2031-4") cases.unshift("sv_e11");
  if (US_CASE_Q.includes(key)) cases.push(US_CASES[Math.floor(rnd(s) * US_CASES.length)]);
  for (const id of CN_CASE_Q[key] ?? []) cases.push(id);
  if (q === 1 && rnd(s) < 0.3) cases.push("sv_c02");
  for (const id of cases.slice(0, 2)) push(list, id);
  for (const id of usList) push(list, id);
  // 化解路線
  s.calm = mem(S).flags.sv_offramp != null && s.P < 50 ? s.calm + 1 : 0;
  s.lowP = s.P < 25 ? s.lowP + 1 : 0;
  if (!s.resolved && !atWar && s.calm >= 4) { s.resolved = true; s.m4b2 = S.turn + 2; push(list, "sv_m4b_01", STORY_MAX_PER_Q + 1); note(S, "化解路線開啟：接受台階後四季沒有升級，雙方坐上談判桌。"); recordChoice(S, "走上化解路線"); }
  if (!s.shifted && !atWar && s.maxAct >= 2 && s.lowP >= 8 && s.fails >= 3) { s.shifted = true; s.resolved = true; push(list, "sv_cn_shift", STORY_MAX_PER_Q + 1); note(S, "對岸改變策略：長期加壓失利，北京轉向以拉攏為主。"); recordChoice(S, "對岸改變策略，轉向拉攏"); }
  if (s.m4b2 === S.turn) push(list, "sv_m4b_02", STORY_MAX_PER_Q + 1);
  if (exec) for (const id of list) scheduleEvent(S, id, 0);
  moodTick(S); // 投票率看選舉前四季的氣氛；大選前一季估計一次
  seatTick(S); // 對岸主位的健康與換人
  stanceTick(S, atWar); // 你的姿態、對岸願不願意等、促統壓力
  scriptTick(S, atWar); // 劇本：在野全本、兩黨支線、日後的回收
  kmTick(S, atWar); // 金門：甲線封鎖、乙線示範區
  s.busy = list.length >= 3;
  if (!atWar && S.phase !== "war" && !defeatTick(S, s, lv)) windowTick(S, s, qi, lv);
}

/** 每年第一季的「前情提要」：去年主軸走到哪、對岸做了什麼、下一個窗口還有多久，讓劇情前後接得起來。 */
function yearBrief(S, s, qi) {
  const lastP = s.yearP ?? P_START, d = s.P - lastP, nw = WINDOWS.find((w) => w.to >= qi && !["passed", "closed"].includes(s.windows[w.key]?.state));
  const pressed = s.log.filter((x) => x.turn >= S.turn - 4).map((x) => x.text).slice(-3), warred = !!S.wartime?.warStart;
  s.yearP = s.P;
  reportResult(S, { title: `${S.year} 年前情提要`, lead: actName(S),
    rows: [["統一壓力", `${s.P}（去年 ${d >= 0 ? "+" : ""}${d}）`], ["對岸加壓", `累計得手 ${s.wins} 次、受挫 ${s.fails} 次`],
      ["下一個窗口", S.phase === "war" ? "已經開戰，不再看窗口" : warred ? "停火以後，不再看窗口" : indNow(S) ? "宣布獨立以後，每一季都算" : nw ? (qi >= nw.from ? `${nw.label}（進行中）` : `${nw.label}（還有 ${nw.from - qi} 季）`) : "已無窗口"], ["美國政府", US_TYPES[s.us.type].name], ["劇情線", openBeats(S).map((x) => `${x.thread.name}：${x.beat.why}`).join("；") || "暫無新節點"]],
    gap: "", impact: pressed.length ? pressed.join(" ") : S.phase === "war" ? "去年一整年都在打仗。" : warred ? "停火以後，要看的是緊張度和重建。" : "去年主軸沒有大變化。",
    next: S.phase === "war" ? ["先撐住補給和士氣", "有人來談停火的時候，先看條件"] : warred ? ["緊張度壓在 75 以下，停火才守得住", "先把重建做完"] : d > 5 ? ["對岸去年得手較多：優先補韌性與外部支持", "考慮給台階降低急迫感"] : ["維持關窗條件：韌性、外部支持、兩岸溝通", "留意下一個窗口"] });
}

/** 主軸結語（寫進結局畫面）。 */
export function storyVerdict(S) {
  const s = S.story;
  if (!s) return "";
  const wins = WINDOWS.filter((w) => s.windows[w.key]).map((w) => `${w.label}${{ closed: "關窗", passed: "度過" }[s.windows[w.key].state] ?? ""}`);
  return `主軸：最遠走到${ACTS[s.maxAct]}；統一壓力 ${s.P}；對岸加壓得手 ${s.wins} 次、受挫 ${s.fails} 次${s.resolved ? "；走上化解路線" : ""}${s.warBy ? `；${{ ind: "宣布獨立以後", outside: "在窗口之外", kinmen: "因為金門" }[s.warBy] ?? "在窗口期"}爆發戰爭` : ""}${wins.length ? `。窗口：${wins.join("、")}` : ""}。`;
}

/** 畫面用：情報可信度決定看得到多少（急迫感、誤判風險、美方承諾）。 */
export function storyView(S) {
  const s = S.story;
  if (!s) return null;
  const conf = confidenceOf(intelMargin(S)), lv = levels(S), qi = qIndex(S.year, quarterOf(S.month));
  const band = (v) => (v >= 65 ? "高" : v >= 40 ? "中" : "低");
  const seen = (v) => (conf === "高" ? `${band(v)}（${v}）` : conf === "中" ? `${band(v)}（可信度中）` : "不明（情報不足）");
  const warred = !!S.wartime?.warStart, cur = !warred && windowAt(qi), next = !warred && WINDOWS.find((w) => w.from > qi);
  return {
    act: s.act, actTitle: actName(S), P: s.P, W: seen(s.W), M: seen(s.M), levels: lv, conf,
    warWin: cur ? { label: cur.label, now: true, state: s.windows[cur.key]?.state ?? "open", chance: qi < FIRST_WAR_Q ? 0 : warChance(S, qi) } : null,
    nextWindow: next ? { label: next.label, in: next.from - qi } : null,
    ind: !warred && indNow(S) ? { chance: warChance(S, qi) } : null, // 宣布獨立以後：不必等窗口
    note: !warred ? "" : S.phase === "war" ? "已經開戰，開戰窗口不再算了。" : S.phase === "blockade" ? "停火以後不再看窗口。船又圍上來了，緊張度降到 70 以下才會慢慢退。" : "停火以後不再看窗口：緊張度到 75 會回到危機，到 92 船可能又圍上來。",
    us: { type: US_TYPES[s.us.type].name, hint: US_TYPES[s.us.type].hint, cred: seen(lv.cred), deal: band(s.us.deal), room: band(s.us.room), next: s.us.next ? "新政府交接中" : "" },
    voters: Object.entries(voters(S)).map(([g, v]) => ({ key: g, label: GROUPS[g], value: v })),
    base: (PARTY_BASE[partyOf(S)] ?? []).map((g) => GROUPS[g]),
    resolved: s.resolved, log: s.log.slice(-3).reverse(),
  };
}
