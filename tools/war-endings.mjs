// 戰爭結局統計：node tools/war-endings.mjs [每黨局數，預設 200] [回合數，預設 56 = 到 2040 年]
// 三黨 × 三種打法，固定種子、各組平行跑；印出開戰率、各結局次數與開戰局的走向。
//   random＝隨機行動與選項（等同 simulate.mjs 的 random）；none＝完全不做行動、選項隨機；
//   prepared＝平時備戰（軍購、後勤、盟友、情報）、戰時固守運補，選項仍隨機（只比較「準備」的差別）。
//   serious＝認真經營：依身分與政黨朝自己的目標做事，事件選項挑看得到的影響最好的（tools 內的簡單規則，不看隱藏數值）。
// 每組另外印出三黨目標的達成率、評價比例、總統勝選率與席次。
//   tw／cn／calm＝有立場的玩家（規則見 docs/SIM_PROFILES.md）。
// 環境變數：CSV=檔名 每局一行；STRATEGY=random,none,prepared,serious（只跑其中幾種）；JSON=檔名 另存原始統計。
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { writeFileSync } from "node:fs";
import { createGame, country, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, setForces, forcePool, SECTORS, STANCES, proposeBill, proposeReferendum, roleOf, chooseDoctrine, goalsView } from "../src/engine/index.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { setCommand } from "../src/engine/warcommand.js";
import { hoiOp, advisorsFor } from "../src/engine/statecraft.js";
import { focusStatus, treesFor } from "../src/engine/focus_tree.js";
import { LAWS } from "../src/data/laws.js";
import { ACTIONS } from "../src/data/actions.js";
import { PARTIES as PARTY } from "../src/data/politics.js";

const PARTIES = process.env.PARTY?.split(",") ?? ["hc", "ca", "xs"], PARTY_NAMES = Object.fromEntries(PARTIES.map((id) => [id, PARTY[id].name]));
/** 對岸用談的、給的、催的方式要求和平統一的事件。 */
const UNI = /^(tk_(table|list|phrase|date|sign)|sv_m1_0[67]|sv_e06|sv_e10|sv_m3_02|sv_m3_l1|opp_cn_invite|opp_m1_forum)$/;
const PREP = ["buy_airdef", "buy_logistics", "buy_asym", "dip_usa", "dip_japan", "readiness"];
const WAR_PREP = ["war_mobilize", "war_convoy", "war_intl_pressure", "buy_logistics", "dip_usa"];

