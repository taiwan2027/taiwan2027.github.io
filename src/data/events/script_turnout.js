// 劇本增補篇丁：今天有多少人出門（docs/SCRIPT.md）。每次總統大選都會演，所以沒有 scene；由 src/engine/turnout.js 排入。
import { ch, ev } from "./story.js";

const c = (label, out, effects, later, extra = {}) => ch(label, {}, { out, later: [later], ...extra, effects });
const L = (n, text, effects) => ({ in: n, text, effects });
const both = (id, title, text, choices, who) => ev(id, "party", title, text, choices, { audience: "opposition", roles: ["president", "caucus"], who });

export const TURNOUT_SCRIPT = [
  both("to_eve", "兩個數字", "幕僚長寫了兩個數字在白板上，一個是民調，一個是估計投票率。他把民調擦掉，留下 {turnout}。\n\n「這個不用看了。看這個。」", [
    c("催票，講兩岸", "場子熱起來。中間選民聽膩了，對岸也在聽。", { "story.W": 1, approval: -1 }, L(2, "對岸的公報引用了你催票的那一句，把前後文都拿掉了。", { "story.M": 1 }), { setFlags: ["to_push"] }),
    c("催票，講生活", "講的是房租、菜價和公車班次。來的人不多，但是都有留下來聽完。", { stability: 1, budget: -1 }, L(3, "有一位來聽過的太太寄來一張公車時刻表，問那一班現在在哪裡。", { legitimacy: -1 }), { setFlags: ["to_life"] }),
    c("穩住自己人，不催別人", "名冊一頁一頁打勾。名冊外面的人，沒有接到電話。", { stability: 1, legitimacy: -2 }, L(2, "名冊外面的人裡，有一個寫信來說：「我本來想投給你們，只是想有人問我一聲。」", { approval: -1 }), { setFlags: ["to_hold"] }),
    c("保證投票日的安全和交通", "加開四十班車，投開票所多擺一張給長輩坐的椅子。這件事不算誰的政績。", { budget: -2, legitimacy: 1 }, L(2, "那些椅子後來留在學校裡。沒有人記得是誰搬來的。", { stability: 1 }), { setFlags: ["to_safe"] }),
  ], "chief"),
  both("to_after_low", "開票所關門", "東嶼的投開票所，選務人員把沒有用到的選票一張一張蓋上作廢章，蓋了四十分鐘。\n\n島上長大的陳怡君站在門口，等他們蓋完才拍照。國會有人說：「有三分之一的人沒有投。」", [
    c("承認有人沒被說服", "你說，沒有出門的人也說了一句話，只是我們要自己去聽。", { legitimacy: 2, approval: -1 }, L(3, "你去了一趟東嶼，沒有帶記者。陳怡君是後來聽漁民說才知道的。", { stability: 1 }), { marks: ["truth"] }),
    c("說規則就是這樣，結果就是結果", "規則就是這樣寫的，沒有人說你錯。鼓掌的聲音比上一次短。", { stability: 1, legitimacy: -2 }, L(2, "新會期的第一個提案，附件是那張投票率的圖。", { approval: -2 }), { marks: ["hedge"] }),
  ], "daughter"),
  both("to_after_high", "開票所關門", "下午四點，還有三百個人在排隊。所長看了一下手錶，決定讓已經在隊伍裡的人投完。\n\n最後一個投完的人走出來，天已經黑了。燈是隔壁雜貨店借的。", [
    c("說這是大家的票，不是哪一黨的", "另一邊有人站起來鼓掌，然後又坐下去。", { stability: 2, approval: -1 }, L(3, "有一個法案，兩邊都說是照那一天的票投的。條文是同一份。", { legitimacy: 1 }), { marks: ["table"] }),
    c("說這是對北京的回答", "全世界的報紙都用了這一句。北京的報紙也用了，標題不一樣。", { approval: 2, "story.W": 2 }, L(3, "對岸會議的逐字稿上，管軍隊的秦衛東念了那個投票率，念了兩次。", { "story.W": 1 }), { marks: ["nail"] }),
  ]),
];
