// 政治資本、三大法律、顧問與閣員（v0.9 階段 1）。精神與修正彙總在 spirits.js。
// 政治資本是唯一新增的貨幣：每季依合法性、支持率（中國看社會穩定）與政黨團結度累積，上限 PC_MAX；
// 用來改法律、任命閣員、加速國策。
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { requirePower } from "./roles.js";
import { oppositionSeats } from "./politics.js";
import { scheduleEvent } from "./events.js";
import { nextFloatOf, subSeed } from "./rng.js";
import { LAWS, LAW_START, LAW_COOLDOWN, lawCost } from "../data/laws.js";
import { ADVISORS, ADVISOR_MAP, SLOTS, appointCost } from "../data/advisors.js";
import { LY } from "../data/politics.js";
import { SPIRIT_START, grantSpirit, expireSpirits, modTickFx, PC_MAX } from "./spirits.js";
import { initFocus, focusTick, startFocus, rushFocus } from "./focus_tree.js";
import { initSupply, supplyTick } from "./supply.js";
import { initAlliance, allianceTick } from "./alliance.js";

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
  const c = country(S), def = LAWS[law], cur = c.laws?.[law];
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
  const c = country(S), def = LAWS[law], from = def.levels[c.laws[law]], to = def.levels[level];
  c.pc -= lawCost(level);
  applyEffects(S, diff(from.shift, to.shift));
  c.laws[law] = level;
  S.hoi.lawCd[law] = S.turn + LAW_COOLDOWN;
  addLog(S, `${def.name}調整為「${to.name}」：${to.desc}`);
  recordChoice(S, `${def.name}改為「${to.name}」`);
  return ok({ toast: `${def.name}：${to.name}` });
}

export const advisorsFor = (S) => ADVISORS.filter((a) => a.country === S.player);

export function appointStatus(S, id) {
  const a = ADVISOR_MAP[id], c = country(S);
  if (!a || a.country !== S.player) return fail("未知的人選。");
  const pw = requirePower(S, "appoint"); if (!pw.ok) return pw;
  if (c.cabinet[a.slot] === id) return fail("已在任。");
  if (c.pc < appointCost(a)) return fail(`政治資本不足（需要 ${appointCost(a)}，剩 ${c.pc}）。`);
  return ok();
}

export function appoint(S, id) {
  const st = appointStatus(S, id); if (!st.ok) return st;
  const a = ADVISOR_MAP[id], c = country(S), old = ADVISOR_MAP[c.cabinet[a.slot]];
  c.pc -= appointCost(a);
  c.cabinet[a.slot] = id;
  addLog(S, `任命${a.name}主管${SLOTS[a.slot]}${old ? `（接替${old.name}）` : ""}：${a.bio}`);
  return ok({ toast: `任命${a.name}` });
}

export function dismiss(S, slot) {
  const pw = requirePower(S, "appoint"); if (!pw.ok) return pw;
  const c = country(S), a = ADVISOR_MAP[c.cabinet?.[slot]];
  if (!a) return fail("此職位目前出缺。");
  c.cabinet[slot] = null;
  addLog(S, `${a.name}卸下${SLOTS[slot]}職務。`);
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
  const doc = S.doctrine?.id;
  for (const [slot, id] of Object.entries(c.cabinet)) {
    const a = ADVISOR_MAP[id];
    if (!a || !a.clash.includes(doc) || nextFloatOf(S.hoi) >= 0.05 * (4 - a.loyalty)) continue;
    if (nextFloatOf(S.hoi) < 0.5) {
      c.cabinet[slot] = null;
      applyEffects(S, { legitimacy: -1 });
      addLog(S, `${a.name}因與國家路線不合，請辭${SLOTS[slot]}職務。`);
    } else { c.leaker = slot; scheduleEvent(S, "adv_leak", 0); }
    break; // 一季最多一起
  }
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
