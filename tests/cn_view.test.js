// 中國開局看到的舊事件：每一件都有中國的說法，每個選項都有結果與代價，不出現台灣那一邊的字句。
import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT_MAP, passesCommonFilters, isBriefOnly, eventText, titleOf } from "../src/engine/events.js";
import { createGame, endTurn, getPendingEvent, choiceViews, resolveEvent } from "../src/engine/index.js";
import { mem, quarterOf } from "../src/engine/state.js";
import { cnEvent, CN_VIEW, CN_SKIP } from "../src/data/events/cn_view.js";

const OLD = Object.values(EVENT_MAP).filter((e) => (!e.countries || e.countries.includes("china")) && !e.cn);
const VIEWS = OLD.filter((e) => !CN_SKIP.has(e.id));
const plain = (t) => t.replace(/\{(warReport|minister|tp)\}/g, "").replace(/\s+/g, "");

test("中國玩家看得到的舊事件，全部有中國的說法", () => {
  assert.deepEqual(VIEWS.filter((e) => !CN_VIEW[e.id]).map((e) => e.id), []);
  assert.deepEqual(Object.keys(CN_VIEW).filter((id) => !EVENT_MAP[id]), [], "說法指到不存在的事件");
  for (const id of Object.keys(CN_VIEW)) assert.ok(!CN_SKIP.has(id), `${id} 已經不出場，不用再寫說法`);
});

test("每個選項有結果、至少兩項影響、至少一項代價；內文不超過 150 字", () => {
  const up = /^(tension|debt|fisc\.localDebt|cn\.W|ally\..+\.(sanction|pressure|commit))$/;
  for (const e of VIEWS.map(cnEvent)) {
    for (const t of [e.text, ...(e.textVariants ?? []).map((v) => v.text), ...(e.again ?? [])]) assert.ok(plain(t).length <= 150, `${e.id} 內文 ${plain(t).length} 字`);
    if (e.ask && !e.ask.length) { assert.ok(e.briefs.length, e.id); continue; }
    e.choices.forEach((c, i) => {
      const at = `${e.id} 第 ${i + 1} 個選項「${c.label}」`, f = Object.entries(c.effects).filter(([, d]) => d);
      assert.ok(c.out, `${at}沒有寫結果`);
      assert.ok(f.length >= 2, `${at}影響不到兩項`);
      assert.ok(f.some(([k, d]) => k.startsWith("spirit.") || (up.test(k) ? d > 0 : d < 0)) || c.requires || c.random || c.acts, `${at}全是好處`);
    });
  }
});

test("不出現台灣那一邊的字句、人物旁白與印記", () => {
  const no = /閣員|內閣|朝野|執政黨|溫季真|登記簿|黃振宇|芒果縣長|國安會|用印|—/;
  for (const ev of VIEWS) {
    const e = cnEvent(ev), all = [e.title, e.text, ...(e.textVariants ?? []).map((v) => v.text), ...(e.again ?? []), ...(e.briefs ?? []), ...e.choices.flatMap((c) => [c.label, c.out, ...(c.cases ?? []).map((x) => x.out), ...(c.later ?? []).map((x) => x.text)])].filter(Boolean).join("\n");
    assert.ok(!no.test(all), `${e.id}：${all.match(no)?.[0]}`);
    assert.equal(e.chainOpen, undefined, e.id);
    assert.equal(e.recall, undefined, e.id);
    for (const c of e.choices) for (const m of c.marks ?? []) assert.match(m, /^c_/, `${e.id} 的印記 ${m} 是台灣那一邊的`);
    for (const c of e.choices) for (const k of Object.keys(c.effects)) assert.ok(!/^(opinion|story|vote|us)\.|^relations\.china$/.test(k), `${e.id} 的影響 ${k} 不適用中國玩家`);
  }
});

test("只有台灣才說得通的事，中國玩家不會遇到；台灣玩家看到的版本不變", () => {
  const S = createGame({ seed: 5, player: "china" });
  for (const id of CN_SKIP) { assert.ok(EVENT_MAP[id], id); assert.equal(passesCommonFilters(S, EVENT_MAP[id]), false, id); }
  const T = createGame({ seed: 5, player: "taiwan" });
  assert.match(eventText(T, EVENT_MAP.main_c1_open), /新政府上路/);
  assert.match(eventText(S, cnEvent(EVENT_MAP.main_c1_open)), /鞏德全/);
});

