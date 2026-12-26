import test from "node:test";
import assert from "node:assert/strict";
import {
  createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, eligibleEvents, EVENT_MAP,
} from "../src/engine/index.js";
import { EVENTS } from "../src/data/events/index.js";
import { validateEvents } from "../src/engine/validate.js";
import { COUNTRIES } from "../src/data/countries.js";
import { SIDELINES } from "../src/data/sidelines.js";
import { mem } from "../src/engine/state.js";
import { eventWeight } from "../src/engine/events.js";
import {
  PARTY_PROFILES, PROFILE_IDS, MAJOR_PROFILE_IDS, PARTIES_META, ARCHETYPE_LINK, AXIS_LABELS,
  partyAttitude, partyAttitudes, legislativeCooperation,
} from "../src/data/parties.js";
import { PARTY_IDS as MODEL_PARTY_IDS } from "../src/data/politics.js";

const countryIds = Object.keys(COUNTRIES);
const NEW = EVENTS.filter((e) => (e.category === "party" || e.category === "influence") && !e.audience && !e.party && !e.id.startsWith("arc_")); // 人物線（arc_）由 story.test.js 驗證 // 身分與執政黨專屬事件由 roles／party_style 測試驗證
const PARTY_EVENTS = EVENTS.filter((e) => e.category === "party");
const INFLUENCE = EVENTS.filter((e) => e.category === "influence");
const CN_STATE = PARTY_EVENTS.filter((e) => e.countries?.length === 1 && e.countries[0] === "china" || e.id === "signal_cn_party_coordination");
const ids = (S) => eligibleEvents(S).map((e) => e.id);
const force = (S, id) => { S.pendingEvent = id; };
const flags = (S) => mem(S).flags;
const queued = (S) => mem(S).queue.map((q) => q.event);
const pick = (S, i) => resolveEvent(S, i);
const game = (seed = 1, player = "taiwan") => createGame({ seed, player });
const textOf = (e) => [e.title, e.text, ...e.choices.map((c) => c.label), ...e.choices.flatMap((c) => (c.random ?? []).map((r) => r.text ?? ""))].join("｜");

// ───────── 資料完整性 ─────────
test("新增事件通過驗證器，且確實有新增類別與規模", () => {
  assert.deepEqual(validateEvents(EVENTS, { countryIds }), []);
  assert.ok(PARTY_EVENTS.length >= 25, `政黨與黨政類 ${PARTY_EVENTS.length}`);
  assert.ok(INFLUENCE.length >= 30, `影響力作戰類 ${INFLUENCE.length}`);
  assert.equal(new Set(EVENTS.map((e) => e.id)).size, EVENTS.length);
});

