// 政治資本、三大法律、顧問與閣員（v0.9 階段 1）。精神與修正彙總在 spirits.js。
// 政治資本是唯一新增的貨幣：每季依合法性、支持率（中國看社會穩定）與政黨團結度累積，上限 PC_MAX；
// 用來改法律、任命閣員、加速國策。
import { leftRoom } from "./cast.js";
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { requirePower } from "./roles.js";
import { oppositionSeats } from "./politics.js";
import { scheduleEvent, lately } from "./events.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { lawsOf, LAW_START, LAW_COOLDOWN, lawCost } from "../data/laws.js";
import { ADVISORS, ADVISOR_MAP, SLOTS, slotName, appointCost } from "../data/advisors.js";
import { LY } from "../data/politics.js";
import { SPIRIT_START, grantSpirit, expireSpirits, vacate, modTickFx, PC_MAX } from "./spirits.js";
import { initFocus, focusTick, startFocus, rushFocus } from "./focus_tree.js";
import { initSupply, supplyTick } from "./supply.js";
import { initAlliance, allianceTick } from "./alliance.js";
import { roleOf } from "./roles.js";
import { mainState } from "./mainline.js";

export const PC_START = 10;
export { PC_MAX };

/** 新局與舊存檔共用：補上階段 1 的欄位。 */
export function initStatecraft(S, seed = S.rng) {
  S.hoi ??= { rng: subSeed(seed, "statecraft"), lawCd: {} };
  initFocus(S); initSupply(S); initAlliance(S);
  for (const [id, c] of Object.entries(S.countries)) {
    if (!LAW_START[id]) continue;
    c.pc ??= PC_START;
    c.laws ??= { ...LAW_START[id] };
    c.cabinet ??= Object.fromEntries(Object.keys(SLOTS).map((k) => [k, null]));
    if (!c.spirits) { c.spirits = []; for (const sp of SPIRIT_START[id]) grantSpirit(c, sp, S.turn); }
  }
}

export function pcGain(S, c = country(S)) {
  const unity = S.player === "taiwan" ? (S.politics?.unity ?? 50) : c.stability;
  const base = (c.legitimacy + (S.player === "taiwan" ? c.approval : c.stability)) / 50 + (unity - 50) / 25;
  return Math.max(1, Math.min(5, Math.round(base)));
}

const lyBlocks = (S) => S.player === "taiwan" && S.politics?.ly && oppositionSeats(S, 0.2) > LY.total / 2;
const crisis = (S, need) => !need || S.tension >= need || ["blockade", "war"].includes(S.phase);
const diff = (a = {}, b = {}) => { const out = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] ?? 0) - (a[k] ?? 0); if (d) out[k] = d; } return out; };

/** 改法律能不能做（畫面用來停用按鈕）。 */
export function lawStatus(S, law, level) {
  const c = country(S), def = lawsOf(S)[law], cur = c.laws?.[law];
  if (!def || cur == null) return fail("未知的法律。");
  const pw = requirePower(S, "policy"); if (!pw.ok) return pw;
  if (level < 0 || level >= def.levels.length || Math.abs(level - cur) !== 1) return fail("一次只能調整一級。");
  if ((S.hoi.lawCd[law] ?? 0) > S.turn) return fail(`冷卻中：第 ${S.hoi.lawCd[law]} 回合起可再調整。`);
  const lv = def.levels[level];
  if (c.pc < lawCost(level)) return fail(`政治資本不足（需要 ${lawCost(level)}，剩 ${c.pc}）。`);
  if (!crisis(S, lv.needTension)) return fail(`只有緊張度 ≥ ${lv.needTension} 或封鎖、戰爭時才能採行。`);
  if (lv.needLY && lyBlocks(S)) return fail("立法院反對席次過半，無法通過（可先協商或改組聯合政府）。");
  return ok();
}

export function changeLaw(S, law, level) {
  const st = lawStatus(S, law, level); if (!st.ok) return st;
  const c = country(S), def = lawsOf(S)[law], from = def.levels[c.laws[law]], to = def.levels[level];
  c.pc -= lawCost(level);
  applyEffects(S, diff(from.shift, to.shift));
  c.laws[law] = level;
  S.hoi.lawCd[law] = S.turn + LAW_COOLDOWN;
  addLog(S, `${def.name}調整為「${to.name}」：${to.desc}`);
  recordChoice(S, `${def.name}改為「${to.name}」`);
  return ok({ toast: `${def.name}：${to.name}` });
}

