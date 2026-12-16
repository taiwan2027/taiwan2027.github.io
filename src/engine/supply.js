// 補給與能源庫存（v0.9 階段 3）。資料在 src/data/supply.js。
// 台灣高度仰賴進口（能源尤其），中國的弱點在海運通道與能源進口；兩者都受貿易、緊張度、封鎖與外交影響。
import { STOCKS, STOCK_LOW, STOCK_CRIT, SUPPLY_PARAMS } from "../data/supply.js";
import { hasSpirit } from "./spirits.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LAW_FLOW = [0.75, 0.9, 1, 1.05];
const r1 = (v) => Math.round(v * 10) / 10;

export const initSupply = (S) => { for (const [id, c] of Object.entries(S.countries)) if (SUPPLY_PARAMS[id]) c.stocks ??= { ...SUPPLY_PARAMS[id].start }; };
export const applyStock = (c, k, d) => { if (c.stocks && k in c.stocks) c.stocks[k] = clampN(r1(c.stocks[k] + d), 0, 100); };

/** 進口流量（0.2–1.2）：貿易、緊張度、貿易開放法律、制裁、海運量。 */
export function importFlow(S, c) {
  const tension = 1 - Math.max(0, S.tension - 55) / 90;
  const sanc = hasSpirit(c, "sanctions_bite") ? 0.8 : 1;
  const ship = Math.min(1.1, (c.stocks?.shipping ?? 70) / 70);
  return clampN((c.trade / 60) * tension * LAW_FLOW[c.laws?.trade ?? 2] * sanc * ship, 0.2, 1.2);
}

/** 本季各庫存的變化（平時）。 */
export function stockDelta(S, c, id = S.player) {
  const P = SUPPLY_PARAMS[id], flow = importFlow(S, c), out = {};
  for (const k of ["energy", "food", "materials"]) out[k] = r1(P[k].imp * flow + P[k].dom - P[k].use * (k === "energy" && hasSpirit(c, "energy_rationing") ? 0.7 : 1));
  const allies = id === "taiwan" ? ((c.relations.usa ?? 50) + (c.relations.japan ?? 50)) / 2 : ((c.relations.usa ?? 50) + (c.relations.japan ?? 50) + 100) / 3; // 中國的航運較少仰賴美日
  const target = P.shipBase + c.trade * 0.35 + (allies - 50) * 0.2 - Math.max(0, S.tension - 60) * 0.6;
  out.shipping = r1((target - (c.stocks.shipping ?? 70)) / 3);
  return out;
}

/** 戰時開打時的補給季數：由能源、糧食、關鍵物資庫存換算（取代固定的 9 季）。 */
export const supplyFromStocks = (c) => (c?.stocks ? clampN(Math.round((3 + (c.stocks.energy + c.stocks.food + c.stocks.materials) / 36) * 10) / 10, 2, 12) : 9);

/** 每季結算；回傳 { fx, notes }。戰時只把庫存對齊戰時量表，不另外扣。 */
export function supplyTick(S, c) {
  const fx = {}, notes = [];
  if (!c.stocks) return { fx, notes };
  const w = S.wartime, war = ["blockade", "war"].includes(S.phase) && w;
  if (war) {
    for (const k of ["energy", "food", "materials"]) c.stocks[k] = Math.min(c.stocks[k], Math.round(w.supply * 9));
    c.stocks.shipping = w.lanes;
    return { fx, notes };
  }
  const d = stockDelta(S, c);
  for (const [k, v] of Object.entries(d)) applyStock(c, k, v);
  const s = c.stocks, add = (o) => { for (const [k, v] of Object.entries(o)) fx[k] = (fx[k] ?? 0) + v; };
  if (s.energy < STOCK_LOW) { add({ gdp: -1, stability: s.energy < STOCK_CRIT ? -2 : -1 }); notes.push(`能源庫存 ${s.energy}，偏低：限電風險升高。`); }
  if (s.food < STOCK_LOW) { add({ stability: -1, approval: -1 }); notes.push(`糧食庫存 ${s.food}，偏低：物價上漲。`); }
  if (s.materials < STOCK_LOW) add({ readiness: -1, gdp: s.materials < STOCK_CRIT ? -1 : 0 });
  return { fx, notes };
}

export const supplyView = (S, c = S.countries[S.player]) => c.stocks ? {
  rows: Object.entries(STOCKS).map(([k, name]) => ({ k, name, v: c.stocks[k], low: c.stocks[k] < (k === "shipping" ? 40 : STOCK_LOW) })),
  flow: Math.round(importFlow(S, c) * 100), delta: ["blockade", "war"].includes(S.phase) ? null : stockDelta(S, c),
} : null;
