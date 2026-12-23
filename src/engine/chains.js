// 因果鏈（docs/SCRIPT.md「因果鏈」）：每件小事由固定的人帶進來；上次您怎麼選，他下次進來時會說出口。只用於台灣玩家。
import { mem } from "./state.js";
import { EVENT_MAP } from "./events.js";
import { applyEffects } from "./state.js";
import { roleOf } from "./roles.js";

/** who 頭像；lead 走進來的第一句；back 提起上次時的引語；then 他不在以後由誰接手。 */
const CHAINS = {
  1: { who: "finance", lead: "財經首長帶著他的小帳本進來。", back: "財經首長翻回前面那一頁" },
  2: { who: "granary", lead: "倉儲主任把存量表放在桌上。", back: "倉儲主任指著表上的舊數字" },
  3: { who: "coast", lead: "海巡署長拿著航跡圖進來。", back: "海巡署長把去年的航跡圖疊上去" },
  4: { who: "arc_zhou", lead: "一張沒有署名的字條，從老地方送到桌上。", back: "字條背面還有一行", then: { seen: ["arc_zhou_4", "arc_zhou_5", "arc_zhou_lunch"], who: "yan", lead: "接替周明遠的窗口打了電話來。", back: "接替周明遠的人說" } },
  5: { who: "arc_lin", lead: "林若安翻開筆記本，左頁寫「對岸做的」，右頁寫「政府做的」。", back: "林若安翻到前面那一頁" },
  6: { who: "intel", lead: "情報首長帶來一個沒有標題的資料夾。", back: "情報首長說" },
  7: { who: "arc_huang", lead: "黃振宇交來他的報告，還是四頁。", back: "黃振宇說", then: { seen: ["arc_huang_4"], who: "defense", lead: "國防首長帶來一份報告，格式是黃振宇留下來的。", back: "國防首長說" } },
  8: { who: "arc_lisa", lead: "韓森打來電話。", back: "韓森說", then: { seen: ["arc_lisa_3", "arc_lisa_5"], who: "foreign", lead: "接替韓森的人打來電話，第一句話是：「韓森要我先問候您。」", back: "接替韓森的人說" } },
  9: { who: "foreign", lead: "外交首長帶著一位老教授進來。教授的口頭禪是「先留紀錄」。", back: "教授說" },
  10: { who: "politics", lead: "政務首長夾著三份立場不同的剪報進來。", back: "政務首長說" },
  11: { who: "chief", lead: "幕僚長把門關上才開口。", back: "幕僚長說" },
  12: { who: "master", lead: "一位離開晶片廠去教高職的老師傅，坐在會客室裡等您。", back: "老師傅說" },
};
const on = (S, ev) => S.player === "taiwan" && !!S.story && ev?.chain;
function bringer(S, ev) {
  const b = CHAINS[ev.chain];
  if (roleOf(S) === "caucus") return { lead: "", back: "幕僚長說" }; // 在野時沒有首長進來報告
  return b.then?.seen.some((id) => mem(S).seen[id]) ? b.then : b;
}
/** 誰帶這件事進來（頭像用）。 */
export const chainWho = (S, ev) => (on(S, ev) ? bringer(S, ev).who : undefined);
/** 同一條鏈上還沒說出口的上一件事。 */
const pending = (S, ev) => (S.story.later ?? []).findLast((l) => l.chain === ev.chain && l.ev !== ev.id && EVENT_MAP[l.ev]);
/** 開場：[走進來的人, 上次的事]；沒有就是空字串。 */
export function chainText(S, ev) {
  if (!on(S, ev)) return ["", ""];
  const b = bringer(S, ev), l = pending(S, ev), label = l && EVENT_MAP[l.ev].choices[l.choice].label.replace(/\*$/, "");
  return [[b.lead, `${ev.chainOpen}。`].filter(Boolean).join("\n"), l ? `${b.back}：「上次〈${EVENT_MAP[l.ev].title}〉，您選了『${label}』。${l.text}」` : ""];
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
