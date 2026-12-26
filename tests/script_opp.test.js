// 劇本第 1 批：藍、白的在野全本、部長的椅子、兩黨支線（docs/SCRIPT.md）。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, serialize, deserialize, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { OPP_SCRIPT as OPP_BASE, OPP_REWRITE, RECALLS } from "../src/data/events/script_opp.js";
import { OPP_MORE } from "../src/data/events/script_opp_more.js";
import { OPP_WAR } from "../src/data/events/script_opp_war.js";
import { OPP_HOME } from "../src/data/events/script_opp_home.js";
import { OPP_CO } from "../src/data/events/script_opp_co.js";
import { SCRIPT_BJ_EVENTS } from "../src/data/events/script_bj.js";
import { MARKS } from "../src/data/marks.js";
import { REPLACES } from "../src/engine/oppstory.js";
import { ledgerOf } from "../src/engine/ledger.js";
import { ownGov } from "../src/engine/roles.js";

const FILL = [...OPP_MORE, ...OPP_WAR, ...OPP_HOME, ...OPP_CO, ...SCRIPT_BJ_EVENTS], OPP_SCRIPT = [...OPP_BASE, ...FILL];
const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
const logs = (S) => S.log.map((l) => (typeof l === "string" ? l : l.text ?? JSON.stringify(l)));
const SCRIPT = JSON.stringify([OPP_SCRIPT, OPP_REWRITE, RECALLS]);
const RUNS = ["hc", "ca", "xs"].flatMap((party) => Array.from({ length: 16 }, (_, k) => {
  const S = createGame({ seed: k * 7919 + 1, player: "taiwan", party }), rnd = lcg(k * 77 + 5), g = { party, S, ev: [], log: new Set() };
  for (let t = 0; t < 60; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    endTurn(S);
    for (let i = 0; S.pendingEvent && i < 9; i++) {
      const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available), c = vs[Math.floor(rnd() * vs.length)].index;
      g.ev.push({ t: S.turn, y: S.year, id: ev.id, role: roleOf(S), own: ownGov(S), phase: S.phase, truce: S.turn - (S.wartime?.truceAt ?? 999), text: eventText(S, ev) });
      assert.ok(resolveEvent(S, c).ok, ev.id);
    }
    logs(S).forEach((l) => g.log.add(l)); // 日誌只留最近 40 則
  }
  return g;
}));

test("每個新選項都有當下的文字，也都會被日後讀到", () => {
  for (const e of OPP_SCRIPT) for (const [i, c] of e.choices.entries()) {
    assert.ok(c.out, `${e.id} 選項 ${i} 沒有當下`);
    const read = new RegExp(`"chose":"${e.id}","choice":${i}\\b`);
    const flagRead = (c.setFlags ?? []).length > 0;
    assert.ok(c.later?.length || flagRead || read.test(SCRIPT), `${e.id} 選項 ${i}（${c.label}）沒有日後`);
    for (const m of c.marks ?? []) assert.ok(MARKS[m.replace(/^-/, "")], m);
  }
});

test("新場次文字：沒有破折號、佔位字全部換掉、總統不會看到在野場次", () => {
  assert.ok(!/——|—/.test(SCRIPT));
  for (const g of RUNS) for (const e of g.ev) {
    assert.ok(!/[{}]|undefined|NaN/.test(e.text), `${e.id}：${e.text.slice(0, 80)}`);
    if (EVENT_MAP[e.id].audience === "opposition" && !EVENT_MAP[e.id].roles?.includes("president")) assert.notEqual(e.role, "president", e.id);
  }
});

const AGAIN = new Set(["opp_coalition_offer", "opp_nc_vote", "opp_nc_hold"]); // 由引擎排入，換一位院長就可能再來一次
test("劇本場次一局只演一次，支線照順序、只給自己的黨", () => {
  for (const g of RUNS) {
    const at = {};
    for (const e of g.ev) if (EVENT_MAP[e.id].scene && !AGAIN.has(e.id)) { assert.ok(!(e.id in at), `${e.id} 重複`); at[e.id] = e.t; }
    const votes = g.ev.filter((e) => e.id === "opp_nc_vote").map((e) => e.text);
    assert.equal(new Set(votes).size, votes.length, "不信任案每次的內文要不一樣");
    for (const id of Object.keys(at)) if (/^(ca|xs|hc)_(arc|w)_/.test(id)) assert.equal(id.slice(0, 2), g.party);
    for (const e of OPP_SCRIPT) if (e.scene.after && e.id in at) assert.ok(at[e.scene.after] < at[e.id], `${e.id} 早於 ${e.scene.after}`);
  }
});

