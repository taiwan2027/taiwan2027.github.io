// 劇情線導演（StoryAssembler 的 story spec：找出還沒達成的劇情節點，優先選能推進它的片段）。
import { mem, quarterOf } from "./state.js";
import { THREADS } from "../data/narrative.js";

/** 出現在任何劇情線節點裡的事件。 */
export const BEAT_EVENTS = new Set(THREADS.flatMap((t) => t.beats.flatMap((b) => b.events)));

/** needPrev：前一節點的事件要在本節點開啟前一年內（或之後）演過。 */
const PREV_LOOKBACK = 4;

function ctx(S) {
  const f = mem(S).flags ?? {};
  return { q: quarterOf(S.month), y: S.year, el: S.electionIn ?? 4, flagAt: (k) => f[k] ?? null, act: S.story?.act ?? 1, t: S.tension ?? 0 };
}

const lastSeen = (S, ids, from) => {
  const seen = mem(S).seen; let best = null;
  for (const id of ids) { const s = seen[id]; if (s && s.turn >= from && (!best || s.turn > best.turn)) best = { id, turn: s.turn }; }
  return best;
};

/** 目前時機已到、還沒演出的節點（每條線至多一個：能走到的最後一步，已經升級過的階梯不倒退重演）。回傳 [{ thread, beat, start, prev }]。 */
export function openBeats(S) {
  const c = ctx(S), out = [];
  for (const th of THREADS) {
    for (let i = th.beats.length - 1; i >= 0; i--) {
      const b = th.beats[i], start = b.start(S, c);
      if (start == null) continue;
      if (lastSeen(S, b.events, start)) continue; // 已演出
      let prev = null;
      if (b.needPrev) {
        prev = i > 0 ? lastSeen(S, th.beats[i - 1].events, start - PREV_LOOKBACK) : null;
        if (!prev) continue; // 前一步還沒發生，不跳級
      }
      out.push({ thread: th, beat: b, start, prev });
      break;
    }
  }
  return out;
}

/** 這個事件能推進哪個開啟中的節點（沒有就回傳 null）。 */
export const beatFor = (S, ev, beats = openBeats(S)) => beats.find((x) => x.beat.events.includes(ev.id)) ?? null;
