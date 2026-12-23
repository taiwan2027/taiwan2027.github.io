import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, nextQuarter, serialize, deserialize, resolveEvent, getPendingEvent, choiceViews } from "../src/engine/index.js";
import { appoint, dismiss, appointPrice, cabFree, statecraftTick, cabinetMissing, cabinetGate, openCabinetWindow, dismissPrice } from "../src/engine/statecraft.js";
import { applyEffects } from "../src/engine/state.js";
import { ADVISORS, SLOTS, appointCost } from "../src/data/advisors.js";

const tw = (seed) => createGame({ seed, player: "taiwan" });
const firstOf = (slot) => ADVISORS.find((a) => a.country === "taiwan" && a.slot === slot);

test("第一季組閣免費；之後撤換要花政治資本", () => {
  const S = tw(1), c = country(S), pc = c.pc, a = firstOf("defense");
  assert.ok(cabFree(S));
  assert.ok(appoint(S, a.id).ok);
  assert.equal(c.pc, pc, "組閣期不花政治資本");
  S.turn = 2;
  const b = ADVISORS.find((x) => x.country === "taiwan" && x.slot === "defense" && x.id !== a.id);
  assert.equal(appointPrice(S, b), appointCost(b));
});

test("組閣期結束還出缺的職位由黨部補上", () => {
  const S = tw(2), c = country(S);
  assert.ok(endTurn(S).ok);
  assert.ok(Object.values(c.cabinet).every(Boolean), JSON.stringify(c.cabinet));
});

test("黨內會要求換閣員，接受就換上黨推薦的人選", () => {
  const S = tw(3), c = country(S);
  assert.ok(endTurn(S).ok);
  while (S.pendingEvent) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index);
  c.approval = 20;
  let got = false;
  for (let i = 0; i < 40 && !got; i++) { S.turn++; statecraftTick(S); got = S.countries.taiwan.mem.queue.some((q) => q.event === "party_cab_demand"); }
  assert.ok(got, "民調低時黨內會提出要求");
  const slot = c.leaker, before = c.cabinet[slot];
  S.pendingEvent = "party_cab_demand";
  assert.ok(resolveEvent(S, 0).ok);
  assert.ok(c.cabinet[slot] && c.cabinet[slot] !== before, "換成另一位");
});

test("執政第一季：內閣選完才能結束本季，選人不花資源", () => {
  const S = tw(4), c = country(S); c.pc = 0; S.ap = 0; c.budget = 1;
  const before = [c.budget, S.ap];
  const no = nextQuarter(S);
  assert.equal(no.ok, false); assert.equal(S.turn, 1);
  assert.match(no.message, /0／5.*國防、外交、財經、情報、政務/);
  const slots = Object.keys(SLOTS);
  slots.forEach((slot, i) => { assert.equal(cabinetMissing(S).length, 5 - i); assert.ok(appoint(S, firstOf(slot).id).ok, slot); });
  assert.deepEqual([c.pc, S.ap, c.budget], [0, before[1], before[0]]);
  assert.ok(cabinetGate(S).ok);
  dismiss(S, "intel"); assert.match(nextQuarter(S).message, /4／5，還缺情報/);
  const L = deserialize(serialize(S)); assert.deepEqual(cabinetMissing(L), ["intel"], "存檔停在第一季可以接著選");
  assert.ok(appoint(L, firstOf("intel").id).ok); assert.ok(nextQuarter(L).ok); assert.equal(L.turn, 2);
});

test("在野與中國玩家不擋；勝選就職的第一季會擋", () => {
  for (const party of ["ca", "xs"]) { const S = createGame({ seed: 5, player: "taiwan", party }); assert.ok(nextQuarter(S).ok, party); }
  assert.ok(nextQuarter(createGame({ seed: 5, player: "china" })).ok);
  const S = tw(6); S.turn = 9; S.role = "caucus"; S.caucus = { party: "hc", nominee: true };
  assert.deepEqual(cabinetMissing(S), []);
  S.role = "president"; openCabinetWindow(S);
  assert.equal(nextQuarter(S).ok, false); assert.equal(S.turn, 9);
  S.role = "president_elect"; assert.deepEqual(cabinetMissing(S), [], "當選人還沒有任命權");
});

test("任期中的空缺：當季補上才能結束，補缺免費，剛離任的人不能馬上回來", () => {
  const S = tw(7), c = country(S);
  for (const slot of Object.keys(SLOTS)) appoint(S, firstOf(slot).id);
  S.turn = 6; c.pc = 0; S.ap = 0;
  assert.equal(dismiss(S, "intel").ok, false, "免職要花政治資本");
  c.leaker = "intel"; applyEffects(S, { "cabinet.fire": 1 }); // 事件造成的離任
  const L = deserialize(serialize(S)), k = country(L);
  assert.deepEqual(cabinetMissing(L), ["intel"]);
  assert.match(nextQuarter(L).message, /內閣出缺：情報/); assert.equal(L.turn, 6);
  assert.equal(appoint(L, firstOf("intel").id).ok, false, "剛離任");
  const others = ADVISORS.filter((a) => a.country === "taiwan" && a.slot === "intel" && a.id !== firstOf("intel").id);
  assert.ok(others.length >= 2); assert.equal(k.pc, 0);
  assert.ok(appoint(L, others[0].id).ok); assert.equal(k.pc, 0); assert.equal(L.ap, 0);
  assert.ok(nextQuarter(L).ok); assert.equal(L.turn, 7);
  const old = deserialize(serialize(S)); delete country(old).cabOut; country(old).cabinet.chief = null; // 舊存檔：早就有空缺
  assert.deepEqual(cabinetMissing(old), ["intel", "chief"]);
  for (const slot of cabinetMissing(old)) assert.ok(appoint(old, firstOf(slot).id).ok);
  assert.ok(nextQuarter(old).ok);
  const R = tw(8); for (const slot of Object.keys(SLOTS)) appoint(R, firstOf(slot).id);
  R.turn = 6; country(R).pc = 30;
  assert.equal(dismissPrice(R), Math.max(...ADVISORS.map(appointCost)), "先免職再補人不會比直接撤換便宜");
  assert.ok(dismiss(R, "chief").ok); assert.equal(country(R).pc, 30 - dismissPrice(R));
  R.role = "caucus"; assert.deepEqual(cabinetMissing(R), []);
});
