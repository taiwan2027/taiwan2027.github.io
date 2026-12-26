// 玩台灣時，北京那一頭的場次：每一場都跟中國開局對得上，總統和在野都看得到，每季最多一場。
import test from "node:test";
import assert from "node:assert/strict";
import { SCRIPT_BJ_EVENTS } from "../src/data/events/script_bj.js";
import { SHARED } from "../src/data/shared.js";
import { SERIAL } from "../src/data/serial.js";
import { EVENT_MAP } from "../src/engine/events.js";
import { createGame, endTurn, getPendingEvent, resolveEvent, choiceViews } from "../src/engine/index.js";
import { mem } from "../src/engine/state.js";
import { eventPerson } from "../src/ui/portrait.js";

const CABINET = ["intel", "defense", "finance"]; // 閣員：選了誰就畫誰
const flat = (t) => t.replace(/\n/g, "");
/** 不在共用年表上的三場：中國開局用「那一頭」的一句話對上。 */
const BY_SERIAL = { bj_paper: "證明她在老家已經沒有戶籍", bj_app: "擋了以後，還有誰在用", bj_w_site: "放上俘虜的名字" };

test("北京那一頭：每一場在中國開局都找得到對應", () => {
  assert.ok(SCRIPT_BJ_EVENTS.length >= 30);
  const tw = new Set(SHARED.flatMap((x) => x.tw));
  for (const e of SCRIPT_BJ_EVENTS) {
    if (tw.has(e.id)) continue;
    assert.ok(BY_SERIAL[e.id], `${e.id} 沒有寫在共用年表上`);
    assert.ok(SERIAL.china.some((x) => x.text.includes(BY_SERIAL[e.id])), `${e.id}：中國玩家看不到這件事`);
  }
});

test("北京那一頭：總統和在野都演得到；內文夠短，每個選項都有得有失，畫像找得到", () => {
  const S = createGame({ party: "hc", seed: 1 });
  for (const e of SCRIPT_BJ_EVENTS) {
    assert.ok(EVENT_MAP[e.id] && (e.scene.bj || e.scene.block), e.id);
    assert.deepEqual([...e.roles].sort(), ["caucus", "president"], e.id);
    for (const t of [e.text, ...(e.textVariants ?? []).map((v) => v.text)]) assert.ok(flat(t).length <= 150, `${e.id} 內文 ${flat(t).length} 字`);
    for (const c of e.choices) {
      const fx = Object.entries(c.effects).filter(([, d]) => d !== 0);
      assert.ok(fx.length >= 2, `${e.id}「${c.label}」只有 ${fx.length} 種影響`);
      assert.ok(fx.some(([k, d]) => (k === "tension" ? d > 0 : d < 0)), `${e.id}「${c.label}」沒有代價`);
      assert.ok(flat(c.out).length <= 80, `${e.id}「${c.label}」當下的文字太長`);
    }
    if ((e.who || e.guest) && !CABINET.includes(e.who)) assert.ok(eventPerson(e, S)?.name, `${e.id} 沒有畫像`);
  }
});

test("北京那一頭：每季最多一場；玩得到 2035 年的局，至少看到八場", () => {
  let long = 0;
  for (const party of ["hc", "ca", "xs"]) for (const seed of [4, 9]) {
    const S = createGame({ party, seed });
    for (let i = 0; i < 40 && !S.gameOver; i++) {
      if (!endTurn(S).ok || S.gameOver) break;
      for (let g = 0; S.pendingEvent && g < 12; g++) {
        const vs = choiceViews(S, getPendingEvent(S)), free = vs.map((v, k) => k).filter((k) => !vs[k].locked && !vs[k].disabled);
        if (!resolveEvent(S, free[(i + g) % free.length] ?? 0).ok) break;
      }
    }
    const at = Object.entries(mem(S).seen).filter(([id]) => EVENT_MAP[id]?.scene?.bj).map(([, x]) => x.turn);
    assert.equal(new Set(at).size, at.length, `${party}／${seed}：同一季演了兩場`);
    if (S.turn >= 33) { long++; assert.ok(at.length >= 8, `${party}／${seed}：${S.turn} 季只演了 ${at.length} 場`); }
  }
  assert.ok(long >= 1, "沒有一局玩到 2035 年");
});
