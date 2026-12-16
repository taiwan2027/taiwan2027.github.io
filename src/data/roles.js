// 玩家身分與權限表（v0.6）。行動、事件、憲政面板都依這張表檢查「誰能做什麼」。
// 權限 power：行動與事件會對應到其中一種（見 engine/roles.js 的 powerOf／eventPower）。
export const POWERS = {
  appoint: "任命閣揆與閣員、籌組聯合政府",
  military: "調動與指派軍隊、軍演、開戰",
  procurement: "軍購",
  emergency: "緊急命令、戒嚴、戰時動員",
  foreign: "外交與兩岸行動",
  bill: "提出法案草案",
  policy: "行政施政（財政、經濟、社會）",
  intel: "情報與國安體系",
  sovereignty: "國家定位重大宣示",
  legislative: "國會議事（協商、審預算、質詢、不信任案）",
  party: "黨務",
  media: "媒體宣傳",
  polls: "委託民調",
};

const EXECUTIVE = ["appoint", "military", "procurement", "emergency", "foreign", "bill", "policy", "intel", "sovereignty"];

/** 身分 → 可用權限。events：此身分可能遇到的事件分類（其餘事件不會出現）。 */
export const ROLES = {
  president: { label: "總統", powers: [...EXECUTIVE, "party", "media", "polls"], events: "all" },
  president_elect: { label: "總統當選人（就職前）", powers: ["party", "media", "polls"], events: ["party", "polling", "transition"],
    note: "就職前沒有行政權：不能任命閣揆、調動軍隊、軍購或發布外交行動。" },
  caucus: { label: "立法院黨團領袖（在野）", powers: ["legislative", "party", "media", "polls"], events: ["party", "polling", "opposition"],
    note: "在野黨團只能做議事、黨務、媒體與質詢；行政權屬於執政的總統與行政院。" },
  leader: { label: "最高領導層", powers: [...EXECUTIVE, "party", "media", "polls"], events: "all" },
};