test("政黨立場資料完整：六個面向、查證日期與來源、立場軸範圍、與 const-poll 的對照", () => {
  assert.match(PARTIES_META.verifiedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(PARTIES_META.sources.length >= 2 && PARTIES_META.note.length > 10);
  assert.ok(PROFILE_IDS.length >= 8 && MAJOR_PROFILE_IDS.length === 3);
  const dims = ["crossStrait", "defense", "usJapan", "economyEnergy", "referendumConstitution", "exchangeBottomLine"];
  for (const id of PROFILE_IDS) {
    const p = PARTY_PROFILES[id];
    assert.equal(p.id, id);
    assert.ok(p.name && p.short && p.seatsNote, `${id} 缺名稱或席次來源註記`);
    assert.ok(["high", "medium", "low"].includes(p.confidence), `${id} 缺 confidence`);
    for (const d of dims) assert.ok(typeof p.stances[d] === "string" && p.stances[d].length >= 6, `${id}.${d} 缺漏`);
    for (const k of Object.keys(AXIS_LABELS)) assert.ok(Number.isInteger(p.axes[k]) && p.axes[k] >= -2 && p.axes[k] <= 2, `${id}.axes.${k}`);
    assert.ok(MODEL_PARTY_IDS.includes(ARCHETYPE_LINK[id]), `${id} 沒有對應到 const-poll 的政黨原型`);
  }
});

test("事件裡出現的態度旗標都對應到已建檔的政黨；暖／冷互斥（沒有選項同時設定同一黨的兩種態度）", () => {
  const seen = new Set();
  const note = (f) => { const m = /^pty_([a-z]+)_(warm|cold)$/.exec(f); if (m) seen.add(m[1]); };
  for (const e of EVENTS) {
    const reads = JSON.stringify(e).match(/pty_[a-z]+_(?:warm|cold)/g) ?? [];
    reads.forEach(note);
    for (const c of e.choices) {
      const set = new Set(c.setFlags ?? []);
      for (const id of PROFILE_IDS) assert.ok(!(set.has(`pty_${id}_warm`) && set.has(`pty_${id}_cold`)), `${e.id} 同時設定 ${id} 暖與冷`);
    }
  }
  for (const id of seen) assert.ok(PROFILE_IDS.includes(id), `事件使用了未建檔的政黨 ${id}`);
  assert.ok(seen.size >= 6, `被事件使用的政黨只有 ${seen.size} 個`);
});

test("邊界檢查：不含真實人物、不含具體手法用語；影響力作戰事件不出現任何真實政黨名稱；政黨事件不與指控用語並存", () => {
  const people = ["賴清德", "蔡英文", "柯文哲", "韓國瑜", "朱立倫", "侯友宜", "盧秀燕", "郭台銘", "馬英九", "蕭美琴", "傅崐萁", "柯建銘", "卓榮泰", "黃國昌", "陳水扁", "宋楚瑜", "王金平", "連戰",
    "習近平", "李強", "王毅", "王滬寧", "蔡奇", "何立峰", "張又俠", "董軍", "川普", "拜登", "賀錦麗", "石破", "岸田", "高市", "安倍"];
  const orgs = ["台積電", "聯電", "鴻海", "中天", "三立", "東森", "TVBS", "聯合報", "自由時報", "中國時報", "抖音", "TikTok", "微博", "Facebook", "臉書", "Telegram", "慈濟", "佛光山", "法鼓山", "一貫道", "外省", "客家", "閩南", "原住民"];
  const method = ["死信箱", "暗語", "反偵查", "反偵察", "竊聽器", "木馬程式", "跳板", "洗錢手法", "接頭", "情報員", "特工", "密寫", "隱寫", "翻牆", "VPN"];
  const accuse = ["間諜", "收買", "叛國", "賣國", "共諜", "內奸", "通敵", "滲透", "策反", "買票", "賄選", "洩密"];
  const partyWords = PROFILE_IDS.flatMap((id) => [PARTY_PROFILES[id].name, PARTY_PROFILES[id].short]);
  const corpus = [...NEW.map((e) => [e.id, textOf(e)]), ["parties.js", JSON.stringify(PARTY_PROFILES) + JSON.stringify(PARTIES_META)]];
  for (const [where, t] of corpus) {
    for (const w of [...people, ...orgs, ...method]) assert.ok(!t.includes(w), `${where} 含不該出現的字：${w}`);
  }
  for (const e of INFLUENCE) {
    const t = textOf(e);
    for (const w of partyWords) assert.ok(!t.includes(w), `影響力作戰事件 ${e.id} 提到了政黨名稱：${w}`);
  }
  for (const e of PARTY_EVENTS) {
    const t = textOf(e);
    if (partyWords.some((w) => t.includes(w))) for (const w of accuse) assert.ok(!t.includes(w), `政黨事件 ${e.id} 同時出現政黨名稱與指控用語：${w}`);
  }
  assert.ok(PARTY_PROFILES && !JSON.stringify(PARTY_PROFILES).match(/間諜|收買|叛國|賣國|共諜|內奸|通敵/), "政黨資料檔不得含指控用語");
});

test("虛構標示：影響力作戰事件中的案件、人物、機構都標明（虛構）或以「某」泛稱", () => {
  const needs = ["inf_content_farm_network", "inf_political_donations", "inf_local_organization_influence", "inf_media_ownership",
    "inf_retired_officer_exchange", "inf_military_leak_case", "inf_critical_industry_leak", "inf_misidentified_case", "inf_deepfake_election"];
  for (const id of needs) assert.ok(/虛構/.test(EVENT_MAP[id].text), `${id} 沒有標示虛構`);
  assert.ok(/不是這一整類團體|整體污名|不對該類團體/.test(textOf(EVENT_MAP.inf_local_organization_influence)), "地方組織事件需強調個別行為者而非整類團體");
});

test("每個選項都有取捨：沒有「只有好處、沒有代價」的選項（需解鎖或帶隨機結果者除外）", () => {
  const badDir = (k, d) => (k === "tension" ? d > 0 : d < 0);
  for (const e of NEW) e.choices.forEach((c, i) => {
    if (c.requires?.length || c.random?.length) return;
    const entries = Object.entries(c.effects).filter(([k, d]) => d !== 0 && !k.startsWith("opinion."));
    if (!entries.length) return;
    const hasBad = entries.some(([k, d]) => badDir(k, d));
    assert.ok(hasBad, `${e.id} 選項${i}「${c.label}」只有好處、沒有代價`);
  });
});

test("每個事件至少有一個無條件選項；解鎖選項都說明原因", () => {
  for (const e of NEW) {
    assert.ok(e.choices.some((c) => !c.requires?.length), e.id);
    for (const c of e.choices) if (c.requires) assert.ok(c.requiresText?.length > 4, `${e.id} 缺少 requiresText`);
  }
});

test("與年度會議行事曆銜接而不重複：新事件都不是排程事件，並以 seen 條件銜接既有會議", () => {
  assert.ok(NEW.every((e) => !e.schedule));
  const bridges = JSON.stringify(NEW);
  for (const id of ["cn_autumn_plenum", "cn_two_sessions", "cn_taiwan_work_conference", "cn_central_economic_work", "tw_two_sessions_language", "signal_party_congress", "signal_taiwan_work_conference", "ai_deepfake_crisis", "tw_tech_talent_security", "conscription_debate"]) {
    assert.ok(bridges.includes(`"${id}"`), `沒有銜接 ${id}`);
  }
});

// ───────── 各國視角 ─────────
test("各國看到不同視角：台灣受害與反制、中國黨政運作與統戰內部限制、美日盟友協調", () => {
  const poolFor = (player, patch = {}) => {
    const S = game(7, player);
    S.tension = 70; country(S).trade = 70; country(S).budget = 40; country(S).gdp = 60; S.electionIn = 3;
    Object.assign(flags(S), patch);
    return ids(S);
  };
  const tw = poolFor("taiwan"), cn = poolFor("china"), us = poolFor("usa"), jp = poolFor("japan");
  for (const id of ["party_defense_budget", "party_exchange_red_lines", "inf_narrative_wave", "inf_wartime_cognitive", "inf_election_interference"]) assert.ok(tw.includes(id), `台灣應能看到 ${id}`);
  for (const id of ["cn_central_local_gap", "cn_foreign_policy_coordination", "cn_taiwan_party_channels", "cn_inf_united_front_resources"]) assert.ok(cn.includes(id), `中國應能看到 ${id}`);
  for (const id of ["signal_tw_party_politics", "signal_cn_party_coordination", "allies_info_support"]) { assert.ok(us.includes(id) && jp.includes(id), `美日應能看到 ${id}`); }
  assert.ok(us.includes("us_inf_own_elections") && !jp.includes("us_inf_own_elections"));
  assert.ok(jp.includes("jp_inf_espionage_gap") && !us.includes("jp_inf_espionage_gap"));
  // 台灣專屬的政黨／反制事件不會出現在別國；中國的黨政事件不會出現在別國
  for (const pool of [cn, us, jp]) for (const e of NEW.filter((x) => x.countries?.length === 1 && x.countries[0] === "taiwan")) assert.ok(!pool.includes(e.id), `${e.id} 不該出現在非台灣`);
  for (const pool of [tw, us, jp]) for (const e of CN_STATE.filter((x) => x.countries?.length === 1)) assert.ok(!pool.includes(e.id), `${e.id} 不該出現在非中國`);
  // 中國視角沒有「受害與反制」的台灣事件，台灣視角沒有統戰資源配置
  assert.ok(!cn.includes("inf_content_farm_network") && !tw.includes("cn_inf_united_front_resources"));
});

test("中國視角：黨政運作的內部限制——對外協調機制要先建立才能解鎖後續選項；督查可能引發基層不作為", () => {
  const S = game(3, "china");
  S.tension = 60;
  force(S, "cn_foreign_policy_coordination");
  let v = choiceViews(S, getPendingEvent(S));
  assert.equal(v[3].available, false);
  assert.match(v[3].requiresText, /協調機制/);
  assert.ok(pick(S, 0).ok);
  assert.ok("cn_unified_messaging" in flags(S));
  force(S, "cn_foreign_policy_coordination");
  v = choiceViews(S, getPendingEvent(S));
  assert.equal(v[3].available, true);
  // 容許各部門各自發聲 → 有機率出現「訊號不一致」事件
  let hit = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const T = game(seed, "china"); force(T, "cn_foreign_policy_coordination"); pick(T, 1);
    if (queued(T).includes("cn_mixed_signals_incident")) hit++;
  }
  assert.ok(hit > 0 && hit < 40, `混合訊號事件觸發 ${hit}/40`);
  // 督查與問責 → 基層不作為（機率），且 cn_cadre_inaction 不會被隨機抽到
  let hit2 = 0;
  for (let seed = 1; seed <= 40; seed++) { const T = game(seed, "china"); force(T, "cn_central_local_gap"); pick(T, 0); if (queued(T).includes("cn_cadre_inaction")) hit2++; }
  assert.ok(hit2 > 0 && hit2 < 40);
  const R = game(5, "china"); R.tension = 50;
  assert.ok(!ids(R).includes("cn_cadre_inaction") && !ids(R).includes("cn_mixed_signals_incident"));
});

