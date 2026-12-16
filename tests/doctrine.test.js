import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, performAction, actionCost, actionStatus, endTurn, changeDoctrine, serialize, deserialize } from "../src/engine/index.js";
import { DOCTRINES, DOCTRINE_MAP, doctrinesFor } from "../src/data/doctrines.js";
import { ACTIONS } from "../src/data/actions.js";
import { CATEGORY_LABELS } from "../src/data/labels.js";
import { PARTIES } from "../src/data/politics.js";
import { eventWeight, EVENT_MAP } from "../src/engine/events.js";
import { alignment } from "../src/engine/politics.js";

const match = (p, id) => (p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p === id);

test("路線資料：台灣與中國各 4 條；三大領域標籤齊全；boost／costly 對得到行動；事件分類與政黨 id 合法", () => {
  assert.equal(doctrinesFor("taiwan").length, 4); assert.equal(doctrinesFor("china").length, 4);
  for (const d of DOCTRINES) {
    for (const k of ["diplomacy", "military", "economy"]) assert.ok(d.tags[k], `${d.id}.${k}`);
    for (const p of [...d.boost, ...d.costly]) assert.ok(ACTIONS.some((a) => match(p, a.id) && (!a.countries || a.countries.includes(d.country))), `${d.id} ${p}`);
    assert.ok(!d.boost.some((p) => d.costly.includes(p)), d.id);
    for (const c of Object.keys(d.eventMods)) assert.ok(c in CATEGORY_LABELS, `${d.id} ${c}`);
    for (const p of Object.keys(d.partyBias)) assert.ok(PARTIES[p], `${d.id} ${p}`);
    for (const v of Object.values(d.start)) assert.ok(Number.isInteger(v) && Math.abs(v) <= 8, d.id);
  }
});

test("開局路線套用起始效果；加成行動效果 ×1.5；不合路線的行動多 1 點", () => {
  const A = createGame({ seed: 70 }), B = createGame({ seed: 70, doctrine: "tw_us_defense" });
  assert.equal(country(B).relations.usa, country(A).relations.usa + 8);
  assert.equal(actionCost(ACTIONS.find((a) => a.id === "cs_hotline"), B), actionCost(ACTIONS.find((a) => a.id === "cs_hotline"), A) + 1);
  const r0 = country(A).relations.usa, r1 = country(B).relations.usa;
  performAction(A, "dip_usa"); performAction(B, "dip_usa");
  assert.ok(country(B).relations.usa - r1 >= country(A).relations.usa - r0, "加成不會更弱");
  assert.equal(createGame({ seed: 1, doctrine: "cn_hardline" }).doctrine, null, "台灣不能選中國路線");
});

test("路線影響事件權重與政黨態度", () => {
  const A = createGame({ seed: 71 }), B = createGame({ seed: 71, doctrine: "tw_pragmatic" });
  const ev = Object.values(EVENT_MAP).find((e) => e.category === "crisis" && (e.weight ?? 1) > 0);
  assert.ok(eventWeight(B, ev) < eventWeight(A, ev));
  assert.ok(alignment(B, "ca") > alignment(A, "ca"));
});

test("調整路線：2 季冷卻、2 點、合法性代價；存檔往返", () => {
  const S = createGame({ seed: 72, doctrine: "tw_economy_first" });
  assert.equal(changeDoctrine(S, "tw_deterrence").ok, false, "冷卻中");
  endTurn(S); S.pendingEvent = null; endTurn(S); S.pendingEvent = null; S.ap = 6;
  const l0 = country(S).legitimacy;
  assert.ok(changeDoctrine(S, "tw_deterrence").ok);
  assert.equal(S.doctrine.id, "tw_deterrence"); assert.equal(S.ap, 4); assert.ok(country(S).legitimacy < l0);
  assert.deepEqual(deserialize(serialize(S)), S);
  assert.ok(DOCTRINE_MAP[S.doctrine.id]);
});
