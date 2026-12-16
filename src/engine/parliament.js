// v0.5 P2：政黨意識形態與黨內運作、總統提案立法、聯合政府、敗選後轉任國會黨團領袖、媒體反效果。
// 只在玩家為台灣時運作（中國玩家的行動不經過這裡的身分檢查以外的邏輯）。使用 S.politics.rng（獨立串流）。
// 抽象化：政黨皆為虛構（data/politics.js 的 PARTIES），意識形態為示意值；不預測任何真實選舉或立法。
import { PARTIES, PARTY_IDS } from "../data/politics.js";
import { BILLS } from "../data/bills.js";
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { nextFloatOf } from "./rng.js";
import { T, simulateVote, nowAbs } from "./constitution.js";
import { alignment, partyName, PRES_ELECTION_OFFSET } from "./politics.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const P = (S) => S.politics;
const rand = (S) => nextFloatOf(P(S));
export const BILL_MAP = Object.fromEntries(BILLS.map((b) => [b.id, b]));

/** 玩家身分：president（總統）或 caucus（國會黨團領袖）。中國永遠是 president。 */
import { roleOf, powerOf, requirePower } from "./roles.js";
import { scheduleEvent } from "./events.js";
import { startHandover } from "./party_style.js";
export { roleOf };
/** 玩家所屬政黨：總統→執政黨；黨團領袖→黨團所屬政黨。 */
export const playerParty = (S) => (roleOf(S) === "caucus" ? S.caucus.party : P(S).presidentParty);

// ───────── 黨內運作 ─────────
export const UNITY_START = 60;
/** 團結度 → 下次選舉的得票加成（百分點）。 */
export const unityBonus = (S) => ((P(S).unity ?? UNITY_START) - 50) * 0.04;
/** 本黨在表決中的團結係數（0.75–0.99）。 */
export const unityCohesion = (S) => clampN(0.75 + (P(S).unity ?? UNITY_START) / 400 + (P(S).whip === S.turn ? 0.05 : 0), 0.75, 0.99);

/** 派系心情：團結度高時大家滿意；低時非主流派系不滿。給畫面用。 */
export function factionView(S) {
  const pp = playerParty(S), u = P(S).unity ?? UNITY_START;
  return PARTIES[pp].factions.map((f, i) => ({ ...f, mood: Math.round(clampN(u + (i === 0 ? 10 : -10 * i), 0, 100)) }));
}

function applyPol(S, pol) {
  const p = P(S);
  if (pol.unity) p.unity = clampN((p.unity ?? UNITY_START) + pol.unity, 0, 100);
  if (pol.boost) p.campaignBoost += pol.boost;
  if (pol.whip) p.whip = S.turn;
}

// ───────── 媒體反效果 ─────────
export const MEDIA_LIMIT = 3, MEDIA_WINDOW = 2;
function mediaBackfire(S) {
  S.mediaUse = [...(S.mediaUse ?? []).filter((t) => t > S.turn - MEDIA_WINDOW), S.turn];
  if (S.mediaUse.length <= MEDIA_LIMIT) return false;
  applyEffects(S, { approval: -3, legitimacy: -2 });
  addLog(S, "宣傳過度：媒體與民眾開始質疑政府「只會做公關」，公信力下降。");
  return true;
}

/** 行動的身分檢查（actions.js 呼叫）。 */
export function roleCheck(S, def) {
  const pw = requirePower(S, powerOf(def));
  if (!pw.ok) return pw;
  if (def.special === "cc_nomination" && presQuartersLeft(S) > 6) return fail("距離總統大選還很久（大選前 6 季內才能爭取提名）。");
  if (def.special === "cc_nomination" && S.caucus?.nominee) return fail("你已經是本黨總統候選人。");
  if (def.special === "coalition") return coalitionCheck(S);
  return ok();
}

const presQuartersLeft = (S) => { const pr = P(S).president; return pr.pending ? 99 : Math.ceil((pr.termStart + PRES_ELECTION_OFFSET - nowAbs(S)) / 3); };

