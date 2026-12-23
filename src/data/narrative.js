// 劇情線（借 StoryAssembler 的 story spec 概念）：每條線是一串依序要達成的「劇情節點」，
// 引擎每季找出「時機已到、還沒演出」的節點，優先抽能推進它的事件，讓隨機事件照現實世界的節奏排隊。
// 節奏依據（公開史實，簡化）：
// - 選舉：選前一年議題成形 → 選前半年對岸介入（2023/12 宣布中止 ECFA 部分關稅減讓、選前認知作戰）→ 就職後對岸試探（2024/5 就職三天後「聯合利劍-2024A」）。
// - 危機升級：灰色地帶 → 海警執法與法律戰（2024 起金門海域執法常態化）→ 大規模軍演（2022/8 圍台演習）→ 航運與金融衝擊 → 盟友表態 → 降溫或失控。
// - 美國：大選年對盟友承諾的疑慮 → 新政府上任後政策檢討與軍售 → 北京以制裁軍工企業、軍演回應。
// - 預算：行政院 8 月底送總預算（第三季編列）→ 第四季立法院審議攻防。
//
// 節點欄位：id、why（電報「因為」顯示的時機說明）、events（能推進此節點的事件）、
// start(S, c) 回傳節點開啟的回合（null＝時機未到）；needPrev：前一節點要先演過，才輪到它。
// c = { q: 季(1–4), y: 年, el: 距下一次全國選舉季數, flagAt(f): 旗標設定回合, act: 主軸幕次, t: 緊張度 }。

const ROLL = 8; // 危機階梯：兩年內演過才算數（季）

