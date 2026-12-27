import { COUNTRIES as COUNTRIES_FOR_PLAYABLE } from "../src/data/countries.js";
import test from "node:test";
import { forcesPeaceTick } from "../src/engine/theater.js";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import {
  createGame, country, performAction, setForces, endTurn, resolveEvent,
  getPendingEvent, choiceViews, serialize, deserialize, saveGame, loadGame, canResume, continueAsNewPresident, continueAfterTerm,
} from "../src/engine/index.js";
import { ACTIONS } from "../src/data/actions.js";

/** 取得第 pref 個選項；若該選項因條件不可選，改選第一個可選的。 */
function chooseAvailable(S, pref) {
  const views = choiceViews(S, getPendingEvent(S));
  const v = views[Math.min(pref, views.length - 1)];
  return (v.available ? v : views.find((x) => x.available)).index;
}

/** 跑 n 回合；若該回合有事件，就選第 pickChoice(i) 個（不可選時退而求其次）。 */
function play(S, n, pickChoice = () => 0) {
  for (let i = 0; i < n; i++) {
    if (S.gameOver?.continuable) assert.ok(continueAfterTerm(S).ok); // 任期結束後繼續（敗選轉任黨團）
    if (S.gameOver) break; // 戰爭等真正的結局：這一局到此為止
    assert.ok(endTurn(S).ok);
    for (let guard = 0; S.pendingEvent && guard < 12; guard++) assert.ok(resolveEvent(S, chooseAvailable(S, pickChoice(i))).ok); // 立即連鎖的事件也要處理完
  }
}

/** 一直結束回合直到出現待決事件（有上限，避免無窮迴圈）。 */
function endTurnUntilEvent(S) {
  for (let i = 0; i < 50; i++) {
    assert.ok(endTurn(S).ok);
    if (S.pendingEvent) return;
    // 平靜回合：無事件可決策，直接下一回合
  }
  assert.fail("50 回合內都沒有事件");
}

test("同一個種子與操作，結果完全相同（可重現）", () => {
  const a = createGame({ seed: 123 }), b = createGame({ seed: 123 });
  play(a, 30); play(b, 30);
  assert.equal(serialize(a), serialize(b));
});

test("不同種子會走向不同結果", () => {
  const a = createGame({ seed: 1 }), b = createGame({ seed: 2 });
  play(a, 30); play(b, 30);
  assert.notEqual(serialize(a), serialize(b));
});