test("中國視角：年度會議之後，黨紀與對台系統事件更常出現（銜接而非重複）", () => {
  const S = game(2, "china");
  const base = eventWeight(S, EVENT_MAP.cn_anti_corruption_wave);
  mem(S).seen.cn_autumn_plenum = { turn: S.turn, choice: 0 };
  assert.ok(eventWeight(S, EVENT_MAP.cn_anti_corruption_wave) > base);
  const b2 = eventWeight(S, EVENT_MAP.cn_taiwan_affairs_turf);
  mem(S).seen.cn_taiwan_work_conference = { turn: S.turn, choice: 0 };
  assert.ok(eventWeight(S, EVENT_MAP.cn_taiwan_affairs_turf) > b2);
  // 績效導向會讓統戰資源事件更常出現；整合平台則降低
  const b3 = eventWeight(S, EVENT_MAP.cn_inf_united_front_resources);
  flags(S).cn_kpi_pressure = 1;
  assert.ok(eventWeight(S, EVENT_MAP.cn_inf_united_front_resources) > b3);
  flags(S).cn_taiwan_unified = 1;
  assert.ok(eventWeight(S, EVENT_MAP.cn_inf_united_front_resources) < b3 * 1.6);
});

// ───────── 政黨態度與預算案 ─────────
test("政黨態度：選項會改變各黨態度旗標，暖冷互斥，並可由 partyAttitude 讀取", () => {
  const S = game(4);
  assert.deepEqual(Object.values(partyAttitudes(flags(S))).filter((x) => x !== "neutral"), []);
  force(S, "party_defense_budget");
  assert.ok(pick(S, 0).ok);
  assert.equal(partyAttitude(flags(S), "dpp"), "warm");
  assert.equal(partyAttitude(flags(S), "kmt"), "cold");
  assert.equal(partyAttitude(flags(S), "tpp"), "cold");
  // 之後改走附條件版本：國民黨、民眾黨轉為友善，冷旗標被清掉
  S.turn += 20;
  force(S, "party_defense_budget");
  assert.ok(pick(S, 1).ok);
  assert.equal(partyAttitude(flags(S), "kmt"), "warm");
  assert.equal(partyAttitude(flags(S), "tpp"), "warm");
  assert.equal(partyAttitude(flags(S), "dpp"), "neutral");
  assert.ok(!("pty_kmt_cold" in flags(S)));
});

