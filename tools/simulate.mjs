// 試玩模擬：node tools/simulate.mjs [局數] [回合數（季，預設 40 = 2027Q1–2036Q4）]
// STRATEGY=idle|random|greedy（預設 random）：什麼都不做／隨機／貪婪（挑帳面效果最好的行動與選項）；PLAYER=taiwan 只跑一國。
// 每回合隨機做 0–3 個行動（含指派部隊任務）、事件隨機選可選的選項，統計數值分布、事件觸發次數與結局。
// 環境變數：IDLE=1 什麼都不做；STOP=1 任期結束時收手（預設以新任總統繼續）；
//           WATCH=事件id,… 統計指定事件出現的局數。CAUCUS=1 敗選時轉任國會黨團領袖；DOCTRINE=路線id 開局路線；EXTREME=1 隨機策略也會按極端選項。
import { createGame, country, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, EVENT_MAP, continueAsNewPresident, continueAsCaucusLeader } from "../src/engine/index.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { ACTIONS } from "../src/data/actions.js";
import { setForces, forcePool, STANCES, SECTORS } from "../src/engine/theater.js";
import { eventAllowed } from "../src/engine/roles.js";
import { PLAYABLE_IDS } from "../src/data/playable.js";
import { hoiOp, advisorsFor } from "../src/engine/statecraft.js";
import { LAWS } from "../src/data/laws.js";
import { focusStatus, treesFor } from "../src/engine/focus_tree.js";

const GAMES = +(process.argv[2] ?? 1200), TURNS = +(process.argv[3] ?? 40);
const STRATEGY = process.env.IDLE ? "idle" : (process.env.STRATEGY ?? "random");
const PLAYERS = process.env.PLAYER ? [process.env.PLAYER] : PLAYABLE_IDS;
let exceptions = 0, stuck = 0;
const hoiStats = { law: 0, appoint: 0, focus: 0, done: [], pc: [], spirits: [], laws: {} };
/** v0.9：隨機改法律或任命閣員（random 策略每季 35%；greedy 每季挑能力最高、付得起的人選）。 */
function hoiStep(S, rnd) {
  const c = country(S); if (!c.laws || process.env.NOHOI) return; // NOHOI=1：不碰法律與閣員（對照組）
  // 國策：有空槽就挑一項可推動的（random 隨機挑、greedy 依目前路線的順序）
  const fs = treesFor(S).sort((a, b) => (b.id === S.doctrine?.id) - (a.id === S.doctrine?.id)).flatMap((t) => t.focuses).filter((f) => focusStatus(S, f.id).ok);
  if (fs.length && !process.env.NOFOCUS) { const f = STRATEGY === "greedy" ? fs[0] : fs[Math.floor(rnd() * fs.length)]; if (hoiOp(S, "focus", f.id).ok) hoiStats.focus++; }
  if (STRATEGY === "greedy") { for (const a of advisorsFor(S).sort((x, y) => y.ability - x.ability)) if (!Object.values(c.cabinet).includes(a.id) && !c.cabinet[a.slot] && hoiOp(S, "appoint", a.id).ok) hoiStats.appoint++; return; }
  if (rnd() >= 0.35) return;
  if (rnd() < 0.5) { if (process.env.NOLAW) return; const k = Object.keys(LAWS)[Math.floor(rnd() * 3)]; if (hoiOp(S, "law", k, c.laws[k] + (rnd() < 0.5 ? -1 : 1)).ok) hoiStats.law++; }
  else { const a = advisorsFor(S); if (hoiOp(S, "appoint", a[Math.floor(rnd() * a.length)].id).ok) hoiStats.appoint++; }
}
const firstErr = [];
/** 貪婪評分：數值增加為正，緊張度增加為負。 */
const score = (fx = {}) => Object.entries(fx).reduce((a, [k, d]) => a + (k === "tension" || k === "debt" || k === "fisc.localDebt" ? -d : k.startsWith("opinion.") || k.startsWith("fisc.") ? 0 : d), 0); // 債務與地方債算負面；其他財政調整量不直接計分
const seenCount = {}, endings = {}, finals = [];
let noCrisis = 0, maxTension = [];
const milPerGame = [], phaseQ = {}, viol = { role: 0, party: 0 };
const isMil = (id) => EVENT_MAP[id]?.category === "military" || /^(gray_zone|ladder_|war_|blockade|mil_|cn_mil_|hc_arms)/.test(id);
const war = { games: 0, byPlayer: 0, byEsc: 0, entryTurns: [], durations: [], blockade: 0, elections: {} };
let twGames = 0, twTermEndGames = 0, twTermEnds = 0, twContinuedTo120 = 0, restTry = 0, restOk = 0;

