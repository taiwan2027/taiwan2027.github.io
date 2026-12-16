// 國家精神（v0.9 階段 1）：長期存在的國情特質，持續影響數值、事件權重與行動強度。
// 由開局、事件（效果鍵 "spirit.<id>"：正數＝授予、負數＝移除）與國策授予。同時最多 MAX_SPIRITS 個。
// 欄位：name、desc、turns（預設持續季數；省略＝永久）、tick（每季效果）、every4（每 4 季效果）、
//       eventMods（事件分類 → 權重倍數）、boost（強化的行動 id，可用結尾 * 前綴）、income／upkeep（收入／固定支出 ±%）。
// 全部為遊戲抽象，不代表任何真實政府的政策或評價。
export const MAX_SPIRITS = 8;

export const SPIRITS = {
  // ── 開局國情 ──
  tw_chip_hub: { name: "關鍵產業聚落", desc: "高階製造業是經濟與外交籌碼，但也讓外界的目光集中在這裡。", income: 3, eventMods: { economy: 1.1 } },
  tw_polarized: { name: "政治高度極化", desc: "朝野對立深，重大政策容易卡關；社會信任需要長期修補。", every4: { stability: -1 }, eventMods: { party: 1.2 } },
  tw_import_energy: { name: "能源仰賴進口", desc: "能源大多仰賴海運進口，航道一旦受阻，庫存撐不了太久。", eventMods: { economy: 1.05 } },
  cn_party_lead: { name: "黨政一體動員", desc: "決策集中、動員迅速；但下情上達不易，錯誤修正較慢。", eventMods: { party: 0.8 }, every4: { legitimacy: -1, stability: 1 } },
  cn_property_drag: { name: "房地產去化壓力", desc: "房市長期調整拖累地方收入與消費信心。", income: -2 },
  cn_ageing: { name: "人口結構老化", desc: "勞動人口下降，社會支出逐年增加。", every4: { gdp: -1 } },

  // ── 事件與政策授予（限期） ──
  rally_flag: { name: "團結一致", desc: "外部壓力讓社會暫時團結。", turns: 4, tick: { stability: 1 }, eventMods: { party: 0.8 } },
  war_weary: { name: "厭戰情緒", desc: "長期緊繃讓社會疲乏，動員越來越難。", turns: 6, every4: { approval: -2 }, upkeep: 5 },
  reform_drive: { name: "改革動能", desc: "新政策推動順利，行政部門士氣高。", turns: 6, boost: ["tax_reform", "transparency", "fin_tax_enforcement"] },
  austerity: { name: "財政緊縮", desc: "全面檢討支出，短期民怨升高。", turns: 4, upkeep: -10, tick: { approval: -1 } },
  investor_confidence: { name: "投資信心", desc: "市場看好前景，資金流入。", turns: 6, income: 4, eventMods: { economy: 0.9 } },
  capital_flight: { name: "資金外流", desc: "市場擔憂局勢，資金與人才外移。", turns: 4, income: -5, tick: { gdp: -1 } },
  cabinet_scandal: { name: "內閣風波", desc: "閣員爭議持續延燒，施政受到干擾。", turns: 3, tick: { approval: -1 }, eventMods: { party: 1.2 } },
  energy_rationing: { name: "能源節約管制", desc: "分區節電、限制高耗能產業用電；庫存消耗下降，但經濟受影響。", turns: 4, tick: { gdp: -1 } },
  strategic_reserve: { name: "戰略儲備充足", desc: "能源、糧食與關鍵物資儲備完整，社會較有底氣。", turns: 8, eventMods: { crisis: 0.9 }, tick: { stability: 1 } },
  sanctions_bite: { name: "制裁壓力", desc: "主要經濟體的制裁持續，進口與金融往來受限。", turns: 6, income: -3, every4: { trade: -2 } },
  alliance_assured: { name: "盟友承諾明確", desc: "盟友公開重申安全承諾，嚇阻效果提升。", turns: 6, eventMods: { crisis: 0.85 }, tick: { stability: 1 } },
  abandonment_fear: { name: "被拋棄的焦慮", desc: "社會懷疑盟友是否真的會出手，悲觀情緒蔓延。", turns: 4, tick: { approval: -1 }, eventMods: { security: 1.1 } },

  // ── 國策授予（多為永久） ──
  civil_defense: { name: "全社會防衛韌性", desc: "民防、醫療與基礎設施韌性網絡運作成熟。", tick: { stability: 1 }, eventMods: { crisis: 0.9 } },
  reserve_reform: { name: "後備制度新制", desc: "後備動員與訓練制度化，戰備維持較省力。", upkeep: -5, boost: ["reserve", "ex_reserve"] },
  allied_interop: { name: "盟軍互通作業", desc: "與盟友的通訊與後勤標準相容。", boost: ["ex_annual", "intel_alliance", "dip_usa"] },
  asym_doctrine: { name: "不對稱防衛思維", desc: "以小搏大、分散韌性為核心的防衛思維。", boost: ["buy_asym", "buy_logistics"] },
  trade_diversified: { name: "市場多元布局", desc: "出口市場分散，任何單一市場的壓力影響較小。", eventMods: { economy: 0.85 }, income: 2 },
  green_grid: { name: "分散式電網", desc: "再生能源與儲能分散布建，能源韌性提升。", upkeep: -3 },
  dialogue_channel: { name: "兩岸溝通管道", desc: "常態化的溝通與危機管理機制。", boost: ["cs_*", "deescalate"], eventMods: { crisis: 0.85 } },
  social_trust: { name: "社會互信修復", desc: "跨黨派合作與公共討論讓社會信任逐步回升。", eventMods: { party: 0.8 }, every4: { stability: 1 } },
  fiscal_discipline: { name: "財政紀律", desc: "預算編列透明、債務控管嚴格。", income: 3, boost: ["debt_repay"] },
  tech_self_reliance: { name: "科技自立", desc: "關鍵技術自主研發體系成形。", income: 3, eventMods: { tech: 0.8 } },
  dual_circulation: { name: "內需與外貿雙循環", desc: "擴大內需減少外部依賴。", eventMods: { economy: 0.85 } },
  military_modern: { name: "軍隊現代化", desc: "聯合作戰指揮與訓練現代化。", boost: ["training", "ex_*"], upkeep: 5 },
  maritime_power: { name: "海上力量投送", desc: "遠洋航運與護航能力提升。", eventMods: { security: 1.1 } },
  common_prosperity: { name: "共同富裕", desc: "縮小貧富差距的長期政策。", every4: { approval: 1, gdp: -1 } },
  stability_first: { name: "穩定壓倒一切", desc: "社會管理全面強化，穩定優先於其他目標。", tick: { stability: 1 }, every4: { legitimacy: -1 } },
  united_front: { name: "對外統戰布局", desc: "長期經營對外與對台的影響力網絡（以公開宣傳與交流為主）。", boost: ["media_*", "infil_*"] },
  peaceful_image: { name: "和平發展形象", desc: "國際社會較願意與你往來。", eventMods: { diplomacy: 0.9 }, tick: { trade: 1 } },
  wolf_warrior: { name: "強硬外交", desc: "對外發言強硬，國內支持度上升，但外國觀感變差。", every4: { approval: 1 }, eventMods: { diplomacy: 1.2 } },
};
