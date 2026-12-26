// 戰爭結局：對方持續力見底時預設是「停火求和」；政權崩潰另需長期內部惡化＋引爆；台灣也可能輸；準備有用。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, serialize, deserialize } from "../src/engine/index.js";
import { startWar, wartimeTick, sueChance, SUE } from "../src/engine/wartime.js";
import { cnPressure, checkStreakEndings, CN_PRESSURE } from "../src/engine/endings.js";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { govTruceChance, EVENT_MAP } from "../src/engine/events.js";
import { warConditions, RUIN, OUSTED } from "../src/engine/warcommand.js";

/** 推到「對方持續力已見底一季、再一季就分出結果」的狀態。 */
const brink = (seed, { player = "taiwan", stat = 70, streak = 0, turn = CN_PRESSURE.turn } = {}) => {
  const S = createGame({ seed, player });
  S.tension = 99; S.phase = "crisis"; startWar(S, "escalation");
  S.turn = turn; S.wartime.enemy = 0; S.wartime.enemyZero = 1; S.streaks.cnPressure = streak;
  if (player === "taiwan") for (const k of ["gdp", "stability", "approval"]) S.countries.china[k] = stat;
  return S;
};
// 總統會先演一季「沒有人接電話」，下一季才分曉
const outcome = (S) => { if (!wartimeTick(S)) { assert.ok(S.wartime.fracture, "只有斷線那一季會多等一季"); assert.equal(wartimeTick(S), true); } return S.gameOver.id; };
const LONG = CN_PRESSURE.quarters;

test("預設：對方持續力見底 → 停火求和；對岸政權仍在，文字寫出代價", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const S = brink(seed);
    assert.equal(outcome(S), "war_rival_sues_for_peace");
    assert.match(S.gameOver.text, /政權仍在/); assert.match(S.gameOver.text, /代價/);
    assert.ok(S.gameOver.recapList.length > 0);
  }
});

test("政權崩潰：長期惡化＋引爆才會發生，缺任何一項都是停火求和", () => {
  for (let seed = 1; seed <= 40; seed++) {
    assert.equal(outcome(brink(seed, { stat: 0, streak: LONG })), "war_regime_collapse_rival", "壓力極高且持續夠久：必定引爆");
    assert.equal(outcome(brink(seed, { stat: 0, streak: LONG - 1 })), "war_rival_sues_for_peace", "持續不夠久");
    assert.equal(outcome(brink(seed, { stat: 70, streak: LONG })), "war_rival_sues_for_peace", "目前壓力不高");
    assert.equal(outcome(brink(seed, { stat: 0, streak: LONG, turn: CN_PRESSURE.turn - 1 })), "war_rival_sues_for_peace", "時間太早");
  }
  const ids = new Set(); // 剛過門檻：引爆不是必然
  for (let seed = 1; seed <= 200; seed++) ids.add(outcome(brink(seed, { stat: 100 - CN_PRESSURE.at - 5, streak: LONG })));
  assert.deepEqual([...ids].sort(), ["war_regime_collapse_rival", "war_rival_sues_for_peace"]);
});

test("政權崩潰只在對方持續力見底時判定：內部再惡化，戰場沒有見底就不會結束", () => {
  const S = brink(3, { stat: 0, streak: LONG + 10 });
  S.wartime.enemy = 60; S.wartime.enemyZero = 0;
  assert.equal(wartimeTick(S), false); assert.equal(S.gameOver, null);
});

test("壓力計數：連續才累積、中斷歸零；進存檔；沒有這個欄位的舊存檔可載入並繼續", () => {
  const S = createGame({ seed: 5 }), cn = S.countries.china;
  Object.assign(cn, { gdp: 10, stability: 10, approval: 10 });
  assert.ok(cnPressure(S) >= CN_PRESSURE.at);
  checkStreakEndings(S); checkStreakEndings(S);
  assert.equal(S.streaks.cnPressure, 2);
  assert.equal(deserialize(serialize(S)).streaks.cnPressure, 2);
  const old = JSON.parse(serialize(S)); delete old.state.streaks.cnPressure;
  const L = deserialize(JSON.stringify(old));
  assert.equal(L.streaks.cnPressure, 0);
  checkStreakEndings(L); assert.equal(L.streaks.cnPressure, 1);
  Object.assign(cn, { gdp: 80, stability: 70, approval: 70 });
  checkStreakEndings(S); assert.equal(S.streaks.cnPressure, 0);
});

