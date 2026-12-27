import test from "node:test";
import assert from "node:assert/strict";
import {
  createGame, country, continueAsNewPresident, continueAfterTerm, endTurn, resolveEvent, getPendingEvent, choiceViews, checkCondition, serialize, deserialize, performAction,
  commissionPoll, pollValue, civicView, appointPremier, dissolveLegislature, issueEmergencyDecree, liftEmergency, reconsiderBill,
  resolveNoConfidence, polFields, proposeReferendum, campaignReferendum, commissionReferendumPoll, referendumView, setReferendumDayRule,
} from "../src/engine/index.js";
import { EVENTS } from "../src/data/events/index.js";
import { validateEvents } from "../src/engine/validate.js";
import { COUNTRIES } from "../src/data/countries.js";
import {
  T, THRESHOLDS, atLeast, moreThanHalf, amendmentVotePasses, courtConvicts, ordinaryReferendumPasses, constitutionalReferendumPasses,
  referendumPasses, recallVotePasses, electSeats, largestRemainder, seatsTotal, nowAbs, absMonth,
} from "../src/engine/constitution.js";
import { holdPresidentialElection, holdLocalElections, holdLegislativeElection, rulingMood, landOf, advancePolitics } from "../src/engine/politics.js";
import { chooseVoteAbs, holdReferendum, supportTruth, isLegacyReferendumMonth } from "../src/engine/referendum.js";
import { marginOfError, pollSeries, advancePolls } from "../src/engine/polls.js";
import { ELECTORATE, REFERENDUM_TEMPLATES, REFERENDUM_BY_ID, POLL_TIERS, POLL_GROUPS, LY } from "../src/data/politics.js";
import { SAVE_VERSION } from "../src/engine/state.js";

const countryIds = Object.keys(COUNTRIES);
const newGame = (seed = 1) => createGame({ seed });
const P = (S) => S.politics;

/** 處理完所有待決事件（含立即連鎖），預設選第一個可選項。 */
function clearEvents(S, pick = (v) => v.find((x) => x.available).index) {
  for (let g = 0; S.pendingEvent && g < 8; g++) assert.ok(resolveEvent(S, pick(choiceViews(S, getPendingEvent(S)))).ok);
  assert.equal(S.pendingEvent, null);
}
const step = (S, n = 1) => { for (let i = 0; i < n; i++) { if (S.gameOver?.continuable) continueAfterTerm(S); assert.ok(endTurn(S).ok); clearEvents(S); } };
const setSeats = (S, seats) => { P(S).ly.seats = { hc: 0, ca: 0, xs: 0, ot: 0, ...seats }; };

// ───────── 法定門檻（邊界值）─────────
test("法定人數：113 席下的各項門檻與法條字面一致", () => {
  assert.equal(LY.district + LY.indigenous + LY.partyList, 113);
  assert.deepEqual(
    [T.noConfidenceSigners, T.noConfidencePass, T.reconsiderMaintain, T.impeachPropose, T.impeachPass, T.recallPropose, T.recallPass, T.amendPropose, T.amendQuorum],
    [38, 57, 57, 57, 76, 29, 76, 29, 85],
  );
  assert.equal(atLeast(15, 2, 3), 10, "憲法法庭 15 人 → 2/3 為 10 人");
  // 偶數總額下「二分之一以上」與「超過二分之一」不同
  const t112 = THRESHOLDS(112);
  assert.equal(t112.noConfidencePass, 56);
  assert.equal(t112.reconsiderMaintain, 57);
  assert.equal(moreThanHalf(113), 57);
});

test("修憲／領土變更案：出席需達 3/4（85），且出席者 3/4 同意", () => {
  assert.ok(!amendmentVotePasses(84, 84), "出席 84 未達 3/4 全體");
  assert.ok(amendmentVotePasses(85, 64), "85×3/4=63.75 → 64 票剛好過");
  assert.ok(!amendmentVotePasses(85, 63));
  assert.ok(amendmentVotePasses(113, 85));
  assert.ok(!amendmentVotePasses(113, 84));
});

test("憲法法庭彈劾成立：現有總額 2/3 以上（15 人 → 10 人）", () => {
  assert.ok(courtConvicts(10) && !courtConvicts(9));
  assert.ok(courtConvicts(8, 12) && !courtConvicts(7, 12)); // 現有總額 12 人時為 8 人
});

test("公投通過門檻邊界：同意＞不同意，且同意票 ≥ 投票權人總額 1/4", () => {
  const E = 20_000_000, q = E / 4;
  assert.ok(ordinaryReferendumPasses(q, q - 1, E), "剛好 1/4 且多於不同意 → 通過");
  assert.ok(!ordinaryReferendumPasses(q - 1, 0, E), "差一票不足 1/4 → 不通過");
  assert.ok(!ordinaryReferendumPasses(q, q, E), "同意＝不同意 → 不通過");
  assert.ok(ordinaryReferendumPasses(q + 1, q, E));
  assert.ok(ordinaryReferendumPasses(Math.ceil(19_500_000 / 4), 1, 19_500_000), "非整除的總額：4,875,000 剛好");
  assert.ok(!ordinaryReferendumPasses(Math.ceil(19_000_001 / 4) - 1, 0, 19_000_001), "總額 19,000,001 → 需 4,750,001 票");
});

test("憲法複決門檻邊界：有效同意票須「過」選舉人總額之半數", () => {
  const E = 20_000_000;
  assert.ok(!constitutionalReferendumPasses(E / 2, E), "剛好一半不算「過半」");
  assert.ok(constitutionalReferendumPasses(E / 2 + 1, E));
  assert.ok(!constitutionalReferendumPasses(E / 2 - 1, E));
  assert.ok(!constitutionalReferendumPasses(10_000_000, 20_000_001), "總額 20,000,001 → 需 10,000,001 票");
  assert.ok(constitutionalReferendumPasses(10_000_001, 20_000_001));
  assert.ok(referendumPasses("constitutional", E / 2 + 1, 0, E) && !referendumPasses("ordinary", E / 2 + 1, E / 2 + 2, E));
});

test("總統罷免投票：選舉人過半投票，且有效票過半同意", () => {
  const E = 1000;
  assert.ok(recallVotePasses(501, 251, 250, E));
  assert.ok(!recallVotePasses(500, 400, 100, E), "投票率剛好一半不算過半");
  assert.ok(!recallVotePasses(600, 300, 300, E), "同意未過半");
});

