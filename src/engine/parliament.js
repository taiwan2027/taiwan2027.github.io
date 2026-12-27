// v0.5 P2：政黨意識形態與黨內運作、總統提案立法、聯合政府、敗選後轉任國會黨團領袖、媒體反效果。
// 只在玩家為台灣時運作（中國玩家的行動不經過這裡的身分檢查以外的邏輯）。使用 S.politics.rng（獨立串流）。
// 抽象化：政黨皆為虛構（data/politics.js 的 PARTIES），意識形態為示意值；不預測任何真實選舉或立法。
import { PARTIES, PARTY_IDS } from "../data/politics.js";
import { BILLS, billTitle, billPasses } from "../data/bills.js";
import { MOMENTUM_FADE, OPP_BOOST } from "../data/goals.js";
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { nextFloatOf } from "./rng.js";
import { T, simulateVote, nowAbs } from "./constitution.js";
import { alignment, partyName, recallBar, PRES_ELECTION_OFFSET } from "./politics.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const P = (S) => S.politics;
const rand = (S) => nextFloatOf(P(S));
export const BILL_MAP = Object.fromEntries(BILLS.map((b) => [b.id, b]));

/** 玩家身分：president（總統）或 caucus（國會黨團領袖）。中國永遠是 president。 */
import { roleOf, powerOf, requirePower } from "./roles.js";
import { scheduleEvent } from "./events.js";
import { startHandover } from "./party_style.js";
import { ADVISORS, ADVISOR_MAP, SLOTS } from "../data/advisors.js";
import { FOCUS_TREES, FOCUS_MAP } from "../data/focus_trees.js";
import { focusStatus } from "./focus_tree.js";
import { openCabinetWindow } from "./statecraft.js";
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
  if (pol.boost) addBoost(S, pol.boost);
  if (pol.whip) p.whip = S.turn;
}

