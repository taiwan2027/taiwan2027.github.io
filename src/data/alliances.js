// 外交承諾與陣營（v0.9 階段 4）：美國、日本對你的承諾強度、條約等級、軍售審批、制裁狀態，以及兩國的簡單 AI 國策與國內壓力。
// 台灣視角：承諾越高越好（危機時更可能出手），但也越容易被要求克制（被拖入衝突的風險）；承諾太低則有被拋棄的風險。
// 中國視角：同一組數字代表美日對台灣的承諾與對你的制裁、科技管制。國名、政策皆為抽象情境。
export const ALLIES = { usa: "美國", japan: "日本" };
export const TREATY = ["無正式安排", "安全對話", "安保合作框架", "共同防衛承諾"];
export const ARMS = ["凍結", "逐案審查", "正常審批", "快速通道"];
export const SANCTION = ["無", "個別管制", "協調制裁", "全面制裁"];

/** AI 國策：每 4–6 季換一次；drift：每季承諾強度變化；pressure：國內壓力變化。w：被選中的權重函式（看緊張度與關係）。 */
export const AI_FOCUS = {
  usa: [
    { id: "rebalance", name: "印太再平衡", drift: 1.5, pressure: 0, w: (S) => 1 + S.tension / 50 },
    { id: "home_first", name: "國內優先", drift: -1.5, pressure: -3, w: (S, a) => 0.6 + a.pressure / 50 },
    { id: "compete", name: "全面戰略競爭", drift: 1, pressure: 1, w: (S) => 0.8 + Math.max(0, S.tension - 50) / 30 },
    { id: "manage", name: "危機管理與對話", drift: -0.5, pressure: -1, w: (S) => 1.2 - S.tension / 120 },
  ],
  japan: [
    { id: "defense_up", name: "防衛力強化", drift: 1.2, pressure: 1, w: (S) => 0.8 + S.tension / 60 },
    { id: "econ_security", name: "經濟安全保障", drift: 0.5, pressure: 0, w: () => 1 },
    { id: "stable_ties", name: "對中關係穩定", drift: -1, pressure: -2, w: (S) => 1.2 - S.tension / 100 },
    { id: "domestic_debate", name: "國內修憲爭議", drift: -0.5, pressure: 3, w: (S, a) => 0.5 + a.pressure / 80 },
  ],
};

export const ALLY_START = {
  taiwan: { usa: { commit: 55, treaty: 1, arms: 2, sanction: 0, pressure: 45 }, japan: { commit: 45, treaty: 1, arms: 1, sanction: 0, pressure: 50 } },
  china: { usa: { commit: 55, treaty: 1, arms: 2, sanction: 1, pressure: 45 }, japan: { commit: 45, treaty: 1, arms: 1, sanction: 0, pressure: 50 } },
};
