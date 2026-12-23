// 劇情片段（storylet）的前後文：借 StoryletManager 的「顯著性」概念（https://github.com/dmasad/StoryletManager）。
// 隨機事件不再各自獨立：最近兩年內發生過它的「前因」，它就屬於接續劇情，抽事件時優先考慮，畫面標出「因為：前因」。
// 前因不是出現條件：沒有前因的事件照常可以被抽到，只是不被優先。
// 寫法：事件 id → 前因清單；前因是事件 id（見過即算），或 "flag:旗標"（旗標在期限內被設定即算）。
import { ch } from "./events/story.js";

/** 前因有效期（月）。 */
export const LINK_WINDOW = 24;

export const STORYLET_LINKS = {
  // 財政與金融：赤字 → 評等 → 展期 → 資金外流 → 壓力測試
  fin_rating_downgrade: ["fiscal_pressure", "fin_deficit_deadlock", "fin_rollover_pressure", "fin_revenue_shortfall"],
  fin_rollover_pressure: ["fin_rating_downgrade", "fiscal_pressure"],
  sc_capital_flight: ["financial_stress_rumors", "fin_rating_downgrade", "crisis_escalation_spiral"],
  financial_stress_rumors: ["sanctions_pressure", "crisis_escalation_spiral", "sc_capital_flight"],
  financial_resilience_exercise: ["financial_stress_rumors", "sc_capital_flight"],
  fiscal_pressure: ["public_spending_demand", "natural_disaster", "fin_revenue_shortfall"],
  fin_revenue_shortfall: ["trade_slowdown", "fin_dependency_shock"],
  fin_revenue_surplus: ["export_boom"],
  sc_austerity: ["fiscal_pressure", "fin_rating_downgrade", "fin_deficit_deadlock"],
  fin_deficit_deadlock: ["party_budget_tradeoff", "party_defense_budget"],
  export_boom: ["tech_investment_opportunity"],
  // 能源與物資：價格波動 → 庫存 → 限電 → 民怨 → 公投
  inflation_pressure: ["energy_volatility", "supply_chain_disruption", "sup_food_low"],
  fin_utility_backlash: ["energy_volatility", "sup_energy_low"],
  sup_energy_low: ["cs_energy_shipping", "flag:energy_drawdown"],
  sup_energy_crisis: ["sup_energy_low", "energy_volatility", "cs_energy_shipping"],
  energy_diversification_offer: ["energy_volatility", "sup_energy_crisis", "tw_energy_security"],
  tw_energy_security: ["sup_energy_crisis", "party_energy_clash"],
  tw_ref_init_energy: ["party_energy_clash", "fin_utility_backlash", "tw_energy_security"],
  sup_shipping_risk: ["ship_detained", "cs_energy_shipping", "flag:alt_shipping"],
  shipping_insurance_spike: ["ship_detained", "cs_energy_shipping", "flag:alt_shipping"],
  sup_reserve_audit: ["sup_energy_crisis", "sup_food_low", "sup_materials_low"],
  sup_materials_low: ["supply_chain_disruption", "sc_trade_coercion"],
  // 經濟脅迫：禁令 → 台商 → 供應鏈 → WTO
  sc_trade_coercion: ["cs_farm_import_ban", "sanctions_pressure"],
  cs_farm_import_ban: ["cs_referendum_reaction", "flag:cs_intl_push"],
  cs_taishang: ["cs_farm_import_ban", "sanctions_pressure"],
  cs_supply_chain: ["cs_taishang", "supply_chain_disruption"],
  wto_dispute: ["cs_farm_import_ban", "sanctions_pressure"],
  // 內政：緊縮與醜聞 → 抗議 → 民調
  protest_wave: ["sc_austerity", "fin_utility_backlash", "ai_labor_disruption", "cabinet_scandal"],
  tw_poll_support_slump: ["protest_wave", "cabinet_scandal", "sc_austerity"],
  tw_poll_high_support: ["sc_rally", "natural_disaster"],
  sc_rally: ["gray_zone_pressure", "airspace_incident", "undersea_cable_damage"],
  sc_war_weary: ["tension_threshold_60", "conscription_debate"],
  conscription_debate: ["party_conscription_terms"],
  party_conscription_terms: ["conscription_debate"],
  tw_civil_resilience: ["flag:focus_civil", "natural_disaster"],
  // 盟友：孤立主義 → 軍售凍結 → 交付延宕 → 對美疑慮 → 高峰會再保證
  all_arms_freeze: ["all_us_isolation"],
  defense_procurement_delay: ["all_arms_freeze"],
  ally_wavering: ["all_us_isolation", "tw_poll_usa_doubt"],
  all_abandon_scare: ["all_us_isolation", "ally_wavering"],
  tw_poll_usa_doubt: ["all_abandon_scare", "all_arms_freeze", "defense_procurement_delay"],
  all_summit_assurance: ["all_abandon_scare", "ally_wavering", "allied_consultation"],
  allied_consultation: ["regional_military_activity", "gray_zone_pressure"],
  // 軍事危機：區域活動 → 空域事件 → 螺旋升高 → 降溫窗口 → 領袖會晤
  airspace_incident: ["regional_military_activity"],
  crisis_escalation_spiral: ["airspace_incident", "regional_military_activity", "gray_zone_pressure"],
  detente_opportunity: ["crisis_escalation_spiral", "flag:cs_hotline", "flag:cs_contact"],
  offramp_window: ["crisis_escalation_spiral", "tension_threshold_60"],
  leaders_summit_offer: ["detente_opportunity", "flag:cs_contact"],
  nationals_abroad_crisis: ["crisis_escalation_spiral"],
  unsc_lobbying: ["crisis_escalation_spiral"],
  lawfare_narrative: ["ladder_admin_pressure", "ship_detained"],
  cs_coastguard_fishing: ["gray_zone_pressure"],
  ship_detained: ["cs_coastguard_fishing"],
  // 認知戰：假訊息 → 深偽 → 內容農場 → 選前深偽
  ai_deepfake_crisis: ["disinformation_campaign"],
  inf_content_farm_network: ["disinformation_campaign", "cs_info_campaign"],
  inf_deepfake_election: ["pre_election_pressure", "ai_deepfake_crisis"],
  disinformation_campaign: ["pre_election_pressure"],
  // 科技：晶片槓桿 → 管制 → 走私 → 人才外流
  techwar_new_controls: ["tw_chip_supply_leverage"],
  ai_chip_smuggling: ["techwar_new_controls"],
  tw_tech_talent_security: ["tw_chip_supply_leverage", "ai_chip_smuggling"],
  tw_critical_industry_summit: ["supply_chain_disruption", "flag:chip_resilience"],
  ai_compute_race: ["tech_investment_opportunity", "flag:ai_standards"],
  // 朝野與憲政
  party_crisis_blame: ["crisis_escalation_spiral", "natural_disaster", "undersea_cable_damage"],
  party_crisis_unity: ["tension_threshold_60", "sc_rally"],
  party_cross_party_forum: ["fin_deficit_deadlock", "tw_bill_dispute"],
  sc_polarize_bridge: ["flag:cross_party_channel", "party_cross_party_forum"],
  tw_court_law_review: ["tw_bill_dispute"],
  // 兩岸與國家定位；政黨輪替後新政府的路線之爭
  cs_identity_division: ["tw_status_debate", "cs_referendum_reaction"],
  cs_referendum_reaction: ["tw_ref_init_status_quo", "tw_ref_init_engagement"],
  tw_ref_init_engagement: ["flag:cs_trade_deal"],
  cs_youth_exchange: ["tw_poll_engage_pressure", "flag:cs_trade_deal", "flag:power_turnover"],
  cs_party_conflict: ["party_exchange_red_lines", "flag:exchange_rules_precise", "flag:power_turnover"],
  party_exchange_red_lines: ["flag:power_turnover"],
  party_defense_budget: ["flag:power_turnover"],
  party_us_japan_policy: ["flag:power_turnover"],
  tw_status_debate: ["flag:power_turnover"],
  tw_poll_engage_pressure: ["flag:power_turnover"],
  tw_legal_standing_gap: ["flag:legal_record"],
  tw_un_participation_campaign: ["flag:focus_multilateral"],
  cs_intl_space: ["tw_un_participation_campaign"],
};