test("因果鏈：政黨對國防預算的態度 → 預算案過關或卡關 → 後續選項", () => {
  const run = (choice, pre = {}) => {
    const S = game(11);
    Object.assign(flags(S), pre);
    force(S, "party_defense_budget");
    assert.ok(pick(S, choice).ok);
    return S;
  };
  // 全額提出：國民黨、民眾黨都轉為對立 → 卡關（少數政府的預設情境）
  assert.deepEqual(queued(run(0)), ["party_budget_stalled"]);
  // 附條件版本：兩個大黨不對立 → 過關
  assert.deepEqual(queued(run(1)), ["party_budget_passed"]);
  // 縮小規模：民進黨對立、國民黨中立、民眾黨友善 → 仍有兩黨不對立 → 過關
  assert.deepEqual(queued(run(2)), ["party_budget_passed"]);
  // 協商平台解鎖第四個選項
  const S = game(11);
  force(S, "party_defense_budget");
  assert.equal(choiceViews(S, getPendingEvent(S))[3].available, false);
  flags(S).cross_party_channel = 1;
  assert.equal(choiceViews(S, getPendingEvent(S))[3].available, true);
  assert.ok(pick(S, 3).ok);
  assert.deepEqual(queued(S), ["party_budget_passed"]);
  assert.equal(legislativeCooperation(flags(S)), "smooth");
  // 卡關之後：啟動協商 → 設協商平台旗標、並可能排入朝野協商事件
  const T = run(0);
  T.turn += 2; T.pendingEvent = null; mem(T).queue.length = 0;
  force(T, "party_budget_stalled");
  assert.ok(pick(T, 1).ok);
  assert.ok("cross_party_channel" in flags(T));
  assert.equal(partyAttitude(flags(T), "kmt"), "warm");
  assert.equal(legislativeCooperation(flags(T)), "smooth");
});

