// 台灣主要政黨的「公開政策立場剖面」。
//
// 資料性質與邊界（請務必閱讀）：
//  - 只收錄各黨「公開、可查證」的一般性政策方向，用概括語氣，不寫任何個別政治人物的言行。
//  - 這是研究與教育用的抽象化模型，不是民調，也不預測任何選舉結果。
//  - 各黨實際立場會隨時間與議題調整；`axes` 是本遊戲為了讓事件彼此對得上而做的「抽象化估計」，
//    不是學術量表、不是任何機構的測量結果。
//  - 絕不在這個檔案或任何事件文字中，把任何真實政黨與間諜、收買、叛國等指控連在一起。
//    影響力作戰事件（`influence` 類別）裡的滲透者、媒體、組織全部是虛構角色。
//
// 與其他系統的對接：
//  - 各黨對「行政部門（玩家）」的態度記錄在 `mem.flags`：`pty_<id>_warm`（友善／願意協商）、
//    `pty_<id>_cold`（對立／杯葛），兩者互斥，都沒有則為「中立」。用 `partyAttitude(flags, id)` 讀取。
//  - 席次與民調由 const-poll（憲政／民調／公投）系統負責（src/data/politics.js，使用虛構政黨原型），
//    這裡不重複存放席次；`PARTY_PROFILES[id].seatsNote` 只註記資料來源，`ARCHETYPE_LINK` 提供結構對照。

export const PARTIES_META = {
  verifiedOn: "2026-12-15",
  // 查證方式的誠實說明：立場概述依撰寫時對各黨公開政綱、黨章與公開新聞的一般性了解整理；
  // 席次依中選會公布之第 11 屆立委選舉（2024-01-13）結果交叉查核（國民黨 52、民進黨 51、民眾黨 8、無黨籍 2）。
  // 逐黨逐議題的細部主張並未逐條對照最新官方文件，標示 confidence: "low" 的項目尤其需要再查證。
  sources: [
    "各政黨官方網站公布之政綱／黨章（民主進步黨、中國國民黨、台灣民眾黨、時代力量、台灣基進、親民黨、新黨、綠黨）",
    "中央選舉委員會：第 11 屆立法委員選舉結果公告（2024-01-13）",
    "公開新聞與智庫分析（例如 Brookings、Focus Taiwan 對國防預算朝野攻防的報導）",
  ],
  note: "以下皆為一般性政策方向的概括，不代表任何政黨或個人的完整主張；使用於正式發行前請逐項查證。",
};

/** 抽象化立場軸（-2 ～ +2）。僅供遊戲內部對照，不是量表。 */
export const AXIS_LABELS = {
  sovereignty: "統獨光譜（−2 傾向統一 … +2 傾向主權獨立；依公開黨綱與一般認知的抽象化估計，待查證）",
  exchange: "對中交流開放度（−2 審慎／限制 … +2 積極擴大）",
  defense: "提高國防預算與戰備的優先度（−2 低 … +2 高）",
  usJapan: "強化與美日安全合作的意願（−2 低 … +2 高）",
  nuclear: "對核能的開放程度（−2 反對 … +2 積極）",
  referendum: "運用公投與修憲工具的積極度（−2 保守 … +2 積極）",
};

