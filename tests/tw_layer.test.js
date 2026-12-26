// 台灣開局的文字層（src/data/events/tw_more*.js）：資料對得上事件、每次來寫法都不同、戰時有戰時的寫法、中國開局看不到。
import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT_MAP, eventFor, eventText } from "../src/engine/events.js";
import { createGame, resolveEvent } from "../src/engine/index.js";
import { lastRow } from "../src/engine/ledger.js";
import { chainText } from "../src/engine/chains.js";
import { BILLS } from "../src/data/bills.js";
import { mem } from "../src/engine/state.js";
import { TW_MORE, TW_ADD, TW_ECHO, TW_FRESH, twEvent } from "../src/data/events/tw_more.js";
import { TW_BRIEFS } from "../src/data/events/tw_briefs.js";

const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const IDS = [...new Set([...Object.keys(TW_MORE), ...Object.keys(TW_ADD)])];
const BAN = /民進黨|國民黨|民眾黨|—|賬|妳/; // 民調機構的名稱由 no_institution_name.test.js 檢查
const game = (party = "hc", seed = 5) => createGame({ seed, player: "taiwan", party });

test("寫法指到的事件都存在，選項數相符，長度合適，沒有禁用的字", () => {
  assert.ok(IDS.length >= 390, `${IDS.length}`);
  const seen = new Map(), bad = [];
  for (const [id, m] of [...Object.entries(TW_MORE), ...Object.entries(TW_ADD)]) {
    const e = EVENT_MAP[id]; assert.ok(e, `沒有 ${id}`);
    for (const k of ["c", "h", "l", "lt"]) if (m[k]) assert.equal(m[k].length, e.choices.length, `${id}.${k}`);
    for (const k of [...Object.keys(m.cv ?? {}), ...Object.keys(m.lv ?? {})]) assert.ok(e.choices[k], `${id} 沒有第 ${k} 個選項`);
    const texts = [...["text", "again", "hot", "war", "block"].flatMap((k) => list(m[k]).map((t, i) => [`${k}${i}`, t])), ...(m.v ?? []).flatMap((x) => list(x[1]).map((t, i) => [`v.${i}`, t]))].filter((x) => x[1]);
    const outs = [...["c", "h", "lt"].flatMap((k) => (m[k] ?? []).flatMap((x, i) => list(x).map((t, j) => [`${k}${i}.${j}`, t]))), ...Object.entries(m.cv ?? {}).flatMap(([i, x]) => x.flatMap((y) => [...list(y[1]), ...list(y[2])].map((t, j) => [`cv${i}.${j}`, t])))].filter((x) => x[1]);
    for (const [k, t] of texts) { if (t.length > 150) bad.push(`${id}.${k} ${t.length} 字`); if (!/[。？！」：]$/.test(t)) bad.push(`${id}.${k} 沒有收尾`); }
    for (const [k, t] of outs) { if (t.length > 90) bad.push(`${id}.${k} ${t.length} 字`); if (!/[。？！」]$/.test(t)) bad.push(`${id}.${k} 沒有收尾`); }
    for (const [k, t] of [...texts, ...outs]) {
      if (BAN.test(t) || t.includes("用" + "印") || t.includes("政" + "大")) bad.push(`${id}.${k} 有禁用的字`);
      if (seen.has(t) && !(k.startsWith("v.") && seen.get(t) === `${id}.${k}`)) bad.push(`${id}.${k} 和 ${seen.get(t)} 一樣`); // 同一件事的不同處境可以共用同一次的寫法
      seen.set(t, `${id}.${k}`);
    }
    if (m.text || m.again) for (const [i, c] of e.choices.entries()) assert.ok(twEvent(e).choices[i].out || c.random?.length, `${id} 第 ${i + 1} 個選項沒有結果`);
  }
  assert.deepEqual(bad, []);
  for (const [id, m] of Object.entries(TW_ECHO)) for (const i of Object.keys(m)) assert.ok(EVENT_MAP[id]?.choices[i]?.later?.length, `${id} 第 ${i} 個選項沒有日後，卻寫了日後那一句`);
  for (const [id, m] of Object.entries(TW_FRESH)) for (const i of Object.keys(m)) assert.ok(EVENT_MAP[id]?.choices[i], `${id}.${i}`);
  for (const id of Object.keys(TW_BRIEFS)) assert.ok(EVENT_MAP[id], id);
});

