// 金門（docs/SCRIPT.md 增補篇己）：甲線「水還有幾天」、乙線「和平示範區」。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, eventText, eventFor, serialize, deserialize, EVENT_MAP, roleOf } from "../src/engine/index.js";
import { KM_SCRIPT } from "../src/data/events/script_kinmen.js";
import { drawKm, kmAct, kmEnding, kmTick, kmRisk, KM, KM_STATE } from "../src/engine/kinmen.js";
import { checkTimeLimit } from "../src/engine/endings.js";
import { MAX_TURN } from "../src/engine/state.js";
import { stamp } from "../src/engine/ledger.js";
import { takeDue } from "../src/engine/events.js";
import { MARKS } from "../src/data/marks.js";

const lcg = (r) => () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32;
const play = (S, rnd, turns, seen = []) => {
  for (let t = 0; t < turns; t++) {
    if (S.gameOver) { if (!S.gameOver.continuable) break; continueAfterTerm(S); }
    endTurn(S);
    for (let i = 0; S.pendingEvent && i < 12; i++) {
      const ev = getPendingEvent(S), vs = choiceViews(S, ev).filter((v) => v.available), c = vs[Math.floor(rnd() * vs.length)];
      seen.push({ id: ev.id, turn: S.turn, q: S.year * 4 + Math.ceil(S.month / 3), role: roleOf(S), text: eventText(S, ev), n: vs.length });
      assert.ok(resolveEvent(S, c.index).ok, ev.id);
    }
  }
  return seen;
};
const RUNS = ["hc", "ca", "xs"].flatMap((party) => Array.from({ length: 40 }, (_, k) => { const S = createGame({ seed: k * 7919 + 3, player: "taiwan", party }); return { S, seen: play(S, lcg(k * 31 + 5), 60) }; }));
const game = (party = "hc") => createGame({ seed: 5, player: "taiwan", party });
/** 把遊戲推到某一線的第三幕。 */
const at3 = (line, state, party) => { const S = game(party); S.year = 2030; S.turn = 14; Object.assign(S.story.km, { line, step: 3, at: S.turn, state }); return S; };

test("六幕文字與選項完整：每個選項有當下、日後與對金門的作用；總統四個選項，在野三個；擋下來以後各有一場收尾", () => {
  const all = JSON.stringify(KM_SCRIPT);
  assert.ok(!/—/.test(all) && !all.includes("用" + "印") && !/習近平|陳福海|李文良|歐陽/.test(all));
  assert.equal(KM_SCRIPT.length, 16);
  const ends = KM_SCRIPT.filter((e) => /_end$/.test(e.id));
  assert.deepEqual(ends.map((e) => e.id).sort(), ["km_a_end", "km_b_end", "opp_km_a_end", "opp_km_b_end"]);
  for (const e of ends) for (const c of e.choices) assert.ok(c.out && Object.values(c.effects).filter(Boolean).length >= 2, `${e.id} ${c.label}`);
  for (const e of KM_SCRIPT) if (!ends.includes(e)) {
    assert.equal(e.choices.length, e.id.startsWith("opp_") ? 3 : 4, e.id);
    for (const c of e.choices) {
      assert.ok(c.out && c.later?.length && Object.keys(c.effects).length >= 2, `${e.id} ${c.label}`);
      if (!e.id.startsWith("opp_")) assert.ok(c.acts.some((a) => a.type === "km"), c.label);
      for (const m of c.marks ?? []) assert.ok(MARKS[m], m);
    }
  }
});

test("一局最多走一條線，照順序各演一次，2028 年第四季以前不發生；玩家看到的字沒有沒換掉的", () => {
  let n = 0;
  for (const g of RUNS) {
    const ks = g.seen.filter((x) => /^(opp_)?km_/.test(x.id)), ids = ks.map((x) => x.id.replace(/^opp_/, ""));
    n += ks.length;
    assert.ok(new Set(ids.map((x) => x[3])).size <= 1 && new Set(ids).size === ids.length, ids.join());
    assert.deepEqual([...ids].sort(), ids);
    for (const k of ks) { assert.ok(k.q >= 2028 * 4 + 4, `${k.id} ${k.q}`); assert.equal(k.role, k.id.startsWith("opp_") ? "caucus" : "president"); assert.ok(k.n >= 3 && !/[{}]|undefined|NaN/.test(k.text), k.text); if (k.role === "caucus" && !/_end$/.test(k.id)) assert.match(k.text, /政府已經決定/); }
    assert.ok(g.S.story.km.state in KM_STATE);
  }
  assert.ok(n > 40, `只演了 ${n} 場`);
});

test("封鎖與示範區都不算開戰；選奪回才進入現有的戰爭，勝算低", () => {
  for (const [line, state, id] of [["a", "held", "km_a3"], ["b", "zone", "km_b3"]]) for (const [i, c] of EVENT_MAP[id].choices.entries()) {
    const S = at3(line, state); kmAct(S, c.acts.find((a) => a.type === "km"));
    assert.equal(S.phase === "war", line === "a" && i === 0, `${id} ${i}`);
    assert.equal(S.gameOver ?? null, null);
  }
  let won = 0; for (let i = 0; i < 400; i++) { const S = at3("a", "held"); S.story.km.rng = drawKm(i * 7919 + 1).rng; kmAct(S, { end: "retake" }); won += S.story.km.state === "back"; }
  assert.ok(won > 20 && won < 160, `400 次成功 ${won}`);
});

