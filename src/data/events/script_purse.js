// 劇本增補篇丙：錢從哪裡來（docs/SCRIPT.md）。和財政分頁同一套帳：公債進債務、釋股減股利，不另外做一種。
import { L as later, o as option, sc } from "./script_opp.js";

const both = (id, title, text, scene, choices, extra = {}) => sc(id, title, text, { both: true, ...scene }, choices, { roles: ["president", "caucus"], ...extra });
/** 金額照寫的算，不像一般劇本選項那樣減半。 */
const o = (label, out, act, effects, extra) => ({ ...option(label, out, { approval: -1 }, act, extra), effects });
const L = (n, text, effects) => ({ ...later(n, text), effects });

export const PURSE_SCRIPT = [
  both("purse_1", "三個抽屜", "財經首長把三張紙放在桌上，像在發牌。\n\n「加稅、借錢、賣東西。每一張都有人會來罵您，只是罵的時間不一樣。」", { from: "2027-2", to: "2039-4", if: [{ stat: "budget", lt: 40 }], now: true, any: true }, [
    o("借：發國防公債", "三天就賣完了。有人說這是信心，財經首長說，這是利率。", [0, 0], { budget: 12, debt: 12, legitimacy: -1 }, { marks: ["cheque"], later: [L(4, "付息日。財經首長在帳本上寫了一個數字，跟去年同一天的一樣。旁邊寫著：還有。", { approval: -1, legitimacy: 1 })] }),
    o("賣：釋出一部分國營事業持股", "錢一次進來。工會在門口搭了帳篷，裡面有人教小孩寫功課。", [0, 0], { budget: 10, stability: -1, approval: -2, "fisc.soe": -1 }, { later: [L(4, "帳篷拆了，地上留著四個印子。國營事業送來今年的股利，比去年薄。", { stability: 1 })] }),
    o("查：追逃漏稅", "財經首長說要慢兩季。贊助過你的兩家公司，從這個星期起不再接電話。", [0, -0.1, -2], { budget: 3, legitimacy: 2, approval: -1 }, { marks: ["law"], later: [L(2, "第一批補稅進了國庫，數字比財經首長說的還多一點。那兩家公司也在名單上。", { budget: 12, "fisc.base": 1, legitimacy: 1 })] }),
  ], { who: "finance", roles: ["president"], conditions: [] }),

  both("purse_2", "工廠要蓋在哪裡", "兩家外國廠商想把產線搬來，條件是水、電，和一句保證。\n\n廠商代表：「打仗的時候，你們會先修哪一條路？」", { from: "2029-1", to: "2037-4", if: [{ stat: "tension", lt: 75 }] }, [
    o("給保證，寫進合約", "合約有一條寫了那條路的編號。住在另一條路旁邊的里長，也看到了合約。", [1, 0.1], { budget: -2, trade: 3 }, { marks: ["cheque"], later: [L(3, "工廠亮燈，稅收進來了。里長來問，那我們這條排第幾。", { budget: 10, revenue: 1, stability: -1 })] }),
    o("給土地，不給保證", "來了一家。另一家很有禮貌，寄來一張明信片，上面是別的國家的海。", [0, 0], { budget: 3, gdp: 1 }, { later: [L(4, "來的那一家開始招人，報名的隊伍排到公車站。旁邊那塊地還空著。", { budget: 5, gdp: 2 })] }),
    o("要他們一起出錢蓋備援電網", "談了很久。對方的工程師最後說，這是他第一次被要求替客戶的鄰居想。", [1, 0], { budget: -3, "stock.energy": 4 }, { marks: ["granary"], later: [L(6, "備援電網接上了。工廠來得最晚，牆上掛的合約年限最長。", { budget: 6, revenue: 2, "stock.energy": 6, stability: 1 })] }),
  ], { who: "finance", textVariants: [{ if: [{ flag: "truce" }, { role: "caucus" }], text: "兩家外國廠商想把產線搬來，條件是水、電，和一句保證。投資協議要送國會，差的幾票在你手上，他們先來問你要什麼。\n\n廠商代表：「上次打仗，你們先修的是哪一條路？下一次呢？」" }, { if: [{ flag: "truce" }], text: "兩家外國廠商想把產線搬來，條件是水、電，和一句保證。\n\n廠商代表：「上次打仗，你們先修的是哪一條路？下一次呢？」" }, { if: [{ role: "caucus" }], text: "兩家外國廠商想把產線搬來，條件是水、電，和一句保證。投資協議要送國會，差的幾票在你手上，他們先來問你要什麼。\n\n廠商代表：「打仗的時候，你們會先修哪一條路？」" }] }),
];
