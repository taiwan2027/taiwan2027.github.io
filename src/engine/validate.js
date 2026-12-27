import { CAST } from "./cast.js";
import { STAT_LABELS, CATEGORY_LABELS } from "../data/labels.js";
import { SPIRITS } from "../data/spirits.js";
import { STOCKS } from "../data/supply.js";
import { COMPARATOR_KEYS, MY_KEYS } from "./events.js";
import { MARKS } from "../data/marks.js";
import { EXT_ENDS } from "../data/extremes.js";
import { REEF_KEYS } from "./reef.js";
import { CN_READ } from "./cnstory.js";
import { SHARED_MAP } from "../data/shared.js";
import { fiscView } from "./fiscal.js";
import { POLL_ISSUE_KEYS, OPINION_KEYS } from "../data/politics.js";
import { POL_FIELD_KEYS, ACT_TYPES, PREMIER_STANCES, EMERGENCY_KINDS } from "./politics.js";
import { REFERENDUM_BY_ID } from "../data/politics.js";

const STAT_KEYS = Object.keys(STAT_LABELS);
const CONDITION_KEYS = ["verdict", "seat", "km", "anyOf", "allOf", "not", "flag", "noFlag", "since", "passed", "seen", "notSeen", "chose", "byGov", "relation", "stat", "poll", "pol", "phase", "war", "intel", "cs", "ruling", "fisc", "spirit", "law", "focus", "stock", "ally", "cab", "main", "story", "usType", "mark", "role", "mine", "my", "govChose", "reef", "rerun", "cn", "twp", "twwon", "did", "here", "gone", "ext"];
const EXTRA_STATS = ["turn", "month", "year", "electionIn"];

/**
 * 檢查事件資料是否自洽，回傳錯誤訊息陣列（空陣列 = 通過）。
 * 目的：在編輯 JSON 時就抓到拼錯的數值鍵、不存在的事件 id、讀了卻從未設定的旗標等。
 */
