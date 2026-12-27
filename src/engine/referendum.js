// 公民投票。依據：公民投票法（全國法規資料庫，114.12.03 修正；查證 2026-12-15）、憲法增修條文第 1、4、12 條。
//
// 提案路徑（公投法）：
//   citizen     公民提案：提案人 ≥ 選舉人總數 1/10,000（第 10 條）→ 審核 ≤60 日 → 連署 ≥ 1.5%（第 12 條，6 個月內）
//               → 戶政查對 ≤60 日（第 13 條）→ 成立公告 → 公告後 3–6 個月內投票（第 23 條）
//   executive   行政院提案（僅「重大政策」，第 14 條），經立法院同意（15 日內議決）；被否決 2 年內不得重提
//   legislature 立法院提案：重大政策（第 15 條第 2 項，院會通過）或修憲／領土變更案（憲法複決，第 15 條第 1 項）
//   defensive   防禦性公投（第 16 條）：國家遭受外力威脅致主權有改變之虞，總統經行政院院會決議交付；
//               不適用提案連署與投票日期間規定（但通過門檻仍適用第 29 條）。本遊戲以「緊張度 ≥ 70」作為情境判斷，不是法律認定。
// 通過門檻：第 29 條（同意 > 不同意，且同意票 ≥ 投票權人總額 1/4）；憲法複決：同意票須「過」選舉人總額 1/2。
// 限制：預算、租稅、薪俸及人事事項不得提案（第 2 條第 4 項）；公告結果後 2 年內不得就同一事項重提（第 32 條）。
//
// 投票日：現行第 23 條為「公告成立後 3 個月起至 6 個月內舉行；期間內有全國性選舉者，與該選舉同日」。
// 現行條文已不含「每兩年 8 月第四個星期六」；該舊制保留為可切換規則 dayRule: "legacy_august"（預設不使用）。
import { reportResult } from "./election_report.js";
import { REFERENDUM_BY_ID, REFERENDUM_KINDS, REFERENDUM_TEMPLATES, ELECTORATE, PARTY_IDS } from "../data/politics.js";
import { playerParty } from "./parliament.js";
import { LY_ELECTION_OFFSET, PRES_ELECTION_OFFSET } from "./politics.js";
import { country, addLog, applyEffects, ok, fail, MONTHS_PER_TURN } from "./state.js";
import { nextFloatOf, gaussOf } from "./rng.js";
import { POLL_TIERS, COMMISSIONED_NON_SAMPLING } from "../data/politics.js";
import { truthOf, samplePercent, marginOfError } from "./polls.js";
import { nowAbs, simulateVote, referendumPasses, atLeast, T, amendmentVotePasses } from "./constitution.js";

export const newReferendumState = () => ({ nextId: 1, proposals: [], locks: [], history: [], dayRule: "law_2025" });

const R = (S) => S.politics.referendum;
const clampF = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const FINAL = new Set(["voted", "abandoned", "rejected"]);

/** 全國性選舉的月份（絕對月），用於「與選舉同日」的判斷。 */
export function nationalElectionMonths(S) {
  const { ly, president } = S.politics, out = [];
  if (ly.snapElectionAbs != null) out.push(ly.snapElectionAbs);
  if (ly.status === "sitting") out.push(ly.termStart + LY_ELECTION_OFFSET);
  out.push(president.termStart + PRES_ELECTION_OFFSET);
  return out;
}

/** 舊制（公投法第 23 條，114.12.03 修正前）：每二年 8 月第四個星期六，自 110 年（2021）起，即奇數年 8 月。 */
export const isLegacyReferendumMonth = (abs) => {
  const year = Math.floor(abs / 12), month = (abs % 12) + 1;
  return month === 8 && year >= 2021 && year % 2 === 1;
};

