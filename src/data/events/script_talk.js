// 劇本增補篇戊：坐下來談（docs/SCRIPT.md）。對岸用談的方式要求統一：藍、白遇到得多，綠遇到得少。
// 會重複出現，所以沒有 scene；由 src/engine/stance.js 排入。每次答應，催談壓力和依賴上升；每次拒絕，緊張上升。
import { ch, ev } from "./story.js";

const L = (n, text, effects) => ({ in: n, text, effects });
const dep = (value) => [{ type: "dep", value }];
const c = (label, out, effects, later, extra = {}) => ch(label, {}, { out, later: [later], ...extra, effects });
const both = (id, title, text, choices, who, textVariants = []) => ev(id, "diplomacy", title, text, choices, { audience: "opposition", roles: ["president", "caucus"], who, textVariants });
const ca = [{ mine: "ca" }], xs = [{ mine: "xs" }];

export const TALK_SCRIPT = [
  both("tk_table", "圓桌的第三張椅子", "一封沒有抬頭的信，問你願不願意派人出席一場座談。信裡說，題目可以談，前提不談。", [
    c("派人去，前提不表態", "去的人回來說，會場很客氣，每一杯茶都有人倒。只有會後的新聞稿，替他多說了一句話。", { "relations.china": 3, "story.push": 3, approval: -1 }, L(2, "那句多出來的話，被第二封信引用了。", { "story.push": 1 }), { acts: dep(1), marks: ["line_cold"] }),
    c("接受前提，去談", "新聞稿兩邊用了同一個句子。國內的報紙花了三天，在找那個句子的主詞。", { "relations.china": 6, tension: -4, "story.push": 7, approval: -2 }, L(3, "第二場座談的題目寄來了。上面的字比第一場大。", { "story.push": 2 }), { acts: dep(3), step: true, marks: ["tacit"] }),
    c("不去，把信公開", "信登在頭版。北京說沒有寄過這封信，兩天後，海警船多了一艘。", { "relations.china": -4, tension: 4, "story.push": -5, approval: 1 }, L(2, "寄信的人換了一個窗口。信紙是一樣的。", { "story.W": 1 })),
  ], "yan", [
    { if: [...ca, { seen: "tk_table" }], text: "同一間會議室，同一張圓桌。黨對黨的窗口說，這一次，希望主席親自來。\n\n嚴可欣：「上次談的是前提。這次談前提之後的事。」" },
    { if: ca, text: "黨對黨的窗口送來一份座談的座位圖。圓桌有三張椅子，兩張寫了名字，第三張寫著「共識」。\n\n嚴可欣：「主席坐哪一張都可以。第三張要先擺好。」" },
    { if: [...xs, { seen: "tk_table" }], text: "座談又來了。這一次的題目是長照和電動車，最後半小時留給「其他」。\n\n幕僚長：「上次的『其他』，談了兩個小時。」" },
    { if: xs, text: "對岸的城市論壇請你去談垃圾分類。議程最後一行寫著：雙方對兩岸關係性質的看法，五分鐘。\n\n幕僚長：「{you}，五分鐘是說給兩邊聽的。兩邊都會嫌短。」" },
  ]),
  both("tk_list", "清單的最後一欄", "對岸公布了一份優惠清單：農產品、學費、工作證。名單上的人有一半是你的選民。\n\n財經首長：「前面每一欄都不用錢。最後一欄寫『依共同認知辦理』。」", [
    c("不擋個人，另外給國內的方案", "清單照樣有人去領。你的方案比較慢，但是申請表上沒有最後一欄。", { budget: -3, stability: 1, "story.push": 1 }, L(3, "有一家人兩邊都申請了。他們說，先到的那一筆用來繳學費。", { approval: 1 }), { acts: dep(1) }),
    c("歡迎，幫大家去談", "第一船水果出港那天，港口放了鞭炮。運費是對方出的。", { gdp: 2, trade: 3, "relations.china": 4, "story.push": 6 }, L(4, "同一個港口，同一種水果，這一季對方說檢驗要多幾天，問你對那個共同認知還有沒有印象。", { gdp: -1, "story.push": 2 }), { acts: dep(4), marks: ["tacit"] }),
    c("提醒大家最後一欄是什麼", "你把最後一欄放大印出來。果農問你：「那我的鳳梨，你要買嗎？」", { approval: -1, tension: 3, legitimacy: 1, "story.push": -5 }, L(2, "清單撤掉了三樣，剛好都是你選區種的。", { gdp: -1, "story.W": 1 })),
  ], "finance", [
    { if: [...ca, { seen: "tk_list" }], text: "新的清單厚了一倍。名單上多了一欄，叫做「推薦政黨」，已經替你填好了。\n\n幕僚長：「{you}，這一欄不領也會有人說我們領了。」" },
    { if: [...xs, { seen: "tk_list" }], text: "新的清單有一頁專門給年輕人：實習、創業、宿舍。\n\n幕僚長：「{you}，這一頁的字體，和我們競選的那一套是同一種。」" },
    { if: [{ role: "caucus" }], text: "對岸公布了一份優惠清單：農產品、學費、工作證。名單上的人有一半是你的選民。\n\n幕僚長：「前面每一欄都不用錢。最後一欄寫『依共同認知辦理』。」" },
  ]),
  both("tk_phrase", "用哪一個詞", "對岸的發言人說，只要換一個詞，很多事都可以恢復。他沒有說是哪些事。\n\n外交首長把三個詞寫在紙上，每一個都念了一遍。", [
    c("用自己的詞，請對方照自己的解釋", "發言人說聽到了，沒有說聽懂了。交流恢復了一半，是比較不重要的那一半。", { "relations.china": 2, "story.push": 2, legitimacy: 1, approval: -1 }, L(3, "有人整理了一張表，列出你用過的詞。一共四個，你只記得三個。", { legitimacy: -1 }), { acts: dep(1), marks: ["line_cold"] }),
    c("用對方要的詞", "航班加開，展覽重新開幕。基層打電話來問，以後開會是不是也要這樣說。", { "relations.china": 6, tension: -4, trade: 2, "story.push": 7, approval: -2, stability: -1 }, L(3, "對岸說，既然詞一樣了，下一步是把詞寫下來。", { "story.push": 2 }), { acts: dep(2), step: true, marks: ["tacit"] }),
    c("說這個詞不在我們的字典裡", "場子裡掌聲很長。飛機少了兩班，展覽延期，沒有新的日期。", { approval: 2, "relations.china": -5, tension: 4, "story.push": -6 }, L(2, "那個展覽後來在別的城市開幕。海報上，你們的攤位是空白的。", { trade: -1, "story.W": 1 })),
  ], "foreign", [
    { if: [...ca, { seen: "tk_phrase" }], text: "這一次，發言人說的是「後半句」。你一直說的那半句，他說不算。\n\n幕僚長：「{you}，前半句他們要，後半句我們要。一句話撐了三十幾年，靠的是沒有人把它念完。」" },
    { if: ca, text: "對岸捎來一封信，問候的話三行，前提一行。\n\n幕僚長：「{you}，回信要用哪一個詞？用舊的，外面罵我們。用新的，他們退件。」" },
    { if: [...xs, { seen: "tk_phrase" }], text: "記者把你以前的說法和上個月的說法印在同一張紙上。對岸的學者也印了一張。\n\n記者問：「{you}，哪一張是您的？」" },
    { if: xs, text: "對岸的學者稱讚你務實，然後問了一個問題：「務實的人，願不願意把關係說清楚？」\n\n幕僚長：「{you}，兩大黨都等著看您說哪一個字。」" },
    { if: [{ role: "caucus" }], text: "對岸的發言人說，只要換一個詞，很多事都可以恢復。他沒有說是哪些事。\n\n幕僚長把三個詞寫在紙上，每一個都念了一遍。" },
  ]),
  both("tk_date", "日曆", "對岸公布了一份「協商方案」：現在的制度可以留多久，寫得很清楚。留完以後怎麼辦，寫得比較短。", [
    c("說可以研究，先不談日期", "研究小組成立了。第一次開會，花了兩個小時討論小組要叫什麼名字。", { tension: -3, "story.push": 4, legitimacy: -1 }, L(4, "對岸把「研究」翻成了「同意」。你發了更正，沒有媒體用。", { "story.push": 2 }), { acts: dep(1), step: true }),
    c("派人去談", "代表團的行李有兩箱，一箱是資料，一箱是藥。回程多了一箱，沒有人說是什麼。", { "relations.china": 7, tension: -5, "story.push": 9, approval: -3, stability: -2 }, L(3, "日曆寄來了。有一個日子已經用鉛筆圈起來。", { "story.push": 3 }), { acts: dep(3), step: true, marks: ["tacit"] }),
    c("公開拒絕，說這件事要由人民決定", "你只說了一分鐘。那天晚上，對岸公布下個月的演習，時間寫得比方案還清楚。", { approval: 2, legitimacy: 1, tension: 5, "relations.china": -5, "story.push": -7 }, L(2, "那份方案沒有收回去。它改了封面，準備給下一個人。", { "story.W": 2 })),
  ], "yan", [
    { if: [{ role: "caucus" }, ...ca], text: "對岸說，這份「協商方案」不必等政府，黨和黨可以先談。\n\n幕僚長：「{you}，談了，外面說我們替人民答應。不談，他們說我們選前講的都不算。」" },
    { if: [{ role: "caucus" }, ...xs], text: "對岸說，這份「協商方案」想先聽聽「理性的第三種聲音」。\n\n幕僚長：「{you}，他們說的是您。另外兩邊也知道說的是您。」" },
  ]),
  both("tk_sign", "只差一個日期", "那份文件談了很多年，每一次只改幾個字。現在桌上這一份，條文都談好了，只有日期是空的。\n\n嚴可欣：「前面每一條都是你們同意過的。我只是把它們放在一起。」", [
    c("把文件推回去，前面答應的也重談", "嚴可欣把文件收進公事包。她說，下一次來的人可能不是她。", { "story.push": -28, tension: 8, "relations.china": -8, gdp: -2, approval: 1 }, L(2, "幾條航線停了，幾張訂單取消。你把那些年答應過的事一件一件列出來，列了四頁。", { "story.W": 4, trade: -2 }), { acts: dep(-8) }),
    c("再拖一年", "你說還要問過國會。她說沒關係，她可以等，然後把椅子往前拉了一點。", { "story.push": -8, legitimacy: -3, approval: -2 }, L(4, "一年到了。嚴可欣沒有打電話，只寄來一本新的日曆。", { "story.push": 4 }), { acts: dep(2), step: true }),
    c("簽下框架", "", { "story.push": 5, tension: -6, legitimacy: -6 }, L(1, "隔天早上，海面上一艘船都沒有。漁民說，好久沒有這麼安靜。", { stability: -2 }), { acts: [{ type: "signFrame" }], step: true, marks: ["tacit"] }),
  ], "yan"),
  ev("tk_exit", "diplomacy", "你們打算怎麼收場", "盟友的特使沒有帶幕僚。\n\n莉莎・韓森：「你們每一次都站得很直。我們國會想知道，站完以後呢？」\n\n她說她不是來勸你退。她要帶一個答案回去。", [
    c("給一個收場的辦法，也讓對岸知道", "你在便條紙上寫了三行。她抄了一份，原稿留給你。國內有人說，你早就該寫，也有人說，你不該寫。", { "ally.usa.commit": 5, tension: -3, approval: -2 }, L(2, "特使說，那三行字在她們國會念過兩次。第二次沒有人插嘴。", { "relations.usa": 2 }), { step: true, marks: ["steps"] }),
    c("說等對岸先停，我們就停", "她記下來，在後面加了一個問號。", { "ally.usa.commit": -2, legitimacy: 1 }, L(2, "下一批貨的交期往後移了一季。信上寫的理由是產線。", { readiness: -1 })),
    c("說我們不需要收場，需要的是你們", "她把筆收起來。車門關上以前她說，這句話她會照原話轉達。", { approval: 2, "ally.usa.commit": -7, "ally.japan.commit": -3 }, L(2, "韓森真的照原話轉達了。", { "relations.usa": -2 }), { marks: ["nail"] }),
  ], { who: "arc_lisa", roles: ["president"] }),
].map((e) => ({ ...e, conditions: [...(e.conditions ?? []), { phase: ["peace", "crisis"] }] })); // 排進來之後開戰或封鎖，這一場就不演
