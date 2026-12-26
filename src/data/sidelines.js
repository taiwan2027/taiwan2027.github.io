// 六大支線 v2（台灣玩家）：每局從六條抽 SIDE_PICK 條，每條 5–6 個節點照「起、承、轉、高潮、合」依序推進。
// 高潮是兩難：每個選項各付一種代價（資源、盟友信任、支持者）；「合」的內文依高潮與前面的選擇回收。
// 人物不再獨立登場：每位人物就是某條支線的 2–3 個節點，所以沒抽到那條線的局就不會遇到他。
// 支線進度回頭影響主軸：bonus 指定加到哪一個主軸值（R 韌性、S 外部支持、U 團結；election 加選票），情報線另降誤判風險 M。
// 節點欄位：id 事件、beat 起承轉合、basis 研究依據、alt { if, id }（條件成立時改演另一事件）、
// when(c) 時機（c.el＝距大選季數；c.ly＝距立委改選月數，就職滿一年才能罷免）、passive（不由支線排入，等這些事件之一發生才算走到）、gap 與下一節點的間隔（季）。

export const SIDE_PICK = 3, SIDE_GAP = 2;
/** 選前的支票，幾季之內才算這一屆的帳。 */
export const SIDE_ECHO = 6;
/** 每走完 SIDE_STEP 個節點，對應主軸值 +1，最多 +SIDE_MAX。 */
export const SIDE_STEP = 3, SIDE_MAX = 2;
/** 情報線走到第 INTEL_M_AT 個節點後，誤判風險每季多降 1。 */
export const INTEL_M_AT = 3;

const shut = [{ flag: "arc_zhou_shut" }];