/** 行動的附加效果（actions.js 在套用 effects 後呼叫）。回傳額外的提示文字。 */
export function afterAction(S, def) {
  let note = "";
  if (def.pol) applyPol(S, def.pol);
  if (def.caucus && S.caucus) {
    S.caucus.influence = clampN(S.caucus.influence + (def.caucus.influence ?? 0), 0, 100);
    S.caucus.momentum = clampN(S.caucus.momentum + (def.caucus.momentum ?? 0), -5, 5);
  }
  if (def.media && mediaBackfire(S)) note = "宣傳過度，反效果！";
  if (def.special === "cc_no_confidence") note = caucusNoConfidence(S);
  if (def.special === "fin_special_tax") { submitBill(S, "special_tax", 1); note = "特別稅條例已送立法院，通過後開徵四季"; }
  if (def.special === "cc_nomination") { S.caucus.nominee = true; S.caucus.momentum = clampN(S.caucus.momentum + 1, -5, 5); P(S).unity = clampN((P(S).unity ?? UNITY_START) - 5, 0, 100); addLog(S, "黨團領袖宣布爭取總統提名，黨內初選後獲得提名。"); note = "你成為本黨總統候選人。"; }
  return note;
}

// ───────── 法案 ─────────
/** 各黨對法案的傾向（−1…1）：意識形態 × 法案方向，強度越高越難過，加上對政府的整體立場。 */
export function billLeaning(S, bill, strength) {
  const pp = P(S).presidentParty;
  return Object.fromEntries(PARTY_IDS.map((id) => {
    const ideo = PARTIES[id].ideology[bill.axis] * bill.direction / 2;
    const gov = id === pp ? 0.6 : alignment(S, id) * 0.35;
    return [id, clampN(ideo * 0.6 + gov - (strength - 2) * 0.15, -1, 1)];
  }));
}

export function proposeBill(S, billId, clauseIdx = 1) {
  const pw = requirePower(S, "bill");
  if (!pw.ok) return pw;
  if (S.player !== "taiwan") return fail("提案立法僅適用於台灣。");
  if (roleOf(S) !== "president") return fail("只有總統（透過行政院）能提出政府法案。");
  const bill = BILL_MAP[billId], cl = bill?.clauses[clauseIdx];
  if (!cl) return fail("無效的法案或條款。");
  const open = billOpen(S);
  if (!open.ok) return open;
  if (S.ap < 2) return fail("本季行動點數不足（提案需要 2 點）。");
  S.ap -= 2;
  return submitBill(S, billId, clauseIdx);
}

/** 立法院能否收新法案（財政行動「特別稅」也用這個檢查）。 */
export function billOpen(S) {
  const p = P(S);
  if (!p?.ly) return fail("提案立法僅適用於台灣。");
  if (p.ly.status !== "sitting") return fail("立法院解散期間無法審議法案。");
  if (p.bill) return fail(`「${BILL_MAP[p.bill.id].title}」仍在審議中，一次只能推一個重大法案。`);
  return ok();
}

/** 送出法案（行動點由呼叫端扣）。 */
export function submitBill(S, billId, clauseIdx) {
  const bill = BILL_MAP[billId], cl = bill.clauses[clauseIdx];
  P(S).bill = { id: billId, clause: clauseIdx, strength: cl.strength, stage: "committee", since: S.turn };
  addLog(S, `行政院向立法院提出「${bill.title}」（${cl.label}），付委審查。`);
  return ok({ toast: "法案已送立法院，下一季委員會審查。" });
}

/** 每季推進：委員會（可能擱置或修正）→ 下一季三讀表決。 */
export function billTick(S) {
  const p = P(S), b = p.bill;
  if (!b || b.since >= S.turn) return;
  const bill = BILL_MAP[b.id];
  const lean = billLeaning(S, bill, b.strength);
  const est = PARTY_IDS.reduce((a, id) => a + (p.ly.seats[id] ?? 0) * (0.5 + lean[id] / 2), 0) / 113;
  if (b.stage === "committee") {
    if (est < 0.4 && rand(S) < 0.6) return finishBill(S, false, `「${bill.title}」在委員會遭擱置（預估支持約 ${Math.round(est * 100)}%）。`);
    if (est < 0.55 && b.strength > 1 && rand(S) < 0.7) {
      const weaker = bill.clauses.filter((c) => c.strength < b.strength).sort((x, y) => y.strength - x.strength)[0];
      b.strength = weaker.strength; b.clause = bill.clauses.indexOf(weaker);
      addLog(S, `「${bill.title}」在委員會被修正為「${weaker.label}」，送院會二、三讀。`);
    } else addLog(S, `「${bill.title}」完成委員會審查，送院會二、三讀。`);
    b.stage = "floor";
    return;
  }
  const pp = p.presidentParty, coh = unityCohesion(S);
  const v = simulateVote(p, p.ly.seats, Object.fromEntries(PARTY_IDS.map((id) => [id, id === pp ? lean[id] * coh / 0.95 : lean[id]])));
  const pass = v.yes > v.no;
  p.lastVote = { kind: "bill", yes: v.yes, no: v.no, need: Math.floor(v.total / 2) + 1, total: v.total, passed: pass, turn: S.turn, label: `${bill.title}（三讀）` };
  finishBill(S, pass, `「${bill.title}」院會三讀表決：同意 ${v.yes}、不同意 ${v.no}，${pass ? "通過" : "未通過"}。`);
}