test("席次分配：區域 73＋原住民 6＋不分區 34＝113；政黨票 5% 門檻", () => {
  const a = electSeats({ hc: 44, ca: 40, xs: 12, ot: 4 });
  assert.equal(seatsTotal(a.seats), 113);
  for (const [k, [d, i, l]] of Object.entries(a.breakdown)) assert.equal(d + i + l, a.seats[k]);
  assert.equal(Object.values(a.breakdown).reduce((s, b) => s + b[0], 0), 73);
  assert.equal(Object.values(a.breakdown).reduce((s, b) => s + b[1], 0), 6);
  assert.equal(Object.values(a.breakdown).reduce((s, b) => s + b[2], 0), 34);
  const below = electSeats({ hc: 47.1, ca: 47.1, xs: 4.9, ot: 0.9 });
  assert.equal(below.breakdown.xs[2], 0, "4.9% 未達門檻，不分區 0 席");
  const at = electSeats({ hc: 47, ca: 47, xs: 5, ot: 1 });
  assert.ok(at.breakdown.xs[2] > 0, "5% 達門檻");
  assert.deepEqual(largestRemainder({ a: 1, b: 1, c: 1 }, 10), { a: 4, b: 3, c: 3 }, "同餘數依序（確定性）");
});

// ───────── 民調 ─────────
test("民調：真實民意隱藏；顯示值含誤差；同種子結果完全相同", () => {
  const a = newGame(7), b = newGame(7);
  for (let i = 0; i < 20; i++) { endTurn(a); clearEvents(a); endTurn(b); clearEvents(b); }
  assert.deepEqual(country(a).polls, country(b).polls);
  const c = country(a);
  const shown = c.polls.shown.defenseSpending.value;
  assert.notEqual(shown, c.polls.truth.defenseSpending, "顯示值不等於真實值");
  // 95% 信賴區間大致涵蓋真值（200 次抽樣至少 88%，防止誤差公式寫反）
  const S = newGame(3); let hit = 0;
  for (let i = 0; i < 200; i++) {
    advancePolls(S);
    const e = country(S).polls.shown.defenseSpending, truth = country(S).polls.truth.defenseSpending;
    if (Math.abs(e.value - truth) <= e.margin) hit++;
  }
  assert.ok(hit >= 176, `涵蓋率 ${hit}/200`);
});

test("民調：立場三類與政黨支持度加總為 100；歷史有上限", () => {
  const S = newGame(2);
  for (let i = 0; i < 80; i++) advancePolls(S);
  const c = country(S);
  const sum = (keys, src) => keys.reduce((a, k) => a + src[k], 0);
  assert.ok(Math.abs(sum(POLL_GROUPS.stance, c.polls.truth) - 100) < 1e-6);
  assert.ok(Math.abs(sum(POLL_GROUPS.vote, c.polls.truth) - 100) < 1e-6);
  assert.ok(Math.abs(sum(POLL_GROUPS.stance, Object.fromEntries(POLL_GROUPS.stance.map((k) => [k, c.polls.shown[k].value]))) - 100) < 0.5, "顯示值也正規化到 100");
  assert.ok(pollSeries(S, "govApproval").length <= 48);
});

test("委託民調：花預算換取更小的誤差；每回合每題一次；預算不足會被拒絕", () => {
  const S = newGame(5), c = country(S);
  const routine = c.polls.shown.chinaEngage;
  const b0 = c.budget;
  const r = commissionPoll(S, "chinaEngage", "large");
  assert.ok(r.ok);
  assert.equal(c.budget, b0 - POLL_TIERS.large.cost);
  assert.ok(r.result.margin < routine.margin, `${r.result.margin} < ${routine.margin}`);
  assert.equal(r.result.n, POLL_TIERS.large.n);
  assert.equal(commissionPoll(S, "chinaEngage", "quick").ok, false, "同回合不能重複委託");
  assert.equal(c.polls.shown.chinaEngage.n, POLL_TIERS.large.n, "最新值以較精確者為準");
  c.budget = 0;
  assert.equal(commissionPoll(S, "defenseSpending", "standard").ok, false);
  assert.equal(commissionPoll(S, "不存在", "standard").ok, false);
  assert.ok(marginOfError(50, 4000, 0.5) < marginOfError(50, 500, 1.6));
  // 群組一起調查：委託一黨的支持度會同時更新各黨
  c.budget = 50;
  assert.ok(commissionPoll(S, "vote_hc", "standard").ok);
  assert.equal(pollSeries(S, "vote_ca").at(-1).n, POLL_TIERS.standard.n);
  // 統獨立場改由每年第三季的年度民意調查提供，不能委託，也不扣錢
  for (const k of ["stance", "statusQuo", "independence", "unification"]) assert.equal(commissionPoll(S, k, "standard").ok, false, k);
  assert.equal(c.budget, 50 - POLL_TIERS.standard.cost);
});

test("政黨支持度民調一次委託：只花一次費用，各項合計 100、各有誤差與變化，真實民意不變", () => {
  const S = newGame(3), c = country(S);
  const b0 = c.budget, truth0 = { ...c.polls.truth };
  const r = commissionPoll(S, "vote", "standard");
  assert.ok(r.ok, r.message);
  assert.equal(c.budget, b0 - 2, "整組只扣一次標準調查費用");
  const keys = POLL_GROUPS.vote;
  assert.deepEqual(Object.keys(r.results).sort(), [...keys].sort());
  const sum = keys.reduce((a, k) => a + r.results[k].value, 0);
  assert.ok(Math.abs(sum - 100) < 0.5, `合計 ${sum}`);
  for (const k of keys) {
    assert.ok(r.results[k].margin > 0 && r.results[k].n === 1500);
    assert.equal(typeof r.results[k].change, "number");
    assert.equal(c.polls.shown[k].kind, "commissioned");
  }
  assert.deepEqual(c.polls.truth, truth0, "委託調查不改變真實民意");
  assert.equal(commissionPoll(S, "vote").ok, false, "同一回合不可重複委託");
  assert.equal(commissionPoll(S, "vote_ca").ok, false, "單項與整組共用次數");
  assert.ok(commissionPoll(S, "govApproval").ok, "其他單項議題仍可個別委託");
});

