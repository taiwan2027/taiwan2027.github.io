// 新手教學與文字長度：小卡要短、指到真實存在的元件；事件內文不要太長；壞處不能被收起來。
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createGame, EVENT_MAP, choiceViews, roleOf } from "../src/engine/index.js";
import { autofillCabinet } from "../src/engine/statecraft.js";
import { splitPreview } from "../src/engine/events.js";
import { coachSteps, coachSeen } from "../src/ui/coach.js";

const len = (t) => t.replace(/\s/g, "").length;
const OPENINGS = { 執政: { party: "hc" }, 在野藍: { party: "ca" }, 在野第三黨: { party: "xs" }, 中國: { player: "china" } };
const ui = new URL("../src/ui/", import.meta.url);
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8") + readdirSync(ui).filter((f) => f.endsWith(".js") && f !== "coach.js").map((f) => readFileSync(new URL(f, ui), "utf8")).join("\n");

test("教學每一步：標題加內文最多 45 字、兩句，指到存在的元件", () => {
  for (const [name, o] of Object.entries(OPENINGS)) {
    const steps = coachSteps(createGame({ seed: 3, ...o }));
    assert.ok(steps.length >= 6 && steps.length <= 7, name);
    assert.equal(steps.at(-1).targets[0], "#nextTurn");
    for (const s of steps) {
      assert.ok(len(s.title + s.text) <= 45, `${name}：${s.title} ${len(s.title + s.text)} 字`);
      assert.ok(s.text.split("。").filter(Boolean).length <= 2, s.text);
      for (const q of s.targets) for (const [, id] of q.matchAll(/#([\w-]+)/g)) assert.ok(page.includes(`id="${id}"`), `${name}：找不到 #${id}`);
    }
  }
});

test("教學內容照身分：只有台灣執政且內閣沒選完時才講內閣", () => {
  const has = (S) => coachSteps(S).some((s) => s.title.includes("內閣"));
  const S = createGame({ seed: 3, party: "hc" });
  assert.ok(has(S));
  autofillCabinet(S);
  assert.ok(!has(S));
  for (const o of [OPENINGS.在野藍, OPENINGS.在野第三黨, OPENINGS.中國]) assert.ok(!has(createGame({ seed: 3, ...o })));
});

test("算教學步驟不改遊戲狀態；瀏覽器不能存也不會出錯", () => {
  const S = createGame({ seed: 3, party: "hc" }), before = JSON.stringify(S);
  coachSteps(S);
  assert.equal(JSON.stringify(S), before);
  assert.equal(coachSeen(), false);
});

test("事件內文最多 150 字，今年的重心最多 80 字", () => {
  const long = Object.values(EVENT_MAP).flatMap((e) => [e.text, ...(e.textVariants ?? []).flatMap((v) => v.text)].filter((t) => t && len(t) > 150).map((t) => `${e.id} ${len(t)}`));
  assert.deepEqual(long, []);
  assert.ok(len(EVENT_MAP.sv_tutorial.text) <= 80);
});

test("選項預覽：先列 3 項，壞處與不可逆的一定列出來，合起來沒有漏", () => {
  const it = (text, size, must = false) => ({ text, size, must });
  const v = splitPreview([it("a", 1), it("b", 5), it("c", 2, true), it("d", 4), it("e", 3)]);
  assert.deepEqual(v, { main: ["b", "c", "d"], rest: ["a", "e"] });
  assert.equal(splitPreview([1, 2, 3, 4].map((n) => it(String(n), n, true))).main.length, 4);
  for (const o of Object.values(OPENINGS)) {
    const S = createGame({ seed: 3, ...o });
    for (const e of Object.values(EVENT_MAP)) for (const c of choiceViews(S, e)) {
      assert.equal(c.previewSplit.main.length + c.previewSplit.rest.length, c.preview ? c.preview.split("｜").length : 0, e.id);
      for (const t of c.previewSplit.rest) {
        assert.doesNotMatch(t, /(緊張程度|債務|壓力|風險).*↑|(財政能力|社會穩定|合法性|整體戰備|經濟韌性|對.國|影響力|黨內團結|動能).*↓|撤換|取得|移除/, `${e.id}：${t}`);
        if (roleOf(S) !== "caucus") assert.doesNotMatch(t, /政府支持率.*↓/, `${e.id}：${t}`); // 真正在野時，政府民調掉不算你的壞處
      }
    }
  }
});

test("在野時，選項先寫出對自己這一黨的影響；當總統時不寫", () => {
  const ca = createGame({ seed: 5, player: "taiwan", party: "ca" }), hc = createGame({ seed: 5, player: "taiwan", party: "hc" }), ev = EVENT_MAP.opp_c_whip1;
  assert.equal(roleOf(ca), "caucus");
  assert.ok(choiceViews(ca, ev).every((v) => /影響力|黨內團結|動能/.test(v.preview)));
  assert.ok(choiceViews(hc, ev).every((v) => !/影響力|黨內團結|動能/.test(v.preview)));
  for (const v of choiceViews(ca, ev)) assert.ok(v.previewSplit.main.some((t) => /↑/.test(t)) || !/↑/.test(v.preview), v.label); // 有好處就至少列一項
  for (const v of choiceViews(hc, EVENT_MAP.war_reconstruction)) assert.match(v.previewSplit.main.join("｜"), /財政↑3、債務↑1|重建先加兩級|援助較多/);
});
