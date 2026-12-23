import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, actionStatus, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, proposeBill, setIntelAlloc, changeDoctrine, continueAsNewPresident, continueAsCaucusLeader, setForces } from "../src/engine/index.js";
import { endTaiwanTerm } from "../src/engine/endings.js";
import { ACTIONS } from "../src/data/actions.js";
import { ROLES } from "../src/data/roles.js";
import { EVENTS } from "../src/data/events/index.js";
import { powerOf, eventAllowed, can } from "../src/engine/roles.js";
import { eligibleEvents } from "../src/engine/events.js";
import { nowAbs } from "../src/engine/constitution.js";

const EXEC = ["appoint", "military", "procurement", "emergency", "foreign", "bill", "policy", "intel", "sovereignty"];
const asCaucus = (seed) => { const S = createGame({ seed }); endTaiwanTerm(S, "turnover"); continueAsCaucusLeader(S); S.ap = 20; return S; };
const asElect = (seed) => {
  const S = createGame({ seed }); S.politics.president.pending = { party: "ca", termsServed: 1, personNo: 2, startAbs: 9999 };
  S.role = "president_elect"; S.ap = 20; return S; // 敗選不再以新任總統繼續；當選人身分直接設定
};
const drain = (S, seen) => { for (let g = 0; S.pendingEvent && g < 8; g++) { seen.add(S.pendingEvent); resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); } };

test("權限表：非執政身分沒有任何行政權", () => {
  for (const r of ["president_elect", "caucus"]) for (const p of EXEC) assert.ok(!ROLES[r].powers.includes(p), `${r} ${p}`);
  for (const p of EXEC) assert.ok(ROLES.president.powers.includes(p));
});

test("掃描全部行動：行政權類行動在黨團領袖與當選人身分下一律不可用", () => {
  const exec = ACTIONS.filter((a) => EXEC.includes(powerOf(a)) && (!a.countries || a.countries.includes("taiwan")));
  assert.ok(exec.length > 40, `行政權行動 ${exec.length}`);
  for (const mk of [asCaucus, asElect]) {
    const S = mk(90); S.tension = 90; S.phase = "war"; S.wartime = null;
    for (const a of exec) assert.equal(actionStatus(S, a).ok, false, `${a.id}（${powerOf(a)}）`);
  }
  // 抽查使用者回報與相似漏洞
  const C = asCaucus(91);
  for (const id of ["buy_airdef", "ex_annual", "declare_independence", "war_decree_requisition", "war_martial", "coalition_talks", "open_conflict", "dip_usa", "cs_hotline", "bonds"])
    assert.equal(actionStatus(C, id).ok, false, id);
  assert.equal(setForces(C, { air: 1 }).ok, false, "不能調動軍隊");
  { const B = asCaucus(92); B.ap = 6; assert.ok(proposeBill(B, "defense_special_act", 1).ok, "在野可以提委員提案"); assert.equal(B.politics.bill.by, "caucus", "是黨團提案，不是行政院法案"); }
  assert.equal(setIntelAlloc(C, { collection: 1, counter: 1, cyber: 1, vetting: 1 }).ok, false);
  assert.equal(changeDoctrine(C, "tw_pragmatic").ok, false);
  C.phase = "war"; assert.equal(setForces(C, {}, { air: "counter" }).ok, false);
  assert.ok(actionStatus(C, "cc_negotiate").ok && actionStatus(C, "party_mediate").ok && actionStatus(C, "media_policy").ok);
});

test("掃描全部事件：行政事件不會出現在黨團領袖或當選人身上；選後組閣只給執政總統", () => {
  const C = asCaucus(92), E = asElect(93), P = createGame({ seed: 94 });
  const cab = EVENTS.find((e) => e.id === "tw_post_election_cabinet");
  assert.ok(eventAllowed(P, cab) && !eventAllowed(C, cab) && !eventAllowed(E, cab));
  for (const ev of EVENTS) {
    if (eventAllowed(C, ev)) assert.ok(["party", "polling", "opposition"].includes(ev.audience ?? ev.category), `黨團看得到 ${ev.id}`);
    if (eventAllowed(E, ev)) assert.ok(["party", "polling", "transition"].includes(ev.audience ?? ev.category), `當選人看得到 ${ev.id}`);
    if (ev.audience && !ev.roles) assert.ok(!eventAllowed(P, ev), `總統看得到 ${ev.id}`); // trans_handover 跨就職當季，總統也可收到
  }
  // 實跑：黨團模式 24 季，選後組閣等行政事件一次都沒出現，且有在野專屬事件
  const seen = new Set();
  for (let seed = 1; seed <= 6; seed++) { const S = asCaucus(seed); drain(S, seen); for (let i = 0; i < 24 && !S.gameOver; i++) { endTurn(S); drain(S, seen); } }
  for (const id of seen) { const ev = EVENTS.find((e) => e.id === id); assert.ok(["party", "polling", "opposition"].includes(ev.audience ?? ev.category), `黨團遇到 ${id}`); }
  assert.ok(!seen.has("tw_post_election_cabinet"));
  assert.ok(seen.has("opp_party_review") && [...seen].filter((id) => id.startsWith("opp_")).length >= 3, [...seen].join(","));
  assert.ok(eligibleEvents(C).every((e) => eventAllowed(C, e)));
});

test("當選人就職後取得行政權，並出現交接事件", () => {
  const S = createGame({ seed: 95 });
  S.politics.president.pending = { party: "ca", termsServed: 1, personNo: 2, startAbs: nowAbs(S) + 3 };
  endTaiwanTerm(S, "turnover");
  assert.equal(continueAsNewPresident(S).ok, false, "本黨敗選不能以新任總統繼續");
  assert.ok(continueAsCaucusLeader(S).ok); assert.equal(S.role, "caucus");
  S.role = "president_elect"; S.caucus = null; // 當選人（例如黨團領袖獲提名勝選）就職前沒有行政權
  assert.equal(S.role, "president_elect"); assert.ok(!can(S, "appoint"));
  const seen = new Set(); drain(S, seen);
  assert.ok(S.politics.president.pending);
  endTurn(S); drain(S, seen);
  assert.equal(S.role, "president"); assert.ok(can(S, "appoint"));
  assert.ok(seen.has("trans_handover") || S.log.some((l) => l.includes("就職")));
});
