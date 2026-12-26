import test from "node:test";
import assert from "node:assert/strict";
import { createGame, endTurn, resolveEvent, choiceViews, getPendingEvent, country } from "../src/engine/index.js";
import { axisDelta, cabinetOpinions, cabinetBlock, mainState, chapterOf, mainlineVerdict, mainlineView } from "../src/engine/mainline.js";
import { EVENT_MAP } from "../src/engine/events.js";

const firstOk = (S) => choiceViews(S, getPendingEvent(S)).find((v) => v.available)?.index ?? 0;
function play(S, turns) {
  const seen = [];
  for (let t = 0; t < turns && !S.gameOver; t++) {
    for (let g = 0; S.pendingEvent && g < 10; g++) { seen.push(S.pendingEvent); assert.ok(resolveEvent(S, firstOk(S)).ok, S.pendingEvent); }
    if (!S.gameOver) assert.ok(endTurn(S).ok);
  }
  return seen;
}

test("效果依鍵累積到主線軸，每軸 −2…+2", () => {
  assert.deepEqual(axisDelta({ tension: -3, readiness: 2, approval: 1, "relations.usa": 2 }), { channel: 1, resil: 1, cohesion: 1, backing: 1 });
  assert.deepEqual(axisDelta({ approval: 1, stability: 1, legitimacy: 1 }), { cohesion: 2 });
  assert.deepEqual(axisDelta({ "main.resil": 3, "cab.focus": 5 }), {});
});

test("章節：每 10 季一章，第一章開章事件會出現，章末依目標結算並留下旗標", () => {
  assert.equal(chapterOf(1), 1); assert.equal(chapterOf(10), 1); assert.equal(chapterOf(11), 2); assert.equal(chapterOf(40), 4);
  const S = createGame({ seed: 7, player: "china" }); // 台灣改走主軸 v2（story.test.js），章節制留給中國
  const seen = play(S, 12);
  assert.ok(seen.includes("main_c1_open"), "第一章開章");
  const m = mainState(S);
  assert.ok(1 in m.results, "第一章已結算");
  assert.ok(seen.includes(m.results[1] ? "main_c1_ok" : "main_c1_fail"));
  assert.ok(seen.includes("main_c2_open"), "第二章開章");
});

test("閣員依偏好表態，選項會改變信任度；信任度過低又反對 → 需政治資本，不足就不能選", () => {
  const S = createGame({ seed: 3 }), c = country(S);
  c.cabinet ??= {}; c.cabinet.defense = "tw_def_luo"; // 強硬派：偏好韌性
  const ops = cabinetOpinions(S, { readiness: 2, approval: -1 });
  assert.equal(ops.find((o) => o.id === "tw_def_luo")?.view, "support");
  assert.equal(cabinetOpinions(S, { tension: -3, approval: -1 }).find((o) => o.id === "tw_def_luo")?.view, "oppose", "強硬派反對只降溫的選項");
  (c.cabMood ??= {}).tw_def_luo = 10;
  c.pc = 0;
  assert.equal(cabinetBlock(S, { readiness: -2, approval: 1 }).ok, false);
  c.pc = 5;
  assert.equal(cabinetBlock(S, { readiness: -2, approval: 1 }).ok, true);
});

test("信任度過低觸發公開表態，冷處理之後請辭；主線事件文字代入閣員姓名", () => {
  const S = createGame({ seed: 5 }), c = country(S);
  S.story = null; // 只測閣員信任機制，關掉主軸免得主軸事件佔掉前幾季名額
  c.cabinet ??= {}; c.cabinet.foreign = "tw_for_shen"; (c.cabMood ??= {}).tw_for_shen = 5;
  const seen = play(S, 3);
  assert.ok(seen.includes("cab_dissent"));
  assert.match(EVENT_MAP.cab_dissent.text, /\{minister\}/);
});

test("主線事件：每個選項都有代價，需要閣員的選項寫明條件", () => {
  for (const ev of Object.values(EVENT_MAP).filter((e) => /^(main_|cab_)/.test(e.id))) {
    for (const ch of ev.choices) {
      const fx = Object.entries(ch.effects);
      const bad = fx.some(([k, d]) => (k === "tension" ? d > 0 : k === "debt" ? d > 0 : d < 0));
      assert.ok(bad || fx.some(([k]) => k === "cabinet.fire"), `${ev.id}「${ch.label}」沒有代價`);
      if (ch.requires) assert.ok(ch.requiresText, `${ev.id}「${ch.label}」缺 requiresText`);
    }
  }
});

test("整局 40 季：主線四章都開過，結局附主線評語，畫面資料完整", () => {
  for (const player of ["taiwan", "china"]) {
    const S = createGame({ seed: 11, player });
    const seen = play(S, 45);
    if (player === "taiwan") assert.ok(seen.includes("sv_m0_01") && S.story.maxAct >= 1, "台灣走主軸 v2");
    else for (const n of [1, 2, 3, 4]) assert.ok(seen.includes(`main_c${n}_open`) || S.gameOver?.turn < n * 10, `${player} 第${n}章`);
    const v = mainlineView(S);
    assert.ok(v.title && v.axes.length === 4);
    if (S.gameOver && player === "china" && Object.keys(mainState(S).results).length) assert.match(S.gameOver.text, /會議室的四章/);
    assert.ok(typeof mainlineVerdict(S) === "string");
  }
});
