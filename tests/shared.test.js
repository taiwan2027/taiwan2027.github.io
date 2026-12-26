// 兩岸共用年表：同一件事兩邊都有戲，日期對得上，關鍵的詞兩邊都出現。
import test from "node:test";
import assert from "node:assert/strict";
import { SHARED } from "../src/data/shared.js";
import { EVENT_MAP } from "../src/engine/events.js";
import { twEvent } from "../src/data/events/tw_more.js";
import { cnEvent } from "../src/data/events/cn_view.js";

/** 玩家看得到的所有字：文字層疊上去以後的內文、變體、第二次以後的寫法和結果。 */
const words = (e) => [e.title, e.text, ...(e.textVariants ?? []).map((v) => v.text), ...(e.again ?? []), ...e.choices.flatMap((c) => [c.label, c.out, c.hot, ...(c.outs ?? []), ...(c.later ?? []).map((l) => l.text), ...(c.cases ?? []).flatMap((x) => [x.out, ...(x.later ?? []).map((l) => l.text)])])].flat(3).filter(Boolean).join("\n");
const q = (t) => { const [y, n] = t.split("-").map(Number); return y * 4 + n; };

test("共用年表：兩邊的場次都存在，鍵不重複", () => {
  assert.equal(new Set(SHARED.map((x) => x.key)).size, SHARED.length);
  for (const x of SHARED) {
    for (const id of [...x.tw, ...x.cn]) assert.ok(EVENT_MAP[id], `${x.key}：找不到 ${id}`);
    for (const id of x.cn) assert.ok(EVENT_MAP[id].cn, `${x.key}：${id} 不是中國開局的場次`);
    assert.ok(x.facts.length, `${x.key}：沒有寫共同的事實`);
  }
});

test("共用年表：關鍵的詞在兩邊的文字裡都出現", () => {
  const miss = [];
  for (const x of SHARED) for (const [side, view] of [["tw", twEvent], ["cn", cnEvent]]) {
    const t = x[side].map((id) => words(view(EVENT_MAP[id]))).join("\n");
    for (const f of x.facts) if (!t.includes(f)) miss.push(`${x.key}（${side === "tw" ? "台灣" : "中國"}）：${f}`);
  }
  assert.deepEqual(miss, []);
});

test("共用年表：中國開局的場次落在年表的時間裡", () => {
  for (const x of SHARED) for (const id of x.cn) {
    const c = EVENT_MAP[id].cn;
    if (c.war || c.postwar) { assert.ok(!x.when, `${x.key}：戰時的場次跟著戰事走，不寫年份`); continue; }
    if (c.from) assert.ok(q(c.from) >= q(x.when[0]) && q(c.from) <= q(x.when[1]), `${x.key}：${id} 從 ${c.from} 開始，不在 ${x.when.join("～")}`);
    if (c.to) assert.ok(q(c.to) <= q(x.when[1]), `${x.key}：${id} 到 ${c.to}，超過 ${x.when[1]}`);
  }
});

test("共用年表：台北怎麼選，對得到台灣那一場的選項", () => {
  for (const x of SHARED.filter((y) => y.did)) {
    const keys = Object.keys(x.how).sort();
    for (const p of ["hc", "ca", "xs"]) assert.deepEqual(Object.keys(x.did[p]).sort(), keys, `${x.key}／${p}`);
    for (const [k, i] of Object.entries(x.how)) assert.ok(EVENT_MAP[x.tw[0]].choices[i], `${x.key}：${k} 對不到第 ${i + 1} 個選項`);
  }
});
