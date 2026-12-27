// 登記簿怎麼說你：六個人的一句話、留下印記最深的幾頁、最後一頁的那句話、結局時誰在翻。
// 台灣玩家的那一本由溫季真保管；中國玩家的叫會議紀錄，由聶立冬記，文字在 src/data/register_cn.js。
import { KEEPERS, EPILOGUE, READERS, READER_NO_VOTE } from "../data/register.js";
import { KEEPERS_CN, EPILOGUE_CN, READERS_CN, EXTRA_CN, WAR_PAGE } from "../data/register_cn.js";
import { mem } from "./state.js";
import { MARKS } from "../data/marks.js";
import { EVENT_MAP, eventFor } from "./events.js";
import { RIVALS } from "../data/events/rivals.js";
import { ledgerOf, findMark } from "./ledger.js";
import { plain } from "./oppstory.js";
import { electionsStopped } from "./goals.js";
import { gone } from "./cast.js";
import { cnEvent } from "../data/events/cn_view.js";

const cn = (S) => S.player === "china";
const box = (S) => (S.player === "taiwan" ? S.story : cn(S) ? S.cn : null) ?? null;
const live = (S) => !!box(S);
/** 這本簿子叫什麼、頁角蓋什麼字。 */
const BOOK = { taiwan: { book: "登記簿", seal: "核定" }, china: { book: "會議紀錄", seal: "圈閱" } };
/** 圍海、打仗那幾季的場次（換班、熱線這些，是真的在那個時候決定的）。 */
const hotEv = (id) => /^(war_|cn_war|opp_w|tw_b_|cb_|cw_)/.test(id) || !!EVENT_MAP[id]?.warPool;
/** 一個人現在說的那一句。圍著、打著的時候，平常日子留下的那一枚換成那個時候的說法（資料裡的 hot；圍海、打仗的場次留下的，兩季以內照原來的，再久也換）；war、fought 是打仗時、打過仗以後一律換。 */
const saying = (S, k, m, row) => (S.phase === "war" && k.war?.[m]) || (S.wartime?.warStart != null && k.fought?.[m])
  || (["blockade", "war"].includes(S.phase) && !(row && row.turn >= (S.phaseSince ?? 0) && S.turn - row.turn <= 2 && hotEv(row.ev)) && k.hot?.[m]) || (m === "first" ? k.first : k.lines[m]);