test("年度會議：只有寫了新戲的那幾年要開會決定，其餘寫成一行紀錄", () => {
  const S = createGame({ seed: 6, player: "china" }), ask = (id, year) => { S.year = year; return !isBriefOnly(S, EVENT_MAP[id]); };
  assert.equal(ask("cn_two_sessions", 2028), true); assert.equal(ask("cn_two_sessions", 2029), false);
  assert.equal(ask("cn_party_congress", 2032), false, "黨代表大會由主線的場次演");
  for (const e of VIEWS.map(cnEvent).filter((x) => x.ask?.length)) for (const y of e.ask) {
    S.year = y;
    assert.notEqual(eventText(S, e), undefined, `${e.id} ${y}`);
  }
});

test("同一個晚上的下一幕：跟著領頭那一場在同一季演，不會自己先出場", () => {
  const pairs = Object.values(EVENT_MAP).filter((e) => e.cn?.with).map((e) => [e.id, e.cn.with]);
  assert.ok(pairs.length >= 2);
  for (const [id, lead] of pairs) { assert.ok(EVENT_MAP[lead]?.cn, `${id} 跟著不存在的 ${lead}`); assert.ok(!EVENT_MAP[lead].cn.with, `${lead} 自己也跟著別人`); }
  let met = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const S = createGame({ seed, player: "china" });
    for (let i = 0; i < 40 && !S.gameOver; i++) {
      assert.ok(endTurn(S).ok);
      for (let g = 0; S.pendingEvent && g < 12; g++) { const v = choiceViews(S, getPendingEvent(S)).filter((x) => x.available); resolveEvent(S, v[(i + g) % v.length].index); }
    }
    for (const [id, lead] of pairs) { const a = mem(S).seen[id], b = mem(S).seen[lead]; if (a) { met++; assert.equal(a.turn, b?.turn, `第 ${seed} 局：${id} 跟 ${lead} 不在同一季`); } }
  }
  assert.ok(met >= 3, `只遇到 ${met} 次`);
});

test("同一件事再來一次：標題、內文、每個選項的結果，三個的次數對齊", () => {
  const people = /秦衛東|嚴可欣|駱榮華|鞏德全|黎正川|卜敏|聶立冬|蘇懷遠|周明遠/; // 人會退休，標題不寫名字
  const list = VIEWS.map(cnEvent).filter((e) => e.again);
  assert.ok(list.length >= 95, `只有 ${list.length} 件`);
  for (const e of list) {
    assert.equal(e.titles?.length, e.again.length, `${e.id} 標題的次數`);
    assert.equal(new Set([e.title, ...e.titles]).size, e.titles.length + 1, `${e.id} 有兩次用了同一個標題`);
    for (const t of e.titles) { assert.ok([...t].length <= 14, `${e.id}〈${t}〉太長`); assert.ok(!people.test(t), `${e.id}〈${t}〉寫了人名`); }
    e.choices.forEach((c) => {
      assert.equal(c.outs?.length, e.again.length, `${e.id}「${c.label}」結果的次數`);
      assert.ok(!c.outs.includes(c.out), `${e.id}「${c.label}」第二次的結果和第一次一樣`);
    });
  }
  for (const e of VIEWS.map(cnEvent).filter((x) => !x.again)) assert.ok(!e.titles && e.choices.every((c) => !c.outs), `${e.id} 有標題或結果，沒有內文`);
});

