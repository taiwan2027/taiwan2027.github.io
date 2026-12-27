import test from "node:test";
import assert from "node:assert/strict";
import { BRIEF_LINES, BRIEF_KEYS } from "../src/data/briefs.js";
import { EXT_ENDS } from "../src/data/extremes.js";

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
      assert.ok(Object.keys(x).every((k) => ["id", "kind", "text", "when", "at", "calm", "q", "ext", "player", "into", "truce"].includes(k)), `${x.id} 多了欄位`);
      if (x.at) assert.ok(["block", "war", "hot", ...(x.ext ? ["any"] : [])].includes(x.at), `${x.id} at`);
      if (x.player) assert.ok(["taiwan", "china"].includes(x.player), `${x.id} player`);
      if (x.ext) { const [what, ...ends] = x.ext; assert.ok(EXT_ENDS[what] && ends.length && ends.every((e) => EXT_ENDS[what].includes(e)), `${x.id} ext`); }
      if (x.into) assert.ok(x.at && x.at !== "any" && x.into.length && x.into.length <= 2 && x.into.every((n) => Number.isInteger(n) && n >= 0 && n <= 8) && x.into[0] <= (x.into[1] ?? 99), `${x.id} into`);
      if (x.truce) assert.ok([1, 2, 3, 4].includes(x.truce) && !x.at && !x.ext, `${x.id} truce`);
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
    assert.ok(list.filter((x) => !x.when && !x.at && !x.q && !x.calm && !x.ext && !x.truce).length >= 4, `${id} 至少 4 句沒有條件`);
    assert.deepEqual(list.filter((x) => x.truce).map((x) => x.truce).sort(), [1, 2, 3, 4], `${id} 停火以後的四季各一句`);
    for (const at of ["block", "war"]) for (let n = 0; n <= 9; n++) assert.ok(list.filter((x) => !x.ext && !x.when && (x.at === at || x.at === "hot") && (!x.into || (n >= x.into[0] && n <= (x.into[1] ?? 99)))).length >= 3, `${id} 第 ${n} 季的句子不夠（${at}）`);
    for (const at of ["block", "war"]) assert.ok(list.filter((x) => !x.ext && (x.at === at || x.at === "hot")).length >= 4, `${id} 圍海或打仗時的句子太少（${at}）`);
  }
});