test("事件條件 poll：只讀民調顯示值，不讀真實值", () => {
  const S = newGame(9), c = country(S);
  c.polls.truth.defenseSpending = 90;
  c.polls.shown.defenseSpending = { ...c.polls.shown.defenseSpending, value: 40 };
  assert.ok(checkCondition(S, { poll: "defenseSpending", lt: 50 }));
  assert.ok(!checkCondition(S, { poll: "defenseSpending", gt: 80 }));
  assert.ok(!checkCondition(S, { poll: "chinaHard", gt: 0 }), "台灣沒有這個議題 → 條件不成立");
  S.player = "usa";
  assert.ok(checkCondition(S, { poll: "chinaHard", gt: 0 }));
});

test("事件效果 opinion.*：推動真實民意，立場三類仍加總為 100", () => {
  const S = newGame(4), t = country(S).polls.truth;
  const before = t.independence;
  const e = EVENTS.find((x) => x.id === "tw_poll_defense_support");
  assert.ok(e.choices[0].effects["opinion.defenseSpending"] !== undefined);
  S.pendingEvent = "tw_poll_defense_support";
  const d0 = t.defenseSpending;
  assert.ok(resolveEvent(S, 0).ok);
  assert.equal(Math.round(t.defenseSpending - d0), -1);
  // 直接套用
  const S2 = newGame(4);
  S2.pendingEvent = "tw_poll_usa_doubt";
  assert.ok(resolveEvent(S2, 0).ok);
  assert.ok(Math.abs(t.independence - before) < 1e-9 && Math.abs(t.statusQuo + t.independence + t.unification - 100) < 1e-6);
});

test("驗證器：認得 poll／pol／acts／opinion 的錯誤", () => {
  const bad = [{
    id: "x", category: "polling", title: "t", text: "x", weight: 5,
    conditions: [{ poll: "nope", gt: 1 }, { pol: "nope", gt: 1 }, { poll: "govApproval" }],
    choices: [{ label: "l", effects: { "opinion.zzz": 1 }, acts: [{ type: "fly" }, { type: "appointPremier", stance: "king" }, { type: "citizenInitiative", template: "ghost" }] }],
  }];
  const text = validateEvents(bad, { countryIds }).join("\n");
  for (const needle of ["未知的民調議題 nope", "未知的憲政欄位 nope", "poll 條件缺少比較運算", "opinion.zzz", "未知的 act 類型 fly", "stance", "ghost"]) assert.ok(text.includes(needle), `${needle}\n${text}`);
  assert.deepEqual(validateEvents(EVENTS, { countryIds }), []);
});

// ───────── 憲政：不信任案、解散立法院 ─────────
test("解散立法院：必須有不信任案通過後的窗口；戒嚴或緊急命令期間不得解散", () => {
  const S = newGame(1);
  assert.equal(dissolveLegislature(S).ok, false, "平時不能解散（增修條文第 2 條第 5 項）");
  assert.match(dissolveLegislature(S).message, /不信任案/);
  P(S).dissolveWindow = { turn: S.turn };
  P(S).martialLaw = true;
  assert.match(dissolveLegislature(S).message, /戒嚴/);
  P(S).martialLaw = false;
  P(S).emergency = { kind: "crisis", issuedTurn: S.turn, ratified: true };
  assert.match(dissolveLegislature(S).message, /緊急命令/);
  assert.equal(polFields(S).canDissolve, 0);
  P(S).emergency = null;
  assert.equal(polFields(S).canDissolve, 1);
  assert.equal(S.politics.ly.status, "sitting");
});

test("不信任案流程：全體過半才通過；通過後可解散，60 日內改選、任期重新起算；失敗則一年內不得再提", () => {
  // 失敗：國會全是執政黨
  const F = newGame(2);
  setSeats(F, { hc: 113 });
  P(F).nc = { filedTurn: F.turn, signers: 38 };
  const fail = resolveNoConfidence(F);
  assert.ok(fail.ok && !fail.passed);
  assert.equal(P(F).premier.ncBarUntil, nowAbs(F) + 12, "未通過：一年內不得對同一行政院長再提");
  assert.equal(P(F).dissolveWindow, null);

  // 通過：國會全是在野黨
  const S = newGame(2);
  setSeats(S, { ca: 113 });
  P(S).nc = { filedTurn: S.turn, signers: 113 };
  const r = resolveNoConfidence(S);
  assert.ok(r.passed && r.chain === "tw_nc_passed");
  assert.equal(P(S).lastVote.need, 57);
  assert.ok(P(S).premier.vacant, "閣揆須辭職");
  assert.ok(P(S).dissolveWindow);
  const oldStart = P(S).ly.termStart, now = nowAbs(S);
  const d = dissolveLegislature(S);
  assert.ok(d.ok && d.chain === "tw_snap_campaign");
  assert.equal(P(S).ly.status, "dissolved");
  assert.equal(P(S).dissolutions, 1);
  assert.ok(P(S).ly.snapElectionAbs - now <= 2, "六十日內改選（以月為單位 ≤ 2 個月；本實作 1 個月）");
  assert.equal(dissolveLegislature(S).ok, false, "窗口用掉後不能再解散");
  // 下回合舉行改選；新任期重新起算
  S.pendingEvent = null;
  assert.ok(endTurn(S).ok); clearEvents(S);
  assert.equal(P(S).ly.status, "sitting");
  assert.equal(seatsTotal(P(S).ly.seats), 113);
  assert.equal(P(S).ly.termStart, nowAbs(S));
  assert.ok(P(S).ly.termStart > oldStart);
  assert.equal(P(S).lastElection.kind, "snap");
  assert.equal(P(S).ly.snapElectionAbs, null);
});

