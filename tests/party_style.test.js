import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, actionStatus, endTurn, resolveEvent, getPendingEvent, choiceViews } from "../src/engine/index.js";
import { ACTIONS } from "../src/data/actions.js";
import { EVENTS } from "../src/data/events/index.js";
import { PARTY_STYLES, GOVERNING_PARTIES } from "../src/data/party_styles.js";
import { actionCost } from "../src/engine/actions.js";
import { stalemateScore } from "../src/engine/endings.js";
import { handoverBrief, startHandover } from "../src/engine/party_style.js";

/** 各黨執政的局面：藍、白從在野開局，這裡直接讓該黨就任，檢查執政風格。 */
const govern = (seed, p) => { const S = createGame({ seed, party: p }); if (S.role === "caucus") { S.role = "president"; S.caucus = null; S.politics.presidentParty = p; startHandover(S); } return S; };

test("每個可執政政黨至少 3 個專屬行動與 3 個專屬事件", () => {
  for (const p of GOVERNING_PARTIES) {
    assert.ok(ACTIONS.filter((a) => a.party === p).length >= 3, p);
    assert.ok(EVENTS.filter((e) => e.party === p).length >= 3, p);
  }
});

test("換黨：行動清單、封鎖、代價與評分不同；開局有交接簡報", () => {
  const G = Object.fromEntries(GOVERNING_PARTIES.map((p) => { const S = govern(7, p); S.ap = 20; return [p, S]; }));
  for (const p of GOVERNING_PARTIES) {
    const S = G[p];
    assert.equal(S.politics.presidentParty, p);
    assert.equal(S.handover, p); assert.ok(handoverBrief(S).title.includes(PARTY_STYLES[p].title.slice(0, 3)));
    for (const a of ACTIONS.filter((x) => x.party)) assert.equal(actionStatus(S, a).ok, a.party === p ? true : false, `${p} ${a.id}`);
  }
  assert.equal(actionStatus(G.hc, "accept_unification").ok, false);
  assert.equal(actionStatus(G.ca, "declare_independence").ok, false);
  assert.ok(actionCost(ACTIONS.find((a) => a.id === "cs_exchange"), G.hc) > actionCost(ACTIONS.find((a) => a.id === "cs_exchange"), G.ca));
  assert.ok(actionCost(ACTIONS.find((a) => a.id === "buy_seaair"), G.ca) > actionCost(ACTIONS.find((a) => a.id === "buy_seaair"), G.hc));
  // 同樣的國情，各黨評分不同
  for (const S of Object.values(G)) Object.assign(country(S), { readiness: 80, gdp: 30, trade: 30, approval: 50, legitimacy: 50, stability: 50 });
  assert.ok(stalemateScore(G.hc) > stalemateScore(G.ca));
});

test("各黨事件池不同：只會遇到本黨專屬事件", () => {
  for (const p of GOVERNING_PARTIES) {
    const seen = new Set();
    for (let seed = 1; seed <= 20 && ![...seen].some((id) => EVENTS.find((e) => e.id === id)?.party); seed++) { // 黨專屬事件稀少：跑到遇到為止（最多 20 局）
      const S = govern(seed, p);
      for (let i = 0; i < 28 && !S.gameOver; i++) {
        endTurn(S);
        for (let g = 0; S.pendingEvent && g < 12; g++) { seen.add(S.pendingEvent); resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); }
      }
    }
    const own = [...seen].map((id) => EVENTS.find((e) => e.id === id)).filter((e) => e.party);
    assert.ok(own.every((e) => e.party === p), `${p}: ${own.map((e) => e.id)}`);
    assert.ok(own.length >= 1, `${p} 沒遇到本黨事件`);
  }
});