test("因果鏈：卡關事件在朝野僵持時更常出現協商契機（GRIDLOCK 權重 ×3）；協商平台使危機事件多一個選項", () => {
  const S = game(6);
  const w0 = eventWeight(S, EVENT_MAP.party_cross_party_forum);
  Object.assign(flags(S), { pty_kmt_cold: 1, pty_tpp_cold: 1 });
  assert.ok(eventWeight(S, EVENT_MAP.party_cross_party_forum) >= w0 * 3);
  S.tension = 70;
  force(S, "party_crisis_unity");
  assert.equal(choiceViews(S, getPendingEvent(S))[3].available, false);
  force(S, "party_cross_party_forum");
  assert.ok(pick(S, 0).ok);
  for (const id of MAJOR_PROFILE_IDS) assert.equal(partyAttitude(flags(S), id), "warm");
  force(S, "party_crisis_unity");
  assert.equal(choiceViews(S, getPendingEvent(S))[3].available, true);
});

test("與 const-poll 對接：預算案事件會讀憲政欄位（府會摩擦、預算僵局），選項可推動真實民意", () => {
  const S = game(8);
  const base = eventWeight(S, EVENT_MAP.party_defense_budget);
  S.politics.budgetDeadlock = 2;
  assert.ok(eventWeight(S, EVENT_MAP.party_defense_budget) > base);
  // 行政部門所屬黨過半時，即使兩個大黨都對立，預算案仍然過關（讀 pol.lyMajority）
  const T = game(8);
  Object.assign(flags(T), { pty_kmt_cold: 1, pty_tpp_cold: 1 });
  T.politics.ly.seats = { ...T.politics.ly.seats, hc: 70, ca: 30, xs: 10, ot: 3 };
  force(T, "party_defense_budget");
  assert.ok(pick(T, 0).ok);
  assert.deepEqual(queued(T), ["party_budget_passed"]);
  // 民意：全額提出 → 支持提高國防投入的真實民意上升；非台灣玩家對此效果略過而不報錯
  const U = game(8);
  const before = U.countries.taiwan.polls.truth.defenseSpending;
  force(U, "party_defense_budget"); pick(U, 0);
  assert.ok(U.countries.taiwan.polls.truth.defenseSpending > before);
  const C = game(8, "china");
  force(C, "cn_central_local_gap");
  assert.ok(pick(C, 1).ok);
});

