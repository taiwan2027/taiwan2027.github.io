// 台灣開局一整局走下來：每件事在對的時候、對的人在場、照對的順序發生。
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, getPendingEvent, choiceViews, resolveEvent, continueAfterTerm, roleOf } from "../src/engine/index.js";
import { EVENT_MAP, eventText, eventFor, fitsWar } from "../src/engine/events.js";
import { mem } from "../src/engine/state.js";
import { presName } from "../src/engine/oppstory.js";
import { eventPerson, guestOf } from "../src/ui/portrait.js";
import { autofillCabinet, cabinetMissing } from "../src/engine/statecraft.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
/** 隨機玩一局：每一件事記下時間、局勢、身分、內文與選擇；每一季記下政治狀態。 */
function run(party, seed) {
  const S = createGame({ seed, player: "taiwan", party }), rnd = lcg(seed * 31 + 7), ev = [], q = [];
  for (let t = 0; t < 56; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    if (cabinetMissing(S)?.length) autofillCabinet(S);
    if (!endTurn(S).ok) break;
    q.push({ turn: S.turn, year: S.year, month: S.month, phase: S.phase, nc: S.politics.nc ? { ...S.politics.nc } : null, vote: S.politics.lastVote ? { ...S.politics.lastVote } : null, term: S.politics.president.termStart, role: roleOf(S) });
    for (let i = 0; S.pendingEvent && i < 14; i++) {
      const e = getPendingEvent(S), vs = choiceViews(S, e).filter((v) => v.available), c = vs[Math.floor(rnd() * vs.length)];
      ev.push({ id: e.id, turn: S.turn, year: S.year, month: S.month, phase: S.phase, role: roleOf(S), pp: S.politics.presidentParty, text: eventText(S, e), c: c.index, face: eventPerson(e, S)?.name, title: eventPerson(e, S)?.role, truce: S.wartime?.truceAt ?? null, pres: presName(S) });
      const r = resolveEvent(S, c.index); assert.ok(r.ok, `${e.id} ${r.reason}`); ev.at(-1).out = r.outcomeText;
    }
  }
  return { S, party, seed, ev, q };
}
const RUNS = ["hc", "ca", "xs"].flatMap((p) => Array.from({ length: 8 }, (_, i) => run(p, 700 + i * 13)));
const each = (f) => { for (const g of RUNS) for (const [i, e] of g.ev.entries()) f(e, g, i); };
const sceneOf = (id) => EVENT_MAP[id]?.scene;

test("同一局裡幾乎看不到一模一樣的一段字", () => {
  let n = 0, same = 0;
  for (const g of RUNS) { const seen = new Set(); for (const e of g.ev) { n++; const k = e.id + e.text; if (seen.has(k)) same++; seen.add(k); } }
  assert.ok(n > 3000, `${n}`); assert.ok(same / n < 0.01, `${same}／${n}`);
});

test("打起來以後，只演說得通的事；圍海的場次只在圍海時演，平日的補充場次這時候先收起來", () => {
  each((e) => {
    if (e.phase === "war") assert.ok(fitsWar(e.id), `${e.id} 不該在打仗時演`);
    if (sceneOf(e.id)?.block) assert.equal(e.phase, "blockade", e.id);
    else if (sceneOf(e.id)?.fill && !sceneOf(e.id).any && !sceneOf(e.id).war) assert.ok(!["blockade", "war"].includes(e.phase), `${e.id} 在${e.phase}演了`);
  });
});

test("就職那一季先組閣、再談蜜月期要做哪一件事；選前的事不會在開票那一季演", () => {
  let honey = 0;
  each((e) => {
    if (e.id === "side_elec_honeymoon") { honey++; assert.ok(e.month === 4, `${e.year} 年 ${e.month} 月`); }
    if (/^(side_elec_climax|sv_t_pre20(28|32|36)|tw_local_campaign|opp_local_campaign|opp_e_unity|opp_e_audio)$/.test(e.id)) assert.ok(!(e.month === 1 && e.year % 4 === 0), `${e.id} 在開票那一季演`);
  });
  assert.ok(honey >= 4, `${honey}`);
});

test("固定季節的事照季節來：黨代會在秋天，人口與成長率在年初公布", () => {
  let n = 0;
  each((e) => {
    if (e.id === "sv_c03") { n++; assert.equal(e.month, 10); }
    if (e.id === "sv_c01") { n++; assert.equal(e.month, 7); }
    if (e.id === "bj_births" || e.id === "bj_gdp") { n++; assert.ok(e.month <= 4, `${e.id} ${e.month} 月`); }
  });
  assert.ok(n >= 10, `${n}`);
});

