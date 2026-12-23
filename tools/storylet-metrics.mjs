// 事件重複率與連貫度量測（台灣玩家，隨機策略，固定種子）。
// 用法：node tools/storylet-metrics.mjs [局數，預設 200] [季數，預設 56]
// 重複率：同一局內，事件 id 先前已出現過的比例；近重複：兩年（8 季）內同 id 再出現。
// 連貫度：顯示的事件中，有明確前文的比例（連鎖來源、主軸／人物線，或兩年內發生過它的前因）。
import { createGame, country, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAsNewPresident, continueAsCaucusLeader, EVENT_MAP } from "../src/engine/index.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { STORYLET_LINKS } from "../src/data/storylets.js";
import { ACTIONS } from "../src/data/actions.js";
import { beatFor } from "../src/engine/narrative.js";
import { SIDELINES } from "../src/data/sidelines.js";
// 支線 v2：每條被抽到、完整走完（最後一個節點有演出）的局數；人物：有出場的局數與出場次數。
const WHO = { hai: "陳阿海", lisa: "韓森", zhou: "周明遠", lin: "林若安", huang: "黃振宇", chen: "陳立衡" };
const drawn = {}, done = {}, played = {}, whoGames = {}, whoTimes = {};
// 現實節奏：隨機池事件落在「時機已到」的劇情線節點上的比例；階梯順序：軍演前兩年內已有灰色地帶／執法事件的比例。
const DRILL = ["regional_military_activity", "blockade_drill"], PRE = ["gray_zone_pressure", "airspace_incident", "cs_coastguard_fishing", "ship_detained", "ladder_admin_pressure", "lawfare_narrative", "cs_cable_incident", "undersea_cable_damage"];

const GAMES = +(process.argv[2] ?? 200), TURNS = +(process.argv[3] ?? 56);
let r = 12345;
const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32);
// 前因：STORYLET_LINKS 加上條件／權重修正引用的 seen、chose、flag（改動前後用同一把尺量）
function refs(ev) {
  const out = [...(STORYLET_LINKS[ev.id] ?? [])];
  const walk = (cs = []) => { for (const c of cs) { if (c.seen) out.push(c.seen); if (c.chose) out.push(c.chose); if (c.flag) out.push(`flag:${c.flag}`); walk(c.anyOf); walk(c.allOf); } };
  walk(ev.conditions); for (const m of ev.weightMods ?? []) walk(m.if);
  return out;
}
const recentCause = (S, ev) => refs(ev).some((x) => { const m = S.countries.taiwan.mem, t = x.startsWith("flag:") ? m.flags[x.slice(5)] : x !== ev.id ? m.seen[x]?.turn : null; return t != null && S.turn - t <= 8; });
const isThread = (id) => /^(sv_|arc_|late_|main_|cab_|opp_gov_|war_|cn_war_)/.test(id);