/** 依規則決定投票月份（絕對月）。 */
export function chooseVoteAbs(S, announcedAbs, cls, rule = R(S).dayRule) {
  const win = cls === "constitutional" ? [announcedAbs + 6, announcedAbs + 9] : [announcedAbs + 3, announcedAbs + 6];
  const elections = nationalElectionMonths(S).filter((e) => e >= win[0] && e <= win[1]).sort((a, b) => a - b);
  if (rule === "legacy_august" && cls === "ordinary") {
    for (let a = win[0]; a < win[0] + 30; a++) if (isLegacyReferendumMonth(a)) return a;
  }
  return elections.length ? elections[0] : win[0];
}

/** 「同意」的真實支持度（隱藏）。 */
export function supportTruth(S, tpl) {
  const c = country(S);
  let v = tpl.support.offset;
  for (const [issue, w] of tpl.support.terms) v += w * (truthOf(c, issue) ?? 0);
  return clampF(v, 1, 99);
}

/** 這一題現在能不能提：沒有在跑，兩年內也沒有投過。 */
export const refOpen = (S, id) => !lockOf(S, id) && !activeOf(S, id);
const lockOf = (S, id) => R(S).locks.find((l) => l.template === id && l.untilAbs > nowAbs(S));
const activeOf = (S, id) => R(S).proposals.find((p) => p.template === id && !FINAL.has(p.stage));

function weightedPick(holder, items) {
  const total = items.reduce((a, o) => a + (o.weight ?? 1), 0);
  let r = nextFloatOf(holder) * total;
  for (const o of items) { r -= o.weight ?? 1; if (r < 0) return o; }
  return items.at(-1);
}

function announce(S, p, reason) {
  const tpl = REFERENDUM_BY_ID[p.template];
  p.stage = "announced";
  p.announcedAbs = nowAbs(S);
  p.voteAbs = reason?.voteAbs ?? chooseVoteAbs(S, p.announcedAbs, tpl.cls);
  const months = p.voteAbs - p.announcedAbs;
  addLog(S, `公民投票案「${tpl.title}」成立並公告，預定 ${months} 個月後投票。`);
}

const lock = (S, p, why) => R(S).locks.push({ template: p.template, untilAbs: nowAbs(S) + 24, why });

/** 席次達全體立委 3/4（113 席中的 85 席）的政黨；沒有就是 undefined。增修條文第 12 條：1/4 提議、3/4 出席、出席 3/4 決議，之後仍要公民複決。 */
export const superParty = (S) => PARTY_IDS.find((id) => (S.politics.ly.seats[id] ?? 0) >= T.amendQuorum);
/** 立法院對公投提案／修憲案的表決（以各黨傾向模擬）。 */
function lyDecide(S, tpl) {
  const ly = S.politics.ly;
  const v = simulateVote(S.politics, ly.seats, tpl.lean);
  const constitutional = tpl.cls === "constitutional";
  const big = constitutional && superParty(S);
  if (big && (big === playerParty(S) || tpl.lean[big] > 0)) { v.yes = Math.max(v.yes, ly.seats[big]); v.no = v.total - v.yes; } // 單一政黨有 3/4 席次：黨團表決一致，自己就能通過修憲案的提出
  const passed = constitutional ? amendmentVotePasses(v.total, v.yes) : v.yes > v.no;
  S.politics.lastVote = { kind: constitutional ? "amendment" : "referendum", yes: v.yes, no: v.no, need: constitutional ? atLeast(v.total, 3, 4) : null, total: v.total, passed, turn: S.turn, label: tpl.title };
  return { passed, ...v };
}

/**
 * 提出公投案。source：citizen｜executive｜legislature｜defensive。回傳 { ok, message?, toast?, proposal? }。
 */
