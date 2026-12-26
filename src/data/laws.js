// 三大法律（v0.9 階段 1）：動員程度、經濟體制、貿易開放，各 4 級。
// 改法一次只能調一級，要花政治資本，同一部法律有冷卻；台灣某些級別要立法院過半同意（needLY），
// 最高動員或戰時經濟只有在緊張度 ≥ needTension 或封鎖、戰爭階段才能採行。
// shift：從基準級別算起的「一次性」差異；換級時套用新舊級別 shift 的差（降回去會還原，不能來回刷）。
// tick：每季效果；income／upkeep：收入／固定支出 ±%；eventMods：事件權重。
export const LAW_COOLDOWN = 4;
export const lawCost = (level) => 6 + level * 2; // 政治資本

export const LAWS = {
  mobilization: {
    name: "動員程度",
    levels: [
      { name: "平時志願", desc: "以志願役為主，社會負擔最輕。", upkeep: -10, shift: { readiness: -4 } },
      { name: "強化後備", desc: "後備教召常態化（基準）。" },
      { name: "部分動員", desc: "延長役期、徵用部分民間運輸。", tick: { readiness: 1 }, every4: { approval: -2, gdp: -1 }, upkeep: 10, shift: { readiness: 4, approval: -2 }, needLY: true },
      { name: "全面動員", desc: "全國進入動員狀態，經濟與生活全面讓位給防衛。", tick: { readiness: 2, gdp: -1 }, every4: { approval: -2, stability: -1 }, upkeep: 20, shift: { readiness: 8, approval: -4, gdp: -3 }, needLY: true, needTension: 75 },
    ],
  },
  economy: {
    name: "經濟體制",
    levels: [
      { name: "市場主導", desc: "政府少干預，成長快但波動大。", income: 5, eventMods: { economy: 1.15 }, every4: { stability: -1 } },
      { name: "混合經濟", desc: "市場為主、政府在關鍵產業引導。" },
      { name: "國家主導", desc: "國家集中資源推動戰略產業。", upkeep: -5, shift: { stability: 2 } },
      { name: "戰時經濟", desc: "民生生產讓位給國防與關鍵物資。", income: -6, upkeep: -15, tick: { readiness: 1 }, every4: { gdp: -2, approval: -1 }, shift: { readiness: 3, gdp: -3 }, needLY: true, needTension: 65 },
    ],
  },
  trade: {
    name: "貿易開放",
    levels: [
      { name: "封閉自足", desc: "大幅限制進出口，對外部施壓不敏感，但經濟萎縮。", income: -6, eventMods: { economy: 0.7 }, shift: { trade: -10, stability: 2 }, needLY: true },
      { name: "有限開放", desc: "關鍵領域管制進出口。", income: -1, eventMods: { economy: 0.85 }, shift: { trade: -5 } },
      { name: "開放貿易", desc: "多數領域開放。" },
      { name: "全面自由貿易", desc: "幾乎零關稅、資本自由流動；成長快，但更容易受經濟脅迫。", income: 4, eventMods: { economy: 1.25 }, shift: { trade: 5, gdp: 2 } },
    ],
  },
};

/** 中國開局：同樣的級別與數值，名稱與說明照當地的制度寫。 */
const TEXT_CN = {
  mobilization: [["平時兵役", "義務兵和軍士為主，民兵只做登記。"], ["民兵整組", "民兵每年點驗，沿海的漁船也要登記（基準）。"], ["部分動員", "延後退伍，徵用部分民船和貨車。"], ["全面動員", "工廠改做軍需，學校和醫院排班，經濟與生活全面讓位。"]],
  economy: [["市場主導", "放手讓民營企業做，成長快，起伏也大。"], ["混合經濟", "市場為主，關鍵產業由國企帶頭。"], ["國家主導", "國家集中資源，指定要做的產業（基準）。"], ["戰時經濟", "民生讓位給軍需和關鍵物資。"]],
  trade: [["關起門來", "大幅限制進出口，外面的壓力影響不大，經濟也會萎縮。"], ["有限開放", "關鍵領域管制進出口，資金出入要審（基準）。"], ["縮短負面清單", "多數領域開放，外商可以獨資。"], ["全面開放", "幾乎零關稅，資金自由出入；成長快，也更容易被外面牽動。"]],
};
const LAWS_CN = Object.fromEntries(Object.entries(LAWS).map(([k, d]) => [k, { ...d, levels: d.levels.map((l, i) => ({ ...l, name: TEXT_CN[k][i][0], desc: TEXT_CN[k][i][1] })) }]));
export const lawsOf = (S) => (S.player === "china" ? LAWS_CN : LAWS);

export const LAW_START = {
  taiwan: { mobilization: 1, economy: 1, trade: 2 },
  china: { mobilization: 1, economy: 2, trade: 1 },
};