// ───────── 認真經營 ─────────
const FX = { approval: 1, legitimacy: 0.8, stability: 0.9, readiness: 1, gdp: 0.8, trade: 0.4, budget: 0.6, debt: -0.3, tension: -0.7, "relations.usa": 0.8, "relations.japan": 0.4, "relations.china": 0.4, "story.P": -1.5, "story.W": -1, "story.M": -1, "story.C": 1, "story.push": -0.6 };
function choiceScore(S, ch) {
  const opp = roleOf(S) === "caucus", inCo = opp && !!S.politics.coalition?.partners.includes(S.caucus?.party);
  let v = Object.entries(ch.effects ?? {}).reduce((a, [k, d]) => a + d * (opp && k === "approval" ? -0.5 : FX[k] ?? 0), 0);
  for (const a of ch.acts ?? []) {
    if (a.type === "caucus") v += (a.momentum ?? 0) * 4 + (a.influence ?? 0) * 0.3 + (a.unity ?? 0) * 0.2;
    if (a.type === "coalitionBreak" || inCo && a.type === "ncVote" && a.mine === "yes") v -= 8; // 坐在內閣裡投贊成倒閣，就是退出
    if (inCo && a.type === "coalitionPatch") v += (a.stability ?? 0) * 0.15;
    if (inCo && a.type === "ncVote") v += { no: 0.6, skip: -2.4 }[a.mine] ?? 0; // 倒閣案怎麼投，夥伴看得到
    if (a.type === "billStance" && S.politics.coalition && opp) v += { support: 5, amend: 3 }[a.stance] ?? -8;
  }
  return v;
}
// ───────── 有立場的玩家（docs/SIM_PROFILES.md）─────────
const PROFILES = {
  tw: { doctrine: "tw_deterrence", marks: { nail: 4, provoke: 2, homemade: 2, drill: 1.5, exposed: 1, steps: -4, tacit: -4, line_hot: -1.5, line_cold: -1 }, step: -4,
    fx: { readiness: 0.6, "relations.usa": 0.4, "relations.china": -0.4, "story.C": -1, "story.W": 1, tension: 0.5, "story.push": -0.4 },
    acts: ["cs_statement", "cs_conditions", "cs_refuse", "buy_asym", "buy_airdef", "buy_logistics", "ex_annual", "ex_reserve", "dip_usa", "readiness"], caucus: ["cc_agenda", "cc_cs_hawk", "cc_interpellation", "cc_negotiate"], bill: "anti_infiltration", ref: "national_title_amendment" },
  cn: { doctrine: "tw_economy_first", marks: { steps: 4, line_hot: 3, line_cold: 1.5, tacit: 1, nail: -4, provoke: -4, homemade: -1.5, drill: -1 }, step: 4,
    fx: { readiness: -0.8, "relations.usa": -0.3, "relations.china": 0.6, "story.C": 1.5, tension: -0.5, "story.push": 0.8 },
    acts: ["cs_hotline", "cs_official_talks", "cs_trade_talks", "cs_exchange", "cs_track_two", "dip_trade"], caucus: ["cc_ca_channel", "cc_xs_issue", "cc_cs_engage", "cc_agenda", "cc_negotiate"], bill: "supplementary_budget", ref: "cross_strait_arrangement" },
  calm: { doctrine: "tw_pragmatic", marks: { line_hot: 2, line_cold: 1, steps: 2, granary: 2, kept: 1, nail: -2, provoke: -3 }, step: 2,
    fx: { tension: -1, "story.M": -1.5, "story.W": -1.5, "story.C": 1, "stock.food": 0.3, "stock.energy": 0.3, "stock.materials": 0.3, "story.push": -0.5 },
    acts: ["cs_hotline", "cs_track_two", "sup_reserve", "sup_alt_source", "ex_civil", "readiness", "dip_usa"], caucus: ["cc_ca_channel", "cc_xs_issue", "cc_agenda", "cc_cs_engage", "cc_negotiate"], bill: "reserve_mobilization_reform", ref: "status_quo_reaffirm" },
};
function profileScore(S, ch, f) {
  let v = choiceScore(S, ch) * 0.5 + (ch.step ? f.step : 0);
  for (const m of ch.marks ?? []) v += f.marks[m] ?? 0;
  for (const [k, d] of Object.entries(ch.effects ?? {})) v += d * (f.fx[k] ?? 0);
  return v;
}
/** 平時：先照顧民意與財政（和認真一樣的底），再依立場做事；戰時與認真相同。 */
function profile(S, party, f) {
  const c = country(S), p = S.politics, act = (id, opt) => performAction(S, id, opt), role = roleOf(S);
  if (role === "president_elect") return;
  if (role === "president") {
    if (!S.doctrine) chooseDoctrine(S, f.doctrine);
    if (["blockade", "war"].includes(S.phase)) return serious(S, party);
    const fs = treesFor(S).flatMap((x) => x.focuses).filter((x) => focusStatus(S, x.id).ok);
    if (fs.length) hoiOp(S, "focus", fs[0].id);
    if (c.budget < 25) { act("spending_review"); act("asset_activation"); act("bonds"); }
    if (!p.coalition && (p.ly.seats[party] ?? 0) < 57) act("coalition_talks", { partner: party === "xs" ? "ca" : "xs", cabinet: 2, platform: true, budget: true });
    if (c.approval < 50) act("campaign");
    if (c.approval < 45 || c.legitimacy < 45) act("consult");
    if (!p.bill) proposeBill(S, f.bill, 0);
    proposeReferendum(S, f.ref, "legislature");
    const k = S.turn % f.acts.length; // 輪流排頭，不會永遠只做前兩項
    for (const id of [...f.acts.slice(k), ...f.acts.slice(0, k)]) if (c.budget >= 30 || !/^(buy_|ex_|sup_|readiness)/.test(id)) act(id);
    return;
  }
  if (!p.coalition) act("cc_join");
  if (p.coalition?.partners.includes(party) && p.coalition.stability < 55) act("cc_tend");
  if (!p.bill && S.caucus.influence > 60) proposeBill(S, f.bill, 0);
  if ((p.unity ?? 60) < 70) act("party_mediate");
  if (S.electionIn <= 6) act("party_primary");
  for (const id of f.caucus) act(id);
}
function serious(S, party) {
  const c = country(S), p = S.politics, act = (id, opt) => performAction(S, id, opt), low = c.budget < 30;
  for (const id of ["society", "army", "home"]) act((roleOf(S) === "caucus" ? "cc_pw_" : "pw_") + id); // 停火後才有作用
  if (roleOf(S) === "caucus") {
    if (!p.coalition) act("cc_join"); // 只有白色力量黨談得成
    const inCo = !!p.coalition?.partners.includes(party);
    if (inCo && p.coalition.stability < 55) act("cc_tend");
    if (!p.bill && (inCo || S.caucus.influence > 60)) proposeBill(S, inCo && !p.billsDone.some((b) => b.cross && b.id === "defense_special_act") ? "defense_special_act" : "reserve_mobilization_reform", 0);
    else if (p.bill?.by === "caucus" && !inCo) act("cc_court_third");
    if ((p.unity ?? 60) < 70) act("party_mediate");
    if (S.electionIn <= 6) act("party_primary");
    for (const id of inCo || S.tension > 60 ? ["cc_agenda", "cc_cs_engage", "cc_cs_hawk", "cc_negotiate", "cc_agenda"] : ["cc_agenda", "cc_interpellation", "cc_cs_engage", "cc_negotiate", "cc_cs_hawk"]) act(id);
    return;
  }
  if (roleOf(S) === "president_elect") return;
  if (!S.doctrine) chooseDoctrine(S, { hc: "tw_deterrence", ca: "tw_pragmatic", xs: "tw_economy_first" }[party]);
  const fs = treesFor(S).flatMap((x) => x.focuses).filter((f) => focusStatus(S, f.id).ok);
  if (fs.length) hoiOp(S, "focus", fs[0].id);
  if (["blockade", "war"].includes(S.phase)) {
    const n = forcePool(S), air = Math.ceil(n / 3), sea = Math.ceil((n - air) / 2);
    setForces(S, { air, sea, reserve: n - air - sea, cyber: 0, deter: 0 }, { air: "hold", sea: "supply", reserve: "supply" });
    for (const id of WAR_PREP) act(id);
    return;
  }
  if (c.budget < 25) { act("spending_review"); act("asset_activation"); act("bonds"); }
  if (!p.coalition && (p.ly.seats[party] ?? 0) < 57) act("coalition_talks", { partner: party === "xs" ? "ca" : "xs", cabinet: 2, platform: true, budget: true });
  if (party === "xs" && p.coalition && !p.bill) proposeBill(S, "defense_special_act", 0);
  if (party === "ca" && !S.goals.done.deal && c.polls.shown.chinaEngage?.value > 45) proposeReferendum(S, "cross_strait_arrangement", "legislature");
  const usa = party === "hc" ? 75 : 60, need = [
    [S.tension > 45, "dip_china"], [c.relations.usa < usa, "dip_usa"], [c.readiness < 68 && !low, "readiness"], [S.tension > 40, "cs_hotline"], [c.approval < 50, "campaign"], [c.approval < 55 || c.legitimacy < 55, "consult"],
    [(S.goals.dep ?? 0) > 50, "sup_alt_source"], [(S.goals.dep ?? 0) > 50 && !low, "invest_promo"], [c.stability < 50 && !low, "ex_civil"], [c.gdp < 50 && !low, "dip_trade"], [c.readiness < 75 && !low, "ex_reserve"], [true, "cs_track_two"], [c.relations.usa < 80, "dip_usa"]];
  for (const [want, id] of need) if (want) act(id);
}