test("不信任案是記名投票，黨團一起投：執政黨全部反對，提案的黨全部贊成，談不攏的小黨不領票，協商過的有人缺席", () => {
  const vote = (seats, nc, { lobby = 0, seed = 5, party = "hc", mine = null } = {}) => {
    const S = createGame({ seed, player: "taiwan", party }); setSeats(S, seats);
    P(S).nc = { filedTurn: S.turn, signers: 48, ...nc }; P(S).lobby = lobby; resolveNoConfidence(S, mine);
    const v = P(S).lastVote; assert.equal(v.yes + v.no + v.skip, 113, "每一席都算得到"); return v;
  };
  // 在野黨全部連署，合計剛好 57 席：一定過
  for (let seed = 1; seed <= 12; seed++) { const v = vote({ hc: 56, ca: 57 }, { by: ["ca"] }, { seed }); assert.deepEqual([v.yes, v.no, v.passed], [57, 56, true]); }
  // 小黨沒有連署：要嘛整個黨團跟著投，要嘛整個黨團不領票
  for (let seed = 1; seed <= 12; seed++) { const v = vote({ hc: 48, ca: 50, xs: 15 }, { by: ["ca"] }, { seed }); assert.ok([50, 65].includes(v.yes) && v.no === 48, JSON.stringify(v)); assert.equal(v.passed, v.yes === 65); }
  // 去協商過：反對票不變，對方有人那天沒有到場
  let away = 0;
  for (let seed = 1; seed <= 12; seed++) { const v = vote({ hc: 48, ca: 55, xs: 10 }, { by: ["ca", "xs"] }, { seed, lobby: 0.3 }); assert.equal(v.no, 48); assert.ok(v.yes < 65 && v.skip >= 4, JSON.stringify(v)); away++; if (!v.passed) assert.ok(v.yes <= 56); }
  assert.equal(away, 12);
  // 三黨在野：你的黨團怎麼按，就是那幾席
  const xs = (mine) => vote({ hc: 44, ca: 54, xs: 15 }, { by: ["ca"] }, { party: "xs", mine });
  assert.deepEqual(["yes", "no", "skip"].map((m) => { const v = xs(m); return [v.yes, v.no, v.skip, v.passed]; }), [[69, 44, 0, true], [54, 59, 0, false], [54, 44, 15, false]]);
});

test("不信任案通過後若十日內不解散，窗口於下回合失效", () => {
  const S = newGame(3);
  setSeats(S, { ca: 113 });
  P(S).nc = { filedTurn: S.turn, signers: 113 };
  resolveNoConfidence(S);
  S.pendingEvent = null;
  assert.ok(endTurn(S).ok); clearEvents(S);
  assert.equal(P(S).dissolveWindow, null);
  assert.equal(dissolveLegislature(S).ok, false);
});

test("事件串接：不信任案提出 → 表決通過 → 立即決定解散（同一回合內連鎖，不會卡住結束回合）", () => {
  const S = newGame(11);
  setSeats(S, { ca: 113 });
  P(S).nc = { filedTurn: S.turn, signers: 113 };
  S.pendingEvent = "tw_nc_filed";
  const r = resolveEvent(S, 3); // 「依程序等待表決」
  assert.ok(r.ok);
  assert.equal(S.pendingEvent, "tw_nc_passed", "通過後立即進入解散決策");
  const views = choiceViews(S, getPendingEvent(S));
  assert.ok(views[0].available, "解散選項可用");
  assert.ok(resolveEvent(S, 0).ok);
  assert.equal(S.pendingEvent, "tw_snap_campaign");
  assert.ok(resolveEvent(S, 0).ok);
  assert.equal(S.pendingEvent, null);
  assert.equal(P(S).ly.status, "dissolved");
  assert.ok(endTurn(S).ok, "處理完連鎖事件後可結束回合");
});

test("緊急命令：發布後須追認；不同意即失效；生效期間不得解散；可解除", () => {
  const A = newGame(4);
  setSeats(A, { ca: 113 }); // 全是在野黨 → 不追認
  assert.ok(issueEmergencyDecree(A, "crisis").ok);
  assert.equal(issueEmergencyDecree(A, "fiscal").ok, false, "不可同時發兩個");
  assert.ok(endTurn(A).ok);
  assert.equal(P(A).emergency, null, "立法院不同意 → 立即失效");
  assert.ok(P(A).chronicle.some((x) => x.text.includes("不同意追認緊急命令")));
  clearEvents(A);

  const B = newGame(4);
  setSeats(B, { hc: 113 });
  issueEmergencyDecree(B, "fiscal");
  assert.ok(endTurn(B).ok); clearEvents(B);
  assert.equal(P(B).emergency?.ratified, true);
  P(B).dissolveWindow = { turn: B.turn };
  assert.equal(dissolveLegislature(B).ok, false);
  assert.ok(liftEmergency(B).ok);
  assert.equal(P(B).emergency, null);
});

test("覆議：維持原決議需超過全體 1/2（57）", () => {
  const A = newGame(5); setSeats(A, { ca: 113 });
  assert.equal(reconsiderBill(A).maintained, true);
  const B = newGame(5); setSeats(B, { hc: 113 });
  assert.equal(reconsiderBill(B).maintained, false);
});

test("行政院長由總統任命，不須立法院同意；解散期間也能任命；同回合不可重複", () => {
  const S = newGame(6);
  P(S).ly.status = "dissolved";
  const no = P(S).premier.no;
  assert.ok(appointPremier(S, "technocrat").ok);
  assert.equal(P(S).premier.no, no + 1);
  assert.equal(P(S).premier.stance, "technocrat");
  assert.equal(appointPremier(S, "technocrat").ok, false);
  assert.equal(appointPremier(S, "king").ok, false);
});

test("台灣與中國都不能用通用的「提前舉行選舉」；美日仍可", () => {
  const S = newGame(1);
  const r = performAction(S, "snap");
  assert.equal(r.ok, false);
  assert.match(r.message, /不適用/);
  assert.equal(performAction(createGame({ seed: 1, player: "china" }), "snap").ok, false);
  const J = createGame({ seed: 1, player: "japan" });
  assert.equal(performAction(J, "snap").ok, true);
});

// ───────── 選舉週期 ─────────
test("選舉依真實時程（待查證）：2028 年 1 月總統與立委選舉（第 1 季）、2 月新國會、5 月新總統就職（第 2 季）", () => {
  const S = newGame(21);
  P(S).presidentParty = "hc"; P(S).president.termsServed = 1;
  const log = [];
  for (let i = 0; i < 6; i++) {
    const before = { ly: P(S).ly.termNo, el: P(S).lastElection, pres: P(S).president.termStart };
    if (S.gameOver?.continuable) continueAfterTerm(S);
    assert.ok(endTurn(S).ok); clearEvents(S);
    if (P(S).lastElection !== before.el) log.push(`election ${S.year}Q${Math.ceil(S.month / 3)}`);
    if (P(S).ly.termNo !== before.ly) log.push(`ly ${S.year}Q${Math.ceil(S.month / 3)}`);
    if (P(S).president.termStart !== before.pres) log.push(`pres ${S.year}Q${Math.ceil(S.month / 3)}`);
  }
  assert.ok(log.includes("election 2028Q1"), log.join(","));
  assert.ok(log.includes("ly 2028Q1"), log.join(","));
  assert.ok(log.includes("pres 2028Q2"), log.join(","));
  assert.equal(S.politics.ly.termStart, absMonth(2028, 2));
  assert.equal(S.politics.president.termStart, absMonth(2028, 5));
});