test("第二次演：標題、內文、結果都換成第二次的，紀錄裡也用當時的標題；寫法演完就不再出現", () => {
  const S = createGame({ seed: 8, player: "china" }), ev = EVENT_MAP.cn_war_economy, v = cnEvent(ev), said = [];
  S.phase = "war"; S.wartime = { lanes: 50, supply: 5, intl: 50, will: 60, enemy: 60, warTurns: 1, report: "", chosen: {} };
  for (let n = 0; n <= v.again.length; n++) {
    S.pendingEvent = ev.id; S.turn += 4;
    const now = getPendingEvent(S);
    assert.equal(now.title, n ? v.titles[n - 1] : v.title);
    assert.ok(eventText(S, now).includes((n ? v.again[n - 1] : v.text).replace("{warReport}", "").slice(0, 8)), `第 ${n + 1} 次的內文`);
    const r = resolveEvent(S, 1); said.push(r.outcomeText);
    assert.ok(r.outcomeText.includes(n ? v.choices[1].outs[n - 1] : v.choices[1].out), `第 ${n + 1} 次的結果`);
    assert.equal(titleOf(S, ev.id), now.title, "日後提到這件事，用當時的標題");
  }
  assert.equal(new Set(said).size, v.again.length + 1);
  S.turn += 40;
  assert.equal(passesCommonFilters(S, ev), false, "每一種寫法都演過了");
});

test("年度會議只在當季開；同一局裡，一件事不會演得比它的寫法還多次", () => {
  let met = 0;
  for (let seed = 21; seed <= 26; seed++) {
    const S = createGame({ seed, player: "china" });
    for (let i = 0; i < 56 && !S.gameOver; i++) {
      assert.ok(endTurn(S).ok);
      for (let g = 0; S.pendingEvent && g < 12; g++) {
        const ev = EVENT_MAP[S.pendingEvent];
        if (ev.category === "calendar") { met++; assert.equal(quarterOf(ev.schedule.month), quarterOf(S.month), `${S.year} 年第 ${quarterOf(S.month)} 季開了〈${cnEvent(ev).title}〉`); }
        const v = choiceViews(S, getPendingEvent(S)).filter((x) => x.available); resolveEvent(S, v[(i + g) % v.length].index);
      }
    }
    for (const [id, n] of Object.entries(mem(S).times)) {
      const e = EVENT_MAP[id]; if (e.cn || e.schedule || e.engineQueued || (!e.weight && !e.warPool)) continue;
      assert.ok(n <= 1 + (cnEvent(e).again?.length ?? 0), `第 ${seed} 局：${id} 演了 ${n} 次`);
    }
  }
  assert.ok(met >= 40, `只遇到 ${met} 場年度會議`);
});

test("打起來以後才第一次演到的平常事，內文和結果換成戰時的說法；第二次照原來的順序", () => {
  for (const id of ["public_spending_demand", "cn_central_local_gap", "main_c3_open"]) {
    const S = createGame({ player: "china", seed: 4 }), calm = eventText(S, cnEvent(EVENT_MAP[id]));
    S.phase = "war";
    const hot = eventText(S, cnEvent(EVENT_MAP[id]));
    assert.notEqual(hot, calm, `${id} 打仗時還是平常的說法`);
    if (id === "main_c3_open") continue; // 這一章只開一次
    mem(S).seen[id] = { turn: 1, choice: 0 }; (mem(S).times ??= {})[id] = 1;
    assert.ok(![hot, calm].includes(eventText(S, cnEvent(EVENT_MAP[id]))), `${id} 第二次沒有換`);
  }
});

test("旁白叫玩家「你」；「您」只出現在別人說的話裡（引號內，或他說、問、寫的那一句）", () => {
  const out = (t) => { let d = 0, s = ""; for (const ch of t) { if ("「『〈《".includes(ch)) d++; if (!d) s += ch; if ("」』〉》".includes(ch)) d = Math.max(0, d - 1); } return s; };
  const walk = (x, at, f) => { if (typeof x === "string") f(at, x); else if (Array.isArray(x)) x.forEach((y) => walk(y, at, f)); else if (x && typeof x === "object") for (const [k, y] of Object.entries(x)) if (!["label", "if", "id", "category", "marks"].includes(k)) walk(y, at, f); };
  for (const e of Object.values(EVENT_MAP).filter((x) => (!x.countries || x.countries.includes("china")) && !CN_SKIP.has(x.id)).map(cnEvent))
    walk({ text: e.text, v: e.textVariants, again: e.again, choices: e.choices, briefs: e.briefs }, e.id, (at, t) => { for (const s of out(t).split(/[。！？\n]/)) assert.ok(!s.includes("您") || /[說問寫講過]|告訴|回覆/.test(s) || /[說問寫講][：，]?[^。]*$/.test(out(t).split(s)[0]), `${at}：${s}`); });
});