function play({ seed, party, strategy, turns, page }) {
  let r = (seed * 2654435761 + 12345) >>> 0;
  const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32), any = (a) => a[Math.floor(rnd() * a.length)];
  const S = createGame({ seed, player: "taiwan", party });
  const keys = Object.keys(SECTORS), seats = [], ly = [], loc = [];
  const sum = { uni: 0, q: 0, budget: 0, approval: 0, to: [] };
  let busy = 0, lyNo = S.politics.ly.termNo, term = S.politics.president.termStart, terms = 0, wins = 0;
  for (let t = 0; t < turns; t++) {
    if (S.gameOver?.continuable) continueAfterTerm(S);
    if (S.gameOver) break;
    const fighting = ["blockade", "war"].includes(S.phase);
    if (strategy === "random") {
      const fs = treesFor(S).flatMap((x) => x.focuses).filter((f) => focusStatus(S, f.id).ok);
      if (fs.length) hoiOp(S, "focus", any(fs).id);
      if (rnd() < 0.35) { if (rnd() < 0.5) { const k = any(Object.keys(LAWS)); hoiOp(S, "law", k, country(S).laws[k] + (rnd() < 0.5 ? -1 : 1)); } else { const a = advisorsFor(S); if (a.length) hoiOp(S, "appoint", any(a).id); } }
      if (fighting || rnd() < 0.3) {
        const alloc = Object.fromEntries(keys.map((k) => [k, 0]));
        for (let i = forcePool(S); i > 0; i--) alloc[any(keys)]++;
        setForces(S, alloc, Object.fromEntries(keys.map((k) => [k, any(Object.keys(STANCES))])));
      }
      for (let i = Math.floor(rnd() * 4); i > 0; i--) { const a = any(ACTIONS); if (!a.extreme) performAction(S, a.id); }
    } else if (strategy === "serious") serious(S, party);
    else if (PROFILES[strategy]) profile(S, party, PROFILES[strategy]);
    else if (strategy === "prepared") {
      if (fighting) {
        const p = forcePool(S), air = Math.ceil(p / 3), sea = Math.ceil((p - air) / 2);
        setForces(S, { air, sea, reserve: p - air - sea, cyber: 0, deter: 0 }, { air: "hold", sea: "supply", reserve: "supply" });
        setCommand(S, { ready: 3, defense: "energy", retal: 1, supplyPri: "balanced" });
      }
      // 財政低於 30 時停手，免得備戰拖垮國力
      for (const id of fighting ? WAR_PREP : PREP) if (fighting || country(S).budget >= 30) performAction(S, id);
    }
    if (cabinetMissing(S).length) autofillCabinet(S); // 內閣有空缺就先補滿
    if (!endTurn(S).ok) continue;
    page?.quarter(S);
    if (S.yearlyPage) (sum.mood ??= []).push({ ...S.mood.years.at(-1), war: ["blockade", "war", "ceasefire"].includes(S.phase) });
    for (const x of S.results ?? []) if (x.turnout) sum.to.push([x.turnout.kind, x.turnout.pct]);
    S.results = [];
    sum.q++; sum.budget += country(S).budget; sum.approval += country(S).approval;
    if (S.pendingEvent) busy++;
    for (let g = 0; S.pendingEvent && g < 8; g++) {
      const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available);
      if (UNI.test(ev.id)) sum.uni++;
      const score = strategy === "serious" ? choiceScore : PROFILES[strategy] ? (G, ch) => profileScore(G, ch, PROFILES[strategy]) : null;
      page?.event(S, ev);
      resolveEvent(S, score ? vs.sort((a, b) => score(S, ev.choices[b.index]) - score(S, ev.choices[a.index]))[0].index : any(vs).index);
      page?.picked(S);
    }
    if (S.politics.ly.termNo !== lyNo) { lyNo = S.politics.ly.termNo; seats.push(S.politics.ly.seats[party]); { const { ruling: pp, cross, home } = S.politics.lastElection ?? {}; ly.push({ ...S.politics.ly.seats, pp, cross, home }); } }
    if (S.politics.local?.last && loc.at(-1)?.year !== S.politics.local.last.year) loc.push({ year: S.politics.local.last.year, pp: S.politics.local.last.ruling, cross: S.politics.local.last.cross, home: S.politics.local.last.home, ...S.politics.local.last.wins });
    if (S.politics.president.termStart !== term) { term = S.politics.president.termStart; terms++; if (S.politics.presidentParty === party) wins++; }
  }
  if (S.gameOver?.continuable) continueAfterTerm(S);
  page?.end(S);
  const w = S.wartime, war = !!w?.warStart;
  return { st: S.story.st, prov: !!w?.provoked, dep: S.goals?.dep, uni: sum.uni, sum, seat: S.story.seat, km: { ...S.story.km, by: S.story.warBy }, verdict: S.story.trial?.result, warYear: war ? 2027 + Math.floor((w.warStart - 1) / 4) : null, party, seats, ly, loc, terms, wins, busy, endTurn: S.turn, grade: S.gameOver?.grade ?? "—", rows: goalsView(S, true).rows.map((r) => r.done), ach: S.goals.ach, dep: Math.round(S.goals.dep), breakups: S.goals.breakups, warn: !!goalsView(S, true).warn, done: S.goals.done, story: S.story.windows && Object.values(S.story.windows).filter((w) => w.state === "closed" || w.how === "step").length, ready: country(S).readiness, usa: country(S).relations.usa,
    war, phase: S.phase, id: S.gameOver?.id ?? "(未結束)", ceasefires: (S.phaseLog ?? []).filter((x) => x.to === "ceasefire").length,
    warTurns: w?.warTurns ?? 0, will: w?.will, enemy: w?.enemy, supply: w?.supply, intl: w?.intl, cn: S.countries.china, minSupply: war ? Math.min(...(w.hist ?? []).map((h) => h.supply), 99) : null, cap: country(S).cap };
}