/** 六個人現在怎麼看你（各一句，取他記得的事裡最近的一件）。 */
export function keepersView(S) {
  if (!live(S)) return [];
  const L = ledgerOf(S), R = RIVALS[S.goals?.party]; // 藍、白的黨內對手是自己黨的人
  if (cn(S)) return KEEPERS_CN.map((k) => {
    if (k.left && gone(S, k.id)) return { id: k.id, who: null, out: true, line: k.rest && mem(S).flags.cn_qin_rest != null && S.turn - mem(S).flags.cn_qin_rest < 4 ? k.rest : k.left }; // 已經不在會議室裡
    for (let i = L.length - 1; i >= 0; i--) { const m = L[i].marks.find((x) => k.lines[x]); if (m) return { id: k.id, who: null, line: saying(S, k, m, L[i]) }; }
    return { id: k.id, who: null, line: saying(S, k, "first") };
  });
  return KEEPERS.map((k) => {
    const rival = k.id === "arc_chen" ? R : null, who = rival && { name: rival.name, look: rival.look };
    for (let i = L.length - 1; i >= 0; i--) { const m = L[i].marks.find((x) => k.lines[x]); if (m) { const t = saying(S, k, m, L[i]); return { id: k.id, who, line: rival ? t.replaceAll("他", "她") : t }; } }
    return { id: k.id, who, line: rival?.first ?? saying(S, k, "first") };
  });
}
/** 這一頁的日期與選案。 */
const asWas = (S, x) => (cn(S) ? cnEvent(EVENT_MAP[x.ev]) : eventFor(S, EVENT_MAP[x.ev])); // 中國開局：照當天的人名，不換成接手的人
export const pageTitle = (S, x) => `${x.year} 年第 ${x.quarter} 季〈${x.say?.[0] ?? asWas(S, x).title}〉`;
export const pageChoice = (S, x) => plain(x.say?.[1] ?? asWas(S, x).choices[x.c]?.label ?? "");
/** 畫面上的一張插頁：簿子的名字、日期、選案、章。 */
export const pageCard = (S, x, more = {}) => ({ ...BOOK[S.player], title: pageTitle(S, x), choice: pageChoice(S, x), ...more });
/** 你自己蓋下（或回應）的決定裡，印記最深的 n 頁：同一枚印記出現越多次、後來被翻回越多次，越深。 */
export function deepPages(S, n) {
  if (!live(S)) return [];
  const L = ledgerOf(S).filter((x) => EVENT_MAP[x.ev]), freq = {};
  for (const x of L) for (const m of x.marks) freq[m] = (freq[m] ?? 0) + 1;
  const back = (x) => (box(S).recalled ?? []).filter((r) => r.ev === x.ev && r.at === x.turn && r.choice === x.c).length;
  const depth = (x) => x.marks.reduce((a, m) => a + (freq[m] ?? 0), 0) + 2 * back(x);
  const out = [], used = new Set(), rows = L.filter((y) => y.by === "you" && y.marks.some((m) => MARKS[m])).sort((a, b) => depth(b) - depth(a) || a.turn - b.turn);
  for (const other of [true, false]) for (const x of rows) { // 先挑不同的事；湊不滿，才翻同一件事的另一頁
    if (out.length === n) break;
    if (out.some((o) => o.ev === x.ev && (other || o.turn === x.turn))) continue;
    const m = x.marks.filter((k) => MARKS[k]).sort((a, b) => freq[b] - freq[a]).find((k) => !used.has(k)); // 三頁不重複同一句結語
    if (!m) continue;
    used.add(m); out.push({ ...x, mark: m });
  }
  const no = (x) => ledgerOf(S).findIndex((y) => y.ev === x.ev && y.turn === x.turn);
  return out.sort((a, b) => a.turn - b.turn || no(a) - no(b));
}
/** 這一季翻回來的頁（日後回收），最多兩頁。 */
export const turnedPages = (S) => (!live(S) ? [] : (box(S).recalled ?? []).filter((r) => r.turn === S.turn && r.text).slice(0, 2).map((r) => { const x = ledgerOf(S).findLast((y) => y.ev === r.ev && y.turn === r.at && y.c === r.choice); return x && pageCard(S, x, { text: r.text }); }).filter(Boolean));
/** 這一場提起的是登記簿上哪幾頁（事件的 recall 條件指到的那一行，或同一條因果鏈的上一件）。 */
export function recalledPages(S, recalls, chained) {
  if (!live(S)) return [];
  const rows = recalls.flatMap((x) => x.if).map((c) => (c.chose ? ledgerOf(S).findLast((r) => r.ev === c.chose && r.c === c.choice) : c.mark ? findMark(S, c.mark, c.by) : null)).concat(chained ? ledgerOf(S).findLast((r) => r.ev === chained.ev && r.turn === chained.at) : null).filter((r) => r && EVENT_MAP[r.ev]);
  return [...new Set(rows)].slice(0, 2);
}
const GOAL_WORD = { hc: "守得住", ca: "換得成", xs: "長得大" };
/** 最後一頁（不影響任何數值），挑一頁寫一句話；不該出現時回傳 null。台灣：2040 年第 2 季，溫季真把簿子放在桌上。中國：你把鞋盒留下來，說要自己寫最後一句。 */
export function lastPageView(S) {
  if (!live(S) || S.gameOver || box(S).lastPage) return null;
  if (cn(S)) {
    const pages = mem(S).flags.cn_box_kept != null ? deepPages(S, 5) : [];
    return pages.length ? { book: BOOK.china.book, title: "最後一句", close: "不寫，把鞋盒蓋上", text: "鞋盒開著，裡面是十三年的鉛筆字。鉛筆在你手上，剩一截。\n\n最上面那一張是 2027 年的，只有一行：長桌七張椅子，坐了六個人，都在等。\n\n挑一頁，在旁邊寫一句話。這一份不會塗黑。", pages: pages.map((x) => ({ x, label: `${pageTitle(S, x)}：${pageChoice(S, x)}` })) } : null;
  }
  if (S.year !== 2040 || S.month < 4 || S.month > 6) return null;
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
  box(S).lastPage = x ? { ev: x.ev, c: x.c, year: x.year, quarter: x.quarter, text: String(text).replace(/\s+/g, " ").trim().slice(0, 60) } : { text: "" };
}

