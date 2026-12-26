// 總統大選勝率（docs/ENDINGS.md §1.6）：固定種子重跑量測工具，並檢查競爭機制的方向。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGame, country, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAfterTerm, raceOutlook, roleOf } from "../src/engine/index.js";

const lead = (S, me, mine, other) => { for (const id of ["hc", "ca", "xs"]) country(S).polls.truth["vote_" + id] = id === me ? mine : id === "xs" ? 5 : other; };

test("認真經營時綠、藍大選勝率 40–60%、藍不高於綠，白 21–29%；都明顯高於隨機玩法", () => {
  const dir = mkdtempSync(join(tmpdir(), "elect-")), out = join(dir, "r.json");
  try {
    execFileSync(process.execPath, ["tools/war-endings.mjs", "200"], { env: { ...process.env, STRATEGY: "random,serious", JSON: out }, stdio: "ignore" });
    const all = JSON.parse(readFileSync(out, "utf8")), sum = (a, k) => a.reduce((q, r) => q + r[k], 0);
    const rate = (s, p) => { const x = all.filter((r) => r.strategy === s && r.party === p); return (100 * sum(x, "wins")) / sum(x, "terms"); };
    const [hc, ca, xs] = ["hc", "ca", "xs"].map((p) => rate("serious", p)), rnd = ["hc", "ca", "xs"].map((p) => rate("random", p)), msg = JSON.stringify({ hc, ca, xs, rnd });
    for (const x of [hc, ca]) assert.ok(x >= 40 && x <= 60, msg);
    assert.ok(ca <= hc && xs >= 21 && xs <= 29, msg);
    [hc, ca, xs].forEach((x, i) => assert.ok(x - rnd[i] >= 8, msg)); // 每黨 200 局，差距的抽樣誤差約 3 個百分點；1,000 局量到的差距是綠 11、藍 16、白 26
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("大選推估：支持度越高機率越高，但大幅領先也不是穩贏；同黨執政越久越吃力", () => {
  const S = createGame({ seed: 3, player: "taiwan", party: "hc" }), at = (mine, other) => { lead(S, "hc", mine, other); return raceOutlook(S).chance; };
  assert.ok(at(30, 50) < at(40, 42) && at(40, 42) < at(60, 25));
  assert.ok(at(60, 25) < 0.8);
  const fresh = at(38, 45); S.politics.president.partyTerms = 3;
  assert.ok(at(38, 45) < fresh);
});

test("連輸每一次大選也能玩到 2040 年或正常結局，不會卡住", () => {
  for (const p of ["hc", "ca", "xs"]) for (const seed of [2, 5]) {
    const S = createGame({ seed, player: "taiwan", party: p });
    let lost = 0, term = S.politics.president.termStart;
    for (let i = 0; i < 60 && !S.gameOver; i++) {
      lead(S, p, 3, 45);
      const before = S.turn;
      endTurn(S);
      for (let g = 0; S.pendingEvent && g < 8; g++) resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index);
      if (S.gameOver?.continuable) continueAfterTerm(S);
      assert.ok(S.gameOver || S.turn === before + 1, `${p} ${seed} 卡在第 ${before} 回合`);
      if (S.politics.president.termStart !== term) { term = S.politics.president.termStart; if (S.politics.presidentParty !== p) { lost++; if (!S.gameOver) assert.equal(roleOf(S), "caucus"); } }
    }
    assert.ok(S.gameOver && lost >= 1, `${p} ${seed} 沒有結局或沒有敗選`);
  }
});