export const advisorsFor = (S) => ADVISORS.filter((a) => a.country === S.player);

/** 組閣期：新政府上任的那一季任命不花政治資本；之後撤換或補缺才要花。 */
export const cabFree = (S) => S.turn <= (S.cabWindow ?? 1);
/** 台灣總統還空著的職位：上任第一季的首次組閣，或任期中有人離任。補滿才能結束本季；在野與其他國家不算。 */
export const cabinetMissing = (S) => (S.player === "taiwan" && roleOf(S) === "president" && !S.gameOver && country(S).cabinet
  ? Object.keys(SLOTS).filter((k) => !ADVISOR_MAP[country(S).cabinet[k]]) : []);
export function cabinetGate(S) {
  const miss = cabinetMissing(S), n = Object.keys(SLOTS).length;
  const who = miss.map((k) => slotName(S, k)).join("、");
  return !miss.length ? ok() : fail(cabFree(S) ? `內閣已選 ${n - miss.length}／${n}，還缺${who}。選完才能結束本季。` : `內閣出缺：${who}。補上才能結束本季。`);
}
/** 台灣補缺不花政治資本，免得沒有資本就卡住；代價在撤換或免職那一步。 */
export const appointPrice = (S, a) => (cabFree(S) || (S.player === "taiwan" && !country(S).cabinet?.[a.slot]) ? 0 : appointCost(a));
/** 免職的代價：等於撤換成最貴的人選，所以「先免職、再免費補人」不會比直接撤換便宜。 */
export const dismissPrice = (S) => (S.player !== "taiwan" || cabFree(S) ? 0 : Math.max(...ADVISORS.map(appointCost)));
export function dismissStatus(S, slot) {
  const pw = requirePower(S, "appoint"); if (!pw.ok) return pw;
  const c = country(S);
  if (!ADVISOR_MAP[c.cabinet?.[slot]]) return fail("此職位目前出缺。");
  if (c.pc < dismissPrice(S)) return fail(`政治資本不足（需要 ${dismissPrice(S)}，剩 ${c.pc}）。`);
  return ok();
}
/** 新政府上任：前朝閣員總辭，這一季可以免費組閣。 */
export function openCabinetWindow(S) {
  const c = country(S);
  if (c.cabinet) for (const k of Object.keys(c.cabinet)) c.cabinet[k] = null;
  S.cabWindow = S.turn;
}
export function appointStatus(S, id) {
  const a = ADVISOR_MAP[id], c = country(S);
  if (!a || a.country !== S.player) return fail("未知的人選。");
  const pw = requirePower(S, "appoint"); if (!pw.ok) return pw;
  if (c.cabinet[a.slot] === id) return fail("已在任。");
  if (leftRoom(S, id)) return fail("已經離開會議室，不會再回來。");
  if (S.player === "taiwan" && !cabFree(S) && !c.cabinet[a.slot] && c.cabOut?.[a.slot] === id) return fail("剛離任，這次要換別人。");
  if (c.pc < appointPrice(S, a)) return fail(`政治資本不足（需要 ${appointPrice(S, a)}，剩 ${c.pc}）。`);
  return ok();
}

export function appoint(S, id) {
  const st = appointStatus(S, id); if (!st.ok) return st;
  const a = ADVISOR_MAP[id], c = country(S), old = ADVISOR_MAP[c.cabinet[a.slot]];
  c.pc -= appointPrice(S, a);
  c.cabinet[a.slot] = id;
  addLog(S, `任命${a.name}主管${slotName(S, a.slot)}${old ? `（接替${old.name}）` : ""}：${a.bio}${S.player === "china" && a.slot !== "chief" ? `以後會議室裡，${slotName(S, a.slot)}的事由${a.name}說。` : ""}`);
  return ok({ toast: `任命${a.name}` });
}

export function dismiss(S, slot) {
  const st = dismissStatus(S, slot); if (!st.ok) return st;
  const c = country(S), a = ADVISOR_MAP[c.cabinet[slot]];
  c.pc -= dismissPrice(S);
  vacate(c, slot);
  addLog(S, `${a.name}卸下${slotName(S, slot)}職務。`);
  return ok();
}