export function validateEvents(events, { countryIds }) {
  const errors = [];
  const ids = new Set(events.map((e) => e.id));
  const flagsRead = new Map(); // flag → 讀取處
  const flagsSet = new Set(["fought", "truce", "lifted"]); // fought、truce、lifted 由引擎在開戰、停火、解圍時設定
  const triggered = new Set();
  const err = (where, msg) => errors.push(`${where}：${msg}`);

  if (ids.size !== events.length) err("全體", "事件 id 有重複");

  const checkEffects = (where, effects) => {
    for (const [k, d] of Object.entries(effects ?? {})) {
      if (typeof d !== "number") err(where, `效果 ${k} 不是數字`);
      if (k.startsWith("relations.")) {
        if (!countryIds.includes(k.slice(10))) err(where, `未知的關係對象 ${k}`);
      } else if (k.startsWith("opinion.")) {
        if (!OPINION_KEYS.includes(k.slice(8))) err(where, `未知的民意議題 ${k}`);
      } else if (k.startsWith("ally.")) {
        if (!/^ally\.(usa|japan)\.(commit|treaty|arms|sanction|pressure)$/.test(k)) err(where, `未知的陣營欄位 ${k}`);
      } else if (k.startsWith("stock.")) {
        if (!STOCKS[k.slice(6)]) err(where, `未知的庫存 ${k}`);
      } else if (k.startsWith("spirit.")) {
        if (!SPIRITS[k.slice(7)]) err(where, `未知的國家精神 ${k}`);
      } else if (/^main\.(resil|backing|channel|cohesion|focus|path\.(backing|channel))$/.test(k) || /^cab\.(focus|bonus)$/.test(k)) {
        // 主線與內閣鍵（src/engine/mainline.js）
      } else if (/^story\.(P|W|M|C|push)$/.test(k) || /^us\.(deal|room)$/.test(k) || /^vote\.(auto|mid|exch|econ|youth)$/.test(k)) {
        // 主軸 v2 鍵（src/engine/story.js）
      } else if (/^cn\.(V|W)$/.test(k)) {
        // 中國開局的真話與急迫感（src/engine/cnstory.js）
      } else if (!["cabinet.fire", "cabinet.replace", "cabinet.reshuffle"].includes(k) && !STAT_KEYS.includes(k)) err(where, `未知的數值鍵 ${k}`);
    }
  };

  const checkCond = (where, cond) => {
    if (!cond || typeof cond !== "object") return err(where, "條件格式錯誤");
    const keys = Object.keys(cond).filter((k) => CONDITION_KEYS.includes(k));
    if (keys.length !== 1) return err(where, `條件必須恰有一個主鍵：${JSON.stringify(cond)}`);
    const k = keys[0];
    const cmp = COMPARATOR_KEYS.filter((op) => op in cond);
    if (k === "anyOf" || k === "allOf") (cond[k] ?? []).forEach((c) => checkCond(where, c));
    else if (k === "not") checkCond(where, cond.not);
    else if (k === "flag" || k === "noFlag") flagsRead.set(cond[k], where);
    else if (k === "seen" || k === "notSeen" || k === "chose" || k === "byGov") {
      if (!ids.has(cond[k])) err(where, `條件引用了不存在的事件 ${cond[k]}`);
    } else if (k === "relation") {
      if (!countryIds.includes(cond.relation)) err(where, `未知的關係對象 ${cond.relation}`);
      if (!cmp.length) err(where, "relation 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "poll") {
      if (!POLL_ISSUE_KEYS.includes(cond.poll)) err(where, `未知的民調議題 ${cond.poll}`);
      if (!cmp.length) err(where, "poll 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "fisc") {
      if (!(cond.fisc in fiscView({}))) err(where, `未知的財政欄位 ${cond.fisc}`);
      if (!cmp.length) err(where, "fisc 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "pol") {
      if (!POL_FIELD_KEYS.includes(cond.pol)) err(where, `未知的憲政欄位 ${cond.pol}`);
      if (!cmp.length) err(where, "pol 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "ally") {
      if (!/^(usa|japan)\.(commit|treaty|arms|sanction|pressure)$/.test(cond.ally)) err(where, `未知的陣營欄位 ${cond.ally}`);
      if (!cmp.length) err(where, "ally 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "stock") {
      if (!STOCKS[cond.stock]) err(where, `未知的庫存 ${cond.stock}`);
      if (!cmp.length) err(where, "stock 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "spirit") {
      if (!SPIRITS[cond.spirit]) err(where, `未知的國家精神 ${cond.spirit}`);
    } else if (k === "stat") {
      if (![...STAT_KEYS, ...EXTRA_STATS].includes(cond.stat)) err(where, `未知的數值 ${cond.stat}`);
      if (!cmp.length) err(where, "stat 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "mark") {
      if (!MARKS[cond.mark]) err(where, `未知的印記 ${cond.mark}`);
    } else if (k === "my") {
      if (!MY_KEYS.includes(cond.my)) err(where, `未知的本黨數字 ${cond.my}`);
      if (!cmp.length) err(where, "my 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "reef") {
      if (!REEF_KEYS[cond.reef]) err(where, `未知的北礁條件 ${cond.reef}`);
    } else if (k === "cn") {
      if (!CN_READ.includes(cond.cn)) err(where, `未知的會議室數字 ${cond.cn}`);
      if (!cmp.length) err(where, "cn 條件缺少比較運算（lt/lte/gt/gte/eq）");
    } else if (k === "twp" || k === "twwon") {
      if (!["hc", "ca", "xs"].includes(cond[k])) err(where, `未知的政黨 ${cond[k]}`);
    } else if (k === "here" || k === "gone") {
      if (!CAST[cond[k]]) err(where, `未知的會議室人物 ${cond[k]}`);
    } else if (k === "did") {
      const d = SHARED_MAP[cond.did]?.did;
      if (!d) err(where, `共用年表沒有「${cond.did}」這件事，或沒有寫台北怎麼選`);
      else if (!Object.values(d).some((w) => cond.choice in w)) err(where, `「${cond.did}」沒有「${cond.choice}」這個選法`);
    } else if (k === "ext") {
      if (!EXT_ENDS[cond.ext]) err(where, `未知的重大決定 ${cond.ext}`);
      else if (cond.end != null && !EXT_ENDS[cond.ext].includes(cond.end)) err(where, `「${cond.ext}」沒有「${cond.end}」這種結果`);
    } else if (k === "govChose") {
      if (!ids.has(cond.govChose)) err(where, `條件引用了不存在的事件 ${cond.govChose}`);
    }
  };

  const checkActs = (where, acts) => {
    for (const a of acts ?? []) {
      if (!ACT_TYPES.includes(a.type)) { err(where, `未知的 act 類型 ${a.type}`); continue; }
      if ((a.type === "appointPremier" || a.type === "replacePremier") && !PREMIER_STANCES[a.stance]) err(where, `act ${a.type} 的 stance 必須是 ${Object.keys(PREMIER_STANCES).join("／")}`);
      if (a.type === "citizenInitiative" && !REFERENDUM_BY_ID[a.template]) err(where, `act citizenInitiative 指向不存在的公投範本 ${a.template}`);
      if (["lobby", "campaignBoost"].includes(a.type) && typeof a.value !== "number") err(where, `act ${a.type} 需要數字 value`);
      if (a.type === "emergencyDecree" && !EMERGENCY_KINDS[a.kind]) err(where, `act emergencyDecree 的 kind 必須是 ${Object.keys(EMERGENCY_KINDS).join("／")}`);
      if (a.type === "recall" && ![a.turnout, a.share].some((x) => typeof x === "number")) err(where, "act recall 需要 turnout 或 share");
      if (a.type === "amend" && typeof a.turnout !== "number") err(where, "act amend 需要數字 turnout");
      if (a.type === "lean" && ![1, -1].includes(a.d)) err(where, "act lean 的 d 必須是 1 或 −1");
      if (a.type === "budgetDeadlock" && typeof a.delta !== "number") err(where, "act budgetDeadlock 需要數字 delta");
      if (a.type === "billStance" && !["support", "amend", "oppose", "boycott"].includes(a.stance)) err(where, "act billStance 的 stance 必須是 support／amend／oppose／boycott");
      if (a.type === "warCmd" && !Object.keys(a.set ?? {}).every((k) => ["ready", "defense", "retal", "supplyPri"].includes(k))) err(where, "act warCmd 只能設定 ready／defense／retal／supplyPri");
    }
  };

  const checkConsequences = (where, obj) => {
    checkActs(where, obj.acts);
    (obj.setFlags ?? []).forEach((f) => flagsSet.add(f));
    for (const t of obj.trigger ?? []) {
      if (!ids.has(t.event)) err(where, `trigger 指向不存在的事件 ${t.event}`);
      else triggered.add(t.event);
      (t.if ?? []).forEach((c) => checkCond(where, c));
      if (t.delay != null && !(Number.isInteger(t.delay) && t.delay >= 1)) err(where, "trigger.delay 必須是 ≥1 的整數");
      if (t.chance != null && !(t.chance > 0 && t.chance <= 1)) err(where, "trigger.chance 必須在 (0,1]");
    }
  };

  for (const ev of events) {
    const w = `事件 ${ev.id}`;
    if (!ev.id || !ev.title || !ev.text) err(w, "缺少 id／title／text");
    if (!(ev.category in CATEGORY_LABELS)) err(w, `未知的 category ${ev.category}`);
    if (ev.weight != null && !(typeof ev.weight === "number" && ev.weight >= 0)) err(w, "weight 必須是 ≥0 的數字");
    if (ev.schedule != null && !(Number.isInteger(ev.schedule.month) && ev.schedule.month >= 1 && ev.schedule.month <= 12)) err(w, "schedule.month 必須是 1–12 的整數");
    if (ev.cooldown != null && !(Number.isInteger(ev.cooldown) && ev.cooldown >= 0)) err(w, "cooldown 必須是 ≥0 的整數");
    for (const c of ev.countries ?? []) if (!countryIds.includes(c)) err(w, `countries 含未知國家 ${c}`);
    (ev.conditions ?? []).forEach((c) => checkCond(w, c));
    if (ev.textVariants != null && !Array.isArray(ev.textVariants)) err(w, "textVariants 必須是陣列");
    for (const v of ev.textVariants ?? []) {
      if (!v.text || !Array.isArray(v.if)) err(w, "textVariants 每項需要 if（條件陣列）與 text");
      (v.if ?? []).forEach((c) => checkCond(w, c));
    }
    if (ev.alwaysAsk != null && typeof ev.alwaysAsk !== "boolean") err(w, "alwaysAsk 必須是布林值");
    if ((ev.briefUnless || ev.alwaysAsk) && ev.category !== "calendar") err(w, "briefUnless／alwaysAsk 只用於 calendar 類事件");
    (ev.briefUnless ?? []).forEach((c) => checkCond(w, c));
    for (const x of ev.recall ?? []) { x.if.forEach((c) => checkCond(w, c)); checkEffects(w, x.effects); checkConsequences(w, x); }
    for (const mod of ev.weightMods ?? []) {
      (mod.if ?? []).forEach((c) => checkCond(w, c));
      if (typeof mod.mult !== "number" || mod.mult < 0) err(w, "weightMods.mult 必須是 ≥0 的數字");
    }

    if (!Array.isArray(ev.choices) || ev.choices.length < 1) { err(w, "至少要有一個選項"); continue; }
    if (!ev.choices.some((c) => !c.requires?.length)) err(w, "至少要有一個沒有 requires 的選項，否則可能卡死");
    ev.choices.forEach((ch, i) => {
      const cw = `${w} 選項${i}`;
      if (!ch.label) err(cw, "缺少 label");
      checkEffects(cw, ch.effects);
      [...(ch.requires ?? []), ...(ch.showIf ?? [])].forEach((c) => checkCond(cw, c));
      if (ch.requires?.length && !ch.requiresText) err(cw, "有 requires 時必須提供 requiresText 說明原因");
      checkConsequences(cw, ch);
      for (const m of [...(ch.marks ?? []), ...(ch.cases ?? []).flatMap((x) => x.marks ?? [])]) if (!MARKS[m.replace(/^-/, "")]) err(cw, `未知的印記 ${m}`);
      for (const x of [...(ch.cases ?? []), ...(ch.later ?? [])]) {
        checkEffects(cw, x.effects); checkConsequences(cw, x);
        [...(x.if ?? []), ...(x.when ?? [])].forEach((c) => checkCond(cw, c));
        if (x.when && !(x.until > 0)) err(cw, "later 有 when 時必須提供 until");
      }
      for (const o of ch.random ?? []) {
        checkEffects(cw, o.effects);
        checkConsequences(cw, o);
        if (o.weight != null && !(o.weight > 0)) err(cw, "random.weight 必須 >0");
      }
    });
  }

  for (const [flag, where] of flagsRead) if (!flagsSet.has(flag)) err(where, `讀取了旗標「${flag}」，但沒有任何選項會設定它`);
  for (const ev of events) {
    if ((ev.weight ?? 10) === 0 && !ev.schedule && !ev.engineQueued && !triggered.has(ev.id)) err(`事件 ${ev.id}`, "weight 為 0 但沒有任何 trigger 指向它（永遠不會出現）");
  }
  return errors;
}