export const THREADS = [
  { id: "election", name: "選舉週期", beats: [
    { id: "agenda", why: "總統大選倒數一年", start: (S, c) => (c.el >= 2 && c.el <= 4 ? S.turn - (4 - c.el) : null),
      events: ["pre_election_pressure", "party_election_depoliticize_defense", "tw_poll_support_slump", "tw_poll_high_support", "tw_poll_dispute", "opp_poll_dispute", "tw_status_debate", "opp_media_war", "public_spending_demand"] },
    { id: "interfere", why: "大選倒數半年", needPrev: true, start: (S, c) => (c.el >= 1 && c.el <= 2 ? S.turn - (2 - c.el) : null),
      events: ["inf_election_interference", "inf_deepfake_election", "disinformation_campaign", "cs_info_campaign", "inf_content_farm_network", "cn_cs_tw_election", "cs_farm_import_ban", "sc_trade_coercion"] },
    { id: "probe", why: "新任總統就職", start: (S, c) => { const t = c.flagAt("inaugurated"); return t != null && S.turn - t <= 3 ? t : null; },
      events: ["gray_zone_pressure", "airspace_incident", "cs_coastguard_fishing"] }, // 軍演改由危機升級線接手（2024/5 聯合利劍前已有海警金門執法鋪陳）
  ] },
  { id: "ladder", name: "危機升級", beats: [
    { id: "gray", why: "對岸灰色地帶施壓", start: (S, c) => (c.t >= 25 ? S.turn - ROLL : null),
      events: ["gray_zone_pressure", "airspace_incident", "cs_coastguard_fishing", "cn_cs_coastguard"] },
    { id: "lawfare", why: "海警執法常態化", needPrev: true, start: (S, c) => (c.t >= 40 ? S.turn - ROLL : null),
      events: ["ship_detained", "ladder_admin_pressure", "lawfare_narrative", "cs_cable_incident", "undersea_cable_damage", "cn_ladder_decision"] },
    { id: "drill", why: "壓力升級為軍事演習", needPrev: true, start: (S, c) => (c.t >= 50 || c.act >= 2 ? S.turn - ROLL : null),
      events: ["regional_military_activity", "blockade_drill", "cn_blockade_drill"] },
    { id: "shock", why: "軍演衝擊航運與市場", needPrev: true, start: (S, c) => (c.t >= 50 || c.act >= 2 ? S.turn - ROLL : null),
      events: ["shipping_insurance_spike", "sup_shipping_risk", "financial_stress_rumors", "cs_energy_shipping", "sup_energy_low", "third_party_spillover"] },
    { id: "allies", why: "盟友必須表態", needPrev: true, start: (S, c) => (c.t >= 45 || c.act >= 2 ? S.turn - ROLL : null),
      events: ["allied_consultation", "all_summit_assurance", "mil_ally_approval", "unsc_lobbying", "unsc_emergency_session", "all_cn_alliance_tight"] },
    { id: "fork", why: "局勢走到岔路：降溫或失控", needPrev: true, start: (S, c) => (c.t >= 55 || c.act >= 3 ? S.turn - ROLL : null),
      events: ["offramp_window", "detente_opportunity", "cs_hotline_proposal", "crisis_escalation_spiral", "tension_threshold_60"] },
  ] },
  { id: "us", name: "美國政權交替", beats: [
    { id: "doubt", why: "美國總統大選年", start: (S, c) => (c.y % 4 === 0 && c.q >= 2 ? S.turn - (c.q - 2) : null),
      events: ["all_us_isolation", "tw_poll_usa_doubt", "ally_wavering", "us_commitment_debate", "us_polarization", "us_inf_own_elections", "all_cn_us_inward"] },
    { id: "review", why: "美國新政府上任", start: (S, c) => (c.y % 4 === 1 && c.q <= 2 ? S.turn - (c.q - 1) : null),
      events: ["ca_us_concern", "mil_ally_approval", "all_arms_freeze", "party_trade_deal_dispute", "us_burden_sharing", "hc_ally_visit"] },
    { id: "react", why: "北京回應美國新政策", needPrev: true, start: (S, c) => (c.y % 4 === 1 && c.q >= 2 ? S.turn - (c.q - 2) : null),
      events: ["sanctions_pressure", "cn_cs_misjudge", "cs_info_campaign"] },
  ] },
  { id: "budget", name: "年度預算", beats: [
    { id: "draft", why: "行政院編列明年總預算", start: (S, c) => (c.q === 3 ? S.turn : null),
      events: ["party_budget_tradeoff", "party_defense_budget", "fiscal_pressure", "fin_revenue_shortfall", "fin_revenue_surplus", "sc_austerity"] },
    { id: "floor", why: "總預算送進立法院", needPrev: true, start: (S, c) => (c.q === 4 ? S.turn - 1 : null),
      events: ["opp_budget_showdown", "fin_deficit_deadlock", "fin_special_tax_dispute", "mil_special_act", "us_budget_standoff"] },
  ] },
];

/** 危機升級線優先：軍演事件要兩年內先有灰色地帶或海警執法，否則不會隨機出現（Kahn 升級階梯：不跳級）。 */
export const DRILL_EVENTS = ["regional_military_activity", "blockade_drill"];
export const PRELUDE_EVENTS = [...THREADS[1].beats[0].events, ...THREADS[1].beats[1].events];
export const PRELUDE_WINDOW = ROLL;

// 六大支線改由 src/data/sidelines.js 直接排程（每局抽三條，起承轉合依序推進），不再走劇情線節點。

/** 支線高潮旗標 → 對岸哪些加壓手段成功率 −5%（主軸 v2 的 story.kind）。 */
export const SIDE_HOLD = {
  hk_ready: ["drill", "quarantine", "air"],          // 漢光實兵對抗
  home_front_ready: ["econ", "energy", "shipping", "bankrun"], // 全社會韌性演練
  cross_party_pact: ["narrative", "unitedfront", "peaceframe"], // 朝野國安協議
  reserve_ready: ["faitaccompli", "mobilization"],   // 後備實地演練
  mobilization_ready: ["deadline"],                  // 動員令草案
};
export const SIDE_HOLD_P = 0.05;