function finishBill(S, pass, text) {
  const p = P(S), b = p.bill, bill = BILL_MAP[b.id];
  applyEffects(S, pass ? bill.clauses[b.clause].effects : bill.failEffects);
  if (pass && p.coalition) {
    const partner = p.coalition.partners[0], d = PARTIES[partner].ideology[bill.axis] * bill.direction;
    p.coalition.consensus = clampN(p.coalition.consensus + (d >= 0 ? 4 : -8), 0, 100);
  }
  (p.billsDone ??= []).unshift({ id: b.id, pass, turn: S.turn });
  if (pass) recordChoice(S, `法案三讀：${bill.title}（${bill.clauses[b.clause].label}）`);
  p.billsDone = p.billsDone.slice(0, 12);
  p.bill = null;
  addLog(S, text);
}

// ───────── 聯合政府 ─────────
export const COALITION_TERMS = {
  premier: { label: "閣揆由對方推薦", weight: 0.18 },
  cabinet: { label: "釋出部會首長席次", weight: 0.06 },  // 每席
  platform: { label: "共同政策綱領", weight: 0.08 },
  budget: { label: "預算優先順序讓步", weight: 0.08 },
  crossStrait: { label: "兩岸與統獨立場妥協條款", weight: 0.12 },
};
const ideoDistance = (a, b) => ["sovereignty", "exchange", "defense", "usRelations"].reduce((s, k) => s + Math.abs(PARTIES[a].ideology[k] - PARTIES[b].ideology[k]), 0);

function coalitionCheck(S) {
  const p = P(S);
  if (roleOf(S) !== "president") return fail("只有總統能籌組聯合政府。");
  if (p.coalition) return fail("聯合政府已經成立。");
  if ((p.ly.seats[p.presidentParty] ?? 0) >= T.reconsiderMaintain) return fail("執政黨已在國會過半，不需要聯合政府。");
  return ok();
}

/** 談判成功的機率：意識形態距離越大越難；對方民調下滑時較願意入閣；給的條件越多越容易。 */
export function coalitionChance(S, partner, terms) {
  const p = P(S), pp = p.presidentParty, t = country(S).polls.truth;
  if (partner === pp || !PARTIES[partner]) return 0;
  const dist = ideoDistance(pp, partner);
  const give = (terms.premier ? COALITION_TERMS.premier.weight : 0) + (terms.cabinet ?? 0) * COALITION_TERMS.cabinet.weight
    + (terms.platform ? COALITION_TERMS.platform.weight : 0) + (terms.budget ? COALITION_TERMS.budget.weight : 0)
    + (terms.crossStrait ? COALITION_TERMS.crossStrait.weight * (1 + dist / 6) : 0);
  const pressure = clampN((15 - (t["vote_" + partner] ?? 10)) * 0.01, -0.1, 0.1);
  return clampN(0.55 - dist * 0.07 + give + pressure + (unityBonus(S) / 10), 0.02, 0.95);
}

