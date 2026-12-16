// 介面分類表：每個行動恰好屬於一個分頁與群組；每種身分在每個分頁都有可做的事，或明確標示「本身分無此區」。
import test from "node:test";
import assert from "node:assert/strict";
import { ACTIONS } from "../src/data/actions.js";
import { GROUPS, GROUP_MAP, UI_TABS } from "../src/data/ui-groups.js";
import { PLAYABLE_IDS } from "../src/data/playable.js";
import { groupView, tabNote } from "../src/ui/groups-view.js";
import { createGame } from "../src/engine/index.js";

const playable = (a) => !a.countries || a.countries.some((c) => PLAYABLE_IDS.includes(c));

test("可操作國家的每個行動都有群組，群組都在已知分頁，沒有孤兒或重複", () => {
  const ids = new Set();
  for (const a of ACTIONS.filter(playable)) {
    assert.ok(GROUP_MAP[a.group], `${a.id} 沒有群組`);
    assert.ok(!ids.has(a.id), `${a.id} 重複`); ids.add(a.id);
  }
  const tabs = new Set(UI_TABS.map(([t]) => t));
  for (const g of GROUPS) {
    assert.ok(tabs.has(g.tab), `${g.id} 的分頁 ${g.tab} 不存在`);
    assert.ok(ACTIONS.some((a) => a.group === g.id), `${g.id} 是空群組`);
  }
  assert.equal(new Set(GROUPS.map((g) => g.id)).size, GROUPS.length);
});

test("危機溝通合併：台灣、中國各看到一個「建立與維護危機溝通管道」，舊 id 為別名且不顯示", () => {
  for (const player of ["taiwan", "china"]) {
    const v = groupView(createGame({ seed: 1, player }), "crisis_comm");
    const shown = [...v.avail, ...v.blocked].map((x) => x.def);
    assert.equal(shown.length, 1, player);
    assert.equal(shown[0].label, "建立與維護危機溝通管道");
  }
  for (const id of ["cs_hotline", "deescalate"]) assert.equal(ACTIONS.find((a) => a.id === id).alias, "dip_china");
});

test("每種身分：每個行動分頁都有可執行項目，否則有「本身分無此區」說明", () => {
  const roles = [
    ["台灣總統", createGame({ seed: 2, player: "taiwan" })],
    ["中國", createGame({ seed: 2, player: "china" })],
    ["黨團領袖", Object.assign(createGame({ seed: 2, player: "taiwan" }), { role: "caucus", caucus: { party: "ca", influence: 40, momentum: 0, nominee: false, since: 0 } })],
    ["總統當選人", Object.assign(createGame({ seed: 2, player: "taiwan" }), { role: "president_elect" })],
  ];
  for (const [name, S] of roles) for (const [tab] of UI_TABS.filter(([t]) => t !== "overview")) {
    const any = GROUPS.filter((g) => g.tab === tab).some((g) => { const v = groupView(S, g.id); return v.visible && v.permitted; });
    const note = tabNote(S, tab);
    assert.ok(any || note.includes("本身分無此區"), `${name}／${tab}`);
    assert.equal(!!note, !any, `${name}／${tab} 說明與實際不符`);
  }
  // 總統在內政、外交、軍事、情報、政治都應該有事可做
  const P = roles[0][1];
  for (const tab of ["domestic", "foreign", "military", "intel", "politics"]) assert.equal(tabNote(P, tab), "", tab);
});

test("黨團群組只對黨團領袖顯示；戰時群組平時不顯示", () => {
  const S = createGame({ seed: 3, player: "taiwan" });
  assert.equal(groupView(S, "pol_caucus").visible, false);
  assert.equal(groupView(S, "mil_war").visible, false);
  S.role = "caucus"; S.caucus = { party: "ca", influence: 40, momentum: 0, nominee: false, since: 0 };
  assert.equal(groupView(S, "pol_caucus").visible, true);
});