export const PARTY_PROFILES = {
  dpp: {
    id: "dpp", name: "民主進步黨", short: "民進黨", tier: "seat",
    seatsNote: "第 11 屆立委選舉為第二大黨；中選會公告為準",
    axes: { sovereignty: 1, exchange: -1, defense: 2, usJapan: 2, nuclear: 0, referendum: 0 },
    confidence: "medium",
    stances: {
      crossStrait: "主張現狀即台灣已是主權獨立國家、國名為中華民國（台灣），不需另行宣布獨立；不接受「一國兩制」，也不以九二共識作為交流前提。主張在對等尊嚴下維持對話。",
      defense: "主張逐年提高國防預算與全民防衛韌性，推動義務役役期延長與後備改革；強調國防自主與採購、研發並進。",
      usJapan: "主張深化與美、日及理念相近國家的安全、供應鏈與民主夥伴關係。",
      economyEnergy: "能源以再生能源、天然氣與儲能為主軸，對核能議題近年的表述趨向有條件的評估（細節易變，需查證）；重視半導體與供應鏈韌性。",
      referendumConstitution: "多半主張在既有憲政框架內運作；對降低公投或修憲門檻持較保留態度，實際立場依個案。",
      exchangeBottomLine: "交流須符合國家安全與對等尊嚴，主張強化資訊透明、兩岸條例與國安相關法制，同時需面對公民自由的關切。",
    },
  },
  kmt: {
    id: "kmt", name: "中國國民黨", short: "國民黨", tier: "seat",
    seatsNote: "第 11 屆立委選舉為席次最多的政黨；中選會公告為準",
    axes: { sovereignty: -1, exchange: 2, defense: 1, usJapan: 1, nuclear: 2, referendum: 1 },
    confidence: "medium",
    stances: {
      crossStrait: "主張在中華民國憲法架構下，以九二共識（各自表述）為基礎恢復對話，反對台獨；強調降低衝突風險、維持和平穩定。",
      defense: "公開表示支持強化防衛，但對特別預算規模、採購透明度、軍人待遇與役期安排主張更嚴格的審查與調整。",
      usJapan: "主張維持與美、日的友好關係與安全合作，同時強調兩岸和平與經貿交流並重。",
      economyEnergy: "主張務實的能源組合，包括核能延役與重啟評估；重視兩岸與區域經貿往來。",
      referendumConstitution: "曾推動過能源等議題的公投案；對國會職權與制衡的立場較重視立法部門的監督權。",
      exchangeBottomLine: "主張擴大黨際、青年與地方交流，並以「不違反中華民國憲法與法律」為底線；對相關新法重視程序與比例原則。",
    },
  },
  tpp: {
    id: "tpp", name: "台灣民眾黨", short: "民眾黨", tier: "seat",
    seatsNote: "第 11 屆立委選舉取得不分區席次、在國會居關鍵少數；中選會公告為準",
    axes: { sovereignty: 0, exchange: 1, defense: 0, usJapan: 0, nuclear: 1, referendum: 1 },
    confidence: "low",
    stances: {
      crossStrait: "主張務實處理兩岸、以和平與對話降低風險，強調不被單一強權拉著走；對統獨議題較少提出固定路線。",
      defense: "主張強化防衛與提高軍人待遇，但對大型特別預算的規模與效益主張縮小、加強公開審查。",
      usJapan: "主張與美日維持良好關係，同時避免外交選邊造成的經濟與安全風險。",
      economyEnergy: "強調務實能源配置與電價穩定，對核能重啟持評估態度；重視產業與民生議題。",
      referendumConstitution: "強調政治透明與國會改革；在國會居關鍵少數時，傾向依個案與議題交換立場。",
      exchangeBottomLine: "支持持續交流，但主張交流過程要公開透明、不損及國家安全。",
    },
  },
  npp: {
    id: "npp", name: "時代力量", short: "時代力量", tier: "small",
    seatsNote: "第 11 屆立委選舉未取得席次；以中選會公告為準",
    axes: { sovereignty: 1, exchange: -1, defense: 2, usJapan: 2, nuclear: -1, referendum: 2 },
    confidence: "low",
    stances: {
      crossStrait: "強調台灣主體性與民主價值，反對一國兩制。",
      defense: "主張強化國防與全民防衛，著重國防自主與軍事透明。",
      usJapan: "主張與民主國家深化合作。",
      economyEnergy: "主張再生能源轉型，重視勞動與社會福利議題。",
      referendumConstitution: "主張降低公投與修憲門檻、強化民主參與。",
      exchangeBottomLine: "主張強化對交流與資金透明的監督。",
    },
  },
  tsp: {
    id: "tsp", name: "台灣基進", short: "台灣基進", tier: "small",
    seatsNote: "第 11 屆立委選舉未取得席次；以中選會公告為準",
    axes: { sovereignty: 2, exchange: -2, defense: 2, usJapan: 2, nuclear: -1, referendum: 2 },
    confidence: "low",
    stances: {
      crossStrait: "主張台灣獨立建國與制定新憲法，是公開的政黨路線。",
      defense: "主張全民防衛、強化國防自主。",
      usJapan: "主張與民主國家深化合作。",
      economyEnergy: "傾向再生能源轉型，重視在地與環境議題。",
      referendumConstitution: "主張以公投與制憲處理主權與憲政議題。",
      exchangeBottomLine: "主張嚴格限制與中國的政治性交流。",
    },
  },
  pfp: {
    id: "pfp", name: "親民黨", short: "親民黨", tier: "small",
    seatsNote: "第 11 屆立委選舉未取得席次；以中選會公告為準",
    axes: { sovereignty: -1, exchange: 2, defense: 0, usJapan: 0, nuclear: 1, referendum: 0 },
    confidence: "low",
    stances: {
      crossStrait: "主張九二共識與兩岸交流，反對台獨。",
      defense: "主張維持防衛能力，同時重視緩和風險。",
      usJapan: "主張維持與美日關係。",
      economyEnergy: "重視經貿交流與務實能源配置。",
      referendumConstitution: "多依個案表態。",
      exchangeBottomLine: "支持交流，主張在法律框架內進行。",
    },
  },
  np: {
    id: "np", name: "新黨", short: "新黨", tier: "small",
    seatsNote: "第 11 屆立委選舉未取得席次；以中選會公告為準",
    axes: { sovereignty: -2, exchange: 2, defense: -1, usJapan: -1, nuclear: 1, referendum: 0 },
    confidence: "low",
    stances: {
      crossStrait: "公開主張兩岸統一的長期目標，並主張以和平方式推動交流。",
      defense: "主張以降低衝突風險為優先，對軍事對抗路線持保留態度。",
      usJapan: "主張避免過度依賴單一外部力量。",
      economyEnergy: "重視兩岸經貿往來。",
      referendumConstitution: "多依個案表態。",
      exchangeBottomLine: "主張擴大交流。",
    },
  },
  gp: {
    id: "gp", name: "綠黨", short: "綠黨", tier: "small",
    seatsNote: "第 11 屆立委選舉未取得席次；以中選會公告為準",
    axes: { sovereignty: 1, exchange: 0, defense: -1, usJapan: 0, nuclear: -2, referendum: 1 },
    confidence: "low",
    stances: {
      crossStrait: "強調台灣自主與人權、環境價值，不以統獨為主要訴求。",
      defense: "主張把資源平衡分配於韌性、民防與社會安全網，對軍備競賽持保留態度。",
      usJapan: "重視人權與氣候議題上的國際合作。",
      economyEnergy: "主張非核、減碳與再生能源。",
      referendumConstitution: "支持公民參與與公投。",
      exchangeBottomLine: "重視公民自由與資訊透明。",
    },
  },
};