export function proposeReferendum(S, templateId, source) {
  if (S.player !== "taiwan") return fail("公民投票機制僅適用於台灣。");
  const tpl = REFERENDUM_BY_ID[templateId];
  if (!tpl) return fail("未知的公投範本。");
  const P = S.politics, now = nowAbs(S);
  if (tpl.forbidden) return fail(`不得提案：${tpl.forbidden.reason}（${tpl.forbidden.basis}）`);
  if (lockOf(S, templateId)) return fail("同一事項於公告結果（或否決）起二年內不得重行提出（公民投票法第 12、14、15、32 條）。");
  if (activeOf(S, templateId)) return fail("同一事項已有進行中的提案（一案一事項）。");

  const constitutional = tpl.cls === "constitutional";
  const p = { id: R(S).nextId, template: templateId, source, stage: "drafted", createdAbs: now, createdTurn: S.turn,
    signaturePct: 0, campaign: { net: 0, turnout: 0, count: 0 }, polls: [], result: null };

  if (source === "citizen") {
    if (constitutional) return fail("憲法修正案與領土變更案只能由立法院提出（增修條文第 1、12 條）。");
    p.stage = "review"; p.stageUntilAbs = now + 2; // 審核 ≤ 60 日（第 10 條）
  } else if (source === "executive" || source === "legislature") {
    if (P.ly.status !== "sitting") return fail("立法院解散期間無法審議提案。");
    if (source === "executive" && tpl.kind !== "policy") return fail("行政院僅得就「重大政策」提出公投案（公民投票法第 14 條）。");
    if (source === "legislature" && !constitutional && tpl.kind !== "policy") return fail("立法院以院會通過方式僅得提「重大政策」公投案（第 15 條第 2 項）；法律複決與立法原則創制須由公民連署。");
    if (constitutional) {
      const mine = playerParty(S), proposers = superParty(S) === mine ? P.ly.seats[mine] : Object.entries(tpl.lean).reduce((a, [party, l]) => a + (l > 0.15 ? P.ly.seats[party] ?? 0 : 0), 0);
      if (proposers < T.amendPropose) return fail(`提議人數不足：需全體立法委員 1/4（${T.amendPropose} 人），目前支持此案的黨團僅 ${proposers} 席。`);
    }
    const d = lyDecide(S, tpl);
    if (!d.passed) {
      if (!constitutional) lock(S, p, "立法院否決"); // 第 14 條第 3 項、第 15 條第 3 項
      p.stage = "rejected"; R(S).proposals.push(p); R(S).nextId++;
      const need = constitutional ? `需出席 ${T.amendQuorum} 人且出席者 3/4 同意` : "需同意多於不同意";
      addLog(S, `立法院表決「${tpl.title}」：同意 ${d.yes}、不同意 ${d.no}，未通過（${need}）。`);
      return ok({ toast: `立法院未通過：同意 ${d.yes}／不同意 ${d.no}`, proposal: p, passed: false });
    }
    addLog(S, `立法院表決「${tpl.title}」：同意 ${d.yes}、不同意 ${d.no}，通過。`);
  } else if (source === "defensive") {
    if (!tpl.defensive) return fail("此議題不屬於可交付防禦性公投的國家安全事項。");
    if (S.tension < 70) return fail("防禦性公投須「國家遭受外力威脅致國家主權有改變之虞」（公民投票法第 16 條）；遊戲內以緊張度 ≥ 70 作為情境條件。");
    R(S).proposals.push(p); R(S).nextId++;
    announce(S, p, { voteAbs: now + 1 });
    return ok({ toast: "已交付防禦性公民投票（下一季投票）。", proposal: p, passed: true });
  } else return fail("未知的提案來源。");

  R(S).proposals.push(p); R(S).nextId++;
  if (source !== "citizen") announce(S, p);
  else addLog(S, `公民團體提出「${tpl.title}」公投案，進入主管機關審核。`);
  return ok({ toast: source === "citizen" ? "公投案已提出，進入審核。" : "提案通過立法院，已公告。", proposal: p, passed: true });
}

/** 由事件啟動的公民提案（不經玩家）。 */
export function citizenInitiative(S, templateId) {
  const r = proposeReferendum(S, templateId, "citizen");
  return r;
}

