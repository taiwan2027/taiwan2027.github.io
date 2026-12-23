// 登記簿怎麼說你：六位主角的一句話、留下印記最深的幾頁、最後一頁的那句話、結局時誰在翻。只用於台灣玩家。
import { KEEPERS, EPILOGUE, READERS, READER_NO_VOTE } from "../data/register.js";
import { mem } from "./state.js";
import { MARKS } from "../data/marks.js";
import { EVENT_MAP, eventFor } from "./events.js";
import { RIVALS } from "../data/events/rivals.js";
import { ledgerOf, findMark } from "./ledger.js";
import { plain } from "./oppstory.js";
import { electionsStopped } from "./goals.js";

const live = (S) => S.player === "taiwan" && !!S.story;
/** 六位主角現在怎麼看你（各一句，取他記得的事裡最近的一件）。 */
export function keepersView(S) {
  if (!live(S)) return [];
  const L = ledgerOf(S), R = RIVALS[S.goals?.party]; // 藍、白的黨內對手是自己黨的人
  return KEEPERS.map((k) => {
    const rival = k.id === "arc_chen" ? R : null, who = rival && { name: rival.name, look: rival.look };
    for (let i = L.length - 1; i >= 0; i--) { const m = L[i].marks.find((x) => k.lines[x]); if (m) return { id: k.id, who, line: rival ? k.lines[m].replaceAll("他", "她") : k.lines[m] }; }
    return { id: k.id, who, line: rival?.first ?? k.first };
  });
}
/** 這一頁的日期與選案。 */
export const pageTitle = (S, x) => `${x.year} 年第 ${x.quarter} 季〈${eventFor(S, EVENT_MAP[x.ev]).title}〉`;
export const pageChoice = (S, x) => plain(eventFor(S, EVENT_MAP[x.ev]).choices[x.c]?.label ?? "");
/** 你自己蓋下（或回應）的決定裡，印記最深的 n 頁：同一枚印記出現越多次、後來被翻回越多次，越深。 */
export function deepPages(S, n) {
  if (!live(S)) return [];
  const L = ledgerOf(S).filter((x) => EVENT_MAP[x.ev]), freq = {};
  for (const x of L) for (const m of x.marks) freq[m] = (freq[m] ?? 0) + 1;
  const back = (x) => (S.story.recalled ?? []).filter((r) => r.ev === x.ev && r.at === x.turn && r.choice === x.c).length;
  const depth = (x) => x.marks.reduce((a, m) => a + (freq[m] ?? 0), 0) + 2 * back(x);
  const out = [], used = new Set();
  for (const x of L.filter((y) => y.by === "you" && y.marks.some((m) => MARKS[m])).sort((a, b) => depth(b) - depth(a) || a.turn - b.turn)) {
    const m = x.marks.filter((k) => MARKS[k]).sort((a, b) => freq[b] - freq[a]).find((k) => !used.has(k)); // 三頁不重複同一句結語
    if (!m) continue;
    used.add(m); out.push({ ...x, mark: m });
    if (out.length === n) break;
  }
  return out.sort((a, b) => a.turn - b.turn);
}
/** 這一季翻回來的頁（日後回收），最多兩頁。 */
export const turnedPages = (S) => (!live(S) ? [] : (S.story.recalled ?? []).filter((r) => r.turn === S.turn && r.text).slice(0, 2).map((r) => { const x = ledgerOf(S).findLast((y) => y.ev === r.ev && y.turn === r.at && y.c === r.choice); return x && { title: pageTitle(S, x), choice: pageChoice(S, x), text: r.text }; }).filter(Boolean));
/** 這一場提起的是登記簿上哪幾頁（事件的 recall 條件指到的那一行，或同一條因果鏈的上一件）。 */
export function recalledPages(S, recalls, chained) {
  if (!live(S)) return [];
  const rows = recalls.flatMap((x) => x.if).map((c) => (c.chose ? ledgerOf(S).findLast((r) => r.ev === c.chose && r.c === c.choice) : c.mark ? findMark(S, c.mark, c.by) : null)).concat(chained ? ledgerOf(S).findLast((r) => r.ev === chained.ev && r.turn === chained.at) : null).filter((r) => r && EVENT_MAP[r.ev]);
  return [...new Set(rows)].slice(0, 2);
}
const GOAL_WORD = { hc: "守得住", ca: "換得成", xs: "長得大" };
/** 最後一頁（2040 年第 2 季，不影響任何數值）：溫季真把簿子放在桌上，你挑一頁寫一句話。不該出現時回傳 null。 */
export function lastPageView(S) {
  if (!live(S) || S.gameOver || S.story.lastPage || S.year !== 2040 || S.month < 4 || S.month > 6) return null;
  const pages = deepPages(S, 5);
  if (!pages.length) return null;
  const lead = S.goals?.governed
    ? "2040 年五月，新總統就職前。這是溫季真退休前的最後一天，她在機要室四十三年了。她把登記簿放在桌上，旁邊是一枝筆。\n\n溫季真：「規定上，總統不能在上面寫字。」她轉過身去看窗外。「我沒有看到。」"
    : "2040 年五月。這是溫季真退休前的最後一天，她在機要室四十三年了。她把簿子帶到你的黨部來，用一塊布包著。\n\n溫季真：「規定上，這本不能離開總統府。所以它現在還在總統府裡。」";
  return { title: "最後一頁", text: `${lead}\n\n她先翻到最前面，念出 2027 年那天寫的三個字：「${GOAL_WORD[S.goals?.party] ?? GOAL_WORD.hc}。」她沒有問你做到了沒有。\n\n在這十四年裡，挑一頁，寫一句話。`, pages: pages.map((x) => ({ x, label: `${pageTitle(S, x)}：${pageChoice(S, x)}` })) };
}
/** 你在那一頁寫的一句話（只存文字，最多 60 字）；i 為 -1 表示把簿子闔上。 */
export function writeLastPage(S, i, text = "") {
  const x = lastPageView(S)?.pages[i]?.x;
  S.story.lastPage = x ? { ev: x.ev, c: x.c, year: x.year, quarter: x.quarter, text: String(text).replace(/\s+/g, " ").trim().slice(0, 60) } : { text: "" };
}

