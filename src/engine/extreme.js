// v0.5 極端政治選項：推翻政府（各角色走不同的合法／黨內／外部施壓路線）、宣布獨立、宣布統一／接受統一安排。
// 一律是國家層級的抽象決策與後果；不描寫暴力過程、不寫任何執行手法。每個選項都有門檻、成功機率與明確代價，
// 使用前畫面以「簽呈」顯示門檻是否達到與預估後果（extremeBrief），未達門檻也可嘗試，但機率低、代價極端。
// 做完以後記在 S.extreme.did，接下來幾季的場次照 src/data/extremes.js 排進去。
import { country, addLog, applyEffects, ok, fail, recordChoice, mem } from "./state.js";
import { nextFloatOf, gaussOf } from "./rng.js";
import { pollValue } from "./polls.js";
import { endGame } from "./endings.js";
import { scheduleEvent, EVENT_MAP } from "./events.js";
import { T, constitutionalReferendumPasses } from "./constitution.js";
import { civicNote, recallOdds, fileRecall } from "./politics.js";
import { reportResult } from "./election_report.js";
import { AFTER, IND_STEPS, IND_HOLD } from "../data/extremes.js";
import { startWar, escalate, WAR_OPEN_TENSION } from "./wartime.js";
import { cnText } from "./cnending.js";
import { cnOf } from "./cnstory.js";
import { moodNote } from "./yearlyPoll.js";
import { stanceSet } from "./stance.js";

const rnd = (S) => nextFloatOf(S.sim);
const tw = (S) => S.countries.taiwan;
const govSeats = (S) => {
  const p = S.politics, seats = p.ly.seats;
  return (seats[p.presidentParty] ?? 0) + (p.coalition?.partners ?? []).reduce((a, id) => a + (seats[id] ?? 0), 0);
};
const chk = (label, value, need, okv) => ({ label, value, need, ok: okv });
const pct = (v) => `約 ${Math.round(v * 100)}%`;
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** 已經圍著或打著：宣布不會讓局勢退回去，說法也不一樣。 */
const hot = (S) => ["blockade", "war"].includes(S.phase);