test("長時間隨機遊玩，所有數值都維持在 0–100 內", () => {
  let S = createGame({ seed: 7 });
  const check = () => {
  const vals = [S.tension, S.world];
  for (const c of Object.values(S.countries)) {
    for (const k of ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"]) vals.push(c[k]);
    for (const u of c.units) vals.push(u.strength, u.morale, u.readiness);
    for (const v of Object.values(c.relations)) vals.push(v);
  }
  assert.ok(vals.every((v) => v >= 0 && v <= 100 && Number.isInteger(v)));
  };
  for (let i = 0; i < 300; i++) {
    for (const id of ["readiness", "training", "welfare", "dip_china", "campaign", "reserve"]) performAction(S, id);
    play(S, 1, (n) => n % 3);
    if (S.gameOver) { check(); S = createGame({ seed: 7 + i }); } // 結局後換一局繼續跑
  }
  check();
});

test("財政不足時，需要經費的行動被拒絕且不改變狀態", () => {
  const S = createGame({ seed: 1 });
  country(S).budget = 3;
  const before = serialize(S);
  const r = performAction(S, "readiness");
  assert.equal(r.ok, false);
  assert.equal(serialize(S), before);
});

test("行動效果與原型一致：提升戰備", () => {
  const S = createGame({ seed: 1 });
  const c = country(S), b0 = c.budget, r0 = c.readiness, t0 = S.tension;
  assert.ok(performAction(S, "readiness").ok);
  assert.equal(c.budget, b0 - 5);
  assert.equal(c.readiness, r0 + 8);
  assert.equal(S.tension, t0 + 2);
});

test("後備整備只影響後備單位；聯合訓練影響全部單位", () => {
  const S = createGame({ seed: 1 });
  const c = country(S);
  const res0 = c.units.find((u) => u.type === "後備").readiness;
  const army0 = c.units.find((u) => u.type === "陸軍").readiness;
  performAction(S, "reserve");
  assert.equal(c.units.find((u) => u.type === "後備").readiness, res0 + 15);
  assert.equal(c.units.find((u) => u.type === "陸軍").readiness, army0);
  performAction(S, "training");
  assert.equal(c.units.find((u) => u.type === "陸軍").readiness, army0 + 6);
});

test("對自己國家做外交行動會被拒絕", () => {
  const S = createGame({ seed: 1, player: "usa" });
  assert.equal(performAction(S, "dip_usa").ok, false);
  assert.ok(performAction(S, "dip_china").ok);
});

test("兵力調度：保存戰力提升士氣，反擊威懾拉高緊張", () => {
  const S = createGame({ seed: 1 });
  assert.ok(setForces(S, { air: 0, sea: 0, reserve: 0, cyber: 0, deter: 4 }, { deter: "counter" }).ok);
  const t0 = S.tension;
  assert.deepEqual(forcesPeaceTick(S), { tension: 1 });
  assert.ok(setForces(S, { deter: 0, reserve: 4 }, { reserve: "preserve" }).ok);
  const u = country(S).units.find((x) => x.type === "後備"), m0 = u.morale;
  forcesPeaceTick(S);
  assert.ok(u.morale > m0 && S.tension === t0);
});

test("季與年份進位：一回合一季，四回合一年", () => {
  const S = createGame({ seed: 1 });
  play(S, 1);
  assert.equal(S.month, 4);
  play(S, 3);
  assert.equal(S.year, 2028);
  assert.equal(S.month, 1);
  assert.equal(S.turn, 5);
});

test("定期選舉每 4 回合（一年）發生一次並重設倒數（通用機制；台灣改依憲政體制選舉，見 politics.test.js）", () => {
  const S = createGame({ seed: 1, player: "japan" });
  play(S, 3);
  assert.equal(S.electionIn, 1);
  assert.ok(!S.log.some((l) => l.includes("定期選舉結果")));
  play(S, 1);
  assert.equal(S.electionIn, 4);
  assert.ok(S.log.some((l) => l.includes("定期選舉結果")));
});

test("事件未處理前不能再結束回合", () => {
  const S = createGame({ seed: 1 });
  endTurnUntilEvent(S);
  assert.equal(endTurn(S).ok, false);
  assert.equal(resolveEvent(S, 99).ok, false);
  for (let g = 0; S.pendingEvent && g < 8; g++) assert.ok(resolveEvent(S, chooseAvailable(S, 0)).ok); // 同一季可能接連有數個事件
  assert.ok(endTurn(S).ok);
});

test("存檔往返無損，且讀回後接續遊玩結果與原本一致", () => {
  const a = createGame({ seed: 99 });
  play(a, 10);
  const b = deserialize(serialize(a));
  assert.deepEqual(b, a);
  play(a, 10); play(b, 10);
  assert.equal(serialize(a), serialize(b));
});

test("停在事件決策時存檔，讀回後仍保有待決事件", () => {
  const a = createGame({ seed: 5 });
  endTurnUntilEvent(a);
  const b = deserialize(serialize(a));
  assert.equal(b.pendingEvent, a.pendingEvent);
  assert.ok(resolveEvent(b, chooseAvailable(b, 0)).ok);
});

test("月制舊存檔（v1–v4）不再升級：讀取時拒絕，loadGame 回傳 null、hasUnreadableSave 回傳 true", async () => {
  const { hasUnreadableSave } = await import("../src/engine/index.js");
  const S = createGame({ seed: 8 });
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; }, removeItem(k) { delete this.d[k]; } };
  saveGame(S, mem);
  const key = Object.keys(mem.d)[0];
  assert.equal(hasUnreadableSave(mem), false);
  mem.d[key] = JSON.stringify({ v: 4, state: S });
  assert.equal(loadGame(mem), null);
  assert.equal(hasUnreadableSave(mem), true);
});