/** 結局畫面：誰翻開登記簿、念哪三頁、最後多念的一句、你寫下的那句話。 */
/** 宣判那天只說「尊重判決」的那一頁（增補篇甲）。 */
function quietLine(S) {
  const x = ledgerOf(S).find((r) => r.ev === "case_4" && r.c === 0 && r.by === "you");
  return x ? `『${String(x.year).replace(/\d/g, (d) => "〇一二三四五六七八九"[d])}年，宣判日。${(x.role ? x.role === "president" : S.goals?.governed) ? "總統府" : "黨部"}沒有評論。核定。』` : "";
}
export function registerEnding(S, id, title) {
  if (!live(S)) return null;
  const fl = mem(S).flags, governed = !!S.goals?.governed;
  const r = electionsStopped(S) ? READER_NO_VOTE : title === "戰爭未止" ? READERS.unfinished : ["談判框架", "金門模式"].includes(title) ? READERS.framework : READERS[id];
  if (!r) return null;
  const daughter = fl.yijun_in != null, both = ledgerOf(S).some((x) => x.by === "gov") && governed;
  const who = r === READERS.frozen_stalemate && daughter ? `${r.who}，陳怡君坐第一個` : r.who;
  const p = S.goals?.party, keep = p === "ca" ? "方伯的鑰匙圈壓在封面上。" : p === "xs" ? "江以寧的收據簿壓在下面。" : "";
  return {
    who, scene: [r.w, r === READERS.frozen_stalemate && fl.lin_archive != null ? "旁邊還有一雙手，在抄日期。林若安自己帶了筆。" : "", keep].filter(Boolean).join(""),
    pages: deepPages(S, 3).map((x) => ({ title: pageTitle(S, x), choice: pageChoice(S, x), line: `第 ${ledgerOf(S).findIndex((y) => y.ev === x.ev && y.turn === x.turn) + 1} 號。${governed ? "" : "那一頁，不是您蓋的。旁邊這一行，是您。"}${EPILOGUE[x.mark]}` })),
    extra: [!governed ? "您沒有蓋過章。但有幾頁，是因為您才這樣蓋的。" : both ? (ledgerOf(S)[0].by === "gov" || S.goals?.chair ? "這一本有兩種字跡。前面那一種，您罵過。後面那一種，也有人罵。" : "這一本有兩種字跡。前面那一種是您的。後面那一種，您罵過，他們也罵過您。") : "", quietLine(S), id === "war_rival_sues_for_peace" && S.story.seat?.warNew ? "他停在主位換人的那一頁：『他說這場仗不是他開的。我們也沒有說是。核定。』" : ""].filter(Boolean).join("\n"),
    last: S.story.lastPage?.text ? { title: pageTitle(S, S.story.lastPage), text: S.story.lastPage.text } : null,
  };
}