/** 各選項的門檻與後果定義。thresholds(S) 回傳檢查清單；path(S) 回傳（統一用）路線。 */
export const EXTREME = {
  open_conflict: {
    title: "開啟武裝衝突", who: "both", own: true,
    thresholds: (S) => [
      chk("區域緊張度", S.tension, `≥ ${WAR_OPEN_TENSION}`, S.tension >= WAR_OPEN_TENSION),
      chk("局勢階段（危機或封鎖）", { crisis: "危機", blockade: "封鎖" }[S.phase] ?? "承平", "危機／封鎖", ["crisis", "blockade"].includes(S.phase)),
    ],
    consequences: ["局勢立即進入武裝衝突：經濟、貿易、社會穩定每季持續下滑", "航道、補給、國際支持、民心士氣四個量表決定走向；任一方連續兩季見底即結束", "國際制裁、盟友考驗與國內政治壓力；每兩季會出現停火談判出口", "結局沒有預設的贏家：兩敗俱傷、談判框架、統一或政權動盪都可能發生"],
    success: 1, failBase: 0,
  },
  declare_independence: {
    title: "宣布台灣獨立", who: "taiwan-president",
    thresholds: (S) => {
      const c = country(S), ind = Math.round(pollValue(S, "independence") ?? 0);
      return [
        chk("民調：傾向獨立", ind, "≥ 50%", ind >= 50),
        chk("立法院修憲門檻（執政與聯合夥伴席次）", govSeats(S), `≥ ${T.amendQuorum ?? 85} 席`, govSeats(S) >= (T.amendQuorum ?? 85)),
        chk("對美關係", c.relations.usa, "≥ 80", c.relations.usa >= 80),
        chk("對日關係", c.relations.japan, "≥ 75", c.relations.japan >= 75),
        chk("整體戰備", c.readiness, "≥ 75", c.readiness >= 75),
        chk("防空與飛彈防禦能力", c.cap?.airDefense ?? 0, "≥ 4", (c.cap?.airDefense ?? 0) >= 4),
        chk("區域緊張度（越低越能爭取國際理解）", S.tension, "≤ 70", S.tension <= 70),
      ];
    },
    consequences: ["對岸反應立即升級：緊張度、統一壓力和急迫感都大幅上升。之後不必等開戰窗口，每一季都可能開戰", "經濟制裁與貿易中斷風險，經濟、貿易重挫", "盟友承諾面臨考驗；國內社會分裂", "需要修憲與公投程序；撐過兩年且局勢可控才會確立"],
    success: 0.65, failBase: 0.12,
  },
  accept_unification: {
    title: "接受統一安排談判", who: "taiwan-president",
    thresholds: (S) => {
      const c = country(S), uni = Math.round(pollValue(S, "unification") ?? 0);
      const forced = S.tension >= 85 && (c.readiness < 45 || c.relations.usa < 45);
      return [
        chk("民調：傾向統一（自願路徑）", uni, "≥ 45%", uni >= 45),
        chk("對中關係（自願路徑）", c.relations.china, "≥ 60", c.relations.china >= 60),
        chk("被迫談判情勢（緊張 ≥ 85 且戰備 < 45 或對美關係 < 45）", forced ? "是" : "否", "是", forced),
      ];
    },
    anyOf: [[0, 1], [2]], // 自願路徑（前兩項）或被迫路徑（第三項）其一成立即視為達標
    consequences: ["政治體制與生活方式的重大改變，社會強烈分裂", "國際承認與盟友關係重組", "遊戲以「統一」結局結束，回顧你的關鍵選擇"],
    success: 0.8, failBase: 0.15,
  },
  cc_topple: { // 兩案同一天表決；依憲法增修條文第 2、3 條與總統副總統選舉罷免法第 70–78 條
    title: "推動罷免總統與倒閣", who: "taiwan-caucus", own: true,
    thresholds: (S) => {
      const o = recallOdds(S);
      return [
        chk("立法院：罷免（三分之二）", `約 ${o.votes} 票`, `≥ ${T.recallPass} 票`, o.votes >= T.recallPass),
        chk("全民投票：投票率", pct(o.turnout), "> 50%", o.turnout > 0.5),
        chk("全民投票：同意票", pct(o.share), "> 50%", o.share > 0.5),
        chk("立法院：倒閣（過半）", o.cabBar ?? `約 ${o.votes} 票`, `≥ ${T.noConfidencePass} 票`, !o.cabBar && o.votes >= T.noConfidencePass),
      ];
    },
    anyOf: [[0, 1, 2]],
    chance: (S) => recallOdds(S).chance,
    say: (S) => { const o = recallOdds(S); return `罷免總統要過兩關：立法院${pct(o.ly)}${o.away ? `（在野有 ${o.seats} 席，估 ${o.away} 人不會到）` : ""}，全民投票${pct(o.vote)}，兩關都過${pct(o.chance)}。倒閣${o.cabBar ? `這次提不了（${o.cabBar}）` : pct(o.cab)}。`; },
    consequences: ["罷免總統：立法院全體三分之二同意才成立，六十日內全民投票，投票率和同意票都要過半", "罷免過了：總統解職，副總統接到任期屆滿；副總統也是執政黨的人", "倒閣：立法院過半就過，行政院長去職，總統另派一位", "立法院沒有過：被批評政治惡鬥，黨團動能與影響力大跌", "全民投票沒有過：總統的正當性回升，這一任不能再提罷免"],
  },
  cn_purge: {
    title: "黨內權力鬥爭與人事清洗", who: "china",
    thresholds: (S) => {
      const c = country(S);
      return [chk("制度合法性", c.legitimacy, "≥ 55", c.legitimacy >= 55), chk("社會穩定", c.stability, "≥ 50", c.stability >= 50), chk("民心", c.approval, "≥ 50", c.approval >= 50)];
    },
    consequences: ["成功：權力集中、路線統一，但穩定與經濟短期受損，敢說壞消息的人變少", "失敗：黨內反撲，可能導致領導層更替（結局）"],
    success: 0.75, failBase: 0.3,
  },
  cn_regime_pressure: {
    title: "全面施壓促成對岸政局更替", who: "china",
    thresholds: (S) => {
      const t = tw(S);
      return [chk("對岸政府支持率", t.approval, "< 40", t.approval < 40), chk("影響力布局等級", S.infil?.level ?? 0, "≥ 40", (S.infil?.level ?? 0) >= 40), chk("區域緊張度", S.tension, "≥ 60", S.tension >= 60)];
    },
    consequences: ["以經濟施壓、制裁與政治動員（抽象）影響對岸政局；選票還是在對岸的人手上", "成功：對岸要求對話的聲音變大，四年內的大選換人機會上升", "失敗：對岸社會團結反彈，下一次大選更偏向強硬回應的一方，國際批評與制裁"],
    success: 0.3, failBase: 0.1,
  },
  declare_unification: {
    title: "宣布完成統一", who: "china",
    thresholds: (S) => {
      const c = country(S), t = tw(S), uni = t.polls?.truth?.unification ?? 0;
      return [
        chk("談判路徑：對台關係", c.relations.taiwan, "≥ 75", c.relations.taiwan >= 75),
        chk("談判路徑：對岸傾向統一民意（情報估計）", Math.round(uni), "≥ 40%", uni >= 40),
        chk("威嚇路徑：緊張度", S.tension, "≥ 85", S.tension >= 85),
        chk("威嚇路徑：整體戰備", c.readiness, "≥ 85", c.readiness >= 85),
        chk("威嚇路徑：海空戰力", c.cap?.seaAir ?? 0, "= 5", (c.cap?.seaAir ?? 0) >= 5),
        chk("內部演變路徑：影響力布局", S.infil?.level ?? 0, "≥ 80", (S.infil?.level ?? 0) >= 80),
        chk("內部演變路徑：對岸制度合法性", t.legitimacy, "< 40", t.legitimacy < 40),
      ];
    },
    anyOf: [[0, 1], [2, 3, 4], [5, 6]],
    paths: ["談判", "威嚇", "內部演變"],
    consequences: ["國際強烈反應與經濟制裁，貿易與經濟重挫", "台灣社會強烈抗拒，治理與整合成本長期化", "威嚇路徑失敗會直接導向封鎖或武裝衝突", "成功則以「統一」結局結束，結局呈現代價，不預設任何一方是對的"],
    success: 0.5, odds: { 談判: 0.5, 威嚇: 0.15, 內部演變: 0.2 }, failBase: 0.03, // 光靠宣布與威嚇就讓對方接受，民調與兵推都看不到多少機會
  },
};

