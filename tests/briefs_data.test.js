import test from "node:test";
import assert from "node:assert/strict";
import { BRIEF_LINES, BRIEF_KEYS } from "../src/data/briefs.js";

const BANNED = /習近平|賴清德|川普|拜登|石破|高市|民進黨|國民黨|民眾黨|共產黨中央|解放軍.*(登陸|攻擊)|座標|經緯/;

test("國情簡報資料：四國都有足夠的句子，格式正確", () => {
  const min = { china: 24, taiwan: 16, usa: 8, japan: 8 };
  assert.deepEqual(BRIEF_KEYS, ["tension", "gdp", "stability", "approval", "trade", "readiness", "relation"]);
  for (const [id, n] of Object.entries(min)) {
    const list = BRIEF_LINES[id];
    assert.ok(Array.isArray(list) && list.length >= n, `${id} 需要至少 ${n} 句，目前 ${list?.length}`);
    const ids = new Set();
    for (const x of list) {
      assert.equal(typeof x.id, "string"); assert.ok(!ids.has(x.id), `id 重複 ${x.id}`); ids.add(x.id);
      assert.ok(["policy", "statement"].includes(x.kind), `${x.id} kind`);
      assert.equal(typeof x.text, "string");
      assert.ok(x.text.length >= 12 && x.text.length <= 70, `${x.id} 長度 ${x.text.length}`);
      assert.ok(!BANNED.test(x.text), `${x.id} 含真實人名、政黨或作戰細節：${x.text}`);
      assert.ok(Object.keys(x).every((k) => ["id", "kind", "text", "when", "at", "calm", "q"].includes(k)), `${x.id} 多了欄位`);
      if (x.at) assert.ok(["block", "war", "hot"].includes(x.at), `${x.id} at`);
      if (x.q) assert.ok(x.q.length && x.q.every((q) => [1, 2, 3, 4].includes(q)), `${x.id} q`);
      if (x.when) {
        assert.ok(BRIEF_KEYS.includes(x.when.key), `${x.id} when.key`);
        assert.ok(("gte" in x.when) !== ("lt" in x.when), `${x.id} when 只能有 gte 或 lt 其中一個`);
        const v = x.when.gte ?? x.when.lt;
        assert.ok(Number.isInteger(v) && v > 0 && v < 100, `${x.id} 門檻`);
      }
    }
    assert.equal(new Set(list.map((x) => x.text)).size, list.length, `${id} 有重複的句子`);
    for (const kind of ["policy", "statement"]) assert.ok(list.filter((x) => x.kind === kind).length >= Math.floor(n / 4), `${id} ${kind} 太少`);
    assert.ok(list.filter((x) => !x.when && !x.at && !x.q && !x.calm).length >= 4, `${id} 至少 4 句沒有條件`);
    for (const at of ["block", "war"]) assert.ok(list.filter((x) => x.at === at || x.at === "hot").length >= 4, `${id} 圍海或打仗時的句子太少（${at}）`);
  }
});
