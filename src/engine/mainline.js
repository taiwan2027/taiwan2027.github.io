// 主線與內閣介入（v0.11）。資料見 src/data/mainline.js；事件見 src/data/events/mainline.json。
import { AXES, AXES_CN, AXIS_OF_KEY, CHAPTERS, CHAPTERS_CN, CHAPTER_TURNS, prefAxis, SLOT_BONUS, MOOD_START, MOOD_SUPPORT, MOOD_OPPOSE, MOOD_BLOCK, BLOCK_PC,
  MOOD_DISSENT, MOOD_INITIATIVE, MOOD_CRISIS, CRISIS_RESIGN_CHANCE } from "../data/mainline.js";
import { ADVISOR_MAP, slotName } from "../data/advisors.js";
import { country, mem, addLog, quote, applyEffects, MAX_TURN } from "./state.js";
import { nextFloat } from "./rng.js";
import { vacate } from "./spirits.js";
import { focusNow } from "./cast.js";
import { storyVerdict } from "./story.js";
import { roleOf } from "./roles.js";

const RECAP_KEEP = 6;
/** 會議室裡的人（中國開局）：意見不合氣得比較小、消得比較快，公開不舉手大約兩年一次；台灣的閣員照原來的數字。 */
const TEMPER = (S) => (S.player === "china" ? { oppose: -3, back: 2, every: 8, offer: 12 } : { oppose: MOOD_OPPOSE, back: 1, every: 3, offer: 6 });
const chaptersOf = (S) => (S.player === "china" ? CHAPTERS_CN : CHAPTERS);
/** 主線軸的名稱（中國開局另有說法）。 */
export const axisName = (S, k) => (S.player === "china" ? AXES_CN : AXES)[k];
export const mainState = (S) => (S.main ??= { axes: { resil: 0, backing: 0, channel: 0, cohesion: 0 }, start: {}, opened: {}, closed: {}, results: {}, path: null, recap: [], focus: null, cabCd: 0, initCd: 0 });
export const chapterOf = (turn) => Math.min(CHAPTERS.length, Math.floor((turn - 1) / CHAPTER_TURNS) + 1);
const chapterAxis = (S, n) => chaptersOf(S)[n - 1].axis ?? (n === 3 ? S.main?.path ?? "backing" : null);
export const moodOf = (c, id) => c.cabMood?.[id] ?? MOOD_START;
const setMood = (c, id, v) => { (c.cabMood ??= {})[id] = Math.max(0, Math.min(100, Math.round(v))); };
const pushRecap = (S, text) => { const m = mainState(S); m.recap.push({ turn: S.turn, text }); m.recap = m.recap.slice(-RECAP_KEEP); };
const ministers = (c) => Object.entries(c.cabinet ?? {}).filter(([, id]) => ADVISOR_MAP[id]).map(([slot, id]) => ({ slot, id, a: ADVISOR_MAP[id] }));

/** 一組效果推動各主線軸多少（每軸 −2…+2）。 */
export function axisDelta(effects = {}) {
  const out = {};
  for (const [k, d] of Object.entries(effects)) {
    if (!d || k.startsWith("main.") || k.startsWith("cab.")) continue;
    const hit = AXIS_OF_KEY(k);
    if (hit) out[hit[0]] = (out[hit[0]] ?? 0) + Math.sign(d) * hit[1];
  }
  for (const k of Object.keys(out)) out[k] = Math.max(-2, Math.min(2, out[k]));
  return out;
}

/** 在任閣員對一組效果的態度：support／oppose。強硬派另外反對「只降溫、不增強韌性」的選項。 */
export function cabinetOpinions(S, effects = {}) {
  const c = country(S), dx = axisDelta(effects), out = [];
  if (roleOf(S) === "caucus") return out; // 你在野：內閣是政府的，不會替你表態，也擋不了你的選擇
  for (const { slot, id, a } of ministers(c)) {
    const v = dx[prefAxis(a)] ?? 0;
    const view = v > 0 ? "support" : v < 0 || (a.stance === "強硬" && (dx.channel ?? 0) > 0 && !(dx.resil > 0)) ? "oppose" : null;
    if (view) out.push({ slot, id, name: a.name, view, mood: moodOf(c, id) });
  }
  return out;
}

/** 信任度過低又反對的閣員：選這個選項要多花政治資本說服。 */
export function cabinetBlock(S, effects = {}) {
  const c = country(S);
  if (c.pc == null) return null;
  const who = cabinetOpinions(S, effects).filter((o) => o.view === "oppose" && o.mood < MOOD_BLOCK);
  return who.length ? { cost: BLOCK_PC, names: who.map((o) => o.name), ok: c.pc >= BLOCK_PC } : null;
}

