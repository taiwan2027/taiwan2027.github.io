import test from "node:test";
import assert from "node:assert/strict";
import { TIMELINE, ARCS } from "../src/data/storyline.js";
import { STAT_LABELS } from "../src/data/labels.js";

const OK_KEYS = new Set([...Object.keys(STAT_LABELS), "relations.taiwan", "relations.china", "relations.usa", "relations.japan"]);
const BANNED = /習近平|賴清德|川普|拜登|石破|高市|民進黨|國民黨|民眾黨|共和黨|民主黨|自民黨|當選|勝選|敗選|登陸|座標/;
const q = (x) => x.year * 4 + x.quarter;

test("主線時間軸：2027–2040，依時間排序，選舉節點都標待查證且不預測結果", () => {
  assert.ok(TIMELINE.length >= 14, `目前 ${TIMELINE.length}`);
  for (const [i, m] of TIMELINE.entries()) {
    assert.ok(m.year >= 2027 && m.year <= 2040 && [1, 2, 3, 4].includes(m.quarter), JSON.stringify(m));
    if (i) assert.ok(q(m) >= q(TIMELINE[i - 1]), "需依時間排序");
    assert.equal(m.verify, true);
    assert.ok(m.headline.length >= 8 && m.headline.length <= 60, m.headline);
    assert.ok(!BANNED.test(m.headline), m.headline);
    if (m.hot) assert.ok(m.hot.length >= 8 && m.hot.length <= 60 && !BANNED.test(m.hot), m.hot);
  }
  const has = (y, qq, re) => TIMELINE.some((m) => m.year === y && m.quarter === qq && re.test(m.headline));
  assert.ok(has(2027, 4, /代表大會|二十一大/), "2027Q4 中共黨代表大會");
  assert.ok(has(2028, 1, /總統.*立委|立委.*總統|大選/), "2028Q1 台灣大選");
  assert.ok(has(2028, 2, /就職/), "2028Q2 就職");
  assert.ok(has(2028, 4, /美國.*總統/), "2028Q4 美國總統大選");
  assert.ok(has(2030, 4, /期中/), "2030Q4 美國期中選舉");
  assert.ok(has(2030, 4, /縣市/), "2030Q4 縣市長選舉");
  assert.ok(has(2032, 1, /總統|大選/) && has(2032, 4, /美國.*總統/), "2032");
  assert.ok(TIMELINE.some((m) => /日本/.test(m.headline)), "日本政治節點");
});

test("故事線：6–8 條，每條 4–6 幕，每幕至少 2 項影響且有代價", () => {
  assert.ok(ARCS.length >= 6 && ARCS.length <= 8, `目前 ${ARCS.length}`);
  for (const need of ["energy_security", "chip_controls", "local_gridlock", "exchange_grayzone", "defense_budget", "us_commitment"]) {
    assert.ok(ARCS.some((a) => a.id === need), `缺少 ${need}`);
  }
  for (const p of ["taiwan", "china"]) assert.ok(ARCS.filter((a) => a.countries.includes(p)).length >= 4, `${p} 至少 4 條`);
  const ids = new Set();
  for (const a of ARCS) {
    assert.ok(!ids.has(a.id)); ids.add(a.id);
    assert.ok(a.title.length >= 4 && a.title.length <= 16, a.title);
    assert.ok(a.countries.length && a.countries.every((c) => ["taiwan", "china"].includes(c)), a.id);
    assert.ok(a.start.year >= 2027 && a.start.year <= 2032 && [1, 2, 3, 4].includes(a.start.quarter), a.id);
    assert.ok(a.scenes.length >= 4 && a.scenes.length <= 6, `${a.id} 幕數 ${a.scenes.length}`);
    for (const [i, s] of a.scenes.entries()) {
      assert.ok(s.headline.length >= 10 && s.headline.length <= 60, `${a.id}#${i} ${s.headline}`);
      assert.ok(!BANNED.test(s.headline), `${a.id}#${i} ${s.headline}`);
      const fx = Object.entries(s.effects);
      assert.ok(fx.length >= 2 && fx.length <= 4, `${a.id}#${i} 影響數`);
      for (const [k, d] of fx) {
        assert.ok(OK_KEYS.has(k), `${a.id}#${i} 鍵 ${k}`);
        assert.ok(Number.isInteger(d) && d !== 0 && Math.abs(d) <= 4, `${a.id}#${i} ${k}=${d}`);
      }
      const good = (k, d) => (k === "tension" ? d < 0 : d > 0);
      assert.ok(fx.some(([k, d]) => !good(k, d)), `${a.id}#${i} 沒有代價`);
    }
  }
  assert.ok(ARCS.find((a) => a.id === "local_gridlock").start.year >= 2031, "縣市選後僵局在 2030 年縣市選舉之後");
});
