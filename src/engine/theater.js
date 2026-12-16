// 兵力調度（v0.7）：取代「單位任務」與「戰時姿態」兩套選擇，合併成一個。
// 國家層級抽象：把兵力點數分到五個部門區塊並選態勢；平時是部署與訓練，戰時是戰區調度。
// 不涉及任何地點、座標、目標、時程或戰術細節。
import { country, addLog, ok, fail } from "./state.js";
import { requirePower } from "./roles.js";

export const SECTORS = {
  air: { label: "防空與海空防衛", unit: "空軍" },
  sea: { label: "海上運補與護航", unit: "海軍" },
  reserve: { label: "後備與動員", unit: "後備" },
  cyber: { label: "網路與電子", unit: null },
  deter: { label: "特種與嚇阻", unit: "陸軍" },
};
export const STANCES = { hold: "固守", attrit: "消耗", counter: "反擊威懾", preserve: "保存戰力", supply: "運補" };
export const STANCE_HINT = {
  hold: "平時維持整備；戰時減少己方損耗",
  attrit: "平時加強演訓（戰備↑、花錢）；戰時消耗對方",
  counter: "平時展示嚇阻（緊張↑）；戰時重創對方但國際支持↓",
  preserve: "平時休整補員；戰時保存兵力與士氣",
  supply: "平時強化後勤；戰時航道與補給↑",
};
const SECTOR_IDS = Object.keys(SECTORS);
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 兵力池：依各單位兵力完整度換算，動員時 +2。 */
export function forcePool(S) {
  const units = country(S).units;
  return Math.max(3, Math.round(units.reduce((a, u) => a + u.strength, 0) / 40) + (S.wartime?.mobilized ? 2 : 0));
}

export function forcesOf(S) {
  const c = country(S);
  c.forces ??= { alloc: { air: 2, sea: 1, reserve: 1, cyber: 1, deter: 1 }, stance: Object.fromEntries(SECTOR_IDS.map((k) => [k, "hold"])) };
  return c.forces;
}
const used = (alloc) => SECTOR_IDS.reduce((a, k) => a + (alloc[k] ?? 0), 0);

/** 設定兵力調度（不花行動點；每季可調整）。 */
export function setForces(S, alloc, stance = {}) {
  const pw = requirePower(S, "military");
  if (!pw.ok) return pw;
  if (S.gameOver) return fail("遊戲已結束。");
  const f = forcesOf(S), next = { ...f.alloc, ...alloc }, st = { ...f.stance, ...stance };
  for (const k of SECTOR_IDS) if (!Number.isInteger(next[k]) || next[k] < 0) return fail("兵力點數必須是 0 以上的整數。");
  for (const k of SECTOR_IDS) if (!STANCES[st[k]]) return fail("未知的態勢。");
  const pool = forcePool(S);
  if (used(next) > pool) return fail(`兵力點數超過兵力池（${used(next)}／${pool}）。`);
  f.alloc = next; f.stance = st; f.setTurn = S.turn;
  for (const u of country(S).units) { const k = SECTOR_IDS.find((s) => SECTORS[s].unit === u.type); if (k) u.task = `${SECTORS[k].label}・${STANCES[st[k]]}`; }
  addLog(S, `兵力調度：${SECTOR_IDS.filter((k) => next[k]).map((k) => `${SECTORS[k].label} ${next[k]}（${STANCES[st[k]]}）`).join("、")}。`);
  return ok();
}

/** 平時每季：部署與訓練的效果。回傳國家層級的數值變動。 */
export function forcesPeaceTick(S) {
  const c = country(S), f = forcesOf(S), fx = { tension: 0, budget: 0, readiness: 0, stability: 0 };
  for (const k of SECTOR_IDS) {
    const p = f.alloc[k] ?? 0, st = f.stance[k];
    if (!p) continue;
    const u = c.units.find((x) => x.type === SECTORS[k].unit);
    const bump = (key, d) => { if (u) u[key] = clampN(Math.round(u[key] + d), 0, 100); };
    if (st === "hold") bump("readiness", p * 0.8);
    if (st === "attrit") { bump("readiness", p * 1.5); fx.budget -= p * 0.4; fx.readiness += p * 0.3; }
    if (st === "counter") { bump("readiness", p * 0.8); fx.tension += p * 0.3; }
    if (st === "preserve") { bump("morale", p * 1.2); bump("strength", p * 0.6); }
    if (st === "supply") { bump("readiness", p * 0.5); fx.readiness += p * 0.2; }
    if (k === "cyber") fx.stability += p * 0.2;
  }
  return Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, Math.round(v)]).filter(([, v]) => v));
}

/** 戰時每季：兵力調度對四個量表與雙方消耗的貢獻，以及一句戰況敘述。 */
export function forcesWarTick(S, war) {
  const c = country(S), f = forcesOf(S), a = (k) => f.alloc[k] ?? 0, s = (k) => f.stance[k];
  const r = { lanes: 0, supply: 0, will: 0, intl: 0, willRelief: 0, enemyLoss: 0, notes: [] };
  r.lanes += a("sea") * (s("sea") === "supply" ? 3 : s("sea") === "hold" ? 1.5 : 1);
  r.supply += a("sea") * (s("sea") === "supply" ? 0.4 : 0.15) + a("reserve") * (s("reserve") === "supply" ? 0.3 : 0.1);
  r.willRelief += a("air") * (s("air") === "hold" ? 1.2 : s("air") === "preserve" ? 0.8 : 0.5);
  r.enemyLoss += a("air") * (s("air") === "attrit" ? 1 : s("air") === "counter" ? 1.2 : 0.3);
  r.will += a("reserve") * (s("reserve") === "preserve" ? 1 : 0.6);
  r.intl += a("cyber") * 0.8; r.enemyLoss += a("cyber") * 0.3;
  r.enemyLoss += a("deter") * (s("deter") === "counter" ? 1.5 : s("deter") === "attrit" ? 1 : 0.3);
  const counters = SECTOR_IDS.filter((k) => s(k) === "counter").reduce((t, k) => t + a(k), 0);
  r.intl -= counters * 0.8;
  if (!war) { r.enemyLoss *= 0.4; r.willRelief *= 0.6; }
  // 單位兵力：戰時一般損耗；消耗與反擊損耗較大，保存戰力可回補
  for (const k of SECTOR_IDS) {
    const u = c.units.find((x) => x.type === SECTORS[k].unit);
    if (!u) continue;
    const loss = war ? 2 + (["attrit", "counter"].includes(s(k)) ? a(k) * 0.8 : 0) - (s(k) === "preserve" ? a(k) * 1.2 : 0) : (s(k) === "preserve" ? -a(k) : 0);
    u.strength = clampN(Math.round(u.strength - loss), 0, 100);
  }
  const top = [...SECTOR_IDS].sort((x, y) => a(y) - a(x))[0];
  r.notes.push(a(top) ? `主力投入${SECTORS[top].label}（${STANCES[s(top)]}）` : "兵力沒有分配");
  if (counters >= 3) r.notes.push("反擊威懾引發國際疑慮");
  return r;
}