/** 讓這件事已經演過 n 次，每次都選 c。 */
const came = (S, id, n, c = 0) => { const m = mem(S); (m.times ??= {})[id] = n; (m.took ??= {})[id] = Object.fromEntries([[c, n]]); m.seen[id] = { turn: S.turn - 1, choice: c }; };

test("第二次、第三次來，內文和第一次不同；同一個選擇的結果也換一句", () => {
  let texts = 0;
  for (const id of IDS) {
    const m = TW_MORE[id] ?? {}, a = TW_ADD[id] ?? {}, n = (m.again?.length ?? 0) + (a.again?.length ?? 0); if (!n) continue;
    const S = game("hc"); S.turn = 8; S.year = 2029; S.month = 1;
    const at = (k) => { if (k) came(S, id, k); const e = eventFor(S, EVENT_MAP[id]); return eventText(S, e).slice(chainText(S, e)[0].length); }; // 走進來的那一句不算
    const all = Array.from({ length: Math.min(n, 4) + 1 }, (_, k) => at(k));
    assert.equal(new Set(all).size, all.length, `${id} 有兩次寫得一樣`); texts += all.length;
  }
  assert.ok(texts > 500, `${texts}`);
  for (const id of IDS) for (const c of twEvent(EVENT_MAP[id]).choices) if (c.outs?.length) assert.equal(new Set([c.out, ...c.outs]).size, c.outs.length + 1, `${id}「${c.label}」有兩次的結果寫得一樣`);
});

test("圍海或打仗的時候，有戰時寫法的事件用戰時寫法；中國開局看不到這一層", () => {
  const S = game(), C = createGame({ seed: 5, player: "china" }); S.turn = 20; S.year = 2032; let n = 0;
  for (const [id, m] of Object.entries(TW_MORE)) {
    if (EVENT_MAP[id].countries && !EVENT_MAP[id].countries.includes("china")) continue;
    assert.ok(!eventFor(C, EVENT_MAP[id]).layer, `${id} 中國開局看到了台灣的寫法`);
  }
  for (const [id, m] of Object.entries(TW_MORE)) {
    if (!m.hot || (m.v ?? []).length || EVENT_MAP[id].recall) continue;
    S.phase = "war"; const t = eventText(S, eventFor(S, EVENT_MAP[id])); S.phase = "peace";
    const lead = list(m.hot)[0].split("\n")[0].replace(/\{[^}]*\}.*/, "");
    assert.ok(t.includes(lead), `${id} 戰時沒有用戰時寫法：${t.slice(0, 40)}`); n++;
  }
  assert.ok(n > 60, `${n}`);
});

test("在野黨過半：用人數擋案，不占領主席台；登記簿記的是你看到的那個選項", () => {
  const S = game("ca"), ev = EVENT_MAP.opp_gov_bill, own = (n) => { S.politics.ly.seats = { hc: 105 - n, ca: n, xs: 8 }; };
  own(61); let e = eventFor(S, ev);
  assert.match(e.choices[3].label, /人數/); assert.equal(e.choices[3].was, ev.choices[3].label);
  S.politics.bill = { id: BILLS[0].id, clause: 0, strength: 1, stage: "committee", since: S.turn, by: "gov", deals: {}, rev: 0 }; S.pendingEvent = "opp_gov_bill"; const r = resolveEvent(S, 3); assert.ok(r.ok, r.reason);
  assert.ok(r.outcomeText.length > 5); assert.doesNotMatch(r.outcomeText, /你們[^。]*(主席台|折疊床)/);
  assert.deepEqual(lastRow(S, "opp_gov_bill").say, [ev.title, e.choices[3].label]);
  own(40); e = eventFor(S, ev); assert.equal(e.choices[3].label, ev.choices[3].label);
});