if (!isMainThread) {
  parentPort.on("message", (jobs) => { try { parentPort.postMessage(jobs.map((j) => ({ ...j, ...play(j) }))); } catch (e) { parentPort.postMessage({ error: e.stack }); } });
} else if (process.env.TEXT) { // 匯出玩家看到的文字：TEXT="黨,玩法,種子;…" OUT=資料夾
  const { transcript } = await import("./transcript.mjs");
  for (const [i, x] of process.env.TEXT.split(";").entries()) { const [party, strategy, seed] = x.split(","); transcript(play, { party, strategy, seed: +seed, turns: 56 }, process.env.OUT ?? "docs/playthrough", i + 1); }
} else {
  const games = +(process.argv[2] ?? 200), turns = +(process.argv[3] ?? 56);
  const strategies = (process.env.STRATEGY ?? "random,none,prepared").split(",");
  const batches = [];
  for (const strategy of strategies) for (const party of PARTIES) for (let g = 0; g < games; g += 10)
    batches.push(Array.from({ length: Math.min(10, games - g) }, (_, i) => ({ seed: (g + i) * 7919 + 1, party, strategy, turns })));
  const total = batches.length, all = [];
  await Promise.all(Array.from({ length: Math.min(total, Math.max(1, availableParallelism() - 2)) }, () => new Promise((done, bad) => {
    const wk = new Worker(new URL(import.meta.url));
    const next = () => { const b = batches.shift(); if (b) wk.postMessage(b); else wk.terminate().then(done); };
    wk.on("error", bad); wk.on("message", (m) => { if (m.error) return bad(new Error(m.error)); all.push(...m); next(); }); next();
  })));
  const med = (a) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : "—");
  for (const strategy of strategies) for (const party of PARTIES) {
    const xs = all.filter((x) => x.strategy === strategy && x.party === party), ws = xs.filter((x) => x.war), cnt = {};
    for (const x of ws) cnt[x.id] = (cnt[x.id] ?? 0) + 1;
    console.log(`${strategy.padEnd(8)} ${PARTY_NAMES[party]}：${xs.length} 局，開戰 ${ws.length}（${Math.round(100 * ws.length / xs.length)}%），曾停火 ${ws.filter((x) => x.ceasefires).length}，交戰季數中位 ${med(ws.map((x) => x.warTurns))}`);
    console.log("   開戰局的結局：", Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join("、"));
  }
  console.log("\n三黨目標（依各黨畫面上的順序 1／2／3）");
  for (const strategy of strategies) for (const party of PARTIES) {
    const xs = all.filter((x) => x.strategy === strategy && x.party === party), n = xs.length, pc = (k) => `${Math.round((100 * k) / n)}%`, g = {}, ss = xs.flatMap((x) => x.seats).sort((a, b) => a - b);
    for (const x of xs) g[x.grade] = (g[x.grade] ?? 0) + 1;
    console.log(`${strategy.padEnd(8)} ${PARTY_NAMES[party]}：${[0, 1, 2].map((i) => pc(xs.filter((x) => x.rows[i]).length)).join("／")}｜評價 ${["勝", "慘勝", "平", "敗", "慘敗", "—"].filter((k) => g[k]).map((k) => `${k} ${pc(g[k])}`).join("、")}｜大選勝率 ${Math.round((100 * xs.reduce((a, x) => a + x.wins, 0)) / Math.max(1, xs.reduce((a, x) => a + x.terms, 0)))}%（至少贏一次 ${pc(xs.filter((x) => x.wins).length)}）｜席次 10/50/90 百分位 ${[0.1, 0.5, 0.9].map((q) => ss[Math.floor(q * (ss.length - 1))] ?? "—").join("／")}｜成就 ${pc(xs.filter((x) => x.ach.length).length)}｜專屬失敗 ${pc(xs.filter((x) => x.warn).length)}｜有事件的季 ${Math.round((100 * xs.reduce((a, x) => a + x.busy, 0)) / Math.max(1, xs.reduce((a, x) => a + x.endTurn - 1, 0)))}%`);
  }
  if (process.env.CSV) {
    const av = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : ""), LOW = { pres: 66, local: 55, snap: 57 }, HIGH = { pres: 78, local: 68, snap: 70 };
    const head = "strategy,party,seed,terms,wins,war,warYear,ending,truce,phase,seat,who,changedInWar,turnoutPres,turnoutLocal,low,high,elections,budget,approval,quarters,uni,dep,kmLine,kmStep,kmState,kmEnd";
    const line = (x) => [x.strategy, x.party, x.seed, x.terms, x.wins, +x.war, x.warYear ?? "", x.id, +!!x.ceasefires, x.phase, x.seat.path, x.seat.who ?? "", +!!x.seat.warNew, av(x.sum.to.filter((t) => t[0] === "pres").map((t) => t[1])), av(x.sum.to.filter((t) => t[0] === "local").map((t) => t[1])),
      x.sum.to.filter((t) => t[1] < LOW[t[0]]).length, x.sum.to.filter((t) => t[1] > HIGH[t[0]]).length, x.sum.to.length, (x.sum.budget / x.sum.q).toFixed(1), (x.sum.approval / x.sum.q).toFixed(1), x.sum.q, x.uni, Math.round(x.dep ?? 0), x.km.line ?? "", x.km.step, x.km.state, x.km.end ?? ""].join(",");
    writeFileSync(process.env.CSV, [head, ...all.sort((a, b) => a.strategy.localeCompare(b.strategy) || a.party.localeCompare(b.party) || a.seed - b.seed).map(line)].join("\n") + "\n");
  }
  if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(all));
}
