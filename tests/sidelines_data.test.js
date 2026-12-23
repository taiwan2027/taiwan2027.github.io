// 六大支線新事件的資料驗收（事件內容由本地模型依 docs/sidelines/*.md 生成；檔案還沒生成就跳過）。
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { EVENTS } from "../src/data/events/index.js";
import { COUNTRIES } from "../src/data/countries.js";
import { validateEvents } from "../src/engine/validate.js";

// 每批：檔名 → 事件規格。flag：某個選項必須設這個旗標；schedule：固定月份；variants：textVariants 最少幾個；weight0：只能由引擎排入。
export const SIDE_SPEC = {
  "side_military_intel.json": [
    { id: "side_mil_reserve_drill", weight0: true, category: "military", flag: "reserve_ready" },
    { id: "side_mil_hankuang", category: "military", schedule: 7, variants: 2, flag: "hk_ready" },
    { id: "side_mil_hankuang_review", category: "military", cond: true },
    { id: "side_mil_spy_case", weight0: true, category: "military" },
    { id: "side_mil_morale", category: "military", cond: true },
    { id: "side_mil_mobilization_bill", weight0: true, category: "military", cond: true, flag: "mobilization_ready" },
    { id: "side_int_share_terms", weight0: true, category: "influence", flag: "intel_shared" },
    { id: "side_int_false_alarm", weight0: true, category: "influence", cond: true },
    { id: "side_int_late_warning", weight0: true, category: "influence", cond: true },
  ],
  "side_diplomacy_party.json": [
    { id: "side_dip_wha", category: "diplomacy", schedule: 5, variants: 2 },
    { id: "side_dip_ally_switch", weight0: true, category: "diplomacy", flag: "ally_saved" },
    { id: "side_dip_ally_aftermath", weight0: true, category: "diplomacy", cond: true },
    { id: "side_party_recall_wave", weight0: true, category: "party" },
    { id: "side_party_purge", category: "party", weight0: true },
    { id: "side_party_chair", category: "party" },
    { id: "side_party_pact", weight0: true, category: "party", cond: true, flag: "cross_party_pact" },
  ],
  "side_home_election.json": [
    { id: "side_home_hoarding", weight0: true, category: "economy", cond: true },
    { id: "side_home_price_freeze", weight0: true, category: "economy", cond: true },
    { id: "side_home_resilience_drill", weight0: true, category: "country", flag: "home_front_ready" },
    { id: "side_elec_primary", weight0: true, category: "polling", cond: true },
    { id: "side_elec_draft", weight0: true, category: "polling", cond: true },
    { id: "side_elec_honeymoon", category: "polling", weight0: true },
  ],
  "side_v2.json": [ // 支線 v2：高潮與選後回收（由支線排入）
    { id: "side_dip_climax", category: "diplomacy", weight0: true },
    { id: "side_elec_climax", category: "politics", weight0: true },
    { id: "side_elec_payoff", category: "politics", weight0: true, variants: 3 },
  ],
};

const SIMP = /[们这来说时国会对发经过还没让认为见关间头东车门问马长龙湾军队战争选举党员亲]/; // 常見簡體字
const badDir = (k, d) => (k === "tension" || k === "story.M" || k === "story.P" ? d > 0 : d < 0);

for (const [file, spec] of Object.entries(SIDE_SPEC)) {
  const path = new URL(`../src/data/events/${file}`, import.meta.url);
  test(`支線事件 ${file}`, { skip: !existsSync(path) && "尚未生成" }, () => {
    const evs = JSON.parse(readFileSync(path, "utf8"));
    assert.ok(Array.isArray(evs), "檔案必須是事件陣列");
    assert.deepEqual(evs.map((e) => e.id).sort(), spec.map((s) => s.id).sort(), "事件 id 必須剛好是規格列的那些");
    const errs = validateEvents([...EVENTS.filter((e) => !evs.some((x) => x.id === e.id)), ...evs], { countryIds: Object.keys(COUNTRIES) })
      .filter((m) => evs.some((e) => m.includes(e.id)));
    assert.deepEqual(errs, [], "validateEvents 錯誤");
    for (const s of spec) {
      const e = evs.find((x) => x.id === s.id), w = (m) => `${s.id}：${m}`;
      assert.equal(e.category, s.category, w("category"));
      assert.deepEqual(e.countries, ["taiwan"], w("countries 必須是 [\"taiwan\"]"));
      assert.ok(e.title.length >= 4 && e.title.length <= 18, w("標題 4–18 字"));
      assert.ok(e.text.length >= 40 && e.text.length <= 160, w(`內文 40–160 字（現在 ${e.text.length}）`));
      for (const t of [e.title, e.text, ...e.choices.map((c) => c.label), ...(e.textVariants ?? []).map((v) => v.text)]) assert.ok(!SIMP.test(t), w(`有簡體字：${t}`));
      assert.equal(e.choices.length, 3, w("恰好 3 個選項"));
      if (s.weight0) assert.equal(e.weight, 0, w("weight 必須是 0")); else assert.ok(e.weight >= 3 && e.weight <= 10, w("weight 3–10"));
      if (s.weight0) assert.equal(e.engineQueued, true, w("engineQueued 必須是 true"));
      if (s.schedule) assert.equal(e.schedule?.month, s.schedule, w(`schedule.month 必須是 ${s.schedule}`));
      else assert.equal(e.schedule, undefined, w("不能有 schedule"));
      if (s.cond) assert.ok(e.conditions?.length, w("必須有 conditions"));
      if (s.variants) assert.ok((e.textVariants ?? []).length >= s.variants, w(`textVariants 至少 ${s.variants} 個`));
      if (s.flag) assert.ok(e.choices.some((c) => c.setFlags?.includes(s.flag)), w(`要有選項設 ${s.flag}`));
      for (const c of e.choices) {
        assert.ok(c.label.length >= 4 && c.label.length <= 22, w(`選項文字 4–22 字：${c.label}`));
        const en = Object.entries(c.effects ?? {});
        assert.ok(en.length >= 2, w(`選項「${c.label}」至少 2 個效果`));
        for (const [k, d] of en) assert.ok(Math.abs(d) <= 8 && d !== 0, w(`效果 ${k} 要在 ±8 內且不為 0`));
        assert.ok(en.some(([k, d]) => badDir(k, d)), w(`選項「${c.label}」只有好處、沒有代價`));
        assert.ok(en.some(([k, d]) => !badDir(k, d)), w(`選項「${c.label}」只有壞處`));
      }
    }
  });
}