test("縣市首長選舉：2030 年第 4 季舉行，之後每 4 年；22 縣市分出勝負並影響支持率與下一次大選動能", () => {
  const S = newGame(22);
  S.year = 2030; S.month = 7;
  assert.equal(P(S).local.last, null);
  assert.ok(endTurn(S).ok);
  const last = P(S).local.last;
  assert.ok(last, "2030 年第 4 季應舉行");
  assert.equal(Object.values(last.wins).reduce((a, b) => a + b, 0), 22);
  assert.equal(P(S).local.nextAbs, absMonth(2034, 11));
  assert.ok(S.countries.taiwan.mem.queue.some((q) => q.event === "tw_local_election_aftermath") || S.pendingEvent === "tw_local_election_aftermath");
});

test("總統任期 4 年、連選得連任一次：第二任屆滿後不得再任同一人", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const S = newGame(seed);
    P(S).president.termsServed = 2;
    P(S).president.personNo = 5;
    holdPresidentialElection(S);
    const nx = P(S).president.pending;
    assert.equal(nx.termsServed, 1, "屆滿的第二任總統不能再連任");
    assert.equal(nx.personNo, 6);
  }
  let reelected = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const S = newGame(seed);
    holdPresidentialElection(S);
    const nx = P(S).president.pending;
    assert.ok(nx.termsServed <= 2);
    if (nx.termsServed === 2) { reelected++; assert.equal(nx.personNo, 1); assert.equal(nx.party, P(S).presidentParty); }
  }
  assert.ok(reelected > 0, "連任是可能發生的");
});

test("罷免總統：就職未滿一年不得罷免（選罷法第 70 條）", () => {
  const S = newGame(1);
  P(S).president.termStart = nowAbs(S) - 11;
  assert.equal(civicView(S).president.recallBarred, true, "就職才 11 個月 → 尚不得罷免");
  P(S).president.termStart = nowAbs(S) - 12;
  assert.equal(civicView(S).president.recallBarred, false, "滿 12 個月起可以罷免");
  P(S).president.termStart = nowAbs(S) - 5;
  assert.equal(civicView(S).president.recallBarred, true);
  let filed = 0;
  for (let i = 0; i < 300; i++) {
    const T2 = newGame(i + 1);
    P(T2).president.termStart = nowAbs(T2) - 5; setSeats(T2, { ca: 113 }); country(T2).approval = 10;
    advancePolitics(T2);
    if (T2.politics.recall) filed++;
  }
  assert.equal(filed, 0);
});

test("憲政狀態：同種子可重現、存檔往返無損、electionIn 反映下次全國性選舉", () => {
  const a = newGame(33), b = newGame(33);
  step(a, 3); step(b, 3); // 2028 年 1 月總統選舉之前（政黨輪替會結束遊戲）
  assert.equal(serialize(a), serialize(b));
  assert.deepEqual(deserialize(serialize(a)), a);
  const S = newGame(1);
  assert.ok(endTurn(S).ok);
  assert.equal(S.electionIn, Math.ceil((absMonth(2028, 1) - nowAbs(S)) / 3), "下次選舉為 2028 年 1 月（以季計）");
});

// ───────── 公民投票 ─────────
test("公投：預算、租稅、薪俸、人事事項不得提案", () => {
  const S = newGame(1);
  const r = proposeReferendum(S, "defense_budget_amount", "citizen");
  assert.equal(r.ok, false);
  assert.match(r.message, /預算/);
  assert.match(r.message, /第 2 條/);
});

test("公投範本：主文不超過 100 字（公投法第 9 條）；每個範本都有通過與不通過後果", () => {
  for (const t of REFERENDUM_TEMPLATES) {
    assert.ok(t.text.length <= 100, `${t.id} 主文 ${t.text.length} 字`);
    assert.ok(t.onPass && t.onFail, t.id);
  }
  assert.ok(REFERENDUM_TEMPLATES.some((t) => t.kind === "amendment") && REFERENDUM_TEMPLATES.some((t) => t.kind === "territory"));
});

test("國家定位相關公投採中立處理：通過後果以多種不確定反應呈現，不預設單一結果", () => {
  const title = REFERENDUM_BY_ID.national_title_amendment;
  assert.ok(title.onPass.random.length >= 3, "至少三種可能的外部反應");
  const rel = title.onPass.random.map((o) => o.effects["relations.usa"] ?? 0);
  assert.ok(new Set(rel).size >= 2, "美方反應並非單一方向");
  // 不通過也有後果（沒有「不通過就沒事」的偏向）
  assert.ok(Object.keys(title.onFail.effects).length > 0);
  for (const t of ["status_quo_reaffirm", "national_title_amendment", "territory_clause_amendment"]) {
    const txt = JSON.stringify(REFERENDUM_BY_ID[t]);
    assert.ok(!/應該|必須支持|正確的選擇/.test(txt), `${t} 不應含說教用語`);
  }
});

test("提案資格：公民不能提修憲；行政院只能提重大政策；立法院的修憲案須 3/4", () => {
  const S = newGame(1);
  assert.match(proposeReferendum(S, "national_title_amendment", "citizen").message, /只能由立法院/);
  assert.match(proposeReferendum(S, "energy_law_referendum", "executive").message, /重大政策/);
  assert.match(proposeReferendum(S, "energy_law_referendum", "legislature").message, /重大政策/);
  const r = proposeReferendum(S, "national_title_amendment", "legislature");
  assert.ok(r.ok && r.passed === false, "預設國會版圖下修憲案無法取得 3/4");
  assert.equal(P(S).lastVote.kind, "amendment");
  // 同一事項：被否決後 2 年內不得重提的規定只適用公投法第 14、15 條；修憲案可再提
  // 立法院一致支持時通過 → 公告半年後三個月內投票
  const tpl = REFERENDUM_BY_ID.national_title_amendment, keep = { ...tpl.lean };
  tpl.lean = { hc: 1, ca: 1, xs: 1, ot: 1 };
  try {
    const S2 = newGame(2);
    const ok2 = proposeReferendum(S2, "national_title_amendment", "legislature");
    assert.ok(ok2.ok && ok2.passed);
    const p = P(S2).referendum.proposals.at(-1);
    assert.ok(p.voteAbs - p.announcedAbs >= 6 && p.voteAbs - p.announcedAbs <= 9, "公告半年後、三個月內複決（增修條文第 1 條）");
  } finally { tpl.lean = keep; }
  // 提議人數不足 1/4
  const S3 = newGame(3);
  setSeats(S3, { ca: 113 });
  const tl = REFERENDUM_BY_ID.territory_clause_amendment, keepLean = { ...tl.lean };
  tl.lean = { hc: 0.9, ca: -1, xs: -1, ot: -1 };
  try { assert.match(proposeReferendum(S3, "territory_clause_amendment", "legislature").message, /提議人數不足/); } finally { tl.lean = keepLean; }
});