/** 結局畫面：誰翻開登記簿、念哪三頁、最後多念的一句、你寫下的那句話。 */
/** 宣判那天只說「尊重判決」的那一頁（增補篇甲）。 */
function quietLine(S) {
  const x = ledgerOf(S).find((r) => r.ev === "case_4" && r.c === 0 && r.by === "you");
  return x ? `『${String(x.year).replace(/\d/g, (d) => "〇一二三四五六七八九"[d])}年，宣判日。${(x.role ? x.role === "president" : S.goals?.governed) ? "總統府" : "黨部"}沒有評論。核定。』` : "";
}
const pageNo = (S, x) => ledgerOf(S).findIndex((y) => y.ev === x.ev && y.turn === x.turn) + 1;
const lastLine = (S) => { const l = box(S).lastPage; return l?.text ? { title: pageTitle(S, l), text: l.text } : null; };
/** 中國開局：正本會塗黑，鉛筆的那一份不會。 */
function registerCn(S, id, title) {
  const fl = mem(S).flags, r = READERS_CN[title === "戰爭未止" ? "unfinished" : title === "戰後的脆弱和平" ? "truce" : id]?.find((x) => !x.flag || fl[x.flag] != null);
  if (!r) return null;
  return {
    book: BOOK.china.book, who: r.who, scene: r.w,
    pages: deepPages(S, 3).map((x) => pageCard(S, x, { line: `第 ${pageNo(S, x)} 頁。${EPILOGUE_CN[x.mark] ?? ""}` })),
    extra: [EXTRA_CN.find((x) => S.cn.V >= x.V[0] && S.cn.V < x.V[1])?.text, S.wartime?.mine ? WAR_PAGE : ""].filter(Boolean).join("\n"),
    last: lastLine(S),
  };
}
export function registerEnding(S, id, title) {
  if (!live(S)) return null;
  if (cn(S)) return registerCn(S, id, title);
  const fl = mem(S).flags, governed = !!S.goals?.governed;
  const known = electionsStopped(S) ? READER_NO_VOTE : title === "戰爭未止" ? READERS.unfinished : ["談判框架", "金門模式"].includes(title) ? READERS.framework : READERS[id], seat = S.story.seat;
  const r = known !== READERS.framework ? known : seat?.state === "new" && seat.who === "yan" ? READERS.framework_next : mem(S).seen.bj_yan || S.year >= 2040 ? READERS.framework_home : known;
  if (!r) return null;
  const daughter = fl.yijun_in != null, both = ledgerOf(S).some((x) => x.by === "gov") && governed;
  const who = r === READERS.frozen_stalemate && daughter ? `${r.who}，陳怡君坐第一個` : r.who;
  const p = S.goals?.party, keep = p === "ca" ? "方伯的鑰匙圈壓在封面上。" : p === "xs" ? "江以寧的收據簿壓在下面。" : "";
  return {
    who, scene: [r.w, r === READERS.frozen_stalemate && fl.lin_archive != null ? "旁邊還有一雙手，在抄日期。林若安自己帶了筆。" : "", keep].filter(Boolean).join(""),
    pages: deepPages(S, 3).map((x) => ({ title: pageTitle(S, x), choice: pageChoice(S, x), line: `第 ${pageNo(S, x)} 號。${governed ? "" : "那一頁，不是您蓋的。旁邊這一行，是您。"}${EPILOGUE[x.mark]}` })),
    extra: [!governed ? "您沒有蓋過章。但有幾頁，是因為您才這樣蓋的。" : both ? (ledgerOf(S)[0].by === "gov" || S.goals?.chair ? "這一本有兩種字跡。前面那一種，您罵過。後面那一種，也有人罵。" : "這一本有兩種字跡。前面那一種是您的。後面那一種，您罵過，他們也罵過您。") : "", quietLine(S), id === "war_rival_sues_for_peace" && S.story.seat?.warNew ? "他停在主位換人的那一頁：『他說這場仗不是他開的。我們也沒有說是。核定。』" : ""].filter(Boolean).join("\n"),
    last: lastLine(S),
  };
}
