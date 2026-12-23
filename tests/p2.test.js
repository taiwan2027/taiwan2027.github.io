import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, performAction, actionStatus, serialize, deserialize, continueAsNewPresident, continueAfterTerm } from "../src/engine/index.js";
import { proposeBill, billLeaning, BILL_MAP, coalitionChance, continueAsCaucusLeader, roleOf, parliamentView, MEDIA_LIMIT } from "../src/engine/parliament.js";
import { intelMargin, setIntelAlloc, intelView } from "../src/engine/intel.js";
import { extremeBrief, EXTREME } from "../src/engine/extreme.js";
import { endTaiwanTerm } from "../src/engine/endings.js";
import { PARTIES } from "../src/data/politics.js";
import { PARTY_PROFILES } from "../src/data/parties.js";
import { FORCES } from "../src/data/forces.js";

const clear = (S) => { for (let g = 0; S.pendingEvent && g < 8; g++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); };
const step = (S, n = 1) => { for (let i = 0; i < n; i++) { if (S.gameOver?.continuable) continueAfterTerm(S); assert.ok(endTurn(S).ok); clear(S); } };

test("政黨統獨光譜：虛構政黨與真實政黨剖面都有 −2…+2 的統獨值", () => {
  for (const p of Object.values(PARTIES)) for (const k of ["sovereignty", "exchange", "defense", "usRelations"]) assert.ok(Math.abs(p.ideology[k]) <= 2, `${p.id}.${k}`);
  for (const p of Object.values(PARTY_PROFILES)) assert.ok(Number.isInteger(p.axes.sovereignty) && Math.abs(p.axes.sovereignty) <= 2, p.id);
});

test("黨內運作：派系協調提高團結；初選降低團結但增加選舉動能", () => {
  const S = createGame({ seed: 60 });
  const u0 = S.politics.unity;
  assert.ok(performAction(S, "party_mediate").ok);
  assert.equal(S.politics.unity, u0 + 8);
  const b0 = S.politics.campaignBoost;
  assert.ok(performAction(S, "party_primary").ok);
  assert.ok(S.politics.campaignBoost > b0 && S.politics.unity < u0 + 8);
});

test("總統提案：委員會 → 院會表決，兩季內有結果；國防案綠色島嶼黨支持、藍色太陽黨對兩岸監督條例反對", () => {
  const S = createGame({ seed: 61 });
  const def = billLeaning(S, BILL_MAP.defense_special_act, 2), cs = billLeaning(S, BILL_MAP.cross_strait_oversight, 2);
  assert.ok(def.hc > 0 && cs.ca < 0);
  assert.ok(proposeBill(S, "defense_special_act", 1).ok);
  assert.equal(proposeBill(S, "energy_transition", 0).ok, false, "一次只能推一個");
  step(S, 2);
  assert.equal(S.politics.bill, null);
  assert.equal(S.politics.billsDone[0].id, "defense_special_act");
});

test("聯合政府：國會未過半才能組；意識形態越近成功率越高；破裂事件可降級", () => {
  const S = createGame({ seed: 62 });
  assert.ok(actionStatus(S, "coalition_talks").ok);
  const near = coalitionChance(S, "xs", { cabinet: 2, platform: true }), far = coalitionChance(S, "ca", { cabinet: 2, platform: true });
  assert.ok(near > far, `${near} vs ${far}`);
  let formed = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const T = createGame({ seed });
    if (performAction(T, "coalition_talks", { partner: "xs", cabinet: 3, platform: true, premier: true }).ok && T.politics.coalition) formed++;
  }
  assert.ok(formed > 10 && formed < 30, `成立 ${formed}/30`);
  const C = createGame({ seed: 63 });
  C.politics.coalition = { partners: ["xs"], since: 1, terms: {}, stability: 10, consensus: 20 };
  step(C);
  assert.ok(C.log.some((l) => l.includes("聯合政府出現裂痕")) || C.politics.coalition === null || C.countries.taiwan.mem.seen.tw_coalition_breakdown);
});

test("敗選後可轉任國會黨團領袖：身分切換、行政行動停用、黨團行動可用，存檔往返", () => {
  const S = createGame({ seed: 64 });
  endTaiwanTerm(S, "turnover");
  assert.ok(S.gameOver.caucusOption);
  assert.ok(continueAsCaucusLeader(S).ok);
  assert.equal(roleOf(S), "caucus");
  assert.equal(actionStatus(S, "infrastructure").ok, false);
  assert.ok(actionStatus(S, "cc_negotiate").ok);
  const i0 = S.caucus.influence;
  assert.ok(performAction(S, "cc_negotiate").ok);
  assert.equal(S.caucus.influence, i0 + 5);
  step(S, 3);
  assert.ok(S.govBrief && S.govBrief.moves.length === 2, "看得到執政動向簡報");
  assert.deepEqual(deserialize(serialize(S)), S);
  assert.equal(parliamentView(S).role, "caucus");
  // 罷免結局不適用：被罷免的是對手
  for (let i = 0; i < 30 && !S.gameOver; i++) step(S);
  assert.ok(!S.gameOver || !S.gameOver.id.startsWith("tw_term_end"), "黨團領袖不會觸發「任期結束」");
});