/** 每季結算：政治資本、精神到期、持續效果、閣員與路線衝突。 */
export function statecraftTick(S) {
  const c = country(S);
  if (!c.laws) return;
  c.pc = Math.min(PC_MAX, c.pc + pcGain(S, c));
  focusTick(S);
  const gone = expireSpirits(c, S.turn);
  if (gone.length) addLog(S, `國家精神期滿：${gone.join("、")}。`);
  applyEffects(S, modTickFx(c, S.turn));
  const sp = supplyTick(S, c); // 補給與能源庫存（戰時對齊戰時量表，不另外扣）
  applyEffects(S, sp.fx); sp.notes.forEach((n) => addLog(S, n));
  allianceTick(S, c); // 美日承諾、軍售、制裁與危機時的支援
  if (S.turn === (S.cabWindow ?? 1) + 1) autofillCabinet(S, c);
  cabDemandTick(S, c);
  const doc = S.doctrine?.id;
  for (const [slot, id] of Object.entries(c.cabinet)) {
    const a = ADVISOR_MAP[id];
    if (!a || !a.clash.includes(doc) || nextFloatOf(S.hoi) >= 0.05 * (4 - a.loyalty)) continue;
    if (S.player === "china" && nextFloatOf(S.hoi) < 0.5) { // 長桌邊沒有人辭職：和路線不合的人，開會時就不說話了
      applyEffects(S, { legitimacy: -1, "cn.V": -2 });
      addLog(S, `${a.name}和現在的路線不合，連著幾次開會沒有抬頭。`);
    } else if (S.player !== "china" && nextFloatOf(S.hoi) < 0.5) {
      vacate(c, slot);
      applyEffects(S, { legitimacy: -1 });
      addLog(S, `${a.name}因與國家路線不合，請辭${slotName(S, slot)}職務。`);
    } else if (!lately(S, "adv_leak")) { c.leaker = slot; scheduleEvent(S, "adv_leak", 0); }
    break; // 一季最多一起
  }
}

/** 補滿出缺的職位：在野時的政府、其他國家，以及模擬程式（玩家自己執政時由 cabinetGate 要求先選完）。 */
export function autofillCabinet(S, c = country(S)) {
  const names = [];
  for (const slot of Object.keys(c.cabinet ?? {})) {
    if (c.cabinet[slot]) continue;
    const pool = ADVISORS.filter((a) => a.country === S.player && a.slot === slot && (S.player !== "taiwan" || cabFree(S) || a.id !== c.cabOut?.[slot]));
    if (!pool.length) continue;
    const a = pool[Math.floor(nextFloatOf(S.hoi) * pool.length)];
    c.cabinet[slot] = a.id; names.push(`${slotName(S, slot)}${a.name}`);
  }
  if (names.length) addLog(S, `出缺職位由黨部推薦補上：${names.join("、")}。`);
}

/** 黨內不時要求撤換閣員或內閣改組（台灣總統）；民調越差越常發生。 */
export const CAB_DEMAND_CD = 6;
function cabDemandTick(S, c) {
  if (S.player !== "taiwan" || roleOf(S) !== "president" || S.turn <= (S.cabWindow ?? 1) + 2 || S.turn < (S.hoi.cabDemandCd ?? 0)) return;
  const list = Object.entries(c.cabinet ?? {}).filter(([, id]) => ADVISOR_MAP[id]);
  if (list.length < 3 || nextFloatOf(S.hoi) >= 0.12 + (c.approval < 35 ? 0.2 : 0)) return;
  const [slot, id] = list.sort(([, a], [, b]) => (c.cabMood?.[a] ?? 60) - (c.cabMood?.[b] ?? 60))[0];
  mainState(S).focus = { slot, id, name: ADVISOR_MAP[id].name };
  c.leaker = slot;
  S.hoi.cabDemandCd = S.turn + CAB_DEMAND_CD;
  scheduleEvent(S, "party_cab_demand", 0);
}

/** 畫面用的統一入口（data-pol="hoi"）。 */
export function hoiOp(S, op, id, arg) {
  if (op === "law") return changeLaw(S, id, Number(arg));
  if (op === "appoint") return appoint(S, id);
  if (op === "dismiss") return dismiss(S, id);
  if (op === "focus") return startFocus(S, id);
  if (op === "rush") return rushFocus(S, id);
  return fail(`未知的操作：${op}`);
}
