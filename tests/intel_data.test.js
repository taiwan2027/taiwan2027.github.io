import test from "node:test";
import assert from "node:assert/strict";
import INTEL from "../src/data/events/intel.json" with { type: "json" };
import { STAT_LABELS } from "../src/data/labels.js";
import { OPINION_KEYS } from "../src/data/politics.js";

export const INTEL_IDS = ["intel_spy_case", "intel_leak", "intel_false_alarm", "intel_ally_hesitation", "intel_wrongful_case", "intel_blame_game", "intel_law_dispute", "infil_exposed", "cn_intel_spy_case", "intel_early_warning", "intel_misjudgment"];
// 內容界線：不得有真實名稱、情報手法或技術細節
export const BANNED = /民進黨|國民黨|民眾黨|時代力量|賴清德|習近平|川普|拜登|中情局|CIA|國安局|調查局|國安部|MSS|台積電|華為|竊聽|監聽|木馬|後門|釣魚|密碼|暗號|死信箱|接頭|策反手法|帳號|入侵程式|0day|零時差|座標/;
const OK = new Set([...Object.keys(STAT_LABELS), "relations.china", "relations.usa", "relations.japan", "relations.taiwan", ...OPINION_KEYS.map((k) => "opinion." + k)]);

test("情報戰事件：id 齊全、引擎排入、每個選項 2–4 項影響且有代價、每個事件有降級出口、不含真實名稱與手法", () => {
  assert.deepEqual(INTEL.map((e) => e.id).sort(), [...INTEL_IDS].sort());
  for (const e of INTEL) {
    assert.equal(e.weight, 0); assert.equal(e.engineQueued, true);
    assert.ok(["security", "politics"].includes(e.category), `${e.id} category`);
    assert.ok(Array.isArray(e.countries) && e.countries.length >= 1 && e.countries.every((c) => ["taiwan", "china"].includes(c)), `${e.id} countries`); // intel_false_alarm 兩岸共用
    assert.ok(e.title.length >= 4 && e.title.length <= 16, `${e.id} title`);
    assert.ok(e.text.length >= 30 && e.text.length <= 140, `${e.id} text ${e.text.length}`);
    assert.ok(!BANNED.test(e.title + e.text), `${e.id} 文字不合規`);
    assert.ok(e.choices.length >= 3 && e.choices.length <= 4, `${e.id} 選項數`);
    let exit = false;
    for (const [i, c] of e.choices.entries()) {
      assert.ok(c.label.length >= 4 && c.label.length <= 24, `${e.id}#${i} label`);
      assert.ok(!BANNED.test(c.label), `${e.id}#${i} label 不合規`);
      const fx = Object.entries(c.effects);
      assert.ok(fx.length >= 2 && fx.length <= 4, `${e.id}#${i} 影響數`);
      for (const [k, d] of fx) { assert.ok(OK.has(k), `${e.id}#${i} 鍵 ${k}`); assert.ok(Number.isInteger(d) && d !== 0 && Math.abs(d) <= 5, `${e.id}#${i} ${k}=${d}`); }
      assert.ok(fx.some(([k, d]) => (k === "tension" ? d > 0 : d < 0)), `${e.id}#${i} 沒有代價`);
      if (!("tension" in c.effects) || c.effects.tension < 0) exit = true;
      assert.deepEqual(Object.keys(c).sort(), ["effects", "label"], `${e.id}#${i} 只能有 label 與 effects`);
    }
    assert.ok(exit, `${e.id} 沒有不升高緊張的降級選項`);
  }
});