let r = 12345;
const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32);

for (let g = 0; g < GAMES; g++) {
  const player = PLAYERS[g % PLAYERS.length];
  const S = createGame({ seed: g * 7919 + 1, player, doctrine: process.env.DOCTRINE || null, party: player === "taiwan" ? process.env.PARTY || null : null });
  let mil = 0;
  const seen = new Set();
  let peak = 0, termEnds = 0;
  const units = country(S).units;
  const deploy = () => { // 隨機兵力調度
    const pool = forcePool(S), keys = Object.keys(SECTORS), alloc = Object.fromEntries(keys.map((k) => [k, 0]));
    for (let i = 0; i < pool; i++) alloc[keys[Math.floor(rnd() * keys.length)]]++;
    const st = Object.fromEntries(keys.map((k) => [k, Object.keys(STANCES)[Math.floor(rnd() * 5)]]));
    restTry++; if (setForces(S, alloc, st).ok) restOk++;
  };
  try { for (let t = 0; t < TURNS; t++) {
    if (S.gameOver?.continuable) { termEnds++; if (process.env.STOP) break; if (S.gameOver.caucusOption) continueAsCaucusLeader(S); else continueAsNewPresident(S); } // 敗選只能轉任黨團領袖
    if (S.gameOver) break;
    if (STRATEGY === "greedy") {
      const ranked = ACTIONS.filter((a) => !a.countries || a.countries.includes(player)).sort((a, b) => score(b.effects) - score(a.effects));
      for (const a of ranked) performAction(S, a.id);
    }
    if (STRATEGY !== "idle") hoiStep(S, rnd);
    if (STRATEGY !== "idle" && (["blockade", "war"].includes(S.phase) || rnd() < 0.3)) deploy(); // 戰時每季調度兵力，平時偶爾調整
    const n = STRATEGY === "random" ? Math.floor(rnd() * 4) : 0;
    for (let i = 0; i < n; i++) {
      // 行動 16 種 + 指派任務：約 1/5 的機會是指派隨機單位的隨機任務
      { const a = ACTIONS[Math.floor(rnd() * ACTIONS.length)]; if (!a.extreme || process.env.EXTREME) performAction(S, a.id); } // 極端選項預設不隨機按（EXTREME=1 才納入）
    }
    if (cabinetMissing(S).length) autofillCabinet(S); // 內閣有空缺就先補滿
    if (!endTurn(S).ok) continue; // 本回合結算觸發結局：回到迴圈開頭處理
    peak = Math.max(peak, S.tension);
    let guard = 0;
    for (; S.pendingEvent && guard < 8; guard++) {
      seen.add(S.pendingEvent);
      const ev = getPendingEvent(S);
      if (isMil(ev.id)) mil++;
      if (!eventAllowed(S, ev)) viol.role++;
      if (ev.party && ev.party !== S.politics.presidentParty) viol.party++;
      const av = choiceViews(S, ev).filter((v) => v.available);
      const pick = STRATEGY === "greedy" ? av.reduce((b, v) => (score(ev.choices[v.index].effects) > score(ev.choices[b.index].effects) ? v : b))
        : STRATEGY === "idle" ? av[0] : av[Math.floor(rnd() * av.length)];
      resolveEvent(S, pick.index);
    }
    if (S.pendingEvent && !S.gameOver) stuck++;
    phaseQ[S.phase ?? "peace"] = (phaseQ[S.phase ?? "peace"] ?? 0) + 1;
  } } catch (e) { exceptions++; if (firstErr.length < 3) firstErr.push(`${player} seed ${g * 7919 + 1}: ${e.stack?.split("\n").slice(0, 3).join(" | ")}`); }
  if (S.gameOver?.continuable) termEnds++;
  if (player === "taiwan") {
    twGames++; twTermEnds += termEnds;
    if (termEnds) { twTermEndGames++; if (S.gameOver?.id === "frozen_stalemate") twContinuedTo120++; }
  }
  for (const id of seen) seenCount[id] = (seenCount[id] ?? 0) + 1;
  if (![...seen].some((id) => EVENT_MAP[id]?.category === "crisis")) noCrisis++;
  maxTension.push(peak);
  milPerGame.push(mil);
  const k = S.gameOver?.id ?? "(無)";
  endings[k] = (endings[k] ?? 0) + 1;
  finals.push(country(S));
  { const c = country(S); if (c.laws) { hoiStats.pc.push(c.pc); hoiStats.done.push(S.focus.done.length); hoiStats.spirits.push(c.spirits.length); for (const [k, v] of Object.entries(c.laws)) hoiStats.laws[`${k}${v}`] = (hoiStats.laws[`${k}${v}`] ?? 0) + 1; } }
  const pl = S.phaseLog ?? [];
  if (pl.some((x) => x.to === "blockade")) war.blockade++;
  const w0 = pl.find((x) => x.to === "war");
  if (w0) { war.games++; S.wartime.by === "player" ? war.byPlayer++ : war.byEsc++; war.entryTurns.push(w0.turn); war.durations.push(S.wartime.warTurns); }
  for (const o of S.wartime?.electionChoices ?? []) war.elections[o] = (war.elections[o] ?? 0) + 1;
}