// ───────── 影響力作戰：因果鏈與反制代價 ─────────
test("因果鏈：假訊息 → 查核網絡與媒體素養旗標 → 降低後續頻率；信任赤字提高頻率", () => {
  const S = game(9);
  S.tension = 45;
  const base = eventWeight(S, EVENT_MAP.inf_narrative_wave);
  flags(S).media_literacy = 1;
  const w1 = eventWeight(S, EVENT_MAP.inf_narrative_wave);
  assert.ok(w1 < base);
  flags(S).factcheck_network = 1;
  assert.ok(eventWeight(S, EVENT_MAP.inf_narrative_wave) < w1);
  delete flags(S).media_literacy; delete flags(S).factcheck_network;
  flags(S).trust_deficit = 1;
  assert.ok(eventWeight(S, EVENT_MAP.inf_narrative_wave) > base);
  // 建立查核網絡 → 解鎖危機高峰期的強力選項
  const T = game(9); T.tension = 70;
  force(T, "inf_wartime_cognitive");
  assert.equal(choiceViews(T, getPendingEvent(T))[0].available, false);
  force(T, "inf_narrative_wave");
  assert.ok(pick(T, 1).ok);
  assert.ok("factcheck_network" in flags(T));
  force(T, "inf_wartime_cognitive");
  const v = choiceViews(T, getPendingEvent(T));
  assert.equal(v[0].available, true);
  assert.match(v[0].preview, /社會穩定/);
  // 深偽事件：銜接既有的 ai_deepfake_crisis；來源驗證旗標降低頻率
  const D = game(9); D.tension = 50;
  const d0 = eventWeight(D, EVENT_MAP.inf_deepfake_election);
  mem(D).seen.ai_deepfake_crisis = { turn: D.turn, choice: 0 };
  assert.ok(eventWeight(D, EVENT_MAP.inf_deepfake_election) > d0);
  const d1 = eventWeight(D, EVENT_MAP.inf_deepfake_election);
  flags(D).content_provenance = 1;
  assert.ok(eventWeight(D, EVENT_MAP.inf_deepfake_election) < d1);
});