test("中國玩家：對方持續力見底仍是以武力完成統一", () => {
  assert.equal(outcome(brink(7, { player: "china" })), "war_annexation_coercion");
});

test("中國玩家打到見底：黨內還說得動話是換主位，說不動才是各地自己停；一路失利會磨掉合法性", () => {
  const down = (legitimacy) => { const S = brink(7, { player: "china" }); Object.assign(S.wartime, { enemy: 60, enemyZero: 0, will: 0, supply: 0, zero: 1, lossStreak: 0 }); country(S).legitimacy = legitimacy; return outcome(S); };
  assert.equal(down(OUSTED.party + 10), "cn_war_leadership_change");
  assert.equal(down(OUSTED.party - 10), "war_regime_collapse_cn");
  const S = brink(8, { player: "china" }), c = country(S), was = 70;
  Object.assign(S.wartime, { enemy: 90, enemyZero: 0, will: 60, supply: 9, lossStreak: 2 }); Object.assign(c, { legitimacy: was, approval: 20, gdp: 5, stability: 5 });
  wartimeTick(S);
  assert.ok(c.legitimacy < was, `合法性 ${c.legitimacy}`);
});

test("條件表：台灣看到停火求和與政權動盪的差別，中國玩家的說明不變", () => {
  const win = (S) => warConditions(S).find((r) => r.kind === "勝利").label;
  assert.match(win(brink(8)), /停火求和.*內部長期惡化/);
  assert.equal(win(brink(8, { player: "china" })), "對方持續力歸零並維持兩季，對方被迫停火");
});

test("兩敗俱傷：雙方都要真的耗盡；只有對方見底、我方還撐著是停火求和", () => {
  const S = brink(9); S.wartime.enemyZero = 0; S.wartime.will = 0;
  assert.equal(outcome(S), "war_mutual_ruin");
  const T = brink(9); T.wartime.will = 40;
  assert.ok(T.wartime.will > RUIN.taiwan); assert.equal(outcome(T), "war_rival_sues_for_peace");
});

/** 不經事件，單純推進戰時量表：回傳結局 id。 */
const grind = (seed, ready) => {
  const S = createGame({ seed }), c = country(S);
  if (ready) { Object.assign(c.cap, { airDefense: 5, logistics: 5, asymmetric: 4 }); c.relations.usa = c.relations.japan = 90; Object.assign(c.stocks, { energy: 95, food: 95, materials: 95, shipping: 90 }); }
  else { Object.assign(c.cap, { airDefense: 1, logistics: 1, asymmetric: 1 }); c.relations.usa = c.relations.japan = 45; Object.assign(c.stocks, { energy: 25, food: 25, materials: 25, shipping: 40 }); }
  S.tension = 99; S.phase = "crisis"; startWar(S, "escalation");
  for (let i = 0; i < 40 && !S.gameOver; i++) { S.turn++; wartimeTick(S); }
  return S.gameOver?.id;
};
test("準備有用：備戰充足多半能逼和，毫無準備會輸掉戰爭", () => {
  const rate = (ready) => { let n = 0; for (let s = 1; s <= 40; s++) if (grind(s, ready) === "war_rival_sues_for_peace") n++; return n / 40; };
  const good = rate(true), bad = rate(false);
  assert.ok(good >= 0.6, `備戰充足 ${good}`); assert.ok(bad <= 0.1, `毫無準備 ${bad}`);
});