test("補充場次：在野的只在真正在野時演、自己人當總統的只在那時演；戰時與停火的不會演錯時候", () => {
  const byId = Object.fromEntries(FILL.map((e) => [e.id, e])), n = { opp: 0, own: 0, war: 0 };
  for (const g of RUNS) for (const e of g.ev) {
    const c = byId[e.id]?.scene; if (!c) continue;
    const side = c.side ?? "opp";
    if (side !== "both") { assert.equal(side === "own", e.own, e.id); n[side]++; }
    if (c.war) { assert.equal(e.phase, "war", e.id); n.war++; } else assert.notEqual(e.phase, "war", e.id);
    if (c.postwar) assert.ok(e.truce >= c.postwar, `${e.id} 停火後 ${e.truce} 季`);
  }
  assert.ok(n.opp > 100 && n.own > 5 && n.war > 10, JSON.stringify(n));
});

test("補充場次每一局的先後不同，同一個種子不變", () => {
  const first = (seed) => { const S = createGame({ seed, player: "taiwan", party: "ca" }), out = []; for (let t = 0; t < 16; t++) { endTurn(S); for (let i = 0; S.pendingEvent && i < 9; i++) { const ev = getPendingEvent(S); if (FILL.some((x) => x.id === ev.id)) out.push(ev.id); resolveEvent(S, choiceViews(S, ev).find((v) => v.available).index); } } return out.join(); };
  assert.equal(first(3), first(3));
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map(first)).size >= 5);
});

test("登記簿：每個決定一行；日後到期時翻回當年那一頁", () => {
  const g = RUNS.find((x) => x.party === "ca" && x.S.story.recalled?.length > 10);
  assert.ok(g);
  const rows = ledgerOf(g.S);
  for (const r of g.S.story.recalled) assert.ok(rows.some((x) => x.ev === r.ev && x.turn === r.at), r.ev);
  assert.ok([...g.log].some((l) => /登記簿翻回 20\d\d 年第 \d 季〈/.test(l)));
});

test("舊版在野事件讓位給劇本版，兩版不連演", () => {
  for (const [old, by] of Object.entries(REPLACES)) assert.ok(EVENT_MAP[old] && by.every((id) => EVENT_MAP[id]), old);
  for (const g of RUNS) for (const e of g.ev) for (const k of REPLACES[e.id] ?? []) {
    const n = g.ev.find((x) => x.id === k && x.t <= e.t && x.t > e.t - 8);
    assert.ok(!n, `${e.id}（${e.t}）緊接在 ${k}（${n?.t}）之後`);
  }
});

test("政府接受台階時，在野黨說「不會罵」才走得到談判桌", () => {
  const f = EVENT_MAP.opp_m3_07.choices.map((c) => (c.setFlags ?? []).includes("sv_offramp"));
  assert.deepEqual(f, [true, true, false]);
});

test("這一版之前存的 0.12 舊局讀進來可以繼續玩", () => {
  for (const party of ["hc", "ca", "xs"]) {
    const S = createGame({ seed: 11, player: "taiwan", party }), rnd = lcg(9);
    const play = (X, n) => { for (let t = 0; t < n && !(X.gameOver && !X.gameOver.continuable); t++) { if (X.gameOver) continueAfterTerm(X); endTurn(X); for (let i = 0; X.pendingEvent && i < 9; i++) { const vs = choiceViews(X, getPendingEvent(X)).filter((v) => v.available); resolveEvent(X, vs[Math.floor(rnd() * vs.length)].index); } } };
    play(S, 10);
    const o = JSON.parse(serialize(S));
    for (const k of ["later", "recalled", "gov", "seatNews", "coMax", "coEnd", "coalitionOn", "unanswered", "actSince"]) delete o.state.story[k];
    delete o.state.ledger;
    const L = deserialize(JSON.stringify(o));
    play(L, 30);
    assert.ok(L.turn > S.turn && country(L).mem);
  }
});