/** 同主題的近似事件：一件出現後，兩年內不抽同組的其他事件（避免換個標題又來一次）。 */
export const STORYLET_THEMES = [ // sv_ 開頭是主軸事件：主軸剛演過的情節，隨機池的同類事件兩年內不再出現
  ["undersea_cable_damage", "cs_cable_incident", "sv_m1_03"],
  ["shipping_insurance_spike", "sup_shipping_risk", "sv_m2_04"],
  ["disinformation_campaign", "cs_info_campaign", "inf_narrative_wave"],
  ["ally_wavering", "all_abandon_scare", "sv_m1_05", "sv_m2_05"],
  ["sup_energy_low", "sup_energy_crisis", "sv_m2_03"],
  ["financial_stress_rumors", "sv_m2_08"],
  ["cs_coastguard_fishing", "sv_m1_01"],
  ["cs_farm_import_ban", "sv_m1_04"],
  ["airspace_incident", "sv_m1_02"],
  ["blockade_drill", "sv_m2_01", "sv_m2_l3"],
  ["inf_deepfake_election", "sv_e08"],
  ["cs_hotline_proposal", "sv_m3_03"],
  ["ship_detained", "arc_hai_1"],
  ["ladder_energy_quarantine", "sv_m2_02"],
  ["intel_spy_case", "sv_e05"],
  ["techwar_new_controls", "sv_uc_export"],
  ["cs_election_reaction", "sv_t_21st"],
  ["fiscal_pressure", "sc_austerity"],
];