/** 執行談判（2 點行動點已由 performAction 扣除）。terms：{ partner, premier, cabinet(0–3), platform, budget, crossStrait } */
export function negotiateCoalition(S, terms = {}) {
  const p = P(S), partner = terms.partner ?? "xs";
  const chance = coalitionChance(S, partner, terms);
  const seats = (p.ly.seats[p.presidentParty] ?? 0) + (p.ly.seats[partner] ?? 0);
  if (rand(S) >= chance) {
    applyEffects(S, { approval: -1, legitimacy: -1 });
    addLog(S, `與${partyName(partner)}的組閣談判破局（成功機率約 ${Math.round(chance * 100)}%）。`);
    return ok({ toast: `談判破局：${partyName(partner)}拒絕入閣。` });
  }
  const dist = ideoDistance(p.presidentParty, partner);
  p.coalition = { partners: [partner], since: S.turn, terms: { ...terms }, stability: clampN(70 - dist * 4 + (terms.cabinet ?? 0) * 4, 20, 90), consensus: clampN(65 - dist * 5 + (terms.platform ? 10 : 0) + (terms.crossStrait ? 8 : 0), 15, 90) };
  if (terms.premier) p.premier.stance = "crossparty";
  if (terms.crossStrait) applyEffects(S, { "opinion.statusQuo": 1 });
  p.unity = clampN((p.unity ?? UNITY_START) - (terms.crossStrait ? 8 : 3) - (terms.cabinet ?? 0) * 2, 0, 100);
  applyEffects(S, { stability: 2, legitimacy: 2 });
  recordChoice(S, `與${partyName(partner)}組成聯合政府`);
  addLog(S, `聯合政府成立：${partyName(p.presidentParty)}與${partyName(partner)}合組政府（合計 ${seats} 席${seats >= T.reconsiderMaintain ? "，過半" : "，仍未過半"}）。`);
  return ok({ toast: `聯合政府成立（合計 ${seats} 席）。` });
}

/** 每季：聯合政府的穩定度與共識度變化；穩定度過低 → 破裂事件。 */
export function coalitionTick(S) {
  const p = P(S), co = p.coalition;
  if (!co) return;
  const c = country(S), dist = ideoDistance(p.presidentParty, co.partners[0]);
  co.stability = clampN(co.stability - dist * 0.6 - (c.approval < 40 ? 3 : 0) - (co.consensus < 40 ? 3 : 0) + (co.consensus > 60 ? 2 : 0) + (rand(S) - 0.5) * 4, 0, 100);
  co.consensus = clampN(co.consensus - 1 + (c.stability > 60 ? 1 : 0), 0, 100);
  if (co.stability < 25 && !S.countries.taiwan.mem.queue.some((q) => q.event === "tw_coalition_breakdown")) {
    S.countries.taiwan.mem.queue.push({ event: "tw_coalition_breakdown", due: S.turn });
    addLog(S, `聯合政府出現裂痕：${partyName(co.partners[0])}威脅退出（穩定度 ${Math.round(co.stability)}）。`);
  }
}

/** 破裂（事件選項的 acts 呼叫）。 */
export function dissolveCoalition(S, why = "聯合政府破裂") {
  const p = P(S);
  if (!p.coalition) return;
  const partner = p.coalition.partners[0];
  p.coalition = null;
  p.premier.stance = "ruling";
  p.budgetDeadlock = Math.max(p.budgetDeadlock, 2);
  applyEffects(S, { stability: -3, approval: -2, legitimacy: -2 });
  recordChoice(S, `聯合政府破裂（${partyName(partner)}退出）`);
  addLog(S, `${why}：${partyName(partner)}退出政府，執政黨回到少數。`);
}

// ───────── 國會黨團領袖 ─────────
/** 任期結束（敗選）後選擇「轉任國會黨團領袖」。 */
export function continueAsCaucusLeader(S) {
  if (!S.gameOver?.continuable || !S.gameOver.caucusOption) return fail("目前不能轉任黨團領袖。");
  (S.endingsSeen ??= []).push(S.gameOver);
  const party = P(S).president.pending?.party && P(S).president.pending.party !== P(S).presidentParty ? P(S).presidentParty : (S.caucus?.party ?? P(S).presidentParty);
  S.gameOver = null;
  S.role = "caucus";
  S.caucus = { party, influence: 40, momentum: 0, nominee: false, since: S.turn };
  P(S).unity = clampN((P(S).unity ?? UNITY_START) - 10, 0, 100);
  recordChoice(S, "敗選後轉任國會黨團領袖");
  scheduleEvent(S, "opp_party_review", 0);
  addLog(S, `你轉任${partyName(party)}立法院黨團領袖，以議事運作影響國家方向。`);
  S.lastEvent = "身分變更：國會黨團領袖。行政部門由新政府負責，你的行動改為黨團協商、議程、預算審查與質詢。";
  return ok();
}

