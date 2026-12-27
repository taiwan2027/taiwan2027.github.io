// 因果鏈（docs/SCRIPT.md「因果鏈」）：每件小事由固定的人帶進來；上次您怎麼選，他下次進來時會說出口。只用於台灣玩家。
import { mem, quote, country } from "./state.js";
import { EVENT_MAP, checkAll } from "./events.js";
import { applyEffects } from "./state.js";
import { roleOf } from "./roles.js";
import { castText } from "./cast.js";
import { findMark } from "./ledger.js";

/** who 頭像；lead 走進來的第一句（依這條鏈演過幾件輪流，不會每次都一樣）；back 提起上次時的引語；then 他不在以後由誰接手；shut 那條線斷了、否認過、失信過，改由誰帶進來；known 演過其中一件，才知道這個人是誰；first 接手以後第一次進來時說的；me 他提起上次時，話裡的自己（換成「我」）。 */
const CHAINS = {
  1: { who: "finance", lead: ["財經首長帶著小帳本進來。", "財經首長先坐下，把小帳本翻到有折角的那一頁。", "財經首長進門以前，在走廊把數字又算了一遍。", "財經首長今天沒有帶小帳本，帶了一張收據。", "小帳本先放到桌上，財經首長才進來。"], back: "財經首長翻回前面那一頁", me: /財經首長/g },
  2: { who: "granary", lead: ["倉儲主任把存量表放在桌上。", "倉儲主任進來，鞋子上還有倉庫的灰。", "倉儲主任的存量表換了新的一張，舊的那張墊在下面。", "倉儲主任把鑰匙壓在存量表上面，怕風吹走。", "倉儲主任今天只帶了一個數字，寫在手心。"], back: "倉儲主任指著表上的舊數字", me: /倉儲主任/g },
  3: { who: "coast", lead: ["海巡署長拿著航跡圖進來。", "海巡署長剛下船，外套還是濕的。", "海巡署長把航跡圖攤開，桌子不夠長，垂到地上。", "海巡署長先倒了一杯熱水，才開始講。", "海巡署長把兩張航跡圖疊在一起，對著燈看。"], back: "海巡署長把去年的航跡圖疊上去", me: /海巡署長/g },
  4: { who: "arc_zhou", lead: ["一張沒有署名的字條送到桌上，沒有人說得出是誰放的。", "又有一張字條，摺成四折，夾在早報裡。", "字條到了，這次寫在便當店的收據背面。", "老地方又來了一張字條，字比上次小。", "字條這次是用鉛筆寫的，擦過兩個地方。"], back: "字條背面還有一行", known: ["arc_zhou_1", "opp_m1_zhou"],
    shut: { who: "politics", lead: ["政務首長拿來一份對岸發言人的逐字稿。", "這次沒有字條，是新聞稿。對岸的發言人念了兩遍。", "對岸的公文從正門送來，蓋了四個章。", "政務首長把對岸這次的新聞稿和上次的疊在一起，對著燈看。"], back: "政務首長翻出上次的紀錄" },
    then: { seen: ["arc_zhou_4", "arc_zhou_5", "arc_zhou_lunch"], who: "yue", lead: ["接替周明遠的窗口打了電話來。", "接替周明遠的窗口寄來一封信，格式很整齊。", "接替周明遠的窗口打來，先核對了日期。", "接替周明遠的窗口寄來一份附件，檔名是今天的日期。", "接替周明遠的窗口打來，說他只負責轉達。"], back: "接替周明遠的人說", me: /接替(?:周明遠|嚴可欣)的(?:人|窗口)/g } },
  5: { who: "arc_lin", lead: ["林若安翻開筆記本，左頁寫「對岸做的」，右頁寫「政府做的」。", "林若安來了，先問能不能錄音。", "林若安把一張影印紙推過來，上面有三個名字，兩個塗掉了。", "林若安坐下，沒有打開筆記本。「這一題不必寫下來。」她說。", "林若安的筆記本換了新的一本，封面還是一樣。"], back: "林若安翻到前面那一頁", me: /林若安/g },
  6: { who: "intel", lead: ["情報首長帶來一個沒有標題的資料夾。", "情報首長進來，先把手機放進門口的盒子。", "情報首長的資料夾今天很薄，只有一張紙。", "情報首長先看了窗戶一眼，才打開資料夾。", "資料夾還是沒有標題，這次多了一個號碼。", "情報首長把資料夾放下，手沒有離開封面。", "情報首長今天沒有帶資料夾，全部記在腦子裡。", "情報首長請幕僚長先出去一下，才坐下來。"], back: "情報首長說", me: /情報首長/g },
  7: { who: "arc_huang", lead: ["海軍上校黃振宇交來一份報告，只有四頁。", "黃振宇的報告到了，還是四頁，第一頁就是結論。", "黃振宇站著報告，帽子夾在手臂下面。", "黃振宇把四頁報告放下：「第三頁，您可能不想看。」", "黃振宇進來，鞋底有一點鹽。", "黃振宇說他只要十一分鐘，把錶放在桌上。", "黃振宇的報告還是四頁，釘書針釘得很直。"], back: "黃振宇說", me: /(?:海軍上校)?黃振宇(?:上校)?/g, then: { seen: ["arc_huang_4"], who: "defense", lead: ["國防首長帶來一份報告，格式是黃振宇留下來的。", "國防首長把報告放下，四頁，沒有封面。", "國防首長帶了一位年輕的軍官來，報告由軍官念。", "國防首長的報告寫成五頁，多的那一頁是照片。", "國防首長進來，先把門帶上，才把報告遞過來。"], back: "國防首長說", me: /國防首長/g } },
  8: { who: "arc_lisa", lead: ["美國特使韓森打來電話。", "韓森打來，背景是機場的廣播。", "韓森的訊息先到，電話後到。", "韓森打來電話：「先講壞消息。」", "韓森打來，先問你這邊幾點。", "韓森打來，說她在停車場，旁邊沒有人。"], back: "韓森說", me: /(?:莉莎・)?韓森/g,
    then: { seen: ["arc_lisa_3", "arc_lisa_5"], who: "foreign", first: "接替韓森的人打來電話，第一句話是：「韓森要我先問候您。」", lead: ["華府的新窗口打來，講得很快，沒有寒暄。", "接替韓森的人打來，先念了一遍今天的日期和時間。", "新的特使打來，背景有小孩在練鋼琴。", "接替韓森的人先寄來一頁重點，十分鐘後才打電話。", "新的特使打來，先說她只有七分鐘。", "華府打來的時候，那邊是半夜。新的特使說，她睡不著。"], back: "接替韓森的人說", me: /(?:接替韓森的人|新的特使)/g } },
  9: { who: "foreign", lead: ["外交首長帶著一位老教授進來。教授的口頭禪是「先留紀錄」。", "外交首長和老教授一起進來。教授先找插座，要充助聽器。", "老教授自己先到了，外交首長在後面提著他的公事包。", "老教授跟在外交首長後面，手上拿著二十年前的條約影本。", "外交首長說，教授今天感冒，寫了一張條子：「先留紀錄。」"], back: "教授說", me: /老?教授/g },
  10: { who: "politics", lead: ["政務首長夾著三份立場不同的剪報進來。", "政務首長把手機螢幕轉過來，上面有兩千則留言。", "政務首長進來，剪報只剩兩份：「第三家昨天收掉了。」", "政務首長先問：「今天的新聞，看了嗎？」", "政務首長把剪報貼在同一張紙上，三個標題，同一件事。", "政務首長帶了自己的杯子來，看起來要講很久。", "政務首長把電視關掉，遙控器還拿在手上。", "政務首長進來，剪報最上面那一張是倒著的。", "政務首長說有兩件事，先講小的那一件。"], back: "政務首長說", me: /政務首長/g },
  11: { who: "chief", lead: ["幕僚長把門關上才開口。", "幕僚長進來，先把你桌上的杯子移開。", "幕僚長拿著一張便條，念以前先看了一眼門。", "幕僚長坐下來。平常他不坐。", "幕僚長說：「這件事，我想了一個晚上才來講。」", "幕僚長端了兩杯咖啡進來，一杯放在你面前。通常這表示不是好事。", "幕僚長等走廊上的人走遠了，才進來。", "幕僚長先把你的手機翻過來，蓋著。"], back: "幕僚長說", me: /幕僚長/g },
  12: { who: "master", lead: ["一位離開晶片廠去教高職的老師傅，坐在會客室裡等你。", "老師傅又來了，帶著兩個學生，學生不敢坐。", "老師傅把一片報廢的晶圓放在桌上，當作杯墊。", "老師傅坐在會客室裡，在跟警衛講冷氣怎麼修。", "老師傅先寄了一封信，字很工整，今天本人來了。"], back: "老師傅說", me: /老師傅/g },
};
/** 選案的標籤放進引號以後，標籤自己的引號要再換回來（「…『…「…」…』…」）。 */
const inner = (t) => t.replaceAll("「", "\u0001").replaceAll("」", "\u0002"), outer = (t) => t.replaceAll("\u0001", "「").replaceAll("\u0002", "」");
const SHUT = ["line_cut", "line_denied", "line_broken"];
const on = (S, ev) => S.player === "taiwan" && !!S.story && ev?.chain;
/** 這一件不由那條鏈的人帶進來：檢討報告有十幾頁，不是黃振宇的四頁；組閣的時候，首長都還沒有到任。 */
const OWN_LEAD = {
  tw_post_election_cabinet: CHAINS[11],
  side_mil_hankuang_review: { who: "defense", lead: ["國防首長抱著演習的檢討報告進來，封面朝下。", "國防首長把檢討報告放在桌上，手還壓在上面。"], back: "國防首長說", me: /國防首長/g },
};
/** 首長由誰當（內閣的位子）；剛交接還沒有補人，就由幕僚長進來說。 */
const POST = { finance: "finance", politics: "chief", intel: "intel", foreign: "foreign", defense: "defense" };
const vacant = (S, who) => !!POST[who] && !!country(S).cabinet && !country(S).cabinet[POST[who]];
function bringer(S, ev) {
  if (roleOf(S) === "caucus") return { lead: [""], back: "幕僚長說", me: /幕僚長/g }; // 在野時沒有首長進來報告
  const b = OWN_LEAD[ev.id] ?? regular(S, ev);
  return vacant(S, b.who) ? CHAINS[11] : b;
}
function regular(S, ev) {
  const b = CHAINS[ev.chain];
  if (b.shut && SHUT.some((k) => findMark(S, k))) return b.shut; // 沒有人再替北京傳話
  if (b.then?.seen.some((id) => mem(S).seen[id])) return b.then;
  return b.known && !b.known.some((id) => mem(S).seen[id]) ? { ...b, who: "note" } : b; // 還不知道字條是誰寫的，就不畫他的臉
}
/** 誰帶這件事進來（頭像用）。 */
export const chainWho = (S, ev) => (on(S, ev) ? bringer(S, ev).who : undefined);
/** 同一條鏈上還沒說出口的上一件事（同一季剛決定的不算「上次」）。 */
const pending = (S, ev) => (S.story.later ?? []).findLast((l) => l.chain === ev.chain && l.ev !== ev.id && l.at < S.turn && EVENT_MAP[l.ev]);
/** 這條鏈在這一局演過幾件：走進來的第一句依它輪流。 */
const times = (S, ev) => Object.entries(mem(S).times ?? {}).reduce((n, [id, k]) => n + (EVENT_MAP[id]?.chain === ev.chain ? k : 0), 0);
/** 開場那一句只接第一次的內文；同一件事再來、或圍海打仗換掉整段內文時，只留下走進來的人。 */
const opener = (S, ev) => (!ev.chainOpen || (ev.layer && (mem(S).times?.[ev.id] || ev.textVariants?.some((v) => v.top && checkAll(S, v.if)))) ? "" : /[。？！」]$/.test(ev.chainOpen) ? ev.chainOpen : `${ev.chainOpen}。`);
/** 接手的人第一次進來：離開的那一件之後，這條鏈還沒有演過。 */
const newHere = (S, ev, b) => { const m = mem(S).seen, at = Math.min(...b.seen.filter((id) => m[id]).map((id) => m[id].turn)); return !Object.entries(m).some(([id, x]) => EVENT_MAP[id]?.chain === ev.chain && x.turn > at); };
/** 提起上次的那句話是用說的：自己的名字說成「我」，對你說「您」（引號裡是別人的話，不改）。 */
const spoken = (t, me) => t.split(/(「[^」]*」|『[^』]*』)/).map((x) => (/^[「『]/.test(x) ? x : (me ? x.replace(me, "我") : x).replace(/你(?!們)/g, "您"))).join("");
/** 開場：[走進來的人, 上次的事]；沒有就是空字串。 */
export function chainText(S, ev) {
  if (!on(S, ev)) return ["", ""];
  const b = bringer(S, ev), l = pending(S, ev), label = l && EVENT_MAP[l.ev].choices[l.choice].label.replace(/\*$/, "");
  const lead = b.first && newHere(S, ev, b) ? b.first : b.lead[times(S, ev) % b.lead.length];
  return [[lead, castText(S, opener(S, ev), ev.id)].filter(Boolean).join("\n"), l ? `${b.back}：${outer(quote(`上次〈${EVENT_MAP[l.ev].title}〉，您選了「${inner(label)}」。${spoken(castText(S, l.text, l.ev), b.me)}`))}` : ""]; // 選案的標籤是當時的話，不換人名
}
/** 選完之後：剛才說過的那一件不再翻第二次。回傳那一件（登記簿插頁用）。 */
export const chainPage = (S, ev) => (on(S, ev) ? pending(S, ev) : undefined);
export function chainSpoken(S, ev) {
  const l = chainPage(S, ev);
  if (!l) return;
  applyEffects(S, l.effects);
  S.story.later.splice(S.story.later.indexOf(l), 1);
}
/** 同一季不從同一條鏈抽兩件。 */
export const chainBusy = (S, ev) => !!on(S, ev) && Object.entries(mem(S).seen).some(([id, x]) => x.turn === S.turn && EVENT_MAP[id]?.chain === ev.chain);
