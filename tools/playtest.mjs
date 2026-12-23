// 流程體檢：node tools/playtest.mjs [每情境局數=40]
// 情境：台灣三黨執政、在野黨團、中國、戰時、極端選項。偵測：卡住、同一事件連續兩季出現、無意義事件（選項影響相同或空）、
// 每季彈窗過多（事件＋選舉結果 > 4）、事件與狀態不一致（戰時事件出現在平時、身分或政黨不符）。
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, EVENT_MAP, continueAsNewPresident, continueAsCaucusLeader, performAction } from "../src/engine/index.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { EVENTS } from "../src/data/events/index.js";
import { ACTIONS } from "../src/data/actions.js";
import { setForces, forcePool, SECTORS, STANCES } from "../src/engine/theater.js";
import { eventAllowed } from "../src/engine/roles.js";
import { partyFits } from "../src/engine/party_style.js";

const GAMES = +(process.argv[2] ?? 40), TURNS = 40, POPUP_CAP = 4;
let r = 2027; const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32);
const SCEN = [
  { name: "台灣・本土派執政", player: "taiwan", party: "hc" },
  { name: "台灣・保守派執政", player: "taiwan", party: "ca" },
  { name: "台灣・改革派執政", player: "taiwan", party: "xs" },
  { name: "台灣・敗選轉黨團", player: "taiwan", party: "hc", caucus: true },
  { name: "中國", player: "china" },
  { name: "台灣・戰時", player: "taiwan", party: "hc", war: true },
  { name: "中國・戰時", player: "china", war: true },
  { name: "台灣・極端選項", player: "taiwan", party: "ca", extreme: true },
];
const phaseOf = (ev) => (ev.conditions ?? []).find((c) => "phase" in c)?.phase;

// 靜態檢查：無意義事件
const meaningless = EVENTS.filter((e) => {
  const sig = e.choices.map((c) => JSON.stringify([c.effects ?? {}, c.acts ?? [], c.trigger ?? [], c.random ?? []]));
  return e.choices.some((c, i) => sig[i] === '[{},[],[],[]]') || new Set(sig).size < sig.length;
}).map((e) => e.id);

const out = [];
for (const sc of SCEN) {
  const st = { games: 0, turns: 0, stuck: 0, repeats: {}, overPopup: 0, popups: 0, maxPopup: 0, phaseMis: 0, roleMis: 0, partyMis: 0, warTurns: 0, warNoDecision: 0, endings: {}, cs: 0, csIds: new Set() };
  for (let g = 0; g < GAMES; g++) {
    const S = createGame({ seed: 900 + g * 31, player: sc.player, party: sc.party ?? null });
    st.games++;
    let last = new Set();
    for (let t = 0; t < TURNS; t++) {
      if (S.gameOver?.continuable) { if (S.gameOver.caucusOption) continueAsCaucusLeader(S); else continueAsNewPresident(S); }
      if (S.gameOver) { st.endings[S.gameOver.id ?? S.gameOver.title] = (st.endings[S.gameOver.id ?? S.gameOver.title] ?? 0) + 1; break; }
      if (sc.war && t > 2) S.tension = Math.max(S.tension, 93);
      if (["blockade", "war"].includes(S.phase)) {
        const keys = Object.keys(SECTORS), alloc = Object.fromEntries(keys.map((k) => [k, 0]));
        for (let i = 0; i < forcePool(S); i++) alloc[keys[Math.floor(rnd() * 5)]]++;
        setForces(S, alloc, Object.fromEntries(keys.map((k) => [k, Object.keys(STANCES)[Math.floor(rnd() * 5)]])));
      }
      for (let i = 0; i < 2; i++) { const a = ACTIONS[Math.floor(rnd() * ACTIONS.length)]; if (!a.extreme || (sc.extreme && rnd() < 0.3)) performAction(S, a.id); }
      const wasWar = ["blockade", "war"].includes(S.phase);
      if (cabinetMissing(S).length) autofillCabinet(S); // 內閣有空缺就先補滿
      const res = endTurn(S);
      if (!res.ok) { if (!S.gameOver) st.stuck++; continue; }
      if (S.gameOver) continue; // 本季結算即結束（任期屆滿、結局）：不計入彈窗與戰時決策
      st.turns++;
      const now = new Set(); let pops = (S.results ?? []).length, warDecision = false;
      for (let guard = 0; S.pendingEvent && guard < 10; guard++) {
        const ev = getPendingEvent(S); pops++; now.add(ev.id);
        if (/^(cs_|cn_cs_)/.test(ev.id)) { st.cs++; st.csIds.add(ev.id); }
        if (ev.warPool || /^(war_|cn_war_)/.test(ev.id)) warDecision = true;
        const ph = phaseOf(ev); if (ph && !ph.includes(S.phase ?? "peace")) st.phaseMis++;
        if (!eventAllowed(S, ev)) st.roleMis++;
        if (!partyFits(S, ev)) st.partyMis++;
        const v = choiceViews(S, ev).filter((x) => x.available);
        if (!v.length) { st.stuck++; break; }
        resolveEvent(S, v[Math.floor(rnd() * v.length)].index);
      }
      if (S.pendingEvent) st.stuck++;
      if (wasWar || ["blockade", "war"].includes(S.phase)) { st.warTurns++; if (!warDecision && ["blockade", "war"].includes(S.phase)) st.warNoDecision++; }
      st.popups += pops; st.maxPopup = Math.max(st.maxPopup, pops); if (pops > POPUP_CAP) st.overPopup++;
      for (const id of now) if (last.has(id)) st.repeats[id] = (st.repeats[id] ?? 0) + 1;
      last = now;
    }
  }
  out.push({ sc: sc.name, ...st });
}
const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}×${v}`).join("、") || "無";
console.log(`無意義事件（選項影響完全相同或空）：${meaningless.join("、") || "無"}`);
for (const s of out) console.log(`${s.sc}｜${s.games} 局 ${s.turns} 季｜卡住 ${s.stuck}｜每季彈窗 平均 ${(s.popups / s.turns).toFixed(2)} 最多 ${s.maxPopup}（>${POPUP_CAP} 有 ${s.overPopup} 季）｜連續重複 ${top(s.repeats)}｜階段不符 ${s.phaseMis}｜身分不符 ${s.roleMis}｜政黨不符 ${s.partyMis}｜戰時 ${s.warTurns} 季、無戰時決策 ${s.warNoDecision} 季｜兩岸事件 每局 ${(s.cs / s.games).toFixed(1)} 件、出現過 ${s.csIds.size} 種`);