test("因果鏈：滲透案曝光 → 立法辯論 → 嚴修或平衡版 → 寒蟬效應與救濟", () => {
  // 案件曝光後，立法辯論事件進入事件池並提高權重
  const S = game(10); S.tension = 30;
  assert.ok(!ids(S).includes("inf_espionage_law_debate"));
  mem(S).seen.inf_military_leak_case = { turn: S.turn, choice: 0 };
  assert.ok(ids(S).includes("inf_espionage_law_debate"));
  // 曝光事件的各選項有機率排入立法辯論或後續事件，也有機率不排入
  let debate = 0;
  for (let seed = 1; seed <= 40; seed++) { const T = game(seed); force(T, "inf_military_leak_case"); pick(T, 1); if (queued(T).includes("inf_espionage_law_debate")) debate++; }
  assert.ok(debate > 0 && debate < 40, `立法辯論排入 ${debate}/40`);
  // 嚴修版：寒蟬旗標、黨派態度、後續事件
  let chill = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const T = game(seed); force(T, "inf_espionage_law_debate"); pick(T, 0);
    assert.ok("counter_espionage_strict" in flags(T) && "chilling_effect" in flags(T));
    if (queued(T).includes("inf_chilling_effect")) chill++;
  }
  assert.ok(chill > 0 && chill < 40, `寒蟬效應排入 ${chill}/40`);
  // 平衡版：一定排入日落檢討；朝野共同提案需協商平台
  const B = game(10); force(B, "inf_espionage_law_debate");
  assert.equal(choiceViews(B, getPendingEvent(B))[3].available, false);
  pick(B, 1);
  assert.ok("counter_espionage_safeguarded" in flags(B) && !("counter_espionage_strict" in flags(B)));
  assert.ok(queued(B).includes("inf_law_review"));
  const q = mem(B).queue.find((x) => x.event === "inf_law_review");
  assert.equal(q.due, B.turn + 3); // 資料寫 8 個月 → 3 季
  // 寒蟬效應的處理會清除旗標並留下救濟機制
  const C = game(10); flags(C).chilling_effect = 1;
  force(C, "inf_chilling_effect"); pick(C, 0);
  assert.ok(!("chilling_effect" in flags(C)) && "overreach_remedy" in flags(C));
  // 反制的代價：過度反應（獵巫）只在有寒蟬或信任赤字時才會被隨機抽到
  const W = game(10); W.tension = 40;
  assert.ok(!ids(W).includes("inf_witch_hunt"));
  flags(W).trust_deficit = 1;
  assert.ok(ids(W).includes("inf_witch_hunt"));
  force(W, "inf_witch_hunt"); pick(W, 1);
  assert.ok(!("trust_deficit" in flags(W)));
});

test("反制的代價：強硬選項會有喪失合法性或引發言論爭議的後果，而不是白賺", () => {
  const strict = EVENT_MAP.inf_espionage_law_debate.choices[0];
  assert.ok(strict.effects.legitimacy < 0 && strict.effects.approval < 0);
  const takedown = EVENT_MAP.inf_narrative_wave.choices[2];
  assert.ok(takedown.effects.legitimacy < 0 && takedown.trigger.some((t) => t.event === "inf_speech_controversy"));
  const naming = EVENT_MAP.inf_local_organization_influence.choices[2];
  assert.ok(naming.effects.stability < 0 && naming.effects.legitimacy < 0 && naming.trigger.some((t) => t.event === "inf_witch_hunt"));
  const review = EVENT_MAP.inf_chilling_effect.choices[2];
  assert.ok(review.effects.legitimacy < 0);
  // 誤傷案件：道歉補償要付出支持率，硬拗要付出合法性
  assert.ok(EVENT_MAP.inf_misidentified_case.choices[0].effects.approval < 0);
  assert.ok(EVENT_MAP.inf_misidentified_case.choices[1].effects.legitimacy < 0);
  // 外國代理人登記制：一視同仁的版本會引發公民團體與友邦疑慮的後續事件
  assert.ok(EVENT_MAP.inf_foreign_agent_transparency.choices[0].trigger.some((t) => t.event === "inf_registry_ngo_concern"));
  // 交流底線：嚴格版有機率引發寒蟬效應
  assert.ok(EVENT_MAP.party_exchange_red_lines.choices[0].trigger.some((t) => t.event === "inf_chilling_effect"));
  assert.ok(EVENT_MAP.party_exchange_red_lines.choices[0].setFlags.includes("exchange_rules_tight"));
});

