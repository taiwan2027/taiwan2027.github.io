import test from "node:test";
import assert from "node:assert/strict";
import { BILLS } from "../src/data/bills.js";
import { STAT_LABELS } from "../src/data/labels.js";
import { OPINION_KEYS } from "../src/data/politics.js";

const OK = new Set([...Object.keys(STAT_LABELS), "relations.china", "relations.usa", "relations.japan", ...OPINION_KEYS.map((k) => "opinion." + k)]);
const BANNED = /民進黨|國民黨|民眾黨|時代力量|基進|賴清德|習近平|座標|登陸/;
const fxOk = (fx, where, min, max) => {
  const e = Object.entries(fx);
  assert.ok(e.length >= min && e.length <= max, `${where} 影響數 ${e.length}`);
  for (const [k, d] of e) { assert.ok(OK.has(k), `${where} 鍵 ${k}`); assert.ok(Number.isInteger(d) && d !== 0 && Math.abs(d) <= 5, `${where} ${k}=${d}`); }
};

test("法案範本：10–15 個，必要的六類都有，條款 2–3 種強度", () => {
  assert.ok(BILLS.length >= 10 && BILLS.length <= 15, `目前 ${BILLS.length}`);
  for (const id of ["defense_special_act", "energy_transition", "anti_infiltration", "welfare_expansion", "supplementary_budget", "cross_strait_oversight"]) {
    assert.ok(BILLS.some((b) => b.id === id), `缺少 ${id}`);
  }
  const ids = new Set();
  for (const b of BILLS) {
    assert.ok(!ids.has(b.id)); ids.add(b.id);
    assert.ok(b.title.length >= 4 && b.title.length <= 14, b.title);
    assert.ok(b.desc.length >= 20 && b.desc.length <= 80, `${b.id} desc ${b.desc.length}`);
    assert.ok(!BANNED.test(b.title + b.desc), b.id);
    assert.ok(["defense", "energy", "security", "welfare", "budget", "crossStrait", "economy", "governance"].includes(b.area), b.id);
    assert.ok(["sovereignty", "exchange", "defense", "usRelations"].includes(b.axis), `${b.id} axis`);
    assert.ok([1, -1].includes(b.direction), `${b.id} direction`);
    assert.ok(b.clauses.length >= 2 && b.clauses.length <= 3, b.id);
    const strengths = b.clauses.map((c) => c.strength);
    assert.deepEqual([...strengths].sort(), [...new Set(strengths)].sort(), `${b.id} 強度不可重複`);
    for (const [i, c] of b.clauses.entries()) {
      assert.ok([1, 2, 3].includes(c.strength), `${b.id}#${i} strength`);
      assert.ok(c.label.length >= 4 && c.label.length <= 20, `${b.id}#${i} ${c.label}`);
      fxOk(c.effects, `${b.id}#${i}`, 2, 4);
      assert.ok(Object.entries(c.effects).some(([k, d]) => (k === "tension" ? d > 0 : d < 0)), `${b.id}#${i} 沒有代價`);
    }
    fxOk(b.failEffects, `${b.id} failEffects`, 1, 2);
  }
});