/** 輔選能量記在玩家自己的政黨：執政時是 campaignBoost，在野時是 caucus.boost（campaignBoost 只加給執政黨）。 */
export function addBoost(S, d) {
  const p = P(S);
  if (S.caucus) S.caucus.boost = clampN((S.caucus.boost ?? 0) + d, -OPP_BOOST, OPP_BOOST);
  else p.campaignBoost = clampN(p.campaignBoost + d, -8, 8);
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

/** 在聯合政府裡：倒自己內閣的行動不能做；質詢、刪預算可以做，夥伴會記著。 */
const CO_NO = new Set(["cc_no_confidence", "cc_topple"]), CO_COST = { cc_interpellation: 4, cc_budget_cut: 4 };
/** 行動的身分檢查（actions.js 呼叫）。 */
export function roleCheck(S, def) {
  const pw = requirePower(S, powerOf(def));
  if (!pw.ok) return pw;
  if (def.special === "cc_nomination" && S.goals?.chair) return fail("你是黨主席，就是本黨的總統候選人。");
  if (def.special === "cc_join") return joinCheck(S);
  if (inCoalition(S) && CO_NO.has(def.id)) return fail("你們的人就坐在這個內閣裡，不能一邊坐著一邊倒它。要走，先退出聯合政府。");
  if (def.id === "declare_independence" && S.extreme?.independence) return fail("已經宣布過了。接下來要做的，是撐過這兩年。");
  if (def.id === "cc_topple") { const why = recallBar(S); if (why) return fail(why); }
  if (def.special === "cc_tend" && !inCoalition(S)) return fail("你目前不在聯合政府裡。");
  if (def.special === "cc_nomination" && presQuartersLeft(S) > 6) return fail("距離總統大選還很久（大選前 6 季內才能爭取提名）。");
  if (def.special === "cc_nomination" && S.caucus?.nominee) return fail("你已經是本黨總統候選人。");
  if (def.special === "coalition") return coalitionCheck(S);
  if (def.special === "court") { const b = P(S).bill; if (b?.by !== "caucus") return fail("要先有本黨黨團提出、正在審議的法案。"); if (b.deals?.[courtTarget(S, def.court)]) return fail("已經談成了。"); }
  return ok();
}

const presQuartersLeft = (S) => { const pr = P(S).president; return pr.pending ? 99 : Math.ceil((pr.termStart + PRES_ELECTION_OFFSET - nowAbs(S)) / 3); };

/** 行動的附加效果（actions.js 在套用 effects 後呼叫）。回傳額外的提示文字。 */
export function afterAction(S, def, dim = false) {
  let note = "";
  if (def.pol) applyPol(S, def.pol);
  if (def.caucus && S.caucus) {
    S.caucus.influence = clampN(S.caucus.influence + (def.caucus.influence ?? 0), 0, 100);
    S.caucus.momentum = clampN(S.caucus.momentum + (def.caucus.momentum ?? 0) * (dim ? 0.5 : 1), -5, 5); // 短期重複的招式，選民會膩
  }
  if (def.media && mediaBackfire(S)) note = "宣傳過度，反效果！";
  if (CO_COST[def.id] && inCoalition(S)) { const co = P(S).coalition; co.stability = clampN(co.stability - CO_COST[def.id], 0, 100); note = `夥伴不太高興，聯盟穩定度 ${Math.round(co.stability)}`; }
  if (def.special === "cc_no_confidence") note = caucusNoConfidence(S);
  if (def.special === "court") note = courtParty(S, def.court);
  if (def.special === "cc_join") note = joinCoalition(S);
  if (def.special === "cc_tend") { const co = P(S).coalition; co.stability = clampN(co.stability + 10, 0, 100); co.consensus = clampN(co.consensus + 5, 0, 100); note = `聯盟穩定度 ${Math.round(co.stability)}`; }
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
/** 審議中的法案：在野黨團的立場、黨團提案、協商談成的政黨，都會改寫各黨傾向。 */
function billLean(S, b) {
  const lean = billLeaning(S, BILL_MAP[b.id], b.strength), p = P(S), mine = S.caucus?.party;
  if (b.by === "caucus" && mine) {
    const bill = BILL_MAP[b.id];
    for (const id of PARTY_IDS) if (id !== mine) lean[id] = id === p.presidentParty && inCoalition(S) ? 0.6 // 聯合政府夥伴的提案，執政黨原則支持
      : id === p.presidentParty ? clampN(PARTIES[id].ideology[bill.axis] * bill.direction * 0.05 - 0.92, -1, 1) // 執政黨原則上不讓在野提案過關，除非談成
      : clampN(lean[id] - 0.25, -1, 1);
    lean[mine] = 0.95;
  } else if (b.opp && mine) lean[mine] = STANCES[b.opp].lean;
  for (const id of Object.keys(b.deals ?? {})) lean[id] = Math.max(lean[id], 0.7);
  return lean;
}

export function proposeBill(S, billId, clauseIdx = 1) {
  const pw = roleOf(S) === "caucus" ? ok() : requirePower(S, "bill"); // 在野黨團可以提委員提案
  if (!pw.ok) return pw;
  if (S.player !== "taiwan") return fail("提案立法僅適用於台灣。");
  if (roleOf(S) === "caucus" && !requirePower(S, "legislative").ok) return fail("目前不能提案。");
  const bill = BILL_MAP[billId], cl = bill?.clauses[clauseIdx];
  if (!cl) return fail("無效的法案或條款。");
  const open = billOpen(S);
  if (!open.ok) return open;
  if (S.ap < 2) return fail("本季行動點數不足（提案需要 2 點）。");
  S.ap -= 2;
  return submitBill(S, billId, clauseIdx, roleOf(S) === "caucus" ? "caucus" : "gov");
}

/** 立法院能否收新法案（財政行動「特別稅」也用這個檢查）。 */
export function billOpen(S) {
  const p = P(S);
  if (!p?.ly) return fail("提案立法僅適用於台灣。");
  if (p.ly.status !== "sitting") return fail("立法院解散期間無法審議法案。");
  if (p.bill) return fail(`「${billTitle(p.bill)}」仍在審議中，一次只能推一個重大法案。`);
  return ok();
}

/** 送出法案（行動點由呼叫端扣）。 */
export function submitBill(S, billId, clauseIdx, by = "gov") {
  const bill = BILL_MAP[billId], cl = bill.clauses[clauseIdx];
  P(S).bill = { id: billId, clause: clauseIdx, strength: cl.strength, stage: "committee", since: S.turn, by, deals: {}, rev: billPasses(P(S), billId) };
  addLog(S, `${by === "caucus" ? `${partyName(S.caucus.party)}黨團` : "行政院"}向立法院提出「${billTitle(P(S).bill)}」（${cl.label}），付委審查。`);
  return ok({ toast: by === "caucus" ? "黨團提案已付委。可以拉攏第三勢力或找執政黨協商，提高三讀機會。" : "法案已送立法院，下一季委員會審查。" });
}

/** 被你杯葛過的政府法案：退回或拖過一次，之後還是會排進議程。只說一次。 */
function cameBack(S, b) {
  if (b.by !== "gov" || b.opp !== "boycott" || b.back) return "";
  b.back = 1;
  return (P(S).ly.seats[S.caucus?.party] ?? 0) >= T.reconsiderMaintain ? "退回過一次，行政院改了幾個字再送；" : "被你們拖了一陣子；";
}
/** 帳面上過半卻投輸了：說清楚少了幾票，不然看起來像算錯。 */
function strayed(S, b, v, pass) {
  const n = P(S).ly.seats[playerParty(S)] ?? 0, no = !!S.caucus && (b.opp === "oppose" || b.opp === "boycott"), got = no ? v.no : v.yes;
  if (n < T.reconsiderMaintain || got >= n || pass !== no || (b.by === "gov" && S.caucus && !b.opp)) return "";
  return `${S.caucus ? "你們" : "執政黨"}有 ${n} 席，${no ? "反對" : "贊成"}票只有 ${got} 張：至少 ${n - got} 位委員沒有跟著黨團投。`;
}
/** 每季推進：委員會（可能擱置或修正）→ 下一季三讀表決。 */
export function billTick(S) {
  const p = P(S), b = p.bill;
  if (!b || b.since >= S.turn) return;
  const bill = BILL_MAP[b.id], title = billTitle(b);
  const lean = billLean(S, b);
  const est = PARTY_IDS.reduce((a, id) => a + (p.ly.seats[id] ?? 0) * (0.5 + lean[id] / 2), 0) / 113;
  if (b.stage === "committee") {
    if (est < 0.4 && rand(S) < 0.6) return finishBill(S, false, `「${title}」在委員會遭擱置（預估支持約 ${Math.round(est * 100)}%）。`);
    if (est < 0.55 && b.strength > 1 && rand(S) < 0.7) {
      const weaker = bill.clauses.filter((c) => c.strength < b.strength).sort((x, y) => y.strength - x.strength)[0];
      b.strength = weaker.strength; b.clause = bill.clauses.indexOf(weaker);
      addLog(S, `「${title}」${cameBack(S, b)}在委員會被修正為「${weaker.label}」，送院會二、三讀。`);
    } else addLog(S, `「${title}」${cameBack(S, b)}完成委員會審查，送院會二、三讀。`);
    b.stage = "floor";
    return;
  }
  const mine = playerParty(S), coh = unityCohesion(S); // 黨紀作用在玩家所屬政黨
  const v = simulateVote(p, p.ly.seats, Object.fromEntries(PARTY_IDS.map((id) => [id, id === mine ? lean[id] * coh / 0.95 : lean[id]])));
  const pass = v.yes > v.no;
  b.cross = !!p.coalition && [p.presidentParty, ...p.coalition.partners].every((id) => lean[id] > 0); // 跨黨法案：聯合政府各黨都支持
  p.lastVote = { kind: "bill", yes: v.yes, no: v.no, need: Math.floor(v.total / 2) + 1, total: v.total, passed: pass, turn: S.turn, label: `${title}（三讀）` };
  finishBill(S, pass, `「${title}」${cameBack(S, b)}院會三讀表決：同意 ${v.yes}、不同意 ${v.no}，${pass ? "通過" : "未通過"}。${strayed(S, b, v, pass)}`);
}

function finishBill(S, pass, text) {
  const p = P(S), b = p.bill, bill = BILL_MAP[b.id];
  applyEffects(S, pass ? bill.clauses[b.clause].effects : bill.failEffects);
  if (pass && p.coalition) {
    const partner = p.coalition.partners[0], d = PARTIES[partner].ideology[bill.axis] * bill.direction;
    p.coalition.consensus = clampN(p.coalition.consensus + (d >= 0 ? 4 : -8), 0, 100);
  }
  if (S.caucus) caucusBillResult(S, b, pass);
  if (pass) (p.billPassed ??= {})[b.id] = billPasses(p, b.id) + 1;
  (p.billsDone ??= []).unshift({ id: b.id, rev: b.rev ?? 0, pass, turn: S.turn, by: b.by, cross: pass && !!b.cross });
  if (pass) recordChoice(S, `法案三讀：${billTitle(b)}（${bill.clauses[b.clause].label}）`);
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

/** 在野的白色力量黨：加入執政黨的聯合政府。 */
export const inCoalition = (S) => !!S.caucus && !!P(S).coalition?.partners.includes(S.caucus.party);
/** 入閣的黨在法案與不信任案上怎麼投，夥伴看得到：聯盟穩定度跟著變。不信任案投贊成就是退出這個內閣。 */
export const CO_STANCE = { support: 4, amend: 1, oppose: -10, boycott: -16 }, CO_VOTE = { no: 4, skip: -16 };
/** 你在聯合政府裡：這一個選項會讓聯盟穩定度變多少（d），還是選了就等於退出（leave）。不在裡面是 null。 */
export function coalitionCost(S, acts = []) {
  if (!inCoalition(S)) return null;
  const sum = (t, f) => acts.filter((a) => a.type === t).reduce((n, a) => n + (f(a) ?? 0), 0);
  return { leave: acts.some((a) => a.type === "coalitionBreak" || a.type === "ncVote" && a.mine === "yes"),
    d: sum("billStance", (a) => CO_STANCE[a.stance]) + sum("ncVote", (a) => CO_VOTE[a.mine]) + sum("coalitionPatch", (a) => a.stability) };
}
/** 聯盟穩定度夠高、還沒開戰時，入閣的在野黨每季幫忙降低兩岸緊張。 */
export const CALM_STABILITY = 50, CALM_TENSION = 4;
export const coalitionCalms = (S) => S.phase === "peace" && inCoalition(S) && P(S).coalition.stability >= CALM_STABILITY;
function joinCheck(S) {
  const p = P(S);
  if (S.caucus.party !== "xs") return fail("兩大黨不主動要求入閣；要合作請用「與執政黨合作」。對方有時會自己拿名單來問你。");
  if (p.coalition) return fail(inCoalition(S) ? "你已經在聯合政府裡。" : "執政黨已有聯合政府夥伴。");
  if (p.president.pending) return fail("新總統就職前不談組閣。");
  if (p.recall) return fail("你們提的總統罷免案還在等投票日，這時候沒有人會請你們入閣。");
  if ((p.ly.seats[S.caucus.party] ?? 0) >= T.reconsiderMaintain) return fail("你們自己就過半了。執政黨要的是你們的票，不是你們的部長。");
  if ((p.ly.seats[p.presidentParty] ?? 0) >= T.reconsiderMaintain) return fail("執政黨已單獨過半，不需要你的席次。");
  return ok();
}
export const joinChance = (S) => clampN(0.45 + S.caucus.influence / 200 - ideoDistance(P(S).presidentParty, S.caucus.party) * 0.03, 0.1, 0.9);
function joinCoalition(S) {
  const p = P(S), pp = p.presidentParty, chance = joinChance(S);
  if (rand(S) >= chance) { S.caucus.influence = clampN(S.caucus.influence - 3, 0, 100); addLog(S, `與${partyName(pp)}的入閣談判沒有談成。`); return `談判破局（成功率 ${Math.round(chance * 100)}%）。`; }
  return enterCoalition(S);
}
/** 又入閣一次：賀知行的筆記接著上一次寫（每一次寫滿十一本）。 */
const HE_BACK = ["賀知行又搬進同一間辦公室。桌上的筆記，從第十二本開始寫。", "賀知行第三次搬進部裡，門口的警衛先幫他按了電梯。桌上的筆記接到第二十三本。", "賀知行回到部裡，沒有人問他找哪一位。抽屜裡留著一本空白的筆記，封面已經寫好：第三十四本。"];
/** 入閣（事件「一張部長的椅子」談好了直接成立）。 */
export function enterCoalition(S) {
  const p = P(S), pp = p.presidentParty;
  if (!S.caucus || p.coalition) return "";
  const dist = ideoDistance(pp, S.caucus.party), seats = (p.ly.seats[pp] ?? 0) + (p.ly.seats[S.caucus.party] ?? 0);
  p.coalition = { partners: [S.caucus.party], since: S.turn, terms: {}, stability: clampN(70 - dist * 4, 20, 90), consensus: clampN(70 - dist * 5, 15, 90) };
  applyEffects(S, { stability: 2, legitimacy: 1 });
  recordChoice(S, `加入${partyName(pp)}的聯合政府`);
  addLog(S, `聯合政府成立：${partyName(S.caucus.party)}加入${partyName(pp)}政府（合計 ${seats} 席）。行政權仍在總統手上，你的支持者會盯著你換到了什麼。`);
  if (S.countries.taiwan.mem.seen.opp_co_first) { p.coAgain = (p.coAgain ?? 0) + 1; addLog(S, HE_BACK[Math.min(p.coAgain, HE_BACK.length) - 1]); }
  return `聯合政府成立（合計 ${seats} 席）。`;
}

/** 每季：聯合政府的穩定度與共識度變化；穩定度過低 → 破裂事件。 */
export function coalitionTick(S) {
  const p = P(S), co = p.coalition;
  if (!co) return;
  const c = country(S), dist = ideoDistance(p.presidentParty, co.partners[0]);
  co.stability = clampN(co.stability - dist * 0.6 - (c.approval < 40 ? 3 : 0) - (co.consensus < 40 ? 3 : 0) + (co.consensus > 60 ? 2 : 0) + (rand(S) - 0.5) * 4, 0, 100);
  co.consensus = clampN(co.consensus - 1 + (c.stability > 60 ? 1 : 0), 0, 100);
  if (coalitionCalms(S)) { // 入閣的在野黨有一席兩岸協調：緊張降低，善意不會淡化（抵掉 turn.js 每季的回落）
    S.tension = clampN(S.tension - CALM_TENSION, 0, 100);
    (S.crossStrait ??= { attitude: 50, response: "", turn: 0 }).attitude = clampN(S.crossStrait.attitude + 1, 0, 100);
  }
  const rift = inCoalition(S) ? "opp_coalition_rift" : "tw_coalition_breakdown"; // 在野夥伴看到的是自己黨內要不要退出
  if (co.stability < 25 && !S.countries.taiwan.mem.queue.some((q) => q.event === rift)) {
    S.countries.taiwan.mem.queue.push({ event: rift, due: S.turn });
    addLog(S, `聯合政府出現裂痕：${inCoalition(S) ? "你的黨團有人主張退出" : `${partyName(co.partners[0])}威脅退出`}（穩定度 ${Math.round(co.stability)}）。`);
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
const newCaucus = (S, party, nominee) => ({ party, influence: 40, momentum: 0, nominee, since: S.turn, gov: P(S).presidentParty });

/** 藍、白開局：以黨主席身分在野。 */
export function startInOpposition(S, party) {
  S.role = "caucus";
  S.caucus = newCaucus(S, party, true);
  addLog(S, `你是${partyName(party)}主席，目前在野；總統是${partyName(P(S).presidentParty)}。`);
  S.lastEvent = `身分：${partyName(party)}主席（在野）。行政權在${partyName(P(S).presidentParty)}政府手上；你能做的是議事、黨務、媒體與質詢，並準備 2028 年 1 月的大選。`;
}

/** 黨主席敗選：遊戲不結束，直接回到在野。 */
export function returnToOpposition(S) {
  const party = P(S).presidentParty;
  S.role = "caucus";
  S.caucus = newCaucus(S, party, true);
  P(S).unity = clampN((P(S).unity ?? UNITY_START) - 10, 0, 100);
  recordChoice(S, "大選敗選，回到在野");
  scheduleEvent(S, "opp_party_review", 0);
  addLog(S, `${partyName(party)}敗選，你回到在野黨主席的位置，準備四年後再戰。`);
  S.lastEvent = "身分變更：在野黨主席。行政部門由新政府負責。";
}

/** 任期結束（敗選）後選擇「轉任國會黨團領袖」。 */
export function continueAsCaucusLeader(S) {
  if (!S.gameOver?.continuable || !S.gameOver.caucusOption) return fail("目前不能轉任黨團領袖。");
  (S.endingsSeen ??= []).push(S.gameOver);
  const party = P(S).president.pending?.party && P(S).president.pending.party !== P(S).presidentParty ? P(S).presidentParty : (S.caucus?.party ?? P(S).presidentParty);
  S.gameOver = null;
  S.role = "caucus";
  S.caucus = newCaucus(S, party, false);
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
// [名稱, 效果, 這件事現在有多需要]：需要的事權重 4、其餘 1，所以政府會先補最弱的地方。
const GOV_MOVES = [
  ["推動國防特別預算", { readiness: 2, budget: -3 }, (S, c) => c.readiness < 58 && c.budget > 20], ["擴大社會福利", { stability: 2, budget: -3 }, (S, c) => c.stability < 50 && c.budget > 20],
  ["加強兩岸溝通", { tension: -2, "relations.china": 2 }, (S) => S.tension > 48], ["深化對美合作", { "relations.usa": 2, tension: 1 }, (S, c) => c.relations.usa < 62],
  ["產業與出口推廣", { gdp: 2, trade: 1 }, (S, c) => c.gdp < 50], ["發行公債支應支出", { budget: 6, debt: 6 }, (S, c) => c.budget < 20],
  ["政策宣傳攻勢", { approval: 2, legitimacy: -1 }, (S, c) => c.approval < 42], ["推動能源與電網投資", { gdp: 1, budget: -2 }, () => false],
];
function pickGovMove(S) {
  const c = country(S), w = GOV_MOVES.map(([, , need]) => (need(S, c) ? 4 : 1));
  let r = rand(S) * w.reduce((a, b) => a + b, 0);
  return GOV_MOVES[Math.max(0, w.findIndex((x) => (r -= x) < 0))];
}
export function caucusTick(S) {
  if (roleOf(S) !== "caucus") return;
  const cc = S.caucus, picks = [];
  if (cc.gov !== P(S).presidentParty) { cc.gov = P(S).presidentParty; cc.govSince = S.turn; govTakeover(S); } // 新總統就職：新政府組閣
  for (let i = 0; i < 2; i++) {
    const [label, fx] = pickGovMove(S);
    const scale = cc.influence > 60 ? 0.5 : 1; // 黨團影響力高 → 政府施政被打折
    applyEffects(S, Object.fromEntries(Object.entries(fx).map(([k, d]) => [k, Math.round(d * scale) || Math.sign(d)])));
    picks.push(label);
  }
  govBillTick(S);
  govFocusTick(S);
  if ((S.turn - cc.since) % 4 === 3) scheduleEvent(S, "opp_gov_report", 0); // 每年一次施政報告與總質詢
  const c = country(S), p = P(S);
  S.govBrief = {
    turn: S.turn, moves: picks, approval: c.approval,
    focus: (S.focus?.active ?? []).map((a) => ({ name: FOCUS_MAP[a.id].name, left: a.left })),
    cabinet: Object.entries(c.cabinet ?? {}).filter(([, id]) => id).map(([slot, id]) => `${SLOTS[slot]}：${ADVISOR_MAP[id]?.name ?? id}`),
    bill: p.bill ? { title: billTitle(p.bill), by: p.bill.by, stance: p.bill.opp ? STANCES[p.bill.opp].label : null, stage: p.bill.stage } : null,
  };
  addLog(S, `執政動向｜本季行政院：${picks.join("、")}${S.govBrief.focus.length ? `；推動國策：${S.govBrief.focus.map((f) => `${f.name}（剩 ${f.left} 季）`).join("、")}` : ""}。`);
  cc.influence = clampN(cc.influence - 2, 0, 100); // 影響力需要經營
  addBoost(S, cc.momentum * 0.1);                    // 黨團表現轉為本黨下次選舉的動能（逐季累積）
  cc.momentum *= 1 - MOMENTUM_FADE;                  // 動能會退燒，要持續經營
}

// ───────── 在野：法案攻防、拉攏協商、執政黨施政 ─────────
/** 在野黨團對政府法案的立場 → 本黨在表決中的傾向。 */
export const STANCES = {
  support: { label: "支持", lean: 0.85 },
  amend: { label: "修正後支持", lean: 0.6 },
  oppose: { label: "反對", lean: -0.85 },
  boycott: { label: "全力杯葛", lean: -1 },
};
/** 事件動作 billStance：玩家（在野）表態。修正：條文降一級、黨團影響力 +3。 */
export function billStance(S, stance) {
  const b = P(S).bill;
  if (!b || b.by !== "gov" || !STANCES[stance] || !S.caucus) return fail("目前沒有待表態的政府法案。");
  b.opp = stance;
  if (inCoalition(S)) { const co = P(S).coalition; co.stability = clampN(co.stability + CO_STANCE[stance], 0, 100); } // 夥伴黨唱反調會傷聯盟
  const bill = BILL_MAP[b.id];
  if (stance === "amend" && b.strength > 1) {
    const weaker = bill.clauses.filter((c) => c.strength < b.strength).sort((x, y) => y.strength - x.strength)[0];
    b.strength = weaker.strength; b.clause = bill.clauses.indexOf(weaker);
    S.caucus.influence = clampN(S.caucus.influence + 3, 0, 100);
  }
  if (stance === "boycott") { b.since = S.turn; applyEffects(S, { stability: -1 }); } // 杯葛拖慢一季
  addLog(S, `${partyName(S.caucus.party)}黨團對「${billTitle(b)}」表態：${STANCES[stance].label}${stance === "amend" ? `（條文改為「${bill.clauses[b.clause].label}」）` : ""}。`);
  return ok();
}
/** 拉攏對象：third＝除執政黨與本黨外席次最多的政黨；gov＝執政黨。 */
export function courtTarget(S, kind) {
  const p = P(S), mine = S.caucus?.party;
  if (kind === "gov") return p.presidentParty;
  return PARTY_IDS.filter((id) => id !== mine && id !== p.presidentParty).sort((a, b) => (p.ly.seats[b] ?? 0) - (p.ly.seats[a] ?? 0))[0];
}
export function courtChance(S, kind) {
  const b = P(S).bill, id = courtTarget(S, kind), bill = BILL_MAP[b.id];
  const fit = PARTIES[id].ideology[bill.axis] * bill.direction; // −2…2：對方對這個法案方向的認同
  return clampN((kind === "gov" ? 0.03 : 0.3) + fit * (kind === "gov" ? 0.06 : 0.1) + S.caucus.influence / (kind === "gov" ? 500 : 250) - (b.strength - 2) * 0.1, 0.05, 0.9);
}
/** 協商：成功 → 對方承諾支持這個法案；條件是讓步（第三勢力要影響力，執政黨要你在別處配合）。 */
function courtParty(S, kind) {
  const b = P(S).bill, id = courtTarget(S, kind), cc = S.caucus, chance = courtChance(S, kind);
  if (rand(S) < chance) {
    b.deals[id] = true;
    if (kind === "gov") { cc.momentum = clampN(cc.momentum - 0.4, -5, 5); applyEffects(S, { stability: 2 }); }
    else cc.influence = clampN(cc.influence - 4, 0, 100);
    addLog(S, `黨團與${partyName(id)}談成：對方承諾支持「${billTitle(b)}」${kind === "gov" ? "（朝野合作，基本盤有人說你軟）" : "（換來對方的優先法案排程）"}。`);
    return `協商成功（成功率 ${Math.round(chance * 100)}%）：${partyName(id)}會投贊成。`;
  }
  cc.influence = clampN(cc.influence - 2, 0, 100);
  addLog(S, `黨團與${partyName(id)}協商「${billTitle(b)}」破局。`);
  return `協商破局（成功率 ${Math.round(chance * 100)}%）。`;
}
/** 法案結果對黨團的影響。 */
function caucusBillResult(S, b, pass) {
  const cc = S.caucus, up = (inf, mom) => { cc.influence = clampN(cc.influence + inf, 0, 100); cc.momentum = clampN(cc.momentum + mom, -5, 5); };
  if (b.by === "caucus") { if (pass) { up(6, 1); addLog(S, "你的黨團提案三讀通過，政績算你的。"); } else up(-2, -0.2); return; }
  const against = b.opp === "oppose" || b.opp === "boycott";
  if (against && !pass) { up(4, 0.6); addLog(S, "政府法案被你擋下，黨團聲勢上升。"); }
  else if (against && pass) up(-1, b.opp === "boycott" ? -0.5 : 0);
  else if (b.opp && pass) up(2, -0.1);
}
/** 執政黨（AI）送法案：挑符合自己意識形態的法案，送出後請你表態。 */
function govBillTick(S) {
  const p = P(S);
  if (p.bill || p.ly.status !== "sitting" || rand(S) >= 0.3) return;
  const ideo = PARTIES[p.presidentParty].ideology;
  const pool = BILLS.filter((b) => ideo[b.axis] * b.direction > 0 && !(p.billsDone ?? []).slice(0, 4).some((x) => x.id === b.id));
  if (!pool.length) return;
  const bill = pool[Math.floor(rand(S) * pool.length)];
  submitBill(S, bill.id, 1, "gov");
  scheduleEvent(S, "opp_gov_bill", 0);
}
/** 執政黨（AI）推國策：推動槽有空就挑一項可推的；剛從前朝手上停掉的，一年內不會又拿回來推。 */
function govFocusTick(S) {
  const st = S.focus;
  if (!st || st.active.length >= st.slots) return;
  const off = st.dropped && S.turn - st.dropped.turn < 4 ? st.dropped.ids : [];
  const pool = FOCUS_TREES.filter((t) => t.country === S.player).flatMap((t) => t.focuses).filter((f) => !off.includes(f.id) && focusStatus(S, f.id, true).ok);
  if (!pool.length) return;
  const f = pool[Math.floor(rand(S) * pool.length)];
  st.active.push({ id: f.id, left: Math.max(1, f.turns ?? 4), rushed: false, gov: true });
  addLog(S, `政府啟動國策「${f.name}」。`);
}
/** 政府換人：新政府任命自己的政務官，前朝推動中的國策喊停。 */
function govTakeover(S) {
  const c = country(S), names = [];
  for (const slot of Object.keys(SLOTS)) {
    const pool = ADVISORS.filter((a) => a.country === S.player && a.slot === slot && a.id !== c.cabinet?.[slot]);
    if (!pool.length || !c.cabinet) continue;
    const a = pool[Math.floor(rand(S) * pool.length)];
    c.cabinet[slot] = a.id; names.push(`${SLOTS[slot]}${a.name}`);
  }
  if (S.focus?.active.length) addLog(S, `新政府停止前朝推動中的國策：${S.focus.active.map((a) => FOCUS_MAP[a.id].name).join("、")}。`);
  if (S.focus) { if (S.focus.active.length) S.focus.dropped = { turn: S.turn, ids: S.focus.active.map((a) => a.id) }; S.focus.active = []; }
  if (names.length) addLog(S, `新政府組閣，任命政務官：${names.join("、")}。`);
}
/** 你重回執政：前朝政務官隨內閣總辭，給一筆政治資本讓你自己組閣。 */
function newCabinet(S) {
  openCabinetWindow(S);
  if (S.focus) S.focus.active = S.focus.active.filter((a) => !a.gov);
  addLog(S, "前朝政務官隨內閣總辭：這一季任命政務官不花政治資本，五個職位都選完才能結束本季。");
}

/** 總統大選揭曉後，若黨團所屬政黨勝選且玩家是候選人 → 回到總統身分。 */
export function caucusAfterElection(S, winner) {
  if (roleOf(S) !== "caucus") return;
  if (winner === S.caucus.party && S.caucus.nominee) {
    S.caucus.returning = true;
    addLog(S, "你以本黨候選人身分贏得總統大選，將於就職後重回總統府。");
  } else if (winner === S.caucus.party) addLog(S, "本黨贏得總統大選，但候選人不是你；你繼續擔任黨團領袖。");
  else if (S.goals?.chair) addLog(S, "本黨這次沒有勝選，你繼續以黨主席身分在野。");
  else { S.caucus.nominee = false; addLog(S, S.politics.presidentParty === S.caucus.party ? "本黨敗選，五月交出政權；你繼續擔任黨團領袖。" : "本黨再度敗選，你繼續擔任黨團領袖。"); }
}

export function caucusAfterInauguration(S) {
  if (roleOf(S) === "caucus" && S.caucus.returning) {
    S.role = "president"; S.caucus = null;
    startHandover(S);
    newCabinet(S);
    scheduleEvent(S, "trans_handover", 0); // 溫季真把登記簿推過來
    addLog(S, S.goals?.chair ? "就職典禮完成：你就任總統，取得行政部門的全部行動。" : "就職典禮完成：你重回總統府，恢復行政部門的全部行動。");
    S.lastEvent = "身分變更：總統。";
  }
}

/** 給畫面的檢視。 */
export function parliamentView(S) {
  const p = P(S);
  return {
    role: roleOf(S), party: playerParty(S), partyName: partyName(playerParty(S)), unity: Math.round(p.unity ?? UNITY_START),
    factions: S.player === "taiwan" ? factionView(S) : [],
    bill: p.bill ? { ...p.bill, title: billTitle(p.bill), clauseLabel: BILL_MAP[p.bill.id].clauses[p.bill.clause].label } : null,
    billsDone: (p.billsDone ?? []).map((x) => ({ ...x, title: BILL_MAP[x.id] ? billTitle(x) : x.id })),
    coalition: p.coalition ? { ...p.coalition, partnerName: partyName(p.coalition.partners[0]) } : null,
    caucus: S.caucus ?? null, govBrief: S.govBrief ?? null,
    ideology: PARTY_IDS.map((id) => ({ id, name: PARTIES[id].name, seats: p.ly.seats[id] ?? 0, ...PARTIES[id].ideology })),
  };
}
