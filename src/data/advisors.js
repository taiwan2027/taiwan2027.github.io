// 顧問與閣員（v0.9 階段 1）：五個職位，每個職位 3 位候選人。姓名、經歷全部虛構，與真實人物無關。
// ability（能力 1–3）：加成強度與任命成本；loyalty（忠誠 1–3）：立場與國家路線衝突時，請辭或內部討論外流的機率。
// stance：立場傾向（顯示用）；clash：與哪些國家路線衝突。
// 加成欄位與國家精神相同：boost、eventMods、income、upkeep、every4；unlock：任命後才能用的行動 id。
// 只有掌握任命權（appoint）的執政方能任命。
// 中國開局：五個部門一開始就由會議室裡的五個人主管；換掉以後，會議室裡就由新的人說話（src/engine/cast.js）。he：代名詞，不寫就是「他」。
export const SLOTS = { defense: "國防", foreign: "外交", finance: "財經", intel: "情報", chief: "政務" };
const SLOTS_CN = { defense: "國防", foreign: "對台與外交", finance: "財經", intel: "安全與情報", chief: "人事與政務" };
/** 職位在畫面上的名稱；北京那張桌子的分工和台灣的內閣不一樣。 */
export const slotName = (S, slot) => (S.player === "china" ? SLOTS_CN : SLOTS)[slot];
export const appointCost = (a) => 3 + a.ability * 2; // 政治資本

const TW_HAWK = ["tw_pragmatic", "tw_economy_first"], TW_DOVE = ["tw_us_defense"];
const CN_HAWK = ["cn_pragmatic_trade", "cn_growth_order"], CN_DOVE = ["cn_hardline"];