let onBeat = 0, drills = 0, drillOrdered = 0, shown = 0, repeat = 0, near = 0, linked = 0, randShown = 0, randLinked = 0, randRepeat = 0, wars = 0;
const perId = {}, perRand = {};
for (let g = 0; g < GAMES; g++) {
  const S = createGame({ seed: g * 7919 + 1, player: "taiwan" });
  const last = {};
  for (let t = 0; t < TURNS; t++) {
    if (S.gameOver?.continuable) { if (S.gameOver.caucusOption) continueAsCaucusLeader(S); else continueAsNewPresident(S); }
    if (S.gameOver) break;
    for (let i = Math.floor(rnd() * 4); i > 0; i--) { const a = ACTIONS[Math.floor(rnd() * ACTIONS.length)]; if (!a.extreme) performAction(S, a.id); }
    if (cabinetMissing(S).length) autofillCabinet(S); // 內閣有空缺就先補滿
    if (!endTurn(S).ok) continue;
    for (let guard = 0; S.pendingEvent && guard < 8; guard++) {
      const ev = getPendingEvent(S), id = ev.id;
      const random = !isThread(id) && !ev.schedule && (ev.weight ?? 10) > 0;
      const link = !!S.pendingFrom || isThread(id) || recentCause(S, ev);
      shown++; if (link) linked++;
      if (random) { randShown++; if (link) randLinked++; if (beatFor(S, ev)) onBeat++; }
      if (DRILL.includes(id)) { drills++; if (PRE.some((x) => { const tt = S.countries.taiwan.mem.seen[x]?.turn; return tt != null && S.turn - tt <= 8; })) drillOrdered++; }
      if (id in last) { repeat++; if (random) { randRepeat++; perRand[id] = (perRand[id] ?? 0) + 1; } if (S.turn - last[id] <= 8) near++; perId[id] = (perId[id] ?? 0) + 1; }
      last[id] = S.turn;
      const av = choiceViews(S, ev).filter((v) => v.available);
      resolveEvent(S, av[Math.floor(rnd() * av.length)].index);
    }
  }
  if ((S.phaseLog ?? []).some((x) => x.to === "war")) wars++;
  const seen = S.countries.taiwan.mem.seen;
  for (const L of S.story?.sides ?? []) {
    const nodes = SIDELINES.find((l) => l.id === L.id).nodes, last = nodes[nodes.length - 1];
    drawn[L.id] = (drawn[L.id] ?? 0) + 1;
    if (L.i === nodes.length && [last.id, last.alt?.id].some((id) => seen[id])) { done[L.id] = (done[L.id] ?? 0) + 1; if (nodes.every((n) => [n.id, n.alt?.id, ...(n.passive ?? [])].some((id) => seen[id] && !seen[id].brief))) played[L.id] = (played[L.id] ?? 0) + 1; }
  }
  for (const w of Object.keys(WHO)) { const n = Object.keys(seen).filter((id) => id.startsWith(`arc_${w}_`) && !seen[id].brief).length; /* 在野時只看到摘要的不算出場 */ if (n) { whoGames[w] = (whoGames[w] ?? 0) + 1; whoTimes[w] = (whoTimes[w] ?? 0) + n; } }
}
const pct = (a, b) => `${(100 * a / (b || 1)).toFixed(1)}%`;
console.log(`局數 ${GAMES}，每局最多 ${TURNS} 季；每局平均顯示事件 ${(shown / GAMES).toFixed(1)} 件（隨機池 ${(randShown / GAMES).toFixed(1)} 件）`);
console.log(`重複率：全部 ${pct(repeat, shown)}（兩年內再出現 ${pct(near, shown)}）；隨機池 ${pct(randRepeat, randShown)}`);
console.log(`連貫度：全部 ${pct(linked, shown)}；隨機池 ${pct(randLinked, randShown)}`);
console.log(`現實節奏：隨機池落在劇情線節點 ${pct(onBeat, randShown)}；軍演前已有灰色地帶／執法 ${pct(drillOrdered, drills)}（軍演 ${(drills / GAMES).toFixed(2)} 次/局）`);
console.log(`開戰 ${pct(wars, GAMES)}`);
console.log("最常重複：", Object.entries(perId).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => `${id}(${EVENT_MAP[id]?.title}) ${(n / GAMES).toFixed(2)}/局`).join("；"));
console.log("隨機池最常重複：", Object.entries(perRand).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => `${id}(${EVENT_MAP[id]?.title}) ${(n / GAMES).toFixed(2)}/局`).join("；"));
console.log("支線（抽到／抽到後走完／每個節點都親自決定）：", SIDELINES.map((l) => `${l.name} ${pct(drawn[l.id] ?? 0, GAMES)}／${pct(done[l.id] ?? 0, drawn[l.id])}／${pct(played[l.id] ?? 0, drawn[l.id])}`).join("；"));
console.log("人物（有出場的局／出場時平均次數）：", Object.entries(WHO).map(([w, n]) => `${n} ${pct(whoGames[w] ?? 0, GAMES)}／${((whoTimes[w] ?? 0) / (whoGames[w] || 1)).toFixed(1)} 次`).join("；"));
