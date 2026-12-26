// 那一頭：每季一、兩句海峽另一邊的人在做什麼。只給畫面看，不改數值、不動亂數。
import test from "node:test";
import assert from "node:assert/strict";
import { SERIAL } from "../src/data/serial.js";
import { SERIAL_MAX, serialTick, serialView } from "../src/engine/serial.js";
import { EVENT_MAP } from "../src/engine/events.js";
import { mem } from "../src/engine/state.js";
import { createGame, endTurn, resolveEvent, getPendingEvent, choiceViews, serialize, deserialize } from "../src/engine/index.js";

const BANNED = /習近平|賴清德|川普|拜登|石破|高市|民進黨|國民黨|民眾黨|共產黨中央|用印|座標|經緯|—/;
const OPENINGS = [{ player: "china" }, { party: "hc" }, { party: "ca" }, { party: "xs" }];
const yq = (t) => { const [y, q] = t.split("-").map(Number); return y * 4 + q; };

/** 一路玩到底：每件事都選第一個能選的。 */
function play(opening, seed, each) {
  const S = createGame({ ...opening, seed });
  each(S);
  for (let i = 0; i < 56 && !S.gameOver; i++) {
    if (!endTurn(S).ok) break;
    if (S.gameOver) break;
    each(S);
    for (let g = 0; S.pendingEvent && g < 12; g++) {
      const k = choiceViews(S, getPendingEvent(S)).findIndex((v) => !v.locked && !v.disabled);
      if (!resolveEvent(S, (i + seed) % 2 && k === 0 ? 1 : Math.max(k, 0)).ok && !resolveEvent(S, Math.max(k, 0)).ok) break;
    }
  }
  return S;
}

test("那一頭：每一句的格式都對，兩邊的句子不重複", () => {
  for (const [side, rows] of Object.entries(SERIAL)) {
    assert.equal(new Set(rows.map((x) => x.id)).size, rows.length, `${side} 的代號重複`);
    assert.equal(new Set(rows.map((x) => x.text)).size, rows.length, `${side} 有重複的句子`);
    for (const x of rows) {
      assert.ok(x.at && x.at.length <= 12, `${x.id} 的地方太長：${x.at}`);
      assert.ok(x.text.length >= 12 && x.text.length <= 80, `${x.id} 長度 ${x.text.length}：${x.text}`);
      assert.ok(!BANNED.test(x.at + x.text), `${x.id}：${x.text}`);
      assert.ok(/[。？！」]$/.test(x.text), `${x.id} 沒有收尾：${x.text}`);
      assert.ok(x.ev || x.war || x.block || x.after || (x.from && x.to), `${x.id} 沒有寫什麼時候出現`);
      if (x.from) assert.ok(yq(x.from) <= yq(x.to) && yq(x.from) >= yq("2027-1") && yq(x.to) <= yq("2040-4"), `${x.id} 的時間不對`);
    }
  }
});

test("那一頭：回應的句子對得到真的事件和選項，而且是這一邊玩得到的事", () => {
  for (const [side, rows] of Object.entries(SERIAL)) for (const x of rows.filter((r) => r.ev)) {
    for (const id of x.ev) {
      const e = EVENT_MAP[id];
      assert.ok(e, `${x.id}：沒有 ${id}`);
      if (side === "taiwan") assert.ok(!e.cn, `${x.id}：${id} 是中國開局的事`);
      for (const p of x.pick ?? []) assert.ok(e.choices[p], `${x.id}：${id} 沒有第 ${p + 1} 個選項`);
    }
  }
});

test("那一頭：每季最多兩句，不重複；太平的時候一定有", () => {
  for (const o of OPENINGS) for (const seed of [3, 8]) {
    const seen = new Set(); let empty = 0, turns = 0;
    play(o, seed, (S) => {
      const v = serialView(S); turns++;
      assert.ok(v.length <= SERIAL_MAX);
      for (const x of v) { assert.ok(!seen.has(x.text), `重複：${x.text}`); seen.add(x.text); assert.ok(x.at && x.text); }
      if (!v.length) { empty++; assert.ok(["war", "blockade"].includes(S.phase) || S.wartime.truceAt != null, `${JSON.stringify(o)} ${S.year} 年 ${S.month} 月沒有句子`); }
    });
    assert.ok(empty <= Math.max(2, turns * 0.15), `${JSON.stringify(o)}：${turns} 季有 ${empty} 季沒有句子`);
  }
});

test("那一頭：就算沒有任何事可以回應，56 季也都有一句（打過仗的局也一樣）", () => {
  for (const o of OPENINGS) for (const fought of [false, true]) for (const seed of [1, 2, 3]) {
    const S = createGame({ ...o, seed });
    if (fought) mem(S).flags.fought = 1;
    for (let i = 1; i < 56; i++) {
      S.turn++; S.month += 3; if (S.month > 12) { S.month -= 12; S.year++; }
      serialTick(S);
      assert.ok(serialView(S).length, `${JSON.stringify(o)} ${S.year} 年第 ${Math.ceil(S.month / 3)} 季沒有句子`);
    }
  }
});

test("那一頭：只寫自己的紀錄，不改數值、不動亂數", () => {
  for (const o of OPENINGS) {
    const S = createGame({ ...o, seed: 5 });
    for (let i = 0; i < 4; i++) { endTurn(S); while (S.pendingEvent && resolveEvent(S, 0).ok); }
    const strip = (x) => { const c = JSON.parse(JSON.stringify(x)); delete c.serial; return JSON.stringify(c); };
    const before = strip(S);
    serialTick(S);
    assert.equal(strip(S), before);
  }
});

test("那一頭：上一季的決定會傳到對岸，註明是哪一件事", () => {
  const S = createGame({ player: "china", seed: 1 });
  const row = SERIAL.china.find((x) => x.ev && x.pick && !x.if.length);
  mem(S).seen[row.ev[0]] = { turn: S.turn - 1, choice: row.pick[0] };
  serialTick(S);
  const hit = serialView(S).find((x) => x.text === row.text);
  assert.equal(hit?.by, EVENT_MAP[row.ev[0]].title);
});

test("那一頭：舊存檔沒有這個欄位也讀得進來，下一季就會有", () => {
  for (const o of OPENINGS) {
    const S = createGame({ ...o, seed: 2 }), raw = JSON.parse(serialize(S));
    delete (raw.state ?? raw).serial;
    const T = deserialize(JSON.stringify(raw));
    assert.ok(T, "讀不進來");
    assert.deepEqual(serialView(T), []);
    serialTick(T);
    assert.ok(serialView(T).length >= 1);
    const U = deserialize(serialize(T));
    assert.deepEqual(serialView(U), serialView(T));
  }
});

test("那一頭：台灣換總統，第一次和之後的說法不同，都只在換人的那一年", () => {
  const rows = SERIAL.china.filter((x) => x.swap), when = (no, from) => {
    const S = createGame({ player: "china", seed: 6 }); Object.assign(S, { year: 2032, month: 4 }); Object.assign(S.cn.tw, { no, from });
    for (const x of SERIAL.china) if (!x.swap) S.serial.seen[x.id] = 1; // 只剩換總統的那幾句
    serialTick(S); return serialView(S).map((x) => x.text);
  };
  assert.equal(rows.length, 2);
  assert.deepEqual(when(1, 2024), []); assert.deepEqual(when(2, 2028), []);
  assert.deepEqual(when(2, 2032), [rows[0].text]); assert.deepEqual(when(3, 2032), [rows[1].text]);
});
