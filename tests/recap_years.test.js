// 結局回顧的每一筆都要有年份與季別（曾經顯示「undefined 年第 undefined 季」）。
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createGame } from "../src/engine/index.js";
import { endGame } from "../src/engine/endings.js";

test("結局回顧：缺年份的舊紀錄用回合補上，有年份的不動", () => {
  const S = createGame({ seed: 1, player: "china" });
  S.keyChoices = [{ turn: 1, text: "甲" }, { turn: 8, text: "乙" }, { turn: 9, year: 2029, quarter: 1, text: "丙" }];
  endGame(S, "test", "測試結局", "內文");
  assert.deepEqual(S.gameOver.recapList.map((k) => [k.year, k.quarter]), [[2027, 1], [2028, 4], [2029, 1]]);
});

test("引擎只透過 recordChoice 記錄重大決定，不直接 push", () => {
  const dir = new URL("../src/engine/", import.meta.url);
  const bad = readdirSync(dir).filter((f) => f.endsWith(".js")).flatMap((f) => readFileSync(new URL(f, dir), "utf8").split("\n").filter((l) => /keyChoices[^;]*\.push\(/.test(l) && !/year:/.test(l)).map(() => f));
  assert.deepEqual(bad, []);
});