/** 公告後的宣導：for／against 為政府表態（行政中立爭議，合法性 −1），info 為中立資訊（提高投票率、合法性 +1）。 */
export function campaignReferendum(S, id, stance) {
  const p = R(S).proposals.find((x) => x.id === id);
  if (!p || p.stage !== "announced") return fail("只有已公告、尚未投票的提案可以宣導。");
  if (!["for", "against", "info"].includes(stance)) return fail("無效的宣導立場。");
  const c = country(S);
  if (p.campaign.count >= 4) return fail("此案的宣導已達上限。");
  if (c.budget < 2) return fail(`財政能力不足，還差 ${Math.ceil(2 - c.budget)}。`);
  c.budget -= 2; p.campaign.count++;
  if (stance === "info") { p.campaign.turnout += 1.2; applyEffects(S, { legitimacy: 1 }); }
  else { p.campaign.net += stance === "for" ? 2.2 : -2.2; applyEffects(S, { legitimacy: -1 }); }
  const label = { for: "政府表態支持", against: "政府表態反對", info: "中立資訊宣導" }[stance];
  addLog(S, `「${REFERENDUM_BY_ID[p.template].title}」：${label}。`);
  return ok({ toast: label });
}

/** 委託民調：「同意」支持度。 */
export function commissionReferendumPoll(S, id, tier = "standard") {
  const p = R(S).proposals.find((x) => x.id === id), t = POLL_TIERS[tier];
  if (!p || FINAL.has(p.stage) || !t) return fail("沒有可調查的公投案或規格無效。");
  const c = country(S);
  if (p.polls.at(-1)?.turn === S.turn) return fail("本回合已調查過此案。");
  if (c.budget < t.cost) return fail(`財政能力不足，無法委託民調，還差 ${Math.ceil(t.cost - c.budget)}。`);
  c.budget -= t.cost;
  const tpl = REFERENDUM_BY_ID[p.template];
  const truth = clampF(supportTruth(S, tpl) + p.campaign.net, 1, 99);
  const value = Math.round(samplePercent(c, truth, t.n, COMMISSIONED_NON_SAMPLING) * 10) / 10;
  const margin = Math.round(marginOfError(value, t.n, COMMISSIONED_NON_SAMPLING) * 10) / 10;
  p.polls.push({ turn: S.turn, value, margin, n: t.n });
  addLog(S, `委託「${t.label}」：「${tpl.title}」同意 ${value}%（±${margin}）。`);
  return ok({ toast: `同意 ${value}%（±${margin}，n=${t.n}）` });
}

/** 切換投票日規則（預設依現行法；舊制「每二年八月」供比較）。 */
export function setReferendumDayRule(S, rule) {
  if (!["law_2025", "legacy_august"].includes(rule)) return fail("未知的規則。");
  R(S).dayRule = rule;
  return ok();
}

// ───────── 回合推進 ─────────
export function referendumTick(S) {
  const now = nowAbs(S), P = S.politics, rs = R(S);
  rs.locks = rs.locks.filter((l) => l.untilAbs > now);
  for (const p of rs.proposals) {
    const tpl = REFERENDUM_BY_ID[p.template];
    if (p.stage === "review" && now >= p.stageUntilAbs) { p.stage = "signature"; p.deadlineAbs = now + 6; addLog(S, `「${tpl.title}」通過審核，開始連署（需選舉人總數 1.5%，限 6 個月內）。`); }
    else if (p.stage === "signature") {
      const speed = 11 + (supportTruth(S, tpl) - 50) * 0.7 + tpl.salience * 8 + gaussOf(P) * 3;
      p.signaturePct = Math.min(100, p.signaturePct + Math.max(0, speed) * MONTHS_PER_TURN); // speed 為每月進度，一回合 = 一季
      if (p.signaturePct >= 100) { p.stage = "verify"; p.stageUntilAbs = now + 2; addLog(S, `「${tpl.title}」連署人數達標，送戶政機關查對。`); }
      else if (now >= p.deadlineAbs) { p.stage = "abandoned"; lock(S, p, "連署逾期視為放棄"); addLog(S, `「${tpl.title}」連署逾期，視為放棄；二年內不得就同一事項重提（公民投票法第 12 條）。`); }
    } else if (p.stage === "verify" && now >= p.stageUntilAbs) announce(S, p);
    else if (p.stage === "announced" && now >= p.voteAbs) holdReferendum(S, p);
  }
}