test("政權崩潰的機率：內部壓力越高、歷年擋下的加壓越多，越可能發生", () => {
  const rate = (stat, fails) => { let n = 0; for (let seed = 1; seed <= 200; seed++) { const S = brink(seed, { stat, streak: LONG }); S.story.fails = fails; S.story.wins = 0; if (outcome(S) === "war_regime_collapse_rival") n++; } return n / 200; };
  const base = rate(64, 0);
  assert.ok(rate(56, 0) > base, "壓力"); assert.ok(rate(64, 12) > base, "擋下加壓");
});

test("對岸主動求和：戰損、內部壓力、戰爭長度越高越可能；門檻外與中國玩家不發生", () => {
  const at = (o = {}, stat = 70, player = "taiwan") => { const S = brink(9, { stat, player }); Object.assign(S.wartime, { enemy: 20, enemyZero: 0, will: 40, warTurns: 8 }, o); return sueChance(S); };
  const base = at();
  assert.ok(base > 0 && base < 0.1, `${base}`);
  assert.ok(at({ enemy: 8 }) > base && at({ warTurns: 14 }) > base && at({}, 60) > base);
  assert.equal(at({ enemy: SUE.enemy + 1 }), 0); assert.equal(at({ will: SUE.will }), 0); assert.equal(at({}, 70, "china"), 0);
});

test("求和先放口風、下一季才結束；這期間在野時的政府會等，不先接受停火", () => {
  let S; // 找一個擲中口風的種子
  for (let seed = 1; seed < 400 && !S?.wartime.sueAt; seed++) { S = brink(seed); Object.assign(S.wartime, { enemy: 12, enemyZero: 0, will: 45, warTurns: 14, supply: 8 }); assert.equal(wartimeTick(S), false); }
  assert.ok(S.wartime.sueAt); assert.ok(S.log.some((l) => /求和的口風/.test(typeof l === "string" ? l : JSON.stringify(l))));
  assert.equal(govTruceChance(S, EVENT_MAP.war_ceasefire_talks), 0);
  S.turn++; assert.equal(outcome(S), "war_rival_sues_for_peace"); assert.match(S.gameOver.text, /代價/);
  const T = brink(11); Object.assign(T.wartime, { enemy: 30, will: 45, warTurns: 9 }); const wait = govTruceChance(T, EVENT_MAP.war_ceasefire_talks);
  T.wartime.will = 5; assert.ok(wait < 0.02); assert.equal(govTruceChance(T, EVENT_MAP.war_ceasefire_talks), 1); // 撐不住時仍會停火
});

test("隨機玩法的開戰局：求和多於政權崩潰，兩者比例落在目標附近", () => {
  const dir = mkdtempSync(join(tmpdir(), "war-")), out = join(dir, "r.json");
  try {
    execFileSync(process.execPath, ["tools/war-endings.mjs", "300"], { env: { ...process.env, STRATEGY: "random", JSON: out }, stdio: "ignore" });
    const W = JSON.parse(readFileSync(out, "utf8")).filter((x) => x.war), r = (f) => W.filter(f).length / W.length;
    const sue = r((x) => x.id === "war_rival_sues_for_peace"), col = r((x) => x.id === "war_regime_collapse_rival"), late = r((x) => x.id === "frozen_stalemate"), msg = JSON.stringify({ sue, col, late });
    assert.ok(sue > col && sue >= 0.16 && sue <= 0.25, msg); assert.ok(col >= 0.11 && col <= 0.19, msg); assert.ok(late <= 0.39, msg); // 3,000 局的平均是 34～36%；這裡只有五百多局開戰，誤差約 ±4 個百分點
    execFileSync(process.execPath, ["tools/war-endings.mjs", "1200"], { env: { ...process.env, STRATEGY: "random", PARTY: "xs", JSON: out }, stdio: "ignore" }); // 停火少見，要大一點的樣本才量得準
    const xs = JSON.parse(readFileSync(out, "utf8")).filter((x) => x.war), truce = xs.filter((x) => x.ceasefires).length / xs.length; // 白色隨機玩法從未執政：停火都是在野時由政府接受
    assert.ok(truce >= 0.03, `在野停火 ${truce}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