export function cabinetNote(S, effects = {}) {
  const ops = cabinetOpinions(S, effects);
  return ops.map((o) => `${slotName(S, o.slot)}${o.name}${o.view === "support" ? "支持" : "反對"}`).join("、");
}

/** 選項結算後：累積主線軸、調整閣員信任度、寫前情提要。 */
export function mainlineOnChoice(S, event, choice, effects) {
  const m = mainState(S), c = country(S), dx = axisDelta(effects);
  for (const o of cabinetOpinions(S, effects)) setMood(c, o.id, o.mood + (o.view === "support" ? MOOD_SUPPORT : TEMPER(S).oppose));
  let moved = 0;
  for (const [k, d] of Object.entries(dx)) { m.axes[k] += d; moved += Math.abs(d); }
  if (moved >= 2) pushRecap(S, `因為${quote(event.title)}選了${quote(choice.label)}→ ${Object.entries(dx).filter(([, d]) => d).map(([k, d]) => `${axisName(S, k)}${d > 0 ? "+" : ""}${d}`).join("、")}`);
}

/** 效果鍵 main.<軸>／main.focus／cab.focus／cab.bonus（由 applyEffects 呼叫）。 */
export function applyMainKey(S, key, d) {
  const m = mainState(S), c = country(S), f = ADVISOR_MAP[focusNow(S)?.id];
  if (key.startsWith("main.path.")) { if (d > 0) m.path = key.slice(10); }
  else if (key === "main.focus") { if (f) m.axes[prefAxis(f)] += d; }
  else if (key.startsWith("main.")) { if (key.slice(5) in m.axes) m.axes[key.slice(5)] += d; }
  else if (key === "cab.focus") { if (f) setMood(c, f.id, moodOf(c, f.id) + d); }
  else if (key === "cab.bonus") { if (f && d > 0) applyEffects(S, SLOT_BONUS[f.slot]); }
}

function focusOn(S, c, slot, id) { mainState(S).focus = { slot, id, name: ADVISOR_MAP[id].name }; c.leaker = slot; }
const queue = (S, id, who) => { const mm = mem(S); if (!mm.queue.some((q) => q.event === id)) mm.queue.push({ event: id, due: S.turn, ...(who && { who: { ...who } }) }); };

/** 每季結算：章節開章與結算、閣員信任度回歸、公開表態、主動提案、危機辭職。 */
export function mainlineTick(S) {
  const m = mainState(S), c = country(S);
  const ch = chapterOf(S.turn);
  if (!S.story && !m.opened[ch]) { // 台灣改走主軸 v2 的四幕（src/engine/story.js），十年局四章只留給中國玩家
    const prev = ch - 1;
    if (prev >= 1 && !m.closed[prev]) {
      const okd = chapterProgress(S, prev) >= chaptersOf(S)[prev - 1].need;
      m.closed[prev] = true; m.results[prev] = okd; (m.gains ??= {})[prev] = chapterProgress(S, prev);
      pushRecap(S, `第${prev}章「${chaptersOf(S)[prev - 1].title}」${okd ? "達成" : "未達成"}：${axisName(S, chapterAxis(S, prev))}累積 ${chapterProgress(S, prev)}／${chaptersOf(S)[prev - 1].need}`);
      if (prev <= 3) queue(S, `main_c${prev}_${okd ? "ok" : "fail"}`);
    }
    m.opened[ch] = true; m.start[ch] = { ...m.axes };
    queue(S, `main_c${ch}_open`);
  }
  // 閣員信任度每季往起始值回歸 1
  for (const { id } of ministers(c)) { const v = moodOf(c, id); if (v !== MOOD_START) setMood(c, id, v + Math.sign(MOOD_START - v) * Math.min(TEMPER(S).back, Math.abs(MOOD_START - v))); }
  const list = ministers(c).map((x) => ({ ...x, mood: moodOf(c, x.id) })).sort((a, b) => a.mood - b.mood);
  const crisis = S.tension >= 70 || ["blockade", "war"].includes(S.phase);
  if (crisis) {
    const r = list.find((x) => x.mood < MOOD_CRISIS);
    if (r && nextFloat(S) < CRISIS_RESIGN_CHANCE) {
      if (S.player === "china") { // 長桌邊的人不會公開請辭：請病假，公文堆著
        applyEffects(S, { stability: -1, "cn.V": -1 }); setMood(c, r.id, MOOD_CRISIS + 10);
        addLog(S, `${r.a.name}請了一個星期的病假。${slotName(S, r.slot)}的公文堆在門口，沒有人敢簽。`);
        pushRecap(S, `危機中，主管${slotName(S, r.slot)}的${r.a.name}信任度僅 ${r.mood}，請了病假 → 穩定 −1`);
        return;
      }
      vacate(c, r.slot);
      applyEffects(S, { stability: -1 });
      addLog(S, `${r.a.name}在危機中公開請辭${slotName(S, r.slot)}職務，批評政府路線。`);
      pushRecap(S, `危機中${slotName(S, r.slot)}首長${r.a.name}信任度僅 ${r.mood}，公開請辭 → 穩定 −1`);
      return;
    }
  }
  const low = list[0];
  if (low && low.mood < MOOD_DISSENT && S.turn >= m.cabCd) { focusOn(S, c, low.slot, low.id); m.cabCd = S.turn + TEMPER(S).every; queue(S, "cab_dissent", m.focus); return; }
  const star = list.filter((x) => x.mood >= MOOD_INITIATIVE && x.a.ability >= 3).pop();
  if (star && S.turn >= m.initCd) { focusOn(S, c, star.slot, star.id); m.initCd = S.turn + TEMPER(S).offer; queue(S, "cab_initiative", m.focus); }
}

