// v0.9 階段 1：國家精神、三大法律、閣員、政治資本。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, performAction, actionStatus, fiscalFlow, resolveEvent, choiceViews, getPendingEvent } from "../src/engine/index.js";
import { changeLaw, lawStatus, appoint, appointStatus, statecraftTick, PC_MAX } from "../src/engine/statecraft.js";
import { grantSpirit, modEventMult } from "../src/engine/spirits.js";
import { SPIRITS, MAX_SPIRITS } from "../src/data/spirits.js";
import { ADVISORS, SLOTS } from "../src/data/advisors.js";
import { LAWS } from "../src/data/laws.js";
import { ACTIONS } from "../src/data/actions.js";
import { applyEffects } from "../src/engine/state.js";
import { CATEGORY_LABELS } from "../src/data/labels.js";

test("開局有國家精神、法律、內閣與政治資本：台灣從空的內閣開始組，中國五個部門一開始就有人", () => {
  for (const player of ["taiwan", "china"]) {
    const c = country(createGame({ seed: 1, player }));
    assert.equal(c.spirits.length, 3);
    assert.equal(Object.keys(c.laws).length, 3);
    assert.deepEqual(Object.values(c.cabinet), player === "taiwan" ? [null, null, null, null, null] : ["cn_def_qin", "cn_for_yan", "cn_fin_luo", "cn_int_li", "cn_chf_gong"]);
    assert.ok(c.pc > 0);
  }
});

test("精神上限 8 個：滿了擠掉最早到期的限期精神；事件效果可授予與移除", () => {
  const S = createGame({ seed: 2 }), c = country(S);
  const timed = Object.keys(SPIRITS).filter((k) => SPIRITS[k].turns);
  for (const k of timed.slice(0, 7)) grantSpirit(c, k, S.turn);
  assert.equal(c.spirits.length, MAX_SPIRITS);
  applyEffects(S, { "spirit.rally_flag": 1 });
  assert.ok(c.spirits.some((s) => s.id === "rally_flag"));
  applyEffects(S, { "spirit.rally_flag": -1 });
  assert.ok(!c.spirits.some((s) => s.id === "rally_flag"));
});

test("改法律：一次一級、花政治資本、冷卻；最高動員要危機才能採行", () => {
  const S = createGame({ seed: 3, player: "china" }), c = country(S);
  c.pc = 30;
  assert.equal(lawStatus(S, "mobilization", 3).ok, false);
  const r0 = c.readiness;
  assert.ok(changeLaw(S, "mobilization", 2).ok);
  assert.ok(c.readiness > r0 && c.pc < 30);
  assert.equal(lawStatus(S, "mobilization", 1).ok, false, "冷卻中");
  S.turn += 5; c.pc = 30;
  assert.equal(lawStatus(S, "mobilization", 3).ok, false, "緊張度不足");
  S.tension = 80;
  assert.ok(lawStatus(S, "mobilization", 3).ok);
  // 降回去會還原一次性效果，不能來回刷
  const S2 = createGame({ seed: 3, player: "china" }), c2 = country(S2); c2.pc = 30;
  const before = c2.readiness; changeLaw(S2, "mobilization", 2); S2.turn += 5; changeLaw(S2, "mobilization", 1);
  assert.ok(c2.readiness <= before, "來回調整不會淨增加");
});

test("台灣：部分動員需要立法院過半支持；在野身分不能改法律或任命", () => {
  const S = createGame({ seed: 4, player: "taiwan" }), c = country(S);
  c.pc = 30;
  const seats = S.politics.ly.seats, pp = S.politics.presidentParty;
  for (const k of Object.keys(seats)) seats[k] = k === pp ? 20 : 31;
  c.approval = 20;
  assert.match(lawStatus(S, "mobilization", 2).message ?? "", /立法院/);
  S.role = "caucus";
  assert.equal(appointStatus(S, ADVISORS.find((a) => a.country === "taiwan").id).ok, false);
});

test("任命閣員：花政治資本、提供加成、解鎖專屬行動", () => {
  const S = createGame({ seed: 5, player: "taiwan" }), c = country(S);
  c.pc = 30;
  assert.equal(actionStatus(S, "adv_tw_joint_cmd").ok, false);
  assert.ok(appoint(S, "tw_def_luo").ok);
  assert.equal(c.cabinet.defense, "tw_def_luo");
  assert.ok(actionStatus(S, "adv_tw_joint_cmd").ok);
  assert.ok(performAction(S, "adv_tw_joint_cmd").ok);
  assert.ok(appoint(S, "tw_chf_jian").ok);
  assert.ok(modEventMult(c, "party") < 1);
});

test("政治資本每季累積且有上限；法律修正收入與支出", () => {
  const S = createGame({ seed: 6, player: "taiwan" }), c = country(S);
  c.pc = PC_MAX - 1;
  statecraftTick(S);
  assert.equal(c.pc, PC_MAX);
  const base = fiscalFlow(c).upkeep;
  c.laws.mobilization = 3;
  assert.ok(fiscalFlow(c).upkeep > base);
});

test("立場衝突的閣員可能請辭或讓內部討論外流（事件），一路玩不會卡住", () => {
  let resign = 0, leak = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const S = createGame({ seed, player: "taiwan", doctrine: "tw_pragmatic" }), c = country(S);
    c.pc = 30; appoint(S, "tw_chf_jian"); appoint(S, "tw_def_luo");
    for (let t = 0; t < 12 && !S.gameOver; t++) {
      assert.ok(endTurn(S).ok);
      for (let g = 0; S.pendingEvent && g < 12; g++) { if (S.pendingEvent === "adv_leak") leak++; resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); }
    }
    if (S.log.some((x) => x.includes("請辭"))) resign++;
  }
  assert.ok(resign > 0 && leak > 0, `請辭 ${resign}、外流 ${leak}`);
});

test("資料自洽：精神與閣員的事件分類、強化行動都存在；每職位 3 人；閣員解鎖行動存在", () => {
  const cats = new Set([...Object.keys(CATEGORY_LABELS), "party", "crisis"]);
  const ids = ACTIONS.map((a) => a.id), hit = (p) => ids.some((id) => (p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : id === p));
  const all = [...Object.values(SPIRITS), ...ADVISORS, ...Object.values(LAWS).flatMap((l) => l.levels)];
  for (const m of all) {
    for (const k of Object.keys(m.eventMods ?? {})) assert.ok(cats.has(k), `${m.name}：${k}`);
    for (const p of m.boost ?? []) assert.ok(hit(p), `${m.name}：${p}`);
  }
  for (const country of ["taiwan", "china"]) for (const slot of Object.keys(SLOTS)) assert.equal(ADVISORS.filter((a) => a.country === country && a.slot === slot).length, 3);
  for (const a of ADVISORS.filter((x) => x.unlock)) assert.equal(ACTIONS.find((x) => x.id === a.unlock)?.needAdvisor, a.id);
});
