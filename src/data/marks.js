// 印記（劇本）：選擇留下的記憶。玩家看不到清單，只看得到人物的一句話與登記簿插頁。
// by："gov" 政府蓋下的、"you" 你自己的決定或回應。資料寫在選項的 marks 欄；同一組（group）的印記以最後一次為準。
export const MARKS = {
  dongyu_back: { name: "東嶼：要回來", group: "dongyu" }, dongyu_trade: { name: "東嶼：換回來", group: "dongyu" }, dongyu_quiet: { name: "東嶼：買安靜", group: "dongyu" },
  truth: { name: "真話" }, cover: { name: "遮掩" }, chill: { name: "寒蟬" }, table: { name: "同桌" }, cheque: { name: "支票" }, granary: { name: "糧倉" }, drill: { name: "島上演練" },
  crew: { name: "六成人力" }, disperse: { name: "分散部署" }, homemade: { name: "自製" }, kept: { name: "說到做到" }, hedge: { name: "兩面下注" }, provoke: { name: "挑釁者" }, tokyo: { name: "東京" },
  law: { name: "法律紀錄" }, steps: { name: "台階" }, nail: { name: "釘子" }, tacit: { name: "默認" }, exposed: { name: "揭穿" }, blame: { name: "問責" }, depend: { name: "依賴" },
  line_hot: { name: "那條線：熱", group: "line" }, line_cold: { name: "那條線：冷", group: "line" }, line_cut: { name: "那條線：斷", group: "line" }, line_denied: { name: "那條線：否認過", group: "line" }, line_broken: { name: "那條線：失信", group: "line" },
  warn_good: { name: "預警：準", group: "warn" }, warn_dull: { name: "預警：鈍", group: "warn" }, warn_wolf: { name: "預警：狼來了", group: "warn" },
  // 中國開局（會議紀錄）：c_ 開頭；意義見 src/data/register.js 的六位主角
  c_truth: { name: "聽見壞消息" }, c_hush: { name: "塗黑" }, c_purge: { name: "清查" }, c_press: { name: "往前一步" }, c_step: { name: "給台階" }, c_door: { name: "把門打開" },
  c_line_hot: { name: "那條線：熱", group: "c_line" }, c_line_cold: { name: "那條線：冷", group: "c_line" }, c_line_cut: { name: "那條線：斷", group: "c_line" },
  c_debt: { name: "地方的帳" }, c_people: { name: "先顧日子" }, c_net: { name: "詞表" }, c_drill: { name: "演習" }, c_store: { name: "倉庫是滿的" }, c_face: { name: "要面子" },
  c_date: { name: "寫了年份", group: "c_goal" }, c_nodate: { name: "沒寫年份", group: "c_goal" },
};
