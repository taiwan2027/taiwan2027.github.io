// 民調、憲政與公投的資料層（純資料，無邏輯）。
// 法條依據與查證日期見 docs/EVENTS.md「憲政、民調與公民投票」章節。
// 所有政黨皆為【虛構】，不對應任何真實政黨；各黨立場與數值僅為示意，不預測任何真實選舉。

// ───────── 立法院（憲法增修條文第 4 條第 1 項；查證 2026-12-15）─────────
export const LY = { total: 113, district: 73, indigenous: 6, partyList: 34, partyListThresholdPct: 5, termMonths: 48 };

/** 選舉人總額（約數，僅用於公投門檻換算；非真實統計）。 */
export const ELECTORATE = 19_500_000;

// ideology（−2…+2，虛構政黨的示意值）：sovereignty 統獨（−2 偏統一 … +2 偏主權獨立）、exchange 對中交流開放、
// defense 國防優先、usRelations 對美合作。factions：黨內派系（虛構），weight 合計 1。
export const PARTIES = {
  hc: { id: "hc", name: "綠色島嶼黨", short: "綠色", color: "#3fa45b",
    ideology: { sovereignty: 1, exchange: -1, defense: 2, usRelations: 2 },
    factions: [{ id: "core", name: "主流派", weight: 0.5 }, { id: "deep", name: "本土深綠派", weight: 0.3 }, { id: "prag", name: "務實派", weight: 0.2 }] },
  ca: { id: "ca", name: "藍色太陽黨", short: "藍色", color: "#7aa2e0",
    ideology: { sovereignty: -1, exchange: 2, defense: 1, usRelations: 1 },
    factions: [{ id: "core", name: "主流派", weight: 0.45 }, { id: "local", name: "地方派", weight: 0.35 }, { id: "young", name: "改革派", weight: 0.2 }] },
  xs: { id: "xs", name: "白色力量黨", short: "白色", color: "#d9dde3",
    ideology: { sovereignty: 0, exchange: 0, defense: 1, usRelations: 1 },
    factions: [{ id: "core", name: "創黨派", weight: 0.6 }, { id: "young", name: "青年派", weight: 0.4 }] },
  ot: { id: "ot", name: "無黨籍及小黨", short: "其他", color: "#9aa7b8",
    ideology: { sovereignty: 0, exchange: 0, defense: 0, usRelations: 0 },
    factions: [{ id: "core", name: "各自為政", weight: 1 }] },
};
export const IDEOLOGY_LABELS = { sovereignty: "統獨（−2 偏統 … +2 偏獨）", exchange: "對中交流", defense: "國防優先", usRelations: "對美合作" };
export const PARTY_IDS = Object.keys(PARTIES);

/** 遊戲開始時的虛構國會與政府（總統所屬黨未過半 → 少數政府，使倒閣、覆議、解散等機制有發揮空間）。 */
export const START = {
  presidentParty: "hc",
  seats: { hc: 49, ca: 51, xs: 10, ot: 3 },
  breakdown: { // [區域, 原住民, 不分區]
    hc: [35, 1, 13], ca: [35, 4, 12], xs: [1, 0, 9], ot: [2, 1, 0],
  },
  speaker: "ca",
  // 任期起算（依真實時程：總統 2024 年 5 月就職、立法院 2024 年 2 月就職；待查證）。任期各 48 個月；
  // 因此總統與立委選舉在 2028 年 1 月（第 5 回合＝2028 年第 1 季），新總統 2028 年 5 月就職（2028 年第 2 季）。
  presidentTermStart: { year: 2024, month: 5 },
  lyTermStart: { year: 2024, month: 2 },
  premierSince: { year: 2026, month: 6 },
};

// ───────── 民調議題 ─────────
export const POLL_GROUPS = {
  stance: ["statusQuo", "independence", "unification"], // 合計 100
  vote: ["vote_hc", "vote_ca", "vote_xs", "vote_ot"],   // 政黨支持度，合計 100
};

