// 戰時指揮（v0.10）：國家層級的抽象指令，不涉及任何地點、座標、目標清單、時程或戰術。
// 兵力在各軍種之間的比重沿用「兵力調度」（src/engine/theater.js）；這裡是其上的四個指揮決定。
// 每季可免費調整；每個選項都有代價，升級類選項都有對應的降級選項。

/** 戰備等級：越高越少損耗、越能消耗對方，但每季花錢、推高緊張與升級風險。 */
export const ALERT = [
  null,
  { label: "常態戒備", willRelief: 0, enemyLoss: 0, budget: 0, tension: 0, escal: 0 },
  { label: "加強戒備", willRelief: 1, enemyLoss: 0.5, budget: -1, tension: 0, escal: 0 },
  { label: "緊急戒備", willRelief: 2, enemyLoss: 1, budget: -2, tension: 2, escal: 0.03 },
  { label: "全面戰備", willRelief: 3, enemyLoss: 1.5, budget: -4, tension: 3, escal: 0.06 },
];

/** 防禦重點（抽象類別，不指名地點）：被保護的那一類損耗較小，其他類略增。 */
export const DEFENSE = {
  energy: { label: "能源設施", hint: "補給消耗較慢", supply: 0.5, will: -0.5, lanes: 0 },
  comms: { label: "通訊與網路", hint: "民心與指揮較穩", supply: 0, will: 1, lanes: -1 },
  ports: { label: "港口與航運", hint: "航道下降較慢", supply: 0, will: -0.5, lanes: 3 },
  civil: { label: "民生與人口", hint: "民心較穩、社會較穩", supply: -0.3, will: 1.5, lanes: 0 },
};

/** 反擊強度與克制程度：越強越消耗對方，但國際支持下降、升級風險上升。 */
export const RETAL = [
  { label: "克制：僅防禦", hint: "不主動反擊；國際支持較高", enemyLoss: -1, intl: 1, escal: -0.03 },
  { label: "有限反擊：僅限軍事設施", hint: "對等回應；代價中等", enemyLoss: 1, intl: 0, escal: 0 },
  { label: "擴大範圍", hint: "大幅消耗對方；國際支持下降、升級風險高", enemyLoss: 3, intl: -2, escal: 0.06 },
];

/** 補給優先順序。 */
export const SUPPLY_PRI = {
  military: { label: "軍需優先", hint: "消耗對方較多；民心下降", enemyLoss: 0.8, will: -1.5, supply: 0 },
  balanced: { label: "軍民平衡", hint: "不偏不倚", enemyLoss: 0, will: 0, supply: 0 },
  civil: { label: "民生優先", hint: "民心較穩；作戰持續力下降", enemyLoss: -0.8, will: 1.5, supply: -0.2 },
};

export const CMD_START = { ready: 2, defense: "energy", retal: 1, supplyPri: "balanced" };

/** 制空、制海只用抽象等級顯示。 */
export const SUPERIORITY = ["劣勢", "均勢", "優勢"];
