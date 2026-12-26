// v0.5 極端政治選項：推翻政府（各角色走不同的合法／黨內／外部施壓路線）、宣布獨立、宣布統一／接受統一安排。
// 一律是國家層級的抽象決策與後果；不描寫暴力過程、不寫任何執行手法。每個選項都有門檻、成功機率與明確代價，
// 使用前畫面以「簽呈」顯示門檻是否達到與預估後果（extremeBrief），未達門檻也可嘗試，但機率低、代價極端。
import { country, addLog, applyEffects, ok, fail, recordChoice } from "./state.js";
import { nextFloatOf } from "./rng.js";
import { pollValue } from "./polls.js";
import { endGame } from "./endings.js";
import { scheduleEvent } from "./events.js";
import { T } from "./constitution.js";
import { alignment, removePresident } from "./politics.js";
import { startWar, WAR_OPEN_TENSION } from "./wartime.js";
import { cnText } from "./cnending.js";
import { cnOf } from "./cnstory.js";

const rnd = (S) => nextFloatOf(S.sim);
const tw = (S) => S.countries.taiwan;
const govSeats = (S) => {
  const p = S.politics, seats = p.ly.seats;
  return (seats[p.presidentParty] ?? 0) + (p.coalition?.partners ?? []).reduce((a, id) => a + (seats[id] ?? 0), 0);
};
const oppSeats = (S) => {
  const p = S.politics;
  return Object.entries(p.ly.seats).filter(([id]) => id !== p.presidentParty && alignment(S, id) < 0).reduce((a, [, n]) => a + n, 0);
};
const chk = (label, value, need, okv) => ({ label, value, need, ok: okv });

/** 各選項的門檻與後果定義。thresholds(S) 回傳檢查清單；path(S) 回傳（統一用）路線。 */
export const EXTREME = {
  open_conflict: {
    title: "開啟武裝衝突", who: "both",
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
    consequences: ["對岸反應立即升級，緊張度大幅上升，可能進入封鎖或衝突", "經濟制裁與貿易中斷風險，經濟、貿易重挫", "盟友承諾面臨考驗；國內社會分裂", "需要修憲與公投程序；撐過兩年且局勢可控才會確立"],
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
  cc_topple: {
    title: "推動罷免與倒閣聯合行動", who: "taiwan-caucus",
    thresholds: (S) => {
      const c = country(S), opp = oppSeats(S) + (S.politics.ly.seats[S.caucus?.party] ?? 0) * 0;
      return [
        chk("政府支持率", c.approval, "< 35", c.approval < 35),
        chk("在野席次（不信任案需過半）", opp, `≥ ${T.reconsiderMaintain}`, opp >= T.reconsiderMaintain),
        chk("黨團議事影響力", S.caucus?.influence ?? 0, "≥ 60", (S.caucus?.influence ?? 0) >= 60),
        chk("制度合法性（越低越容易動員）", c.legitimacy, "< 55", c.legitimacy < 55),
      ];
    },
    consequences: ["成功：閣揆去職、總統遭罷免由副總統繼任，政局動盪", "失敗：被批評政治惡鬥，黨團動能與影響力大跌", "過程依憲法與選罷法程序（罷免、不信任案），不涉及任何非法手段"],
    success: 0.7, failBase: 0.12,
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
  const chance = path >= 0 ? def.odds?.[def.paths?.[path]] ?? def.success : def.failBase * (0.5 + ratio);
  return { id, title: def.title, checks, met: path >= 0, path: def.paths?.[path] ?? null, chance: Math.round(chance * 100), consequences: def.consequences };
}

/** 執行（行動點數已由 performAction 扣除）。 */
export function runExtreme(S, id) {
  const def = EXTREME[id], b = extremeBrief(S, id);
  if (!def) return fail("未知的選項。");
  const success = rnd(S) < b.chance / 100;
  recordChoice(S, `${def.title}${b.met ? "" : "（門檻未達）"}：${success ? "成功" : "失敗"}`);
  return OUTCOMES[id](S, success, b);
}

const OUTCOMES = {
  open_conflict(S) { startWar(S, "player"); return ok({ toast: "已下令開啟武裝衝突。" }); },
  declare_independence(S, success) {
    if (success) {
      applyEffects(S, { tension: 25, "relations.china": -40, trade: -12, gdp: -8, stability: -6, approval: 5, "relations.usa": -5, world: -5 });
      S.extreme.independence = { turn: S.turn };
      S.phase = "crisis";
      scheduleEvent(S, "ladder_admin_pressure", 0);
      addLog(S, "總統宣布台灣獨立，啟動修憲與公投程序。對岸宣布一系列反制措施，國際社會密切關注。");
      return ok({ toast: "已宣布獨立：局勢進入危機階段。" });
    }
    applyEffects(S, { tension: 40, "relations.usa": -15, "relations.japan": -10, stability: -10, legitimacy: -8, trade: -10 });
    S.phase = "blockade";
    scheduleEvent(S, "ladder_admin_pressure", 0);
    addLog(S, "在條件未成熟下宣布獨立：盟友公開保持距離，對岸宣布封鎖性措施，國內陷入分裂。");
    return ok({ toast: "宣布失敗：局勢急遽升級。" });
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
  cc_topple(S, success) {
    const cc = S.caucus;
    if (success) {
      S.politics.premier.vacant = true; S.politics.premier.vacantTurn = S.turn;
      removePresident(S, "罷免案通過", "recall");
      cc.momentum = Math.min(5, cc.momentum + 3); cc.influence = Math.min(100, cc.influence + 10);
      applyEffects(S, { stability: -6 });
      return ok({ toast: "罷免與倒閣成功：政局重組。" });
    }
    cc.momentum = Math.max(-5, cc.momentum - 2.5); cc.influence = Math.max(0, cc.influence - 20);
    applyEffects(S, { approval: 4, stability: -2 });
    addLog(S, "罷免與倒閣行動失敗，黨團被批評政治惡鬥。");
    return ok({ toast: "行動失敗：黨團動能大跌。" });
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
      S.phase = "blockade";
      addLog(S, "宣布統一未獲對岸接受，局勢升級為封鎖對峙，國際社會宣布制裁。");
    } else {
      applyEffects(S, { "relations.taiwan": -20, legitimacy: -6, world: -4 });
      addLog(S, "宣布統一遭對岸拒絕，國際反應冷淡，國內對路線產生質疑。");
    }
    return ok({ toast: "宣布統一失敗。" });
  },
};

/** 每季：獨立宣布後撐過 8 季且局勢可控 → 結局。 */
export function extremeTick(S) {
  const ind = S.extreme?.independence;
  if (!ind || S.gameOver) return;
  const c = country(S);
  if (S.turn - ind.turn >= 8 && S.tension < 85 && c.relations.usa >= 60 && S.phase !== "war") {
    endGame(S, "tw_independence_secured", "獨立地位確立",
      "宣布獨立後的兩年，你撐過了反制、制裁與盟友的猶豫，獲得部分國家承認。代價是長期的軍事對峙、經濟損失與社會分裂；和平並不穩固，只是暫時沒有崩潰。", { recap: true });
  }
}