test("其他國家視角的影響力議題：美日是盟友協調與支持／干預的界線，且有隨機的外界解讀", () => {
  const ally = EVENT_MAP.signal_tw_party_politics.choices[2];
  assert.ok(ally.random.length === 2 && ally.random.some((r) => r.effects["relations.taiwan"] < 0));
  assert.deepEqual(EVENT_MAP.allies_info_support.countries.sort(), ["japan", "usa"]);
  const S = game(1, "usa"); force(S, "allies_info_support");
  assert.ok(pick(S, 1).ok);
  const J = game(1, "japan"); J.tension = 40; force(J, "jp_inf_narrative_wave");
  assert.ok(pick(J, 0).ok);
});

// ───────── 長期模擬 ─────────
/** 大選前一季讓台灣玩家的政黨大幅領先，留任總統：這裡驗的是總統任內的事件池，不是選舉勝負。 */
const holdOffice = (S) => { if (S.player === "taiwan" && S.electionIn <= 1) Object.assign(S.countries.taiwan.polls.truth, { vote_hc: 90, vote_ca: 5, vote_xs: 5 }); };

test("長期模擬：四個國家各跑數百回合，新事件大多會出現、數值不越界、結束回合不卡死", () => {
  const fired = new Set();
  const profiles = [
    { tension: 25, budget: 70, stability: 80, approval: 70, legitimacy: 75, trade: 80, gdp: 80 },
    { tension: 50, budget: 30, stability: 45, approval: 40, legitimacy: 45, trade: 55, gdp: 55 },
    { tension: 75, budget: 45, stability: 60, approval: 50, legitimacy: 60, trade: 65, gdp: 65 },
  ];
  const choose = (S) => {
    const ev = getPendingEvent(S);
    const views = choiceViews(S, ev);
    const unseen = (t) => !fired.has(t.event);
    const good = views.find((v) => v.available && (ev.choices[v.index].trigger ?? []).some(unseen));
    return (good ?? views.find((v) => v.available && ((S.turn + v.index) % 3 === 0)) ?? views.find((v) => v.available)).index;
  };
  for (const player of countryIds) {
    for (let run = 0; run < 4; run++) {
      const noStory = (G) => ((G.story = null), G); // 驗證舊事件池可達；主軸與人物線另由 story.test.js 驗證
      let S = noStory(game(300 + countryIds.indexOf(player) * 10 + run, player));
      for (let i = 0; i < 400; i++) {
        if (i % 12 === 0) {
          const pr = profiles[(i / 12 + run) % profiles.length], c = country(S);
          S.tension = pr.tension; Object.assign(c, { budget: pr.budget, stability: pr.stability, approval: pr.approval, legitimacy: pr.legitimacy, trade: pr.trade, gdp: pr.gdp });
        }
        if (S.gameOver) S = noStory(game(2000 + i, player));
        holdOffice(S); // 結局後換一局繼續
        const r = endTurn(S);
        assert.ok(r.ok, `endTurn 失敗：${r.message}`);
        // 憲政系統的事件可能接連排入（例如不信任案 → 結果），所以處理到沒有待決事件為止
        for (let guard = 0; S.pendingEvent && guard < 12; guard++) { fired.add(S.pendingEvent); assert.ok(resolveEvent(S, choose(S)).ok); }
        assert.equal(S.pendingEvent, null, "事件沒有處理完");
        const c = country(S);
        for (const k of ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"]) assert.ok(c[k] >= 0 && c[k] <= 100);
      }
    }
  }
  // 支線與政權轉換的事件由主軸排入，這裡關掉了主軸（noStory），本來就不會出現：另由 sidelines_data／story 測試驗證
  const byStory = new Set([...SIDELINES.flatMap((L) => L.nodes.flatMap((n) => [n.id, n.alt?.id, ...(n.passive ?? [])])), "sl_turnover_own"]);
  const pool = NEW.filter((e) => !byStory.has(e.id) || fired.has(e.id)), missing = pool.filter((e) => !fired.has(e.id)).map((e) => e.id);
  assert.ok(missing.length / pool.length <= 0.08, `新事件缺 ${missing.length}/${pool.length}：${missing.join(", ")}`);
});