test("改版後重新整理：舊版存檔（例如 v6）讀不進來、會被判定要丟棄並回到選角；版本號三處一致", async () => {
  const { hasUnreadableSave, clearSave } = await import("../src/engine/index.js");
  const { SAVE_VERSION } = await import("../src/engine/state.js");
  const { readFileSync } = await import("node:fs");
  const S = createGame({ seed: 9, player: "taiwan" });
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; }, removeItem(k) { delete this.d[k]; } };
  saveGame(S, mem);
  const key = Object.keys(mem.d)[0];
  mem.d[key] = JSON.stringify({ v: SAVE_VERSION - 3, state: S });
  assert.equal(hasUnreadableSave(mem), true);
  assert.equal(loadGame(mem), null); // main.js：讀不到存檔 → 進入開局選角
  clearSave(mem);
  assert.equal(mem.getItem(key), null);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.equal(pkg.version, `0.${SAVE_VERSION}.0`);
  assert.ok(html.includes(`原型 0.${SAVE_VERSION}<`), "刊頭版本要跟 SAVE_VERSION 一致");
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(main, /if \(legacy\) clearSave\(\)/);
  // 重新整理一律回到選角（不自動接續）；只有按「繼續上次的進度」才載入存檔
  assert.match(main, /let S = createGame\(\);\s*let awaitingPick = true;/);
  assert.match(main, /onContinue:/);
});

test("敗選或任期結束的結局還能接手：關掉網頁，回來仍接得上；真的結束的那種不行", () => {
  const S = createGame({ seed: 3 }); assert.ok(canResume(S)); assert.ok(!canResume(null));
  S.gameOver = { id: "tw_term_end_turnover", title: "任期結束", text: "", continuable: true, caucusOption: true }; const back = deserialize(serialize(S)); assert.ok(canResume(back)); assert.ok(continueAfterTerm(back).ok); assert.equal(back.gameOver, null);
  S.gameOver = { id: "war_annexation", title: "被併吞", text: "" }; assert.ok(!canResume(S));
});

test("損毀或版本不符的存檔會被拒絕；loadGame 對壞資料回傳 null", () => {
  assert.throws(() => deserialize("not json"));
  assert.throws(() => deserialize(JSON.stringify({ v: 999, state: {} })));
  assert.throws(() => deserialize(JSON.stringify({ v: 1, state: { turn: 1 } })));
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; }, removeItem(k) { delete this.d[k]; } };
  assert.equal(loadGame(mem), null);
  const S = createGame({ seed: 3 });
  assert.ok(saveGame(S, mem));
  assert.deepEqual(loadGame(mem), S);
  mem.d[Object.keys(mem.d)[0]] = "{壞掉";
  assert.equal(loadGame(mem), null);
});

test("行動資料完整性：id 唯一、效果鍵皆合法", () => {
  const valid = new Set(["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness", "tension", "world", "debt", "revenue", "pc"]);
  const ok = (k) => valid.has(k) || /^relations\.(taiwan|china|usa|japan)$/.test(k) || /^opinion\.\w+$/.test(k) || /^cap\.\w+$/.test(k) || /^fisc\.\w+$/.test(k) || /^spirit\.\w+$/.test(k) || /^stock\.(energy|food|materials|shipping)$/.test(k) || /^ally\.(usa|japan)\.\w+$/.test(k) || k === "cabinet.fire";
  assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length);
  for (const a of ACTIONS) for (const k of [...Object.keys(a.effects ?? {}), ...Object.keys(a.delayed?.effects ?? {})]) assert.ok(ok(k), `${a.id}:${k}`);
});

test("引擎不依賴瀏覽器 API（除了 save.js 的預設儲存位置）", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../src/engine");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".js") && f !== "save.js")) {
    const src = readFileSync(join(dir, f), "utf8");
    assert.ok(!/\b(document|window|alert|confirm|localStorage)\b/.test(src), `${f} 使用了瀏覽器 API`);
  }
});

test("開局只能選台灣或中國的領導人，且引擎沒有中途更換角色的入口", async () => {
  const { PLAYABLE, PLAYABLE_IDS } = await import("../src/data/playable.js");
  const engine = await import("../src/engine/index.js");
  assert.deepEqual(PLAYABLE_IDS, ["taiwan", "china"]);
  for (const p of PLAYABLE) assert.ok(COUNTRIES_FOR_PLAYABLE[p.id], `${p.id} 必須是遊戲中的國家`);
  assert.ok(PLAYABLE.every((p) => p.role && p.title && p.tagline && p.challenges.length >= 3));
  assert.equal(engine.switchPlayer, undefined, "角色選定後不能更換，所以不提供切換函式");
  for (const id of PLAYABLE_IDS) assert.equal(createGame({ seed: 1, player: id }).player, id);
});