/** 非事件前因的顯示名稱（「因為：…」）。 */
export const FLAG_SOURCES = { power_turnover: "政黨輪替" };

// 政黨輪替後一季：新政府的兩岸與對美路線（說明政黨上台如何改變對台政策）。由 politics.js 的 turnoverImpact 排入。
const turnoverText = {
  hc: "綠色島嶼黨政府上任滿一季。新政府把「主權不容退讓」寫進施政報告，國防預算再加碼、對美軍購提速；北京隨即暫停兩項交流協議，軍機擾台架次回升。陸委會說交流不會全面關閉，但要先談「對等尊嚴」。",
  ca: "藍色太陽黨政府上任滿一季。新政府重提「九二共識」作為對話基礎，北京回應恢復部分觀光與農產品採購，軍機擾台架次下降；華府則私下問：台灣的國防預算還會不會照原計畫成長？",
  xs: "白色力量黨政府上任滿一季。新政府主打「務實兩岸、不談統獨」，北京態度觀望、說要「聽其言、觀其行」；華府歡迎穩定，但對新政府沒有國會多數、國防預算能否過關有疑慮。",
};
/** 你自己的政府上任滿一季（總統版）：路線由你決定，不是旁觀者。 */
const ownText = {
  hc: "你的政府上任滿一季。主權論述寫進了施政報告，國防預算與對美軍購等著你拍板；北京隨即暫停兩項交流協議，軍機擾台架次回升。幕僚問：這條路線要走多快？",
  ca: "你的政府上任滿一季。對話基礎重新擺上檯面，北京恢復部分觀光與農產品採購；華府私下問：你的國防預算還會不會照原計畫成長？",
  xs: "你的政府上任滿一季。「務實兩岸、不談統獨」成了你的招牌，北京說要「聽其言、觀其行」；你在國會沒有多數，華府擔心國防預算過不了關。",
};
export const STORYLET_EVENTS = [
  { id: "sl_turnover_own", roles: ["president"], category: "party", countries: ["taiwan"], weight: 0, cooldown: 0, engineQueued: true,
    title: "你的兩岸路線", text: "你的政府上任滿一季，兩岸與對美路線開始落地，北京與華府都在試探。",
    textVariants: Object.entries(ownText).map(([p, text]) => ({ if: [{ ruling: p }], text })),
    choices: [
      ch("照原定路線走，撥預算讓它落地", { U: 1, C: 1, fin: -1 }),
      ch("放慢腳步，兩岸協議先送國會逐項審查", { leg: 1, C: -1, v: { auto: 1 } }),
      ch("邀在野黨談國安共識：國防與交流各退一步", { U: 2, S: 1, fin: -1 }),
    ] },
  { id: "sl_turnover_100", audience: "opposition", category: "party", countries: ["taiwan"], weight: 0, cooldown: 0, engineQueued: true,
    title: "新政府的兩岸路線", text: "政權交接滿一季，新政府的兩岸與對美路線開始落地，北京與華府都在試探。",
    textVariants: Object.entries(turnoverText).map(([p, text]) => ({ if: [{ ruling: p }], text })),
    choices: [
      ch("公開支持新路線，同意撥預算", { U: 1, C: 1, fin: -1 }),
      ch("要求國會監督，兩岸協議逐項審查", { leg: 1, C: -1, v: { auto: 1 } }),
      ch("提出跨黨國安共識：國防與交流各退一步", { U: 2, S: 1, fin: -1 }),
    ] },
  // 危機降溫後再度升級（現實中危機常反覆：降溫只是暫停）。幕次回升但已經演過的「第 N 幕結束」不重播，改演這一則。
  { id: "sl_reescalate", category: "crisis", countries: ["taiwan"], weight: 0, cooldown: 0, engineQueued: true,
    title: "降溫沒有守住", text: "上一次的降溫只撐了一陣子。北京以「台方背信」為由重新加壓，外電開始用「第二輪危機」形容海峽。這一次，雙方都記得上次是怎麼收場的。",
    textVariants: [{ if: [{ flag: "sv_offramp" }], text: "上次接下的台階沒有守住。北京指責台北「說一套做一套」，把暫停的軍演與海警行動全數恢復。外電開始用「第二輪危機」形容海峽，雙方都記得上次是怎麼收場的。" }],
    choices: [
      ch("沿用上次的管道，私下傳話要求回到原點", { C: 1, W: -1, U: -1 }),
      ch("公開回應：這次不再讓步", { U: 1, M: 2, P: -1 }),
      ch("請盟友一起表態，把危機國際化", { S: 1, cred: 1, C: -1 }),
    ] },
];