export const POLL_DEFS = {
  govApproval:     { label: "政府支持率" },
  statusQuo:       { label: "傾向維持現狀", group: "stance" },
  independence:    { label: "傾向正式獨立", group: "stance" },
  unification:     { label: "傾向統一", group: "stance" },
  defenseSpending: { label: "支持提高國防投入" },
  chinaEngage:     { label: "支持擴大兩岸交流對話" },
  chinaDeter:      { label: "支持強化防衛與嚇阻" },
  usaTrust:        { label: "對美國可靠度的信任" },
  chinaHard:       { label: "支持對中國採取更強硬立場" },
  taiwanSupport:   { label: "支持對台灣提供安全協助" },
  vote_hc:         { label: `政黨支持：${PARTIES.hc.name}`, group: "vote" },
  vote_ca:         { label: `政黨支持：${PARTIES.ca.name}`, group: "vote" },
  vote_xs:         { label: `政黨支持：${PARTIES.xs.name}`, group: "vote" },
  vote_ot:         { label: `政黨支持：${PARTIES.ot.name}`, group: "vote" },
};
export const POLL_ISSUE_KEYS = Object.keys(POLL_DEFS);
/** 事件效果 `opinion.<議題>` 可直接推動的真實民意（政府支持率請用 approval；政黨支持隨表現自行漂移）。 */
export const OPINION_KEYS = ["independence", "unification", "defenseSpending", "chinaEngage", "chinaDeter", "usaTrust", "chinaHard", "taiwanSupport"];

/** 各國有哪些民調議題。 */
export const POLL_ISSUES = {
  taiwan: ["govApproval", "statusQuo", "independence", "unification", "defenseSpending", "chinaEngage", "chinaDeter", "usaTrust", "vote_hc", "vote_ca", "vote_xs", "vote_ot"],
  china: ["govApproval", "defenseSpending"],
  usa: ["govApproval", "defenseSpending", "chinaHard", "taiwanSupport"],
  japan: ["govApproval", "defenseSpending", "chinaHard", "taiwanSupport"],
};

/** 真實民意初值（虛構；govApproval 的真值就是國家數值 approval）。 */
export const POLL_INIT = {
  taiwan: { statusQuo: 64, independence: 24, unification: 12, defenseSpending: 55, chinaEngage: 50, chinaDeter: 55, usaTrust: 71, vote_hc: 44, vote_ca: 40, vote_xs: 12, vote_ot: 4 },
  china: { defenseSpending: 60 },
  usa: { defenseSpending: 50, chinaHard: 62, taiwanSupport: 48 },
  japan: { defenseSpending: 52, chinaHard: 55, taiwanSupport: 52 },
};

/** 委託民調的規格：n = 樣本數、cost = 財政能力成本。 */
export const POLL_TIERS = {
  quick:    { label: "快速電訪", n: 800, cost: 1 },
  standard: { label: "標準調查", n: 1500, cost: 2 },
  large:    { label: "大型追蹤調查", n: 4000, cost: 5 },
};
/** 例行民調（每回合免費、精度較低）。nonSampling = 非抽樣誤差（問卷、加權、拒答）的標準差，單位百分點。 */
export const ROUTINE_POLL = { n: 500, nonSampling: 1.6 };
export const COMMISSIONED_NON_SAMPLING = 0.5;
export const POLL_HISTORY_CAP = 48;