test("公投日：現行法為公告後 3–6 個月內，遇全國性選舉則同日；舊制（每二年八月）可切換比較", () => {
  const S = newGame(1);
  const ann = absMonth(2027, 1);
  assert.equal(chooseVoteAbs(S, ann, "ordinary"), ann + 3, "預設：公告後 3 個月");
  assert.equal(chooseVoteAbs(S, ann, "constitutional"), ann + 6, "憲法複決：公告半年後");
  // 全國性選舉落在窗口內 → 同日（2028-01 立委與總統選舉）
  const ann2 = absMonth(2027, 10);
  assert.equal(chooseVoteAbs(S, ann2, "ordinary"), absMonth(2028, 1), "窗口 2028-01～2028-04 內有選舉 → 同日");
  // 舊制：奇數年 8 月（2027 年 8 月 = 第 8 回合）
  assert.ok(isLegacyReferendumMonth(absMonth(2027, 8)) && !isLegacyReferendumMonth(absMonth(2028, 8)) && !isLegacyReferendumMonth(absMonth(2027, 7)));
  assert.equal(chooseVoteAbs(S, ann, "ordinary", "legacy_august"), absMonth(2027, 8));
  assert.equal(absMonth(2027, 8) - absMonth(2027, 1) + 1, 8, "遊戲第 8 回合 = 2027 年 8 月");
  assert.ok(setReferendumDayRule(S, "legacy_august").ok);
  assert.equal(setReferendumDayRule(S, "亂寫").ok, false);
  // 窗口內若有選舉，舊制仍以八月為準（舊制只有固定日）
  assert.equal(chooseVoteAbs(S, ann2, "ordinary", "legacy_august"), absMonth(2029, 8), "2027-10 公告 → 2027-08 已過，順延到 2029 年 8 月");
});

test("公民提案全程：審核 → 連署 → 查對 → 成立公告 → 投票；結果符合法定門檻並留下兩年限制", () => {
  const S = newGame(8);
  const r = proposeReferendum(S, "status_quo_reaffirm", "citizen");
  assert.ok(r.ok);
  assert.equal(proposeReferendum(S, "status_quo_reaffirm", "citizen").ok, false, "一案一事項、進行中不得重複提出");
  const stages = new Set();
  let p;
  for (let i = 0; i < 20 && !(p = P(S).referendum.proposals[0]).result; i++) {
    stages.add(p.stage); step(S);
  }
  p = P(S).referendum.proposals[0];
  assert.ok(p.result, `應在 40 個月內投票完畢（stage=${p.stage}）`);
  for (const s of ["review", "signature", "verify", "announced"]) assert.ok(stages.has(s), `缺少階段 ${s}`);
  const gap = p.voteAbs - p.announcedAbs;
  assert.ok(gap >= 3 && gap <= 6, `公告後 3–6 個月內投票，實際 ${gap}`);
  assert.equal(p.result.pass, referendumPasses("ordinary", p.result.yes, p.result.no, ELECTORATE));
  assert.equal(p.result.pass, p.result.yes > p.result.no && p.result.yes >= Math.ceil(ELECTORATE / 4));
  assert.equal(proposeReferendum(S, "status_quo_reaffirm", "citizen").ok, false, "公告結果起 2 年內不得就同一事項重提（第 32 條）");
  assert.match(proposeReferendum(S, "status_quo_reaffirm", "citizen").message, /二年/);
});

test("公投結果永遠與法定門檻函式一致（多種子）；通過／不通過各有發生", () => {
  let passN = 0, failN = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const S = newGame(seed);
    for (const id of ["status_quo_reaffirm", "defense_policy_principles", "cross_strait_agreement_review", "energy_law_referendum"]) {
      const tpl = REFERENDUM_BY_ID[id];
      P(S).referendum.proposals.push({ id: 900 + passN + failN, template: id, source: "citizen", stage: "announced", announcedAbs: nowAbs(S), voteAbs: nowAbs(S), campaign: { net: (seed % 7) * 2 - 6, turnout: 0, count: 0 }, polls: [] });
      const res = holdReferendum(S, P(S).referendum.proposals.at(-1));
      assert.equal(res.pass, referendumPasses(tpl.cls, res.yes, res.no, ELECTORATE));
      assert.equal(res.yes + res.no, res.votes);
      res.pass ? passN++ : failN++;
    }
  }
  assert.ok(passN > 10 && failN > 10, `pass=${passN} fail=${failN}`);
});

test("憲法複決的門檻比一般公投高：同樣的票數，一般公投過而憲法複決不過", () => {
  const E = ELECTORATE;
  // 投票率 60%、同意占有效票 65% → 同意票占選舉人 39%：一般公投通過，修憲複決不通過
  const votes = Math.round(E * 0.6), yes = Math.round(votes * 0.65), no = votes - yes;
  assert.ok(referendumPasses("ordinary", yes, no, E));
  assert.ok(!referendumPasses("constitutional", yes, no, E));
  // 投票率 85%、同意 62% → 52.7% 占選舉人：兩者都通過
  const v2 = Math.round(E * 0.85), y2 = Math.round(v2 * 0.62);
  assert.ok(referendumPasses("ordinary", y2, v2 - y2, E) && referendumPasses("constitutional", y2, v2 - y2, E));
});

test("與全國性選舉同日舉行時投票率較高", () => {
  const S = newGame(1);
  const mk = (abs) => {
    P(S).referendum.proposals.push({ id: abs, template: "defense_policy_principles", source: "citizen", stage: "announced", announcedAbs: 0, voteAbs: abs, campaign: { net: 0, turnout: 0, count: 0 }, polls: [] });
    return P(S).referendum.proposals.at(-1);
  };
  let withE = 0, without = 0;
  for (let i = 0; i < 30; i++) {
    withE += holdReferendum(S, mk(absMonth(2028, 1))).turnoutPct; // 2028 年 1 月大選
    without += holdReferendum(S, mk(absMonth(2028, 7))).turnoutPct;
  }
  assert.ok(withE / 30 > without / 30 + 10, `${withE / 30} vs ${without / 30}`);
});