/** 哪條路徑達標（anyOf 的索引；沒有 anyOf 則全部達標才算）。 */
function metPath(def, checks) {
  if (!def.anyOf) return checks.every((c) => c.ok) ? 0 : -1;
  return def.anyOf.findIndex((ids) => ids.every((i) => checks[i].ok));
}

/** 簽呈內容：門檻、是否達標、成功機率、後果。畫面在使用者確認前顯示。 */
export function extremeBrief(S, id) {
  const def = EXTREME[id];
  if (!def) return null;
  const checks = def.thresholds(S), path = metPath(def, checks);
  const ratio = checks.filter((c) => c.ok).length / checks.length;
  const chance = def.chance ? def.chance(S) : path >= 0 ? def.odds?.[def.paths?.[path]] ?? def.success : def.failBase * (0.5 + ratio);
  return { id, title: def.title, checks, met: path >= 0, path: def.paths?.[path] ?? null, chance: Math.round(chance * 100), consequences: def.consequences, ...(def.say && { say: def.say(S) }) };
}
/** 年度民意調查寫「這一年發生了什麼」的時候，這幾件排在最前面（先開打的，那一年已經寫了「開戰」）。 */
const HEADLINE = { declare_independence: "宣布獨立", accept_unification: "接受統一的提議", cc_topple: "罷免總統案" };
/** 做完以後，對岸對你的態度（玩中國時，是你對台灣的姿態）最多只剩這麼多；之後照平常每季往中間回來 1。 */
const STANCE = { open_conflict: { first: 15 }, declare_independence: { ok: 20, no: 20 }, cn_regime_pressure: { ok: 35, no: 25 }, declare_unification: { no: 20 } };
/** 做完以後，你在對岸眼裡的姿態（stance.js 的 tone；−100 強硬 … 100 和緩）。 */
const TONE = { open_conflict: { first: -60 }, declare_independence: { ok: -60, no: -60 }, accept_unification: { no: 40 } };
/** 記下結果，把接下來幾季的場次排進去；這一局演過的不再演。 */
function follow(S, id, end) {
  ((S.extreme ??= {}).did ??= {})[id] = { turn: S.turn, end };
  if (S.gameOver) return;
  const top = STANCE[id]?.[end];
  if (top != null) { const cs = S.crossStrait ??= { attitude: 50, response: "", turn: 0 }; cs.attitude = Math.min(cs.attitude, top); }
  if (TONE[id]?.[end] != null) stanceSet(S, TONE[id][end]);
  moodNote(S, HEADLINE[id], 80);
  const m = mem(S);
  for (const [ev, n] of AFTER[id]?.[end] ?? []) if (EVENT_MAP[ev]?.countries.includes(S.player) && !m.seen[ev] && !m.queue.some((q) => q.event === ev)) scheduleEvent(S, ev, n);
}

