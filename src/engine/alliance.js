// 外交承諾與陣營（v0.9 階段 4）。資料在 src/data/alliances.js；狀態放在 c.allies（玩家國家）。
// 每季：美日各自的 AI 國策與國內壓力更新承諾強度；軍售審批、制裁跟著承諾與緊張度移動；
// 封鎖或戰爭開始時，依承諾與條約等級決定是否出手支援；承諾太低有被拋棄的風險，太高又碰上高緊張會被要求克制。
import { addLog, applyEffects } from "./state.js";
import { scheduleEvent } from "./events.js";
import { PROVOKED } from "./wartime.js";
import { nextFloatOf } from "./rng.js";
import { grantSpirit, hasSpirit } from "./spirits.js";
import { ALLIES, AI_FOCUS, ALLY_START, TREATY, ARMS, SANCTION } from "../data/alliances.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LIMIT = { commit: [0, 100], treaty: [0, 3], arms: [0, 3], sanction: [0, 3], pressure: [0, 100] };
const TREATY_P = [0.15, 0.3, 0.55, 0.85];
/** 中國開局：從封鎖變成開戰，盟友直接介入的機會是平常的幾倍。 */
const OPEN_WAR = 1.7;

export function initAlliance(S) {
  const c = S.countries[S.player];
  if (!ALLY_START[S.player]) return;
  c.allyView = S.player; // modSources 只拿得到 c，用這個標記視角
  c.allies ??= Object.fromEntries(Object.entries(ALLY_START[S.player]).map(([k, v]) => [k, { ...v, focus: null, left: 0, support: null }]));
}

/** 效果鍵 "ally.<usa|japan>.<commit|treaty|arms|sanction|pressure>"。 */
export function applyAlly(c, key, d) {
  const [who, f] = key.split("."), a = c.allies?.[who];
  if (a && LIMIT[f]) a[f] = clampN(Math.round(a[f] + d), ...LIMIT[f]);
}
export const allyValue = (c, key) => { const [who, f] = key.split("."); return c.allies?.[who]?.[f]; };

function pickFocus(S, who, a) {
  const list = AI_FOCUS[who], ws = list.map((f) => Math.max(0.05, f.w(S, a)));
  let x = nextFloatOf(S.hoi) * ws.reduce((p, q) => p + q, 0);
  return list.find((f, i) => (x -= ws[i]) <= 0) ?? list[0];
}

const step = (cur, target) => cur + Math.sign(target - cur);

export function allianceTick(S, c) {
  if (!c.allies) return;
  const cn = S.player === "china", war = ["blockade", "war"].includes(S.phase);
  for (const [who, a] of Object.entries(c.allies)) {
    if (a.left <= 0) {
      const f = pickFocus(S, who, a);
      if (f.id !== a.focus) addLog(S, `${ALLIES[who]}調整政策重點：「${f.name}」。`);
      a.focus = f.id; a.left = 4 + Math.floor(nextFloatOf(S.hoi) * 3);
    }
    a.left--;
    const f = AI_FOCUS[who].find((x) => x.id === a.focus);
    a.pressure = clampN(Math.round(a.pressure + f.pressure + (nextFloatOf(S.hoi) - 0.5) * 6 + (50 - a.pressure) / 10), 10, 90);
    const rel = c.relations[who] ?? 50;
    const d = f.drift - (a.pressure - 50) / 25 + (50 - a.commit) / 20 + (cn ? (50 - rel) / 30 + (S.tension - 50) / 40 : (rel - 50) / 25);
    a.commit = clampN(Math.round(a.commit + d), 0, 100);
    const armsT = a.commit >= 75 ? 3 : a.commit >= 50 ? 2 : a.commit >= 30 ? 1 : 0;
    if (nextFloatOf(S.hoi) < 0.5) a.arms = step(a.arms, armsT);
    if (cn) {
      const sT = clampN((S.phase === "war" ? 3 : S.phase === "blockade" || S.tension >= 78 ? 2 : S.tension >= 60 || rel < 35 ? 1 : 0) - (a.commit < 30 ? 1 : 0), 0, 3);
      a.sanction = step(a.sanction, sT);
    }
    // 危機時是否出手：每場封鎖／戰爭決定一次
    if (war && S.wartime) {
      if (a.support?.war !== S.wartime.startTurn) {
        const r = nextFloatOf(S.hoi), pd = (a.commit / 100) * TREATY_P[a.treaty];
        a.support = { war: S.wartime.startTurn, kind: r < pd ? "direct" : r < a.commit / 100 ? "indirect" : "none" };
        addLog(S, `${ALLIES[who]}的決定：${{ direct: "直接介入支援", indirect: "提供間接支援（情報、物資、外交）", none: "保持觀望" }[a.support.kind]}${cn ? "（支援對象為台灣）" : ""}。`);
      }
      if (cn && S.phase === "war" && !a.support.again) { // 中國開局：封鎖時還在觀望的，開戰那一天會再決定一次，只會更進一步
        a.support.again = true;
        const r = nextFloatOf(S.hoi), kind = r < Math.min(0.75, (a.commit / 100) * TREATY_P[a.treaty] * OPEN_WAR) ? "direct" : r < a.commit / 100 ? "indirect" : "none", rank = { none: 0, indirect: 1, direct: 2 };
        if (rank[kind] > rank[a.support.kind]) { a.support.kind = kind; addLog(S, `開戰以後，${ALLIES[who]}重新決定：${kind === "direct" ? "直接介入支援台灣" : "提供台灣間接支援（情報、物資、外交）"}。`); }
      }
      const w = S.wartime, k = w.provoked && w.warTurns < PROVOKED.aid ? (a.support.kind === "none" ? "none" : w.warTurns ? "indirect" : "none") : a.support.kind; // 台灣長期強硬升級出來的仗：援助晚一季才到，前幾季只有間接支援
      if (cn) { w.enemy = clampN(w.enemy + (k === "direct" ? 3 : k === "indirect" ? 1 : 0), 0, 100); w.intl = clampN(w.intl - (k === "direct" ? 2 : k === "indirect" ? 1 : 0), 0, 100); }
      else { w.lanes = clampN(w.lanes + (k === "direct" ? 4 : k === "indirect" ? 1 : 0), 0, 100); w.intl = clampN(w.intl + (k === "direct" ? 3 : k === "indirect" ? 2 : 0), 0, 100); }
    }
  }
  const avg = (Object.values(c.allies).reduce((p, a) => p + a.commit, 0)) / 2;
  if (cn) {
    const sanc = Math.max(...Object.values(c.allies).map((a) => a.sanction));
    if (sanc >= 2) grantSpirit(c, "sanctions_bite", S.turn, 2);
    if (sanc >= 3) applyEffects(S, { trade: -1 });
  } else {
    if (avg < 35 && !hasSpirit(c, "abandonment_fear")) { grantSpirit(c, "abandonment_fear", S.turn); addLog(S, "盟友承諾低迷，社會出現被拋棄的焦慮。"); }
    if (c.allies.usa.commit >= 75 && S.tension >= 72 && !war) scheduleEvent(S, "all_restraint", 0); // 被拖入衝突的風險：盟友要求克制
  }
}

export const allianceView = (S, c = S.countries[S.player]) => c.allies ? Object.entries(c.allies).map(([k, a]) => ({
  k, name: ALLIES[k], commit: a.commit, treaty: TREATY[a.treaty], arms: ARMS[a.arms], sanction: SANCTION[a.sanction], pressure: a.pressure,
  focus: AI_FOCUS[k].find((f) => f.id === a.focus)?.name ?? "—", support: a.support?.kind,
})) : null;