test("媒體宣傳：兩季內超過上限會反效果", () => {
  const S = createGame({ seed: 65 });
  S.ap = 20;
  for (let i = 0; i < MEDIA_LIMIT; i++) performAction(S, ["media_policy", "media_relations", "media_intl"][i]);
  const a0 = country(S).approval, l0 = country(S).legitimacy;
  assert.ok(performAction(S, "media_crisis_pr").ok);
  assert.ok(S.log.some((l) => l.includes("宣傳過度")));
  assert.ok(country(S).legitimacy < l0);
  assert.ok(country(S).approval <= a0 + 4);
});

test("軍購：能力等級延遲交付；軍力表只有類型與數量、沒有地點", () => {
  const S = createGame({ seed: 66 });
  const a0 = country(S).cap.airDefense;
  assert.ok(performAction(S, "buy_airdef").ok);
  step(S, 3); assert.equal(country(S).cap.airDefense, a0);
  step(S, 1); assert.equal(country(S).cap.airDefense, a0 + 1);
  const text = JSON.stringify(FORCES);
  assert.ok(!/[0-9]+\.[0-9]+°|經度|緯度|座標|基地|港/.test(text));
});

test("情報：蒐集越高估計誤差越小；預算分配有上限；簡報顯示信心等級", () => {
  const S = createGame({ seed: 67 });
  const m0 = intelMargin(S);
  country(S).intel.collection = 95;
  assert.ok(intelMargin(S) < m0);
  assert.equal(setIntelAlloc(S, { collection: 3, counter: 3, cyber: 3, vetting: 3 }).ok, false);
  assert.ok(setIntelAlloc(S, { collection: 3, counter: 2, cyber: 2, vetting: 1 }).ok);
  step(S);
  assert.ok(["高", "中", "低"].includes(S.sim.brief.confidence));
  assert.ok(S.sim.brief.stats.every((s) => s.margin === S.sim.brief.margin));
  assert.ok(intelView(S).gauges.length === 4);
});

test("中國的影響力布局：等級累積、曝光會觸發事件並減半", () => {
  let exposed = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const S = createGame({ seed, player: "china" });
    for (let i = 0; i < 8; i++) { S.ap = 6; performAction(S, "infil_build"); step(S); if (S.keyChoices.some((k) => k.text.includes("揭露"))) { exposed++; break; } }
  }
  assert.ok(exposed > 0 && exposed < 20, `曝光 ${exposed}/20`);
});

test("極端選項：簽呈列出門檻與機率；未達門檻機率極低；宣布統一成功會進入統一結局並附回顧", () => {
  const S = createGame({ seed: 68 });
  const b = extremeBrief(S, "declare_independence");
  assert.ok(b.checks.length >= 6 && !b.met && b.chance < 20);
  let endings = new Set(), fails = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const C = createGame({ seed, player: "china" });
    C.countries.china.relations.taiwan = 80; C.countries.taiwan.polls.truth.unification = 45;
    assert.ok(extremeBrief(C, "declare_unification").met);
    performAction(C, "declare_unification");
    if (C.gameOver) { endings.add(C.gameOver.id); assert.ok(Array.isArray(C.gameOver.recapList) && C.gameOver.recapList.length); } else fails++;
  }
  assert.ok(endings.has("annexation_negotiated") && fails > 0, `${[...endings]} 失敗 ${fails}`);
  for (const id of Object.keys(EXTREME)) assert.ok(EXTREME[id].consequences.length >= 2, id);
});

test("內容掃描：新增的引擎與資料文字不含真實人名、機關或作戰手法", () => {
  const files = ["src/engine/parliament.js", "src/engine/intel.js", "src/engine/extreme.js", "src/data/bills.js", "src/data/briefs.js", "src/data/storyline.js", "src/data/events/intel.json"];
  const banned = /賴清德|習近平|川普|拜登|國安局|調查局|國安部|中情局|CIA|竊聽|監聽|木馬|後門|釣魚|死信箱|接頭|座標|登陸作戰|斬首/;
  for (const f of files) assert.ok(!banned.test(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")), f);
});