/** 執行（行動點數已由 performAction 扣除）。 */
export function runExtreme(S, id) {
  const def = EXTREME[id], b = extremeBrief(S, id);
  if (!def) return fail("未知的選項。");
  const success = !def.own && rnd(S) < b.chance / 100;
  if (!def.own) recordChoice(S, `${def.title}${b.met ? "" : "（門檻未達）"}：${success ? "成功" : "失敗"}`); // own：自己寫紀錄
  const r = OUTCOMES[id](S, success, b);
  follow(S, id, r.end ?? (success ? "ok" : "no"));
  return r;
}

/** 宣布獨立（成不成都一樣）：對岸的壓力和急迫感一次往上跳。 */
const IND_PRESS = { "story.P": 25, "story.W": 25 };
const OUTCOMES = {
  open_conflict(S) { startWar(S, "player"); return ok({ toast: "已下令開啟武裝衝突。", end: "first" }); },
  declare_independence(S, success) {
    if (success) {
      applyEffects(S, { tension: 25, "relations.china": -40, trade: -12, gdp: -8, stability: -6, approval: 5, "relations.usa": -5, world: -5, ...IND_PRESS });
      S.extreme.independence = { turn: S.turn, party: S.politics?.presidentParty };
      const was = hot(S);
      escalate(S, "crisis", "總統宣布台灣獨立");
      if (!was) scheduleEvent(S, "ladder_admin_pressure", 0);
      addLog(S, "總統宣布台灣獨立，啟動修憲與公投程序。對岸宣布一系列反制措施，國際社會密切關注。");
      return ok({ toast: was ? "已宣布獨立：外面的船沒有因此退開。" : "已宣布獨立：局勢進入危機階段。" });
    }
    applyEffects(S, { tension: 40, "relations.usa": -15, "relations.japan": -10, stability: -10, legitimacy: -8, trade: -10, ...IND_PRESS });
    const up = escalate(S, "blockade", "在條件未成熟下宣布獨立");
    addLog(S, `在條件未成熟下宣布獨立：盟友公開保持距離，${up ? "對岸宣布封鎖性措施" : "對岸更不肯停手"}，國內陷入分裂。`);
    return ok({ toast: up ? "宣布失敗：局勢急遽升級。" : "宣布失敗：對岸更不肯停手。" });
  },
  accept_unification(S, success, b) {
    if (success) {
      endGame(S, "annexation_accepted", "接受統一安排",
        `你在${b.met ? "既定條件" : "極度不利的情勢"}下接受統一安排談判。戰爭風險在短期內消失，但政治體制、公民自由與國際地位的改變，由這一代與下一代承擔。社會的分裂、移民潮與治理整合的成本，都將長期存在。`, { recap: true });
      return ok();
    }
    applyEffects(S, { legitimacy: -15, approval: -20, stability: -10 });
    addLog(S, "接受統一安排的提議在國內引發強烈反彈，立法院與社會拒絕背書。");
    return ok({ toast: "提議遭國內否決，政府威信重挫。" });
  },
  cc_topple(S) {
    const cc = S.caucus, r = fileRecall(S, gaussOf(S.sim), rnd(S)), cab = r.cab ? "行政院長同一天去職" : "";
    const move = (m, i, fx) => { cc.momentum = clampN(cc.momentum + m, -5, 5); cc.influence = clampN(cc.influence + i, 0, 100); applyEffects(S, fx); };
    if (r.end === "filed") move(1.5, 6, { stability: -4 });
    else if (r.end === "half") move(-0.5, 2, { stability: -3, approval: -2 });
    else { move(-2.5, -20, { approval: 4, stability: -2 }); addLog(S, "罷免與倒閣都沒有過，黨團被批評政治惡鬥。"); }
    recordChoice(S, `推動罷免總統與倒閣：${r.end === "filed" ? "罷免案成立，交付全民投票" : r.end === "half" ? "罷免沒有過，只換了行政院長" : "兩案都沒有過"}`);
    return ok({ end: r.end, toast: r.end === "filed" ? `罷免案 ${r.yes} 票通過，下一季是宣傳期，再下一季投票。${cab && `${cab}。`}` : r.end === "half" ? `罷免案 ${r.yes} 票，差 ${T.recallPass - r.yes} 票；倒閣過了，行政院長去職。` : `罷免案 ${r.yes} 票，差 ${T.recallPass - r.yes} 票；黨團動能大跌。` });
  },
  cn_purge(S, success) {
    if (success) { applyEffects(S, { legitimacy: 6, stability: -4, approval: 3, gdp: -2, "cn.V": -10, "cn.W": 4 }); addLog(S, "黨內完成大規模人事調整，路線統一。開會的人都到得很早，沒有人先開口。"); return ok({ toast: "權力集中完成。" }); }
    applyEffects(S, { legitimacy: -15, stability: -12, approval: -6, "cn.V": -4 });
    if (country(S).legitimacy < 30) endGame(S, "cn_leadership_change", "領導層更替", cnText(S, "purge"), { recap: true });
    else addLog(S, "人事清洗遭到黨內反撲，權威受損。");
    return ok({ toast: "黨內鬥爭失利。" });
  },
  cn_regime_pressure(S, success) {
    const t = tw(S);
    if (success) {
      applyEffects(S, { "relations.taiwan": 8, tension: -4, legitimacy: 2 });
      t.approval = Math.max(0, t.approval - 10); cnOf(S).tw.lean = { turn: S.turn, d: 1 };
      addLog(S, "對岸要求恢復對話的聲音變大，幾位縣市長公開說了同一句話。下一次大選，換人的機會上升。");
      return ok({ toast: "對岸要求對話的聲音變大。" });
    }
    applyEffects(S, { "relations.taiwan": -15, world: -5, "relations.usa": -8, trade: -4 });
    t.approval = Math.min(100, t.approval + 8); cnOf(S).tw.lean = { turn: S.turn, d: -1 };
    addLog(S, "施壓引發對岸社會團結反彈，國際批評並宣布制裁。原本願意來往的人，這一季也不接電話了。");
    return ok({ toast: "施壓失敗：對岸團結、國際制裁。" });
  },
  declare_unification(S, success, b) {
    const path = b.path ?? "威嚇";
    if (success) {
      applyEffects(S, { world: -15, trade: -15, gdp: -10 });
      endGame(S, `annexation_${{ 談判: "negotiated", 威嚇: "coercion", 內部演變: "internal" }[path]}`, "宣布完成統一",
        cnText(S, { 談判: "negotiated", 威嚇: "coerced", 內部演變: "internal" }[path]), { recap: true });
      return ok();
    }
    if (path === "威嚇" || !b.met) {
      applyEffects(S, { tension: 30, world: -10, "relations.usa": -20, "relations.japan": -15, trade: -10 });
      const up = escalate(S, "blockade", "宣布完成統一，對岸不接受");
      addLog(S, `宣布統一未獲對岸接受，${up ? "局勢升級為封鎖對峙" : "海上沒有一艘船因此停下來"}，國際社會宣布制裁。`);
    } else {
      applyEffects(S, { "relations.taiwan": -20, legitimacy: -6, world: -4 });
      addLog(S, "宣布統一遭對岸拒絕，國際反應冷淡，國內對路線產生質疑。");
    }
    return ok({ toast: "宣布統一失敗。" });
  },
};