// ───────── 公民投票範本（國家定位／國號相關議題採中立處理）─────────
// kind：law 法律複決｜principle 立法原則創制｜policy 重大政策創制或複決｜amendment 憲法修正案複決｜territory 領土變更案複決
// support：真實民意 → 「同意」支持度的對應（示意，加總約 1，另加 offset）
// lean：各黨在立法院對此提案的傾向（−1 反對 … +1 贊成；示意設定，不對應真實政黨）
// onPass／onFail：結果（效果＋不確定的後續反應；文字僅敘述後果，不評價對錯）
export const REFERENDUM_TEMPLATES = [
  {
    id: "status_quo_reaffirm", kind: "policy", cls: "ordinary", salience: 0.55, defensive: true,
    title: "確認維持現行憲政體制與兩岸現況",
    text: "您是否同意：現行憲政體制與兩岸現況之任何重大改變，均應先經全體國民公民投票同意？",
    support: { terms: [["statusQuo", 0.95]], offset: 4 },
    lean: { hc: 0.7, ca: 0.7, xs: 0.6, ot: 0.3 },
    onPass: { effects: { legitimacy: 3, stability: 2 }, random: [
      { weight: 6, effects: { tension: -2 }, text: "國際反應有限，區域氣氛略為平穩。" },
      { weight: 4, effects: { tension: 2, "relations.china": -3 }, text: "對岸批評此舉為政治操作，言詞交鋒增加。" },
    ] },
    onFail: { effects: { legitimacy: -3, approval: -2, tension: 1 }, text: "提案未通過，各界對「現況」的詮釋歧異擴大。" },
  },
  {
    id: "national_title_amendment", kind: "amendment", cls: "constitutional", salience: 0.9,
    title: "國家定位與國號條款修正案",
    text: "您是否同意：修正憲法有關國家名稱與國家定位之條文，修正案內容如公告？",
    support: { terms: [["independence", 0.9], ["statusQuo", 0.1]], offset: 0 },
    lean: { hc: 0.4, ca: -0.6, xs: 0.0, ot: 0.0 },
    onPass: { effects: { legitimacy: 2, stability: -3, trade: -3, gdp: -2 }, random: [
      { weight: 3, effects: { tension: 9, "relations.china": -14, "relations.usa": 3, "relations.japan": 2, world: -2 }, text: "對岸強烈反應；美日表示尊重民主程序，但呼籲各方克制，市場震盪。" },
      { weight: 4, effects: { tension: 12, "relations.china": -16, "relations.usa": -2, "relations.japan": -1, trade: -3, world: -3 }, text: "對岸採取多項反制；美日表達關切並要求避免單方面改變現況，市場明顯波動。" },
      { weight: 3, effects: { tension: 7, "relations.china": -10, "relations.usa": 1, world: -1 }, text: "各方反應較預期克制，但後續談判空間縮小，不確定性持續。" },
    ] },
    onFail: { effects: { stability: -2, legitimacy: -2, approval: -2 }, text: "修正案未獲通過；支持與反對雙方皆表示將持續討論，社會分歧未消。" },
  },
  {
    id: "territory_clause_amendment", kind: "territory", cls: "constitutional", salience: 0.85,
    title: "領土範圍條款修正案（領土變更案）",
    text: "您是否同意：依公告之領土變更案，修正中華民國領土範圍之憲法規定？",
    support: { terms: [["independence", 0.55], ["unification", 0.25]], offset: 0 },
    lean: { hc: 0.2, ca: -0.5, xs: -0.1, ot: 0.0 },
    onPass: { effects: { stability: -4, legitimacy: 1, trade: -2 }, random: [
      { weight: 5, effects: { tension: 10, "relations.china": -12, world: -3 }, text: "區域各方高度關注，外交與市場出現劇烈反應，後續情勢不確定。" },
      { weight: 5, effects: { tension: 6, "relations.china": -6, "relations.usa": -2, world: -2 }, text: "各方以聲明與談判回應，實際影響取決於後續執行與各方互動。" },
    ] },
    onFail: { effects: { stability: -1, legitimacy: -1 }, text: "領土變更案未通過，現行規定不變。" },
  },
  {
    id: "cross_strait_agreement_review", kind: "principle", cls: "ordinary", salience: 0.6,
    title: "兩岸重大政治協議須經公民複決",
    text: "您是否同意：政府與對岸簽署涉及政治定位或主權的重大協議前，應制定法律規定須經公民投票複決？",
    support: { terms: [["chinaEngage", 0.35], ["statusQuo", 0.55]], offset: 6 },
    lean: { hc: 0.5, ca: 0.3, xs: 0.6, ot: 0.2 },
    onPass: { effects: { legitimacy: 3, approval: 1 }, random: [
      { weight: 5, effects: { tension: -1, "relations.china": -2 }, text: "行政院須於三個月內研擬相關法案；對岸表示不接受此類程序性限制。" },
      { weight: 5, effects: { "relations.usa": 1, "relations.japan": 1 }, text: "友好國家認為此舉提高決策透明度。" },
    ] },
    onFail: { effects: { legitimacy: -1, approval: -1 }, text: "提案未通過，現行談判與審議程序不變。" },
  },
  {
    id: "cross_strait_arrangement", kind: "policy", cls: "ordinary", salience: 0.65,
    title: "兩岸互不改變現狀暫行安排",
    text: "您是否同意：政府依立法院審議通過之內容，與對岸簽署互不改變現狀、定期溝通並可隨時檢討終止之暫行安排？",
    support: { terms: [["chinaEngage", 0.55], ["statusQuo", 0.4]], offset: -8 },
    lean: { hc: -0.6, ca: 0.8, xs: 0.3, ot: 0.2 },
    onPass: { effects: { tension: -5, "relations.china": 6, "relations.usa": -1, legitimacy: 2 }, text: "安排生效，溝通管道制度化；反對者質疑條文留給對岸太多解釋空間。" },
    onFail: { effects: { "relations.china": -4, legitimacy: 1, approval: -2 }, text: "安排未獲通過，談判回到原點；對岸批評台灣反覆。" },
  },
  {
    id: "defense_policy_principles", kind: "policy", cls: "ordinary", salience: 0.5, defensive: true,
    title: "全民防衛與兵役制度政策原則",
    text: "您是否同意：政府應依公告之全民防衛政策原則，檢討並調整兵役與後備動員制度？",
    support: { terms: [["defenseSpending", 0.65], ["chinaDeter", 0.3]], offset: -4 },
    lean: { hc: 0.8, ca: 0.6, xs: 0.5, ot: 0.2 },
    onPass: { effects: { readiness: 4, stability: -1, approval: -1, budget: -2 }, random: [
      { weight: 6, effects: { tension: 1 }, text: "各部門依原則研議配套，區域氣氛略為緊繃。" },
      { weight: 4, effects: { tension: 0, "relations.usa": 2 }, text: "盟邦肯定自我防衛投入。" },
    ] },
    onFail: { effects: { approval: -1, legitimacy: -1 }, text: "提案未通過，現行制度不變。" },
  },
  {
    id: "energy_law_referendum", kind: "law", cls: "ordinary", salience: 0.4,
    title: "能源供給法律修正之複決",
    text: "您是否同意：立法院通過之能源供給法律修正案，應予廢止？",
    support: { terms: [["govApproval", -0.3]], offset: 62 },
    lean: { hc: -0.3, ca: 0.5, xs: 0.2, ot: 0.0 },
    onPass: { effects: { gdp: -2, stability: -1, approval: -2 }, text: "原法律於公告日算至第三日起失效；兩年內不得再制定相同法律，能源供給面臨調整壓力。" },
    onFail: { effects: { approval: 1, legitimacy: 1 }, text: "原法律維持，社會討論轉向配套措施。" },
  },
  {
    id: "defense_budget_amount", kind: "policy", cls: "ordinary", salience: 0.4,
    title: "國防預算金額上限案",
    text: "您是否同意：每年國防預算金額應固定為特定比例？",
    support: { terms: [["defenseSpending", 1]], offset: 0 },
    lean: { hc: 0, ca: 0, xs: 0, ot: 0 },
    forbidden: { reason: "預算、租稅、薪俸及人事事項不得作為公民投票之提案。", basis: "公民投票法第 2 條第 4 項" },
    onPass: { effects: {} }, onFail: { effects: {} },
  },
];
export const REFERENDUM_BY_ID = Object.fromEntries(REFERENDUM_TEMPLATES.map((t) => [t.id, t]));
export const REFERENDUM_KINDS = {
  law: { label: "法律複決", basis: "公民投票法第 2 條第 2 項第 1 款" },
  principle: { label: "立法原則創制", basis: "公民投票法第 2 條第 2 項第 2 款" },
  policy: { label: "重大政策創制／複決", basis: "公民投票法第 2 條第 2 項第 3 款" },
  amendment: { label: "憲法修正案複決", basis: "憲法增修條文第 12 條；第 1 條第 1 項" },
  territory: { label: "領土變更案複決", basis: "憲法增修條文第 4 條第 5 項；第 1 條第 1 項" },
};