export function holdReferendum(S, p) {
  const tpl = REFERENDUM_BY_ID[p.template], P = S.politics, now = nowAbs(S);
  const sameDay = nationalElectionMonths(S).includes(p.voteAbs); // 依排定的投票月份判斷是否與全國性選舉同日
  const turnout = clampF(0.38 + 0.3 * tpl.salience + (sameDay ? 0.18 : 0) + p.campaign.turnout / 100 + gaussOf(P) * 0.02, 0.2, 0.88);
  const share = clampF(supportTruth(S, tpl) + p.campaign.net + gaussOf(P) * 2, 1, 99) / 100;
  const votes = Math.round(ELECTORATE * turnout), yes = Math.round(votes * share), no = votes - yes;
  const pass = referendumPasses(tpl.cls, yes, no, ELECTORATE);
  p.stage = "voted";
  p.result = { turn: S.turn, yes, no, votes, turnoutPct: Math.round(turnout * 1000) / 10, yesPctOfValid: Math.round(share * 1000) / 10, yesPctOfElectorate: Math.round((yes / ELECTORATE) * 1000) / 10, pass, sameDay };
  lock(S, p, pass ? "公告結果起二年內不得重提" : "公告結果起二年內不得重提");
  const w = (n) => `${(n / 10000).toFixed(0)} 萬`;
  const need = tpl.cls === "constitutional" ? "同意票須過選舉人總額 1/2" : "同意多於不同意，且同意票達投票權人總額 1/4";
  addLog(S, `公民投票「${tpl.title}」${sameDay ? "（與全國性選舉同日）" : ""}：投票率 ${p.result.turnoutPct}%，同意 ${w(yes)}（占投票權人 ${p.result.yesPctOfElectorate}%）、不同意 ${w(no)}；${pass ? "通過" : "不通過"}（${need}）。`);
  reportResult(S, { title: `公投結果：${tpl.title}`, lead: pass ? "通過" : "不通過", rows: [["投票率", `${p.result.turnoutPct}%`], ["同意", `${w(yes)}（投票權人 ${p.result.yesPctOfElectorate}%）`], ["不同意", w(no)]],
    gap: "", impact: need, next: ["處理公投後續（公告後的施政義務）"] });
  const spec = pass ? tpl.onPass : tpl.onFail;
  applyEffects(S, spec.effects);
  let text = spec.text ?? "";
  if (spec.random?.length) { const o = weightedPick(P, spec.random); applyEffects(S, o.effects); text = o.text ?? text; }
  p.result.outcomeText = text;
  if (text) addLog(S, `公投後續：${text}`);
  S.lastEvent = `公民投票「${tpl.title}」${pass ? "通過" : "不通過"}。${text}`;
  R(S).history.push({ id: p.id, template: p.template, turn: S.turn, ...p.result });
  // 結果公告後的後續（公投法第 30 條），以及一則讓玩家表態的後續事件
  P.refAftermath = { template: p.template, pass };
  (S.countries.taiwan.mem.queue).push({ event: "tw_ref_aftermath", due: S.turn });
  return p.result;
}

export const referendumKindLabel = (tpl) => REFERENDUM_KINDS[tpl.kind].label;

/** 給 UI：可提出的範本與各來源的可行性。 */
export function referendumView(S) {
  const rs = R(S), now = nowAbs(S);
  return {
    dayRule: rs.dayRule,
    templates: REFERENDUM_TEMPLATES.map((t) => ({
      id: t.id, title: t.title, text: t.text, kind: t.kind, kindLabel: REFERENDUM_KINDS[t.kind].label, cls: t.cls, basis: REFERENDUM_KINDS[t.kind].basis,
      forbidden: t.forbidden ?? null, defensive: !!t.defensive,
      sources: t.cls === "constitutional" ? ["legislature"] : t.kind === "policy" ? ["citizen", "executive", "legislature", ...(t.defensive ? ["defensive"] : [])] : ["citizen"],
      locked: !!lockOf(S, t.id), active: !!activeOf(S, t.id),
    })),
    proposals: rs.proposals.map((p) => ({ ...p, title: REFERENDUM_BY_ID[p.template].title, monthsToVote: p.voteAbs != null ? p.voteAbs - now : null })),
    history: rs.history,
  };
}
