// v0.9 階段 2：國策樹。
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, country, endTurn, actionStatus, resolveEvent, choiceViews, getPendingEvent, continueAsNewPresident, continueAfterTerm } from "../src/engine/index.js";
import { startFocus, focusStatus, rushFocus, focusTurns, treesFor } from "../src/engine/focus_tree.js";
import { FOCUS_TREES, FOCUS_MAP } from "../src/data/focus_trees.js";
import { SPIRITS } from "../src/data/spirits.js";
import { ACTIONS } from "../src/data/actions.js";
import { hoiOp } from "../src/engine/statecraft.js";

const play = (S, n) => { for (let i = 0; i < n; i++) { if (S.gameOver?.continuable) continueAfterTerm(S); if (S.gameOver) return; endTurn(S); for (let g = 0; S.pendingEvent && g < 12; g++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); } };

test("資料：台灣、中國各 4 棵，每棵 12–16 項、3 條分支、2–4 季；前置、互斥、精神、解鎖行動都存在", () => {
  for (const c of ["taiwan", "china"]) assert.equal(FOCUS_TREES.filter((t) => t.country === c).length, 4);
  for (const t of FOCUS_TREES) {
    assert.ok(t.focuses.length >= 12 && t.focuses.length <= 16, t.id);
    assert.equal(new Set(t.focuses.filter((f) => f.branch >= 0).map((f) => f.branch)).size, 3);
    for (const f of t.focuses) {
      if (f.branch >= 0) assert.ok(f.turns >= 2 && f.turns <= 4, f.id);
      for (const p of [...f.pre, ...(f.excl ?? [])]) assert.ok(FOCUS_MAP[p], `${f.id}→${p}`);
      if (f.spirit) assert.ok(SPIRITS[f.spirit], f.spirit);
      if (f.unlock) assert.equal(ACTIONS.find((a) => a.id === f.unlock)?.needFocus, f.id);
    }
  }
  assert.equal(Object.keys(FOCUS_MAP).length, FOCUS_TREES.reduce((a, t) => a + t.focuses.length, 0), "國策 id 不重複");
});

test("推動：要前置、佔推動槽；完成後套用效果、精神、解鎖行動；起點國策 +1 槽", () => {
  const S = createGame({ seed: 1, player: "taiwan", doctrine: "tw_deterrence" });
  S.politics.electionDelay = 999; // 測國策本身：不讓選舉把玩家換成黨團
  assert.equal(focusStatus(S, "det_r1").ok, false);
  assert.ok(startFocus(S, "det_root").ok);
  assert.equal(focusStatus(S, "det_a1").ok, false, "槽滿");
  play(S, focusTurns(S, "det_root"));
  assert.ok(S.focus.done.includes("det_root") && S.focus.slots === 2);
  assert.ok(startFocus(S, "det_r1").ok && startFocus(S, "det_r2").ok === false); // 前置未完成
  assert.ok(startFocus(S, "det_a1").ok);
  for (let i = 0; i < 30 && !S.focus.done.includes("det_r4"); i++) {
    play(S, 1);
    for (const id of ["det_r2", "det_r3", "det_r4"]) if (focusStatus(S, id).ok) startFocus(S, id);
  }
  assert.ok(S.focus.done.includes("det_r4"), "完成後備分支");
  assert.ok(country(S).spirits.some((s) => s.id === "reserve_reform" || s.id === "civil_defense"));
  S.ap = 6; S.cooldowns = {};
  assert.ok(actionStatus(S, "fx_tw_civil_drill").ok);
});

test("互斥、加速、非本路線與執政黨風格影響推動時間", () => {
  const S = createGame({ seed: 2, player: "china", doctrine: "cn_growth_order" });
  S.focus.done.push("gro_root", "gro_s1"); S.focus.slots = 2;
  assert.ok(startFocus(S, "gro_s2").ok);
  assert.match(focusStatus(S, "gro_s2b").message, /互斥/);
  country(S).pc = 30;
  const left = S.focus.active[0].left;
  assert.ok(rushFocus(S, "gro_s2").ok && S.focus.active[0].left === left - 1);
  assert.equal(rushFocus(S, "gro_s2").ok, false, "每項只能加速一次");
  assert.equal(focusTurns(S, "hrd_m1"), FOCUS_MAP.hrd_m1.turns + 1, "非本路線 +1 季");
  const T = createGame({ seed: 3, player: "taiwan", doctrine: "tw_pragmatic", party: "ca" });
  T.role = "president"; T.caucus = null; T.politics.presidentParty = "ca"; // 藍從在野開局：直接讓該黨就任，檢查執政風格
  assert.equal(focusTurns(T, "prg_c1"), FOCUS_MAP.prg_c1.turns - 1, "風格相合 −1 季");
  assert.equal(treesFor(T).length, 4);
});

test("在野身分不能推動國策；畫面入口 hoiOp 可用", () => {
  const S = createGame({ seed: 4, player: "taiwan" });
  assert.ok(hoiOp(S, "focus", "usd_root").ok);
  S.role = "caucus";
  assert.equal(hoiOp(S, "focus", "det_root").ok, false);
});