const avg = (k) => Math.round(finals.reduce((a, c) => a + c[k], 0) / finals.length);
const hi = (k) => Math.round(100 * finals.filter((c) => c[k] >= 95).length / finals.length);
console.log(`局數 ${GAMES}（${PLAYERS.join("/")}，策略 ${STRATEGY}），每局最多 ${TURNS} 季`);
console.log(`  例外 ${exceptions} 次；事件處理卡住 ${stuck} 次`); for (const e of firstErr) console.log("   ", e);
const lo = (k) => Math.round(100 * finals.filter((c) => c[k] <= 5).length / finals.length);
for (const k of ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"]) console.log(`  ${k.padEnd(10)} 平均 ${avg(k)}，≥95 的局 ${hi(k)}%，≤5 的局 ${lo(k)}%`);
console.log(`  沒有任何危機事件的局：${Math.round(100 * noCrisis / GAMES)}%`);
console.log(`  緊張度峰值中位數：${maxTension.sort((a, b) => a - b)[GAMES >> 1]}`);
console.log("  結局：", endings);
console.log(`  軍事類事件：每局平均 ${(milPerGame.reduce((a, b) => a + b, 0) / GAMES).toFixed(1)} 件，0 件的局 ${Math.round(100 * milPerGame.filter((x) => !x).length / GAMES)}%；各階段停留季數（平均每局）`, Object.fromEntries(Object.entries(phaseQ).map(([k, v]) => [k, +(v / GAMES).toFixed(1)])));
console.log(`  身分權限違規 ${viol.role} 次；非本黨專屬事件出現 ${viol.party} 次`);
const med = (a) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : "—");
console.log(`  戰時：進入封鎖 ${war.blockade} 局；進入武裝衝突 ${war.games} 局（${Math.round(100 * war.games / GAMES)}%，玩家發起 ${war.byPlayer}、升級失控 ${war.byEsc}），開戰回合中位數 ${med(war.entryTurns)}，戰爭持續季數中位數 ${med(war.durations)}；戰時選舉選擇`, war.elections);
console.log(`  台灣 ${twGames} 局：觸發任期結束 ${twTermEndGames} 局（共 ${twTermEnds} 次）；其中繼續玩並走到最後一季 ${twContinuedTo120} 局`);
console.log(`  兵力調度：嘗試 ${restTry} 次，成功 ${restOk} 次`);
{ const m = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "—"); console.log(`  大戰略：改法律 ${hoiStats.law} 次、任命 ${hoiStats.appoint} 次、啟動國策 ${hoiStats.focus} 項（終局完成平均 ${m(hoiStats.done)} 項）；終局政治資本平均 ${m(hoiStats.pc)}、精神平均 ${m(hoiStats.spirits)} 個；終局法律分布`, hoiStats.laws); }
const never = Object.keys(EVENT_MAP).filter((id) => !seenCount[id]);
console.log(`  從未觸發的事件（${never.length}）：${never.join(", ")}`);
const watch = process.env.WATCH?.split(",") ?? [];
for (const id of watch) console.log(`  ${id}: ${seenCount[id] ?? 0} 局`);