test("在野時沒有以你的名義提的不信任案；提案不會卡住；同一任總統不會一再被罷免", () => {
  for (const g of RUNS) {
    let last = null, term = null, n = 0;
    for (const x of g.q) {
      if (x.nc) assert.ok(x.turn - x.nc.filedTurn < 2, `第 ${x.nc.filedTurn} 季提的案，第 ${x.turn} 季還在`);
      if (x.vote?.kind !== "recall" || x.vote.turn === last) continue;
      n = x.term === term ? n + 1 : 1; term = x.term; last = x.vote.turn; assert.ok(n <= 2, `${g.party} ${g.seed}：同一任被罷免 ${n} 次`);
    }
    for (const e of g.ev) if (e.id === "opp_nc_vote") assert.match(e.text, /五十七|\d+ 席|\d+ 票/);
  }
});

test("總統是誰，臉和頭銜就是誰；離開的人不會再坐在位子上", () => {
  each((e, g) => {
    if (["opp_coalition_offer", "opp_m2_pact"].includes(e.id) && e.face === "沈慧如") { assert.equal(e.pres, "沈慧如總統"); assert.match(e.title, /總統$/); }
    if (e.face === "沈慧如" && e.role === "president") assert.match(e.title, g.party === "hc" ? /你最大的對手|前任總統/ : /前任總統/);
    if (e.face === "溫季真" && e.role === "caucus") assert.match(e.text, /溫季真/, `${e.id}：在野時她不在你身邊，只有同一個房間裡的那一場才看得到她`);
    if (e.year >= 2035) assert.doesNotMatch(e.text.replace(/(卸任的|前|卸任後的)芒果縣長/g, ""), /芒果縣長(?!.{0,12}(卸任|退休))/, `${e.id} ${e.year}`);
  });
  const S = createGame({ seed: 5, player: "taiwan", party: "hc" }); S.year = 2030; S.month = 10;
  assert.notEqual(guestOf(EVENT_MAP.sv_us_mid, S)?.name, "凱瑟琳・杜蘭", "沒有來過就不會是她");
  mem(S).seen.sv_speaker_visit = { turn: 5, choice: 0 }; assert.equal(guestOf(EVENT_MAP.sv_us_mid, S)?.name, "凱瑟琳・杜蘭");
});

test("金門的最後通牒一定有下文；停火後的場次只在該演的那幾季", () => {
  let ends = 0;
  for (const g of RUNS) {
    const at = (re) => g.ev.findLast((e) => re.test(e.id));
    const last = at(/^(opp_)?km_[ab][12]$/), end = at(/^(opp_)?km_([ab]3|[ab]_end)$/); if (end) ends++;
    if (last && !end && g.S.turn - last.turn >= 8 && !g.ev.some((e) => e.phase === "war" && e.turn >= last.turn)) assert.fail(`${g.party} ${g.seed}：第 ${last.turn} 季的 ${last.id} 之後沒有下文`);
    for (const e of g.ev) { const c = sceneOf(e.id); if (!c?.postwar || e.truce == null) continue; const d = e.turn - e.truce; assert.ok(d >= c.postwar - 1 && d <= (c.until ?? 60) + 2, `${e.id} 在停火後第 ${d} 季演`); }
  }
  assert.ok(ends >= 2, `${ends}`);
});

test("同一條因果鏈，走進來的第一句不會連著兩次一樣", () => {
  for (const g of RUNS) { const lead = {}; for (const e of g.ev) { const k = EVENT_MAP[e.id]?.chain; if (!k || e.role === "caucus") continue; const l = e.text.split("\n")[0]; assert.notEqual(l, lead[k], `${e.id}：${l}`); lead[k] = l; } }
});

test("隨機抽到的事，演的次數不會超過它有幾種寫法", () => {
  for (const g of RUNS) { const n = {}; for (const e of g.ev) n[e.id] = (n[e.id] ?? 0) + 1;
    for (const [id, k] of Object.entries(n)) { const e = eventFor(g.S, EVENT_MAP[id]); if (!e?.layer || !e.weight || e.engineQueued || e.schedule || e.max) continue; const v = (e.again?.length ?? 0) + 1 + (e.textVariants ?? []).reduce((a, x) => a + [x.text].flat().length, 0); assert.ok(k <= v, `${id} 演了 ${k} 次，只有 ${v} 種寫法`); } }
});