export function chapterProgress(S, n) {
  const m = mainState(S), ax = chapterAxis(S, n);
  return ax && m.start[n] ? m.axes[ax] - m.start[n][ax] : 0;
}

/** 主線結局評語（寫進結局畫面）。 */
/** 中國開局：四章一起說。提早結束時，後面的章沒有寫到；第四章看 2035 年是怎麼走過去的。 */
const CN_TONE = ["四件都沒有做到。議程還掛在牆上，沒有人去拿下來。", "只做到一件。其他的，議程上寫著「持續推進」。", "一半做到了，一半留給後面的人。", "三件做到了。剩下的那一件，每個人都說是別人負責的。", "四件都做到了。會議室裡沒有人鼓掌，他們在看月曆的下一頁。"];
function cnVerdict(S, id) {
  const r = { ...mainState(S).results }, end = id === "frozen_stalemate", c = country(S);
  if (end) r[4] = !S.wartime?.warStart && S.tension < 60 && c.stability >= 40;
  const list = chaptersOf(S), left = list.filter((d) => !(d.n in r)).length;
  return `會議室的四章：${list.map((d) => `${d.title}${d.n in r ? (r[d.n] ? "✓" : "✗") : "—"}`).join("　")}。${end ? CN_TONE[list.filter((d) => r[d.n]).length] : left === 1 ? "第四章寫到一半。" : `後面${"零一兩三四"[left]}章沒有寫到。`}`;
}
export function mainlineVerdict(S, id) {
  if (S.story) return storyVerdict(S);
  if (S.player === "china") return cnVerdict(S, id);
  const r = mainState(S).results, done = [1, 2, 3].filter((n) => n in r), wins = done.filter((n) => r[n]).length;
  if (!done.length) return "";
  const names = done.map((n) => `${chaptersOf(S)[n - 1].title}${r[n] ? "✓" : "✗"}`).join("　");
  const tone = wins === done.length ? "寫在議程上的，都做到了。" : wins ? `有${"零一兩三"[done.length - wins]}章沒有做到，後面的事多半是跟著別人走。` : "議程上的目標沒有一件做到，每一步都是被推著走。";
  return `主線：${names}。${tone}`;
}

export function mainlineView(S) {
  const m = mainState(S), c = country(S), ch = chapterOf(S.turn), d = chaptersOf(S)[ch - 1], ax = chapterAxis(S, ch);
  return {
    chapter: ch, title: d.title, goal: d.goal, axisLabel: ax ? axisName(S, ax) : null,
    progress: ax ? chapterProgress(S, ch) : null, target: d.need ?? 0, turnsLeft: Math.max(0, Math.min(ch * CHAPTER_TURNS, MAX_TURN) - S.turn + 1),
    axes: Object.entries(m.axes).map(([k, v]) => ({ key: k, label: axisName(S, k), value: v })),
    results: m.results, path: m.path ? axisName(S, m.path) : null,
    recap: m.recap.slice(-3).reverse(),
    cabinet: ministers(c).map(({ slot, a, id }) => ({ slot: slotName(S, slot), name: a.name, mood: moodOf(c, id), axis: axisName(S, prefAxis(a)) })),
  };
}