// ───────── 宣布獨立以後的兩年 ─────────
/** 走到第幾季、站穩的三個條件做到幾項、修憲案走到哪裡；沒有宣布過，或換了別的黨執政，是 null。 */
export function independenceView(S) {
  const ind = S.extreme?.independence, usa = country(S).relations.usa;
  if (!ind || ind.over) return null;
  return { age: S.turn - ind.turn, hold: IND_STEPS.hold, bill: ind.bill ?? null, vote: ind.vote ?? null, checks: [
    chk("區域緊張度", S.tension, `< ${IND_HOLD.tension}`, S.tension < IND_HOLD.tension), chk("對美關係", usa, `≥ ${IND_HOLD.usa}`, usa >= IND_HOLD.usa), chk("戰火", S.phase === "war" ? "還在打" : "沒有在打仗", "沒有在打仗", S.phase !== "war")] };
}
/** 修憲案在立法院：全體四分之三出席、出席的四分之三同意（增修條文第 12 條）。執政黨和夥伴不到 85 席，在野黨不進場就流會。 */
function amendBill(S, ind) {
  const seats = govSeats(S), pass = seats >= T.amendQuorum;
  ind.bill = { turn: S.turn, seats, pass };
  ind.words = { Seats: seats, Short: Math.max(0, T.amendQuorum - seats) };
  civicNote(S, pass ? `立法院通過修憲案（${seats} 席同意，需全體四分之三出席、出席四分之三同意），公告半年後交付全民複決。` : `修憲案在立法院流會：出席 ${seats} 人，不到全體四分之三（${T.amendQuorum} 人）。`);
  scheduleEvent(S, pass ? "x_ind_amend" : "x_ind_short", 0);
}
/** 全民複決：有效同意票要過選舉人總額的一半。局勢越緊張，出門的人越多；同意票看民調。2022 年降低投票年齡那一次，投票率 59%、同意 564.7 萬，要 962 萬（docs/REALITY.md）。 */
const ELECTORS = 19_500_000;
function amendVote(S, ind) {
  const turnout = clampN(0.62 + (S.tension - 40) / 500 + (ind.push ?? 0) + gaussOf(S.sim) * 0.02, 0.35, 0.85);
  const share = clampN(0.3 + (pollValue(S, "independence") ?? 25) * 0.0065 + gaussOf(S.sim) * 0.02, 0.05, 0.95);
  const yes = Math.round(ELECTORS * turnout * share), pass = constitutionalReferendumPasses(yes, ELECTORS), wan = (n) => Math.round(n / 10000), rate = (turnout * 100).toFixed(1);
  ind.vote = { turn: S.turn, turnout, yes, pass };
  Object.assign(ind.words, { Turn: rate, Yes: wan(yes), Gap: Math.max(1, wan(Math.abs(yes - ELECTORS / 2))) });
  applyEffects(S, pass ? { legitimacy: 6, approval: 4, tension: 8, "relations.china": -5 } : { legitimacy: -4, approval: -3, tension: -3, "relations.usa": 2 });
  civicNote(S, `修憲案全民複決：投票率 ${rate}%，同意 ${wan(yes)} 萬票（需過 ${wan(ELECTORS / 2)} 萬），${pass ? "通過" : "不通過"}。`);
  reportResult(S, { title: "修憲案全民複決結果", rows: [["投票率", `${rate}%`], ["同意", `${wan(yes)} 萬`], ["門檻", `${wan(ELECTORS / 2)} 萬（選舉人總額過半）`]], gap: "", lead: pass ? "修憲通過" : "修憲不通過", impact: pass ? "憲法上的字改了，對岸的反應更大。" : "憲法上的字沒有改，獨立宣告只剩一張宣告。", next: pass ? ["把緊張度壓下來", "維持對美關係"] : ["修補國內的分裂", "維持對美關係"] });
  scheduleEvent(S, pass ? "x_ind_yes" : "x_ind_no", 0);
}
/** 每季：第 4 季立法院表決修憲案，公告半年後全民複決；滿兩年、局勢可控，才算站穩。換了別的黨執政，就停在那裡。 */
export function extremeTick(S) {
  const ind = S.extreme?.independence, p = S.politics;
  if (!ind || ind.over || S.gameOver || !p) return;
  if ((ind.party ??= p.presidentParty) !== p.presidentParty) { ind.over = S.turn; addLog(S, "新政府沒有撤回那份獨立宣告，也沒有再提起。修憲案停在立法院，沒有人排它的議程。"); return; }
  const age = S.turn - ind.turn, calm = S.phase !== "war";
  if (calm && !ind.bill && age >= IND_STEPS.bill && p.ly.status === "sitting") amendBill(S, ind);
  else if (calm && ind.bill?.pass && !ind.vote && S.turn - ind.bill.turn >= IND_STEPS.vote) amendVote(S, ind);
  if (age < IND_STEPS.hold) return;
  const miss = independenceView(S).checks.filter((x) => !x.ok);
  if (miss.length) { if (!ind.late) { ind.late = S.turn; addLog(S, `宣布獨立滿兩年了，還不能算站穩：${miss.map((x) => `${x.label} ${x.value}（要 ${x.need}）`).join("、")}。`); } return; }
  endGame(S, "tw_independence_secured", "獨立地位確立",
    `宣布獨立後的兩年，你撐過了反制、制裁與盟友的猶豫，獲得部分國家承認。${ind.vote?.pass ? "修憲案過了九百七十五萬票，憲法上的字真的改了。" : ind.vote ? "修憲案沒有過九百七十五萬票，憲法上的字沒有改；承認你們的國家，承認的是那張宣告。" : "修憲案沒有走完，憲法上的字沒有改；承認你們的國家，承認的是那張宣告。"}代價是長期的軍事對峙、經濟損失與社會分裂；和平並不穩固，只是暫時沒有崩潰。`, { recap: true });
}