export const SIDELINES = [
  { id: "military", name: "軍隊", face: "黃振宇上校", bonus: "R", nodes: [
    { beat: "起", id: "side_mil_reserve_drill", basis: "拒止嚇阻取決於能否快速動員（Mearsheimer 1983, Conventional Deterrence）；2022 年教召延長為 14 天" },
    { beat: "承", id: "arc_huang_1", basis: "組織事故常是長期缺編造成的「偏差常態化」（Vaughan 1996, The Challenger Launch Decision）" },
    { beat: "承", id: "side_mil_spy_case", basis: "文人對軍隊的監督是委託－代理問題（Feaver 2003, Armed Servants）；近年國軍共諜起訴案增加" },
    { beat: "轉", id: "arc_huang_2", basis: "軍人公開議政與客觀文人控制的界線（Huntington 1957, The Soldier and the State）" },
    { beat: "高潮", id: "arc_huang_3", basis: "防衛部署被對方解讀為備戰的安全困境（Jervis 1978）；豪豬戰略（Murray 2008）" },
    { beat: "合", id: "side_mil_mobilization_bill", basis: "動員本身就是升級訊號（Schelling 1966, Arms and Influence；Van Evera 1984 一戰動員螺旋）" },
  ] },
  { id: "intel", name: "情報", face: "記者林若安、密使周明遠", bonus: "M", nodes: [
    { beat: "起", id: "arc_lin_1", basis: "媒體監督提高政府問責（Besley & Prat 2006）" },
    { beat: "承", id: "arc_zhou_1", basis: "危機中的秘密管道（Wanis-St. John 2006, back-channel negotiation）" },
    { beat: "承", id: "arc_lin_2", basis: "境外資金與「銳實力」滲透（Walker & Ludwig 2017）" },
    { beat: "轉", id: "arc_zhou_2", alt: { if: shut, id: "side_int_share_terms" }, basis: "資訊不對稱是戰爭的主要成因，溝通可降低誤判（Fearon 1995）；聯盟情報分享的條件（Walsh 2010）" },
    { beat: "高潮", id: "arc_zhou_3", alt: { if: shut, id: "side_int_false_alarm" }, basis: "秘密外交與觀眾成本的取捨（Fearon 1994；Yarhi-Milo 2013；Carson 2018, Secret Wars）" },
    { beat: "合", id: "side_int_late_warning", basis: "預警失靈多半不是沒有情報，而是沒被相信（Wohlstetter 1962；Betts 1982, Surprise Attack）" },
  ] },
  { id: "diplomacy", name: "外交", face: "美國特使韓森", bonus: "S", nodes: [
    { beat: "起", id: "arc_lisa_1", basis: "聯盟中被拋棄與被牽連的兩難（Snyder 1984）" },
    { beat: "承", id: "side_dip_ally_switch", basis: "支票外交與邦交爭奪（Rich 2009）；諾魯在 2024 年大選後兩天斷交" },
    { beat: "承", id: "side_dip_ally_aftermath", basis: "外交挫敗在國內的雙層賽局（Putnam 1988）" },
    { beat: "轉", id: "arc_lisa_2", basis: "軍售交付延宕與聯盟承諾可信度（Lanoszka 2018, Atomic Assurance）" },
    { beat: "高潮", id: "side_dip_climax", basis: "相互依賴被武器化，盟友要求選邊（Farrell & Newman 2019）" },
    { beat: "合", id: "arc_lisa_3", basis: "政權交替時盟友重新評估承諾（Snyder 1997, Alliance Politics）" },
  ] },
  { id: "party", name: "黨政", face: "黨內對手陳立衡", bonus: "U", nodes: [
    { beat: "起", id: "arc_chen_1", basis: "政黨向中位選民靠攏的壓力（Downs 1957）" },
    { beat: "承", id: "side_party_recall_wave", when: (c) => c.ly >= 9 && c.ly <= 35, basis: "罷免與有害極化（McCoy & Somer 2019）；2025 年大罷免" },
    { beat: "轉", id: "arc_chen_2", basis: "黨主席選舉與黨內民主（Hazan & Rahat 2010, Democracy within Parties）" },
    { beat: "高潮", id: "side_party_pact", basis: "外部威脅下的團結效應（Mueller 1970）與否決者政治（Tsebelis 2002）" },
    { beat: "合", id: "arc_chen_3", basis: "危機中反對黨的支持會隨時間消退（Baum 2002）" },
  ] },
  { id: "home", name: "內政", face: "東嶼漁民陳阿海", bonus: "R", nodes: [
    { beat: "起", id: "arc_hai_1", basis: "切香腸式的灰色地帶施壓（Schelling 1966）；2024 年金門海域執法事件" },
    { beat: "承", id: "arc_hai_2", basis: "被拘留者的電視認罪是宣傳工具（Safeguard Defenders 2018, Scripted and Staged）" },
    { beat: "承", id: "side_home_resilience_drill", basis: "全社會防衛韌性提高拒止嚇阻（2024 年全社會防衛韌性委員會）" },
    { beat: "轉", id: "side_home_hoarding", basis: "損失規避讓危機訊號引發搶購（Kahneman & Tversky 1979）" },
    { beat: "高潮", id: "side_home_price_freeze", basis: "價格管制的政治經濟學：短期民意與長期短缺（Rockoff 1984, Drastic Measures）" },
    { beat: "合", id: "arc_hai_3", basis: "經濟依賴就是脅迫的槓桿（Hirschman 1945）；外島小三通的兩面" },
  ] },
  { id: "election", name: "選舉", face: "", bonus: "vote", cycle: true, nodes: [ // cycle：每一屆大選重來一次，只演你還沒有親手處理過的那幾段
    { beat: "起", id: "side_elec_primary", when: (c) => c.el === 3, gap: 1, basis: "初選方式影響候選人與黨內團結（Hazan & Rahat 2010）" },
    { beat: "承", id: "side_elec_draft", when: (c) => c.el === 2, skip: (c) => c.rerun || c.el < 2 || c.el > 3, gap: 1, basis: "徵召與禮讓：政黨提名的集權程度（Hazan & Rahat 2010）" },
    { beat: "高潮", id: "side_elec_climax", when: (c) => c.el <= 1, gap: 1, basis: "選前擴張支出的政治景氣循環（Nordhaus 1975）" },
    { beat: "結果", passive: ["side_elec_honeymoon", "side_party_purge", "opp_party_review"], gap: 2, basis: "就職蜜月期的政策窗口（Light 1982, The President's Agenda）" },
    { beat: "合", id: "side_elec_payoff", basis: "競選承諾多數會被兌現，沒兌現的會被記住（Mansergh & Thomson 2007）" },
  ] },
];

/** 支線節點會用到的所有事件（含替代事件）：只能由支線排入，不進隨機池。 */
export const SIDE_NODE_EVENTS = new Set(SIDELINES.flatMap((l) => l.nodes.flatMap((n) => [n.id, n.alt?.id].filter(Boolean))));
