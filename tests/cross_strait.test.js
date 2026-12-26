import test from "node:test";
import assert from "node:assert/strict";
import CS from "../src/data/events/cross_strait.json" with { type: "json" };
import { BANNED } from "./intel_data.test.js";
import { createGame, country, resolveEvent, endTurn, choiceViews, getPendingEvent } from "../src/engine/index.js";
import { CN_SKIP } from "../src/data/events/cn_view.js";
import { SHARED } from "../src/data/shared.js";

test("兩岸劇情：25–30 件、雙視角、每件 2–4 個有代價的選項並有降級出口、不含真實名稱與手法", () => {
  assert.ok(CS.length >= 25 && CS.length <= 30, `${CS.length}`);
  assert.ok(CS.some((e) => e.countries.includes("china")) && CS.some((e) => e.countries.includes("taiwan")));
  for (const e of CS) {
    assert.ok(!BANNED.test(e.title + e.text), e.id);
    assert.ok(e.choices.length >= 2 && e.choices.length <= 4, e.id);
    assert.ok(e.choices.some((c) => (c.effects.tension ?? 0) <= 0), `${e.id} 沒有降級出口`);
    for (const c of e.choices) {
      assert.ok(!BANNED.test(c.label), c.label);
      const fx = Object.entries(c.effects);
      assert.ok(fx.length >= 2 && fx.length <= 4, `${e.id} ${c.label}`);
      assert.ok(fx.some(([k, d]) => (k === "tension" ? d > 0 : d < 0)), `${e.id} ${c.label} 沒有代價`);
    }
    assert.ok(e.weightMods?.some((m) => m.if.some((x) => "intel" in x)), `${e.id} 未依情報調整權重`);
  }
});

test("兩岸前因後果：接受熱線 → 排入官方接觸，對岸態度上升並寫出回應；談判破裂才會出現恢復條件", () => {
  const S = createGame({ seed: 12 });
  country(S).mem.queue.length = 0;
  S.pendingEvent = "cs_hotline_proposal";
  assert.ok(resolveEvent(S, 0).ok);
  assert.ok(S.crossStrait.attitude > 50);
  assert.match(S.crossStrait.response, /熱線/);
  assert.ok(country(S).mem.flags.cs_hotline !== undefined);
  const T = createGame({ seed: 13 });
  T.pendingEvent = "cs_talks_redline"; country(T).mem.queue.length = 0;
  assert.ok(resolveEvent(T, 0).ok);
  assert.ok(T.crossStrait.attitude < 50 && "cs_talks_broken" in country(T).mem.flags);
  assert.ok(country(T).mem.queue.some((q) => q.event === "cs_talks_resume"));
});

/** 大選前一季讓台灣玩家的政黨大幅領先，留任總統：這裡驗的是總統任內的事件池，不是選舉勝負。 */
const holdOffice = (S) => { if (S.player === "taiwan" && S.electionIn <= 1) Object.assign(S.countries.taiwan.polls.truth, { vote_hc: 90, vote_ca: 5, vote_xs: 5 }); };

test("兩岸劇情在模擬中確實出現（台灣與中國）", () => {
  for (const player of ["taiwan", "china"]) {
    const seen = new Set();
    for (let g = 0; g < 10; g++) { // 局數夠多才不會被單一種子的走向左右（事件池變大後，6 局抽到的兩岸事件種類會浮動）
      const S = createGame({ seed: 300 + g, player });
      for (let i = 0; i < 40 && !S.gameOver; i++) {
        holdOffice(S);
        if (!endTurn(S).ok) break;
        for (let k = 0; S.pendingEvent && k < 8; k++) { seen.add(S.pendingEvent); resolveEvent(S, choiceViews(S, getPendingEvent(S)).find((v) => v.available).index); }
      }
    }
    const live = CS.filter((e) => e.countries.includes(player) && !(player === "china" && CN_SKIP.has(e.id))), n = live.filter((e) => seen.has(e.id)).length;
    if (player === "taiwan") { assert.ok(n >= 10, `${player} 只出現 ${n} 件`); continue; }
    // 中國開局：八件裡有兩件已經由新場次取代；兩岸的戲主要在共用年表的場次，兩邊各寫一場
    assert.ok(n >= 4, `${player} 只出現 ${n} 件，還在演的有 ${live.length} 件`);
    const both = SHARED.filter((x) => x.cn.some((id) => seen.has(id))).length;
    assert.ok(both >= 60, `共用年表只演到 ${both} 件`);
  }
});