/** 黨團提不信任案：在野（含本黨）席次過半才通過。 */
function caucusNoConfidence(S) {
  const p = P(S), opp = PARTY_IDS.filter((id) => id !== p.presidentParty && (id === S.caucus.party || alignment(S, id) < 0)).reduce((a, id) => a + (p.ly.seats[id] ?? 0), 0);
  if (opp >= T.reconsiderMaintain && rand(S) < 0.75) {
    p.premier.vacant = true; p.premier.vacantTurn = S.turn;
    S.caucus.influence = clampN(S.caucus.influence + 10, 0, 100); S.caucus.momentum = clampN(S.caucus.momentum + 1.5, -5, 5);
    applyEffects(S, { stability: -2, approval: -3 });
    addLog(S, `不信任案通過（在野 ${opp} 席），行政院長去職。`);
    return "不信任案通過，閣揆去職。";
  }
  S.caucus.momentum = clampN(S.caucus.momentum - 1, -5, 5);
  addLog(S, `不信任案未通過（在野 ${opp} 席，門檻 ${T.reconsiderMaintain}），黨團被批評「為反對而反對」。`);
  return "不信任案未通過，動能下降。";
}

/** 黨團模式下，行政部門（AI）每季的施政；玩家看得到這張簡報卡。 */
const GOV_MOVES = [
  ["推動國防特別預算", { readiness: 2, budget: -3 }], ["擴大社會福利", { stability: 2, budget: -3 }],
  ["加強兩岸溝通", { tension: -2, "relations.china": 2 }], ["深化對美合作", { "relations.usa": 2, tension: 1 }],
  ["產業與出口推廣", { gdp: 2, trade: 1 }], ["發行公債支應支出", { budget: 6, debt: 6 }],
  ["政策宣傳攻勢", { approval: 2, legitimacy: -1 }], ["推動能源與電網投資", { gdp: 1, budget: -2 }],
];
export function caucusTick(S) {
  if (roleOf(S) !== "caucus") return;
  const cc = S.caucus, picks = [];
  for (let i = 0; i < 2; i++) {
    const [label, fx] = GOV_MOVES[Math.floor(rand(S) * GOV_MOVES.length)];
    const scale = cc.influence > 60 ? 0.5 : 1; // 黨團影響力高 → 政府施政被打折
    applyEffects(S, Object.fromEntries(Object.entries(fx).map(([k, d]) => [k, Math.round(d * scale) || Math.sign(d)])));
    picks.push(label);
  }
  S.govBrief = { turn: S.turn, moves: picks, approval: country(S).approval };
  addLog(S, `執政動向｜本季行政院：${picks.join("、")}。`);
  cc.influence = clampN(cc.influence - 2, 0, 100); // 影響力需要經營
  P(S).campaignBoost += cc.momentum * 0.1;           // 黨團表現轉為下次大選動能（逐季累積）
}

/** 總統大選揭曉後，若黨團所屬政黨勝選且玩家是候選人 → 回到總統身分。 */
export function caucusAfterElection(S, winner) {
  if (roleOf(S) !== "caucus") return;
  if (winner === S.caucus.party && S.caucus.nominee) {
    S.caucus.returning = true;
    addLog(S, "你以本黨候選人身分贏得總統大選，將於就職後重回總統府。");
  } else if (winner === S.caucus.party) addLog(S, "本黨贏得總統大選，但候選人不是你；你繼續擔任黨團領袖。");
  else { S.caucus.nominee = false; addLog(S, "本黨再度敗選，你繼續擔任黨團領袖。"); }
}

export function caucusAfterInauguration(S) {
  if (roleOf(S) === "caucus" && S.caucus.returning) {
    S.role = "president"; S.caucus = null;
    startHandover(S);
    addLog(S, "就職典禮完成：你重回總統府，恢復行政部門的全部行動。");
    S.lastEvent = "身分變更：總統。";
  }
}

/** 給畫面的檢視。 */
export function parliamentView(S) {
  const p = P(S);
  return {
    role: roleOf(S), party: playerParty(S), partyName: partyName(playerParty(S)), unity: Math.round(p.unity ?? UNITY_START),
    factions: S.player === "taiwan" ? factionView(S) : [],
    bill: p.bill ? { ...p.bill, title: BILL_MAP[p.bill.id].title, clauseLabel: BILL_MAP[p.bill.id].clauses[p.bill.clause].label } : null,
    billsDone: (p.billsDone ?? []).map((x) => ({ ...x, title: BILL_MAP[x.id]?.title ?? x.id })),
    coalition: p.coalition ? { ...p.coalition, partnerName: partyName(p.coalition.partners[0]) } : null,
    caucus: S.caucus ?? null, govBrief: S.govBrief ?? null,
    ideology: PARTY_IDS.map((id) => ({ id, name: PARTIES[id].name, seats: p.ly.seats[id] ?? 0, ...PARTIES[id].ideology })),
  };
}