export const ADVISORS = [
  // ── 台灣 ──
  { id: "tw_def_luo", country: "taiwan", slot: "defense", name: "羅振邦", stance: "強硬", ability: 3, loyalty: 2, clash: TW_HAWK, boost: ["buy_*", "training"], every4: { readiness: 1 }, unlock: "adv_tw_joint_cmd", bio: "退役上將，主張加速軍購與聯合作戰。" },
  { id: "tw_def_xu", country: "taiwan", slot: "defense", name: "許文謙", stance: "務實", ability: 2, loyalty: 3, clash: [], boost: ["reserve", "ex_reserve", "buy_asym"], upkeep: -3, bio: "國防智庫出身，重視後備與不對稱戰力。" },
  { id: "tw_def_ge", country: "taiwan", slot: "defense", name: "葛承遠", stance: "技術", ability: 2, loyalty: 2, clash: [], boost: ["buy_logistics", "intel_cyber"], bio: "國防科技研究者，主張無人化與韌性後勤。" },
  { id: "tw_for_shen", country: "taiwan", slot: "foreign", name: "沈若嵐", stance: "親美日", ability: 3, loyalty: 2, clash: TW_HAWK, boost: ["dip_usa", "dip_japan"], unlock: "adv_tw_security_dialogue", bio: "資深外交官，長期經營美日關係。" },
  { id: "tw_for_du", country: "taiwan", slot: "foreign", name: "杜維恆", stance: "溫和", ability: 2, loyalty: 2, clash: TW_DOVE, boost: ["cs_*", "deescalate"], eventMods: { crisis: 0.9 }, bio: "兩岸事務學者，主張維持溝通管道。" },
  { id: "tw_for_zheng", country: "taiwan", slot: "foreign", name: "鄭雅筑", stance: "務實", ability: 2, loyalty: 3, clash: [], boost: ["dip_*"], bio: "經貿談判代表，擅長多邊協商。" },
  { id: "tw_fin_lin", country: "taiwan", slot: "finance", name: "林昱廷", stance: "市場", ability: 3, loyalty: 2, clash: ["tw_deterrence"], income: 4, unlock: "adv_tw_capital_market", bio: "前央行官員，主張財政紀律與吸引外資。" },
  { id: "tw_fin_cai", country: "taiwan", slot: "finance", name: "蔡孟儒", stance: "國防優先", ability: 2, loyalty: 3, clash: TW_HAWK, boost: ["special_budget", "fin_special_tax"], bio: "預算專家，熟悉特別預算編列。" },
  { id: "tw_fin_fang", country: "taiwan", slot: "finance", name: "方靜宜", stance: "社福", ability: 2, loyalty: 2, clash: [], boost: ["welfare"], every4: { approval: 1 }, upkeep: 3, bio: "社會政策學者，重視民生與分配。" },
  { id: "tw_int_wei", country: "taiwan", slot: "intel", name: "魏立誠", stance: "強硬", ability: 3, loyalty: 2, clash: TW_HAWK, boost: ["intel_*"], unlock: "adv_tw_fusion_center", bio: "國安體系出身，主張整合情報分析。" },
  { id: "tw_int_tang", country: "taiwan", slot: "intel", name: "唐少鈞", stance: "務實", ability: 2, loyalty: 3, clash: [], boost: ["intel_cyber"], bio: "資安專家，重視關鍵基礎設施防護。" },
  { id: "tw_int_xiao", country: "taiwan", slot: "intel", name: "蕭穎", stance: "制度", ability: 1, loyalty: 3, clash: [], eventMods: { influence: 0.85 }, bio: "法律學者，主張情報監督透明化。" },
  { id: "tw_chf_zhou", country: "taiwan", slot: "chief", name: "周啟明", stance: "黨內", ability: 2, loyalty: 3, clash: [], boost: ["party_*"], eventMods: { party: 0.85 }, unlock: "adv_tw_crossparty", bio: "黨內資深幕僚，擅長協調黨團。" },
  { id: "tw_chf_jian", country: "taiwan", slot: "chief", name: "簡宏達", stance: "跨黨", ability: 3, loyalty: 1, clash: TW_DOVE, every4: { stability: 1 }, eventMods: { party: 0.8 }, bio: "前地方首長，與在野關係良好。" },
  { id: "tw_chf_fan", country: "taiwan", slot: "chief", name: "范書瑜", stance: "技術官僚", ability: 2, loyalty: 2, clash: [], boost: ["tax_reform", "transparency"], bio: "文官體系出身，重視行政效率。" },
  // ── 中國 ──
  { id: "cn_def_qin", country: "china", slot: "defense", name: "秦衛東", stance: "強硬", ability: 3, loyalty: 2, clash: CN_HAWK, boost: ["training", "ex_*"], every4: { readiness: 1 }, unlock: "adv_cn_joint_cmd", bio: "軍隊系統出身，主張加速現代化。" },
  { id: "cn_def_huo", country: "china", slot: "defense", name: "霍振國", stance: "穩健", ability: 2, loyalty: 3, clash: [], upkeep: -4, bio: "後勤系統出身，重視成本控制。" },
  { id: "cn_def_qiao", country: "china", slot: "defense", name: "喬建明", stance: "技術", ability: 2, loyalty: 2, clash: [], boost: ["intel_cyber"], eventMods: { tech: 0.9 }, bio: "國防科研體系出身。" },
  { id: "cn_for_yue", country: "china", slot: "foreign", name: "岳志遠", stance: "強硬", ability: 2, loyalty: 3, clash: CN_HAWK, every4: { approval: 1 }, eventMods: { diplomacy: 1.15 }, bio: "外事系統出身，發言強硬。" },
  { id: "cn_for_yan", country: "china", slot: "foreign", name: "嚴可欣", stance: "溫和", ability: 3, loyalty: 2, clash: CN_DOVE, boost: ["dip_*", "deescalate"], unlock: "adv_cn_summit", he: "她", bio: "資深外交官，主張穩定大國關係。" },
  { id: "cn_for_fu", country: "china", slot: "foreign", name: "符海平", stance: "經貿", ability: 2, loyalty: 2, clash: [], boost: ["invest_promo"], income: 2, bio: "商務系統出身，擅長經貿協商。" },
  { id: "cn_fin_luo", country: "china", slot: "finance", name: "駱榮華", stance: "改革", ability: 3, loyalty: 2, clash: ["cn_hardline"], income: 4, unlock: "adv_cn_debt_swap", bio: "財經改革派，主張化解地方債務。" },
  { id: "cn_fin_gan", country: "china", slot: "finance", name: "甘立新", stance: "穩增長", ability: 2, loyalty: 3, clash: [], boost: ["fin_local_bonds", "fin_soe_profit"], bio: "地方財政系統出身。" },
  { id: "cn_fin_qi", country: "china", slot: "finance", name: "祁淑蘭", stance: "民生", ability: 2, loyalty: 2, clash: [], boost: ["welfare"], every4: { approval: 1 }, upkeep: 3, he: "她", bio: "社會保障系統出身。" },
  { id: "cn_int_li", country: "china", slot: "intel", name: "黎正川", stance: "強硬", ability: 3, loyalty: 2, clash: CN_HAWK, boost: ["intel_*"], unlock: "adv_cn_analysis_center", bio: "安全系統出身，主張擴大分析能力。" },
  { id: "cn_int_kong", country: "china", slot: "intel", name: "孔慶陽", stance: "穩健", ability: 2, loyalty: 3, clash: [], eventMods: { influence: 0.9 }, bio: "長期負責內部安全研判。" },
  { id: "cn_int_wen", country: "china", slot: "intel", name: "聞若冰", stance: "技術", ability: 2, loyalty: 2, clash: [], boost: ["intel_cyber"], he: "她", bio: "網路安全研究出身。" },
  { id: "cn_chf_gong", country: "china", slot: "chief", name: "鞏德全", stance: "保守", ability: 2, loyalty: 3, clash: [], every4: { stability: 1 }, unlock: "adv_cn_inspection", bio: "組織系統出身，重視紀律。" },
  { id: "cn_chf_su", country: "china", slot: "chief", name: "蘇懷遠", stance: "改革", ability: 3, loyalty: 1, clash: ["cn_hardline"], boost: ["tax_reform", "transparency"], income: 2, bio: "地方主政多年，主張行政改革。" },
  { id: "cn_chf_bu", country: "china", slot: "chief", name: "卜敏", stance: "宣傳", ability: 2, loyalty: 2, clash: [], boost: ["media_*"], bio: "宣傳系統出身。" },
];

export const ADVISOR_MAP = Object.fromEntries(ADVISORS.map((a) => [a.id, a]));