test("防禦性公投：需緊張度 ≥ 70 且議題屬國家安全；不適用連署與期間，下個月投票", () => {
  const S = newGame(1);
  assert.match(proposeReferendum(S, "status_quo_reaffirm", "defensive").message, /第 16 條/);
  S.tension = 80;
  assert.equal(proposeReferendum(S, "energy_law_referendum", "defensive").ok, false);
  const r = proposeReferendum(S, "status_quo_reaffirm", "defensive");
  assert.ok(r.ok);
  const p = r.proposal;
  assert.equal(p.voteAbs - p.announcedAbs, 1);
});

test("宣導與民調：花預算、有次數上限；中立資訊提高投票率；委託公投民調得到同意度與誤差", () => {
  const S = newGame(1);
  P(S).referendum.proposals.push({ id: 1, template: "defense_policy_principles", source: "citizen", stage: "announced", announcedAbs: nowAbs(S), voteAbs: nowAbs(S) + 3, campaign: { net: 0, turnout: 0, count: 0 }, polls: [] });
  P(S).referendum.nextId = 2;
  const c = country(S), b0 = c.budget;
  assert.ok(campaignReferendum(S, 1, "info").ok);
  assert.equal(c.budget, b0 - 2);
  assert.ok(P(S).referendum.proposals[0].campaign.turnout > 0);
  assert.ok(campaignReferendum(S, 1, "for").ok);
  assert.ok(P(S).referendum.proposals[0].campaign.net > 0);
  assert.ok(campaignReferendum(S, 1, "against").ok && campaignReferendum(S, 1, "info").ok);
  assert.equal(campaignReferendum(S, 1, "info").ok, false, "宣導上限 4 次");
  assert.equal(campaignReferendum(S, 1, "亂寫").ok, false);
  const q = commissionReferendumPoll(S, 1, "large");
  assert.ok(q.ok);
  assert.equal(commissionReferendumPoll(S, 1, "large").ok, false, "同回合一次");
  const p = P(S).referendum.proposals[0].polls.at(-1);
  assert.ok(p.value > 0 && p.value < 100 && p.margin > 0);
  assert.ok(Math.abs(p.value - supportTruth(S, REFERENDUM_BY_ID.defense_policy_principles) - 0) < 10);
});

test("民調驅動事件：政府支持率低時才出現「支持率下滑」事件（讀的是顯示值）", () => {
  const S = newGame(1), c = country(S);
  c.polls.shown.govApproval = { ...c.polls.shown.govApproval, value: 30 };
  assert.ok(checkCondition(S, EVENTS.find((e) => e.id === "tw_poll_support_slump").conditions[0]));
  c.polls.shown.govApproval = { ...c.polls.shown.govApproval, value: 60 };
  assert.ok(!checkCondition(S, EVENTS.find((e) => e.id === "tw_poll_support_slump").conditions[0]));
});

// ───────── 存檔遷移 ─────────
test("存檔版本為 12；舊版存檔不升級；新存檔含民調與憲政狀態，可往返並繼續遊玩", () => {
  assert.equal(SAVE_VERSION, 12);
  const S = newGame(12);
  step(S, 6);
  for (const v of [1, 2, 3, 4]) assert.throws(() => deserialize(JSON.stringify({ v, state: S })));
  const m = deserialize(serialize(S));
  for (const [id, c] of Object.entries(m.countries)) { assert.ok(c.polls?.truth && c.polls.shown && c.polls.history, id); assert.ok(Object.keys(c.polls.shown).length > 0); }
  assert.equal(m.politics.ly.seats.hc + m.politics.ly.seats.ca + m.politics.ly.seats.xs + m.politics.ly.seats.ot, 113);
  step(m, 20);
  assert.ok(civicView(m).active);
});

test("存檔與全新存檔一樣可往返", () => {
  const S = newGame(15);
  step(S, 5);
  const again = deserialize(serialize(S));
  assert.deepEqual(again, S);
});

test("不是台灣時不執行憲政模組：民調照常、憲政檢視為停用、通用選舉照舊", () => {
  const S = createGame({ seed: 2, player: "usa" });
  step(S, 14);
  assert.equal(civicView(S).active, false);
  assert.ok(pollValue(S, "govApproval") > 0);
  assert.equal(S.politics.chronicle.length, 0);
  assert.ok(S.log.some((l) => l.includes("定期選舉結果")));
});

/** 兩岸與內政的情境：g 由 1（都很好）到 −1（都很差）；只換一邊時另一邊給 0。 */
const climate = (S, cross, home) => {
  const c = S.countries.taiwan, h = (mid, span) => mid + span * home; S.tension = 36 - 36 * cross; S.crossStrait = { attitude: 50 + 30 * cross, response: "", turn: 0 }; c.relations.china = 65 + 20 * cross;
  c.approval = h(48, 40); c.budget = h(50, 45); c.legitimacy = h(70, 28); c.gdp = c.trade = c.stability = h(58, 35);
};
const LEVELS = [1, 0.5, 0, -0.5, -1];
const localAt = (seed, party, cross, home) => { const S = createGame({ seed, player: "taiwan" }); P(S).presidentParty = party; climate(S, cross, home); holdLocalElections(S); return P(S).local.last.wins; };
const lyAt = (seed, party, cross, home) => { const S = createGame({ seed, player: "taiwan" }); P(S).presidentParty = party; climate(S, cross, home); holdLegislativeElection(S, false); return P(S).lastElection.seats; };

test("兩岸與內政變差時，執政黨的縣市與立委席次都不會變多（同一個種子）", () => {
  for (let seed = 1; seed <= 12; seed++) for (const party of ["hc", "ca", "xs"]) for (const at of [localAt, lyAt]) for (const path of [(g) => [g, g], (g) => [g, 0], (g) => [0, g], (g) => [g, -1], (g) => [-1, g], (g) => [g, 1], (g) => [1, g]]) {
    const got = LEVELS.map((g) => at(seed, party, ...path(g))[party]);
    assert.ok(got.every((n, i) => !i || n <= got[i - 1]), `${at === lyAt ? "立委" : "縣市"} ${party} 種子 ${seed}：${got}`);
  }
});