export const PROFILE_IDS = Object.keys(PARTY_PROFILES);
export const MAJOR_PROFILE_IDS = PROFILE_IDS.filter((id) => PARTY_PROFILES[id].tier === "seat");

// 與 const-poll 憲政／民調系統（src/data/politics.js）的對照：
// 那裡的綠色島嶼（hc）、藍色太陽（ca）、白色力量（xs）、其他（ot）是【虛構】政黨原型，用於席次與倒閣、覆議等機制，
// 不預測真實選舉。這裡的「立場剖面」是對真實政黨公開政策方向的概括，用於敘事事件。
// 下表只表示「結構上相近的角色」（執政黨／最大在野黨／關鍵少數／其他），僅供教學對照，不是等同。
export const ARCHETYPE_LINK = { dpp: "hc", kmt: "ca", tpp: "xs", npp: "ot", tsp: "ot", pfp: "ot", np: "ot", gp: "ot" };

// ───────── 態度旗標 ─────────
export const warmFlag = (id) => `pty_${id}_warm`;
export const coldFlag = (id) => `pty_${id}_cold`;

/** 某黨對行政部門（玩家）的目前態度："warm" | "cold" | "neutral"。flags 即 `mem.flags`。 */
export function partyAttitude(flags, id) {
  const warm = warmFlag(id) in flags, cold = coldFlag(id) in flags;
  if (warm && !cold) return "warm";
  if (cold && !warm) return "cold";
  return "neutral";
}

/** 各黨態度一覽，給 UI 或 const-poll 的民調／席次系統讀取。 */
export function partyAttitudes(flags) {
  return Object.fromEntries(PROFILE_IDS.map((id) => [id, partyAttitude(flags, id)]));
}

export const ATTITUDE_LABELS = { warm: "友善", cold: "對立", neutral: "中立" };

/** 以三大黨（有席次者）的態度推估「立法協商」是否順暢：至少兩黨不處於對立 → 順暢。 */
export function legislativeCooperation(flags) {
  const notCold = MAJOR_PROFILE_IDS.filter((id) => partyAttitude(flags, id) !== "cold").length;
  return notCold >= 2 ? "smooth" : "gridlock";
}