test("剛要開始就圍海或開戰，那一幕沒有演到：退回前一步，等海面平靜了再來；演過的不退", () => {
  const km = (line, step, seen) => { const S = game(); S.year = 2030; S.turn = 14; Object.assign(S.story.km, { line, step, at: 13, hold: 0.5 }); const m = S.countries.taiwan.mem, id = `km_${line}${step}`; m.queue = [{ event: id, due: 13 }]; if (seen) m.seen[id] = { turn: 13, choice: 0 }; S.phase = "blockade"; kmTick(S, false); return [S.story.km.line, S.story.km.step, m.queue.length]; };
  assert.deepEqual(km("a", 1), [null, 0, 0]); assert.deepEqual(km("b", 2), ["b", 1, 0]); assert.deepEqual(km("a", 1, true), ["a", 1, 1]);
});

test("每一步都能回頭：擋得住下一幕，失去以後也收得回來", () => {
  const far = (hold) => { let n = 0; for (let i = 0; i < 300; i++) { const S = game(); S.year = 2030; S.turn = 14; Object.assign(S.story.km, { line: "b", step: 1, at: 12, hold, rng: drawKm(i * 7919 + 1).rng }); kmTick(S, false); n += S.story.km.step === 2; } return n; };
  assert.ok(far(0.35) < far(0) * 0.75 && far(-0.25) > far(0), [far(0.35), far(0), far(-0.25)].join());
  const back = (end, line, state) => { let n = 0; for (let i = 0; i < 200; i++) { const S = at3(line, state); S.story.km.rng = drawKm(i * 7919 + 1).rng; Object.assign(S.story, { P: 30 }); S.crossStrait = { attitude: 70 }; kmAct(S, { end }); for (let t = 0; t < 20 && S.story.km.state !== "back"; t++) { S.turn++; S.story.P = 30; S.tension = 30; kmTick(S, false); } n += S.story.km.state === "back"; } return n; };
  for (const [e, l, s] of [["talk", "a", "held"], ["recall", "b", "zone"], ["vote", "b", "zone"], ["dual", "b", "zone"]]) assert.ok(back(e, l, s) > 40, `${e} ${back(e, l, s)}`);
  assert.equal(back("accept", "a", "held"), 0);
});

test("風險的方向：緊張推高甲線，統一壓力與催談推高乙線，東嶼的處理留在島上", () => {
  const S = game(); S.tension = 40; S.story.P = 40; const a = kmRisk(S, "a"), b = kmRisk(S, "b");
  S.tension = 75; assert.ok(kmRisk(S, "a") > a); S.story.P = 70; const b2 = kmRisk(S, "b"); assert.ok(b2 > b);
  stamp(S, { id: "x", choices: [{ marks: ["dongyu_back"] }] }, 0, "you"); assert.ok(kmRisk(S, "b") < b2);
  assert.ok(kmRisk(S, "a") <= KM.risk[1]);
});

test("結局後面有金門段落，五種狀態各不相同；示範區擴大是少見的結局", () => {
  const texts = Object.keys(KM_STATE).map((k) => { const S = game(); S.story.km.state = k; return kmEnding(S, "frozen_stalemate"); });
  assert.equal(new Set(texts).size, 5); for (const t of texts) assert.match(t, /^金門：/);
  assert.equal(kmEnding(game(), "annexation_accepted"), "");
  const W = game(); W.wartime = { warStart: 9 }; assert.ok(!texts.includes(kmEnding(W, "frozen_stalemate")));
  const S = at3("b", "zone"); S.story.km.expand = true; S.turn = MAX_TURN; S.phase = "peace"; checkTimeLimit(S);
  assert.equal(S.gameOver.title, "金門模式"); assert.ok(S.gameOver.text.includes("兩種臂章") && S.gameOver.register);
  const T = game(); T.turn = MAX_TURN; checkTimeLimit(T); assert.ok(T.gameOver.text.includes("賣麵的人"));
});

test("黨內對手依黨派換人；舊存檔可以接著玩；中國玩家沒有這一條線", () => {
  for (const [p, name] of [["hc", "陳立衡"], ["ca", "葉書庭"], ["xs", "簡若彤"]]) { const S = game(p); for (const id of ["km_a3", "km_b3"]) assert.ok(eventText(S, eventFor(S, EVENT_MAP[id])).includes(name), `${p} ${id}`); }
  const S = game("ca"), rnd = lcg(9); play(S, rnd, 12);
  const o = JSON.parse(serialize(S)); delete o.state.story.km;
  const X = deserialize(JSON.stringify(o)); play(X, rnd, 40); assert.ok(X.turn > S.turn && X.story.km.state in KM_STATE);
  assert.equal(createGame({ seed: 5, player: "china" }).story, undefined);
  assert.equal(kmEnding(createGame({ seed: 5, player: "china" }), "x"), "");
});

test("民防志工與美國債務上限：同一局每一版最多演一次，第二次起換後續版本，演完就不再出現", () => {
  for (const [base, phase] of [["sv_d_debt", "peace"], ["war_story_civil_defense", "war"]]) {
    const S = game(); S.phase = phase; const got = [];
    for (let i = 0; i < 5; i++) { S.countries.taiwan.mem.queue = [{ event: base, due: S.turn }]; const e = takeDue(S); got.push(e?.id); if (e) S.countries.taiwan.mem.seen[e.id] = { turn: S.turn, choice: 0 }; }
    assert.deepEqual(got, [base, `${base}2`, `${base}3`, undefined, undefined]);
  }
  for (const g of RUNS) { const ids = g.seen.map((x) => x.id).filter((x) => /^sv_d_debt|^war_story_civil_defense/.test(x)); assert.equal(new Set(ids).size, ids.length, ids.join()); }
});