test("縣市長選舉：兩岸與內政同時一面倒才會 22 比 0；只有一邊差或局勢普通不會；總數 22；中國玩家沿用舊規則", () => {
  const run = (cross, home) => Array.from({ length: 40 }, (_, k) => localAt(k + 1, "hc", cross, home)), swept = (w) => Object.values(w).includes(22), n = (l) => l.filter(swept).length;
  for (const l of [run(0, 0), run(-1, 0), run(0, -1), run(1, 0), run(1, -1), run(-1, 1)]) { assert.equal(n(l), 0); assert.ok(l.every((w) => Object.values(w).reduce((a, b) => a + b, 0) === 22)); }
  assert.ok(n(run(-1, -1)) >= 30 && n(run(1, 1)) >= 30);
  assert.ok(run(0, 0).some((w) => w.other > 0));
  const S = createGame({ seed: 4, player: "taiwan" }); climate(S, -1, -1); holdLocalElections(S);
  assert.match(S.results.at(-1).impact, /兩岸情勢緊張.*內政拖累/);
  assert.equal(landOf(1, -1), 0); assert.equal(landOf(0.3, 0.3), 0);
  const C = createGame({ seed: 4, player: "china" }); holdLocalElections(C); assert.equal(P(C).local.last.cross, undefined);
});

test("立委席次：平常的變動不大，兩岸與內政同時一面倒時才容易超過 30 席；沒有硬上限，總數 113", () => {
  const move = (cross, home) => Array.from({ length: 40 }, (_, k) => { const S = createGame({ seed: k + 1, player: "taiwan" }), was = { ...P(S).ly.seats }; climate(S, cross, home); holdLegislativeElection(S, false); const e = P(S).lastElection.seats; assert.equal(seatsTotal(e), 113); return Math.max(...["hc", "ca", "xs"].map((id) => Math.abs(e[id] - (was[id] ?? 0)))); });
  const big = (l) => l.filter((d) => d > 30).length;
  assert.ok(big(move(0, 0)) <= 2); assert.ok(big(move(-1, -1)) >= 20, `${big(move(-1, -1))}`);
  assert.ok(big(move(-1, 0)) < big(move(-1, -1)));
});

test("立委選舉結果：政黨票和區域票都列出來，席次多的排前面；兩張票的第一名不同黨，會說為什麼", () => {
  let split = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const S = createGame({ seed, player: "taiwan" }); climate(S, seed % 3 - 1, seed % 2 ? -0.5 : 0.5); Object.assign(S.countries.taiwan.polls.truth, { vote_hc: 36, vote_ca: 36, vote_xs: 22 }); holdLegislativeElection(S, false);
    const r = S.results.at(-1), e = P(S).lastElection, rows = r.rows.filter(([k]) => k !== "投票率"), top = (o) => ["hc", "ca", "xs"].sort((a, b) => o[b] - o[a])[0], seats = rows.map(([, v]) => +v.match(/｜(\d+) 席$/)[1]);
    for (const [k, v] of rows) assert.match(v, /^政黨票 [\d.]+%｜區域票 [\d.]+%｜\d+ 席$/, k);
    assert.deepEqual(seats, [...seats].sort((a, b) => b - a)); assert.equal(seats.reduce((a, b) => a + b, 0), 113);
    assert.ok(Math.abs(rows.reduce((a, [, v]) => a + +v.match(/區域票 ([\d.]+)%/)[1], 0) - 100) < 1.2); // 兩張票都不到 1% 又沒有席次的不列
    if (top(e.shares) !== top(e.seats)) { split++; assert.match(r.impact, /政黨票最多的是.*席次最多的卻是.*兩張票分開投/); } else assert.doesNotMatch(r.impact, /兩張票分開投/);
  }
  assert.ok(split >= 3, `${split}`);
});

test("陳怡君以無黨籍選上，席次表的「其他」就有她那一席；那一席不從你的黨來", () => {
  for (let seed = 1; seed <= 20; seed++) for (const party of ["hc", "ca", "xs"]) {
    const at = (won) => { const S = createGame({ seed, player: "taiwan", party }); if (won) S.countries.taiwan.mem.seen.arc_hai_4 = { turn: 1, choice: 0 }; holdLegislativeElection(S, false); return P(S).lastElection.seats; }, a = at(false), b = at(true);
    assert.equal(seatsTotal(b), 113); assert.ok(b.ot >= 1); assert.equal(b[party], a[party]); assert.equal(b.ot, Math.max(1, a.ot));
  }
});

test("跟著公投來的事，公投真的在跑才會來：對岸只對碰到兩岸的題目出聲，布條要等投票日排定", () => {
  const S = newGame(3), at = (template, stage) => { P(S).referendum.proposals = template ? [{ template, stage }] : []; const f = polFields(S); return [f.refCross, f.refSign, f.refVote]; };
  assert.deepEqual(at(null), [0, 0, 0]); assert.deepEqual(at("status_quo_reaffirm", "signature"), [1, 1, 0]); assert.deepEqual(at("status_quo_reaffirm", "announced"), [1, 0, 1]);
  assert.deepEqual(at("cross_strait_agreement_review", "voted"), [0, 0, 0]);
  const other = REFERENDUM_TEMPLATES.find((t) => !["status_quo_reaffirm", "national_title_amendment", "territory_clause_amendment", "cross_strait_agreement_review"].includes(t.id)).id; assert.deepEqual(at(other, "announced"), [0, 0, 1]);
  const cond = (id, key) => EVENTS.find((e) => e.id === id).conditions.some((c) => c.pol === key && c.gte === 1);
  assert.ok(cond("cs_referendum_reaction", "refCross")); assert.ok(cond("party_referendum_mobilization", "refVote"));
});

test("單一政黨 85 席（全體 3/4）：能在立法院通過修憲案的提出，仍要公民複決；84 席不行；選後畫面會提醒", () => {
  const at = (n) => { const S = createGame({ seed: 6, player: "taiwan" }); P(S).ly.seats = { hc: n, ca: 105 - n, xs: 6, ot: 2 }; return proposeReferendum(S, "national_title_amendment", "legislature"); };
  const yes = at(85); assert.equal(yes.ok, true); assert.notEqual(yes.passed, false); assert.notEqual(yes.proposal.stage, "passed");
  assert.equal(at(84).passed, false);
  for (let seed = 1, hit = 0; seed <= 40 && !hit; seed++) { const S = createGame({ seed, player: "taiwan" }); climate(S, 1, 1); Object.assign(S.countries.taiwan.polls.truth, { vote_hc: 55, vote_ca: 33, vote_xs: 9 }); holdLegislativeElection(S, false); hit = P(S).lastElection.seats.hc >= 85; if (hit) assert.match(S.results.at(-1).impact, /四分之三.*公民複決/); assert.ok(hit || seed < 40); }
});
