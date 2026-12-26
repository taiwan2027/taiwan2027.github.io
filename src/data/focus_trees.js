// 國策樹（v0.9 階段 2）：每條國家路線一棵，台灣 4 棵、中國 4 棵。每棵 = 起點 + 3 條分支 × 4 項。
// 分支內依序有前置（上一項完成才能做）；excl：互斥（做了其中一項，另一項就不能做）。
// 完成時套用 effects（一次性），並可授予國家精神（spirit）、解鎖行動（unlock，行動的 needFocus）、增加推動槽（slots）。
// 推動時間 2–4 季；不是目前路線的國策樹也能推動，但每項多 1 季。
// 台灣：執政黨風格合（fit）的國策樹少 1 季、不合（misfit）的多 1 季。全部為遊戲抽象，不涉及部署或作戰細節。
const tree = (id, country, title, fit, root, branches) => ({
  id, country, title, fit: fit[0], misfit: fit[1],
  focuses: [
    { id: root[0], name: root[1], turns: 2, branch: -1, pre: [], effects: root[2], slots: 1 },
    ...branches.flatMap(([bname, list], b) => list.map(([fid, name, turns, effects, extra = {}], i) => ({
      id: fid, name, turns, branch: b, branchName: bname, pre: [i === 0 ? root[0] : list[i - 1][0]], effects, ...extra,
    }))),
  ],
});

export const FOCUS_TREES = [
  tree("tw_us_defense", "taiwan", "緊密親美防衛", [["hc"], ["ca"]], ["usd_root", "國家安全戰略檢討", { stability: 1, legitimacy: 1 }], [
    ["軍事合作", [
      ["usd_m1", "軍購審查流程精簡", 2, { readiness: 2 }],
      ["usd_m2", "聯合訓練常態化", 3, { readiness: 2 }, { spirit: "allied_interop" }],
      ["usd_m3", "共同維修與後勤中心", 3, { readiness: 3, budget: -4 }],
      ["usd_m4", "區域聯合演訓參與", 4, { "relations.usa": 4, tension: 2 }, { unlock: "fx_tw_joint_drill" }],
    ]],
    ["外交布局", [
      ["usd_d1", "美日國會交流", 2, { "relations.usa": 3, "relations.japan": 3 }],
      ["usd_d2", "安全對話升格", 3, { "relations.japan": 4, tension: 1 }],
      ["usd_d3", "高調宣示盟友支持", 3, { "relations.usa": 4, "relations.china": -4, approval: 2 }, { excl: ["usd_d3b"], spirit: "alliance_assured" }],
      ["usd_d3b", "低調深化實質合作", 3, { "relations.usa": 3, stability: 1 }, { excl: ["usd_d3"], pre: ["usd_d2"] }],
    ]],
    ["國內動員", [
      ["usd_h1", "國防預算中期擴編", 3, { budget: -6, readiness: 4 }],
      ["usd_h2", "全民國防教育", 2, { stability: 2, approval: -1 }],
      ["usd_h3", "關鍵物資戰略儲備", 3, { budget: -5 }, { spirit: "strategic_reserve" }],
      ["usd_h4", "國防產業自主", 4, { gdp: 2, readiness: 2 }],
    ]],
  ]),
  tree("tw_deterrence", "taiwan", "自主與嚇阻並重", [["hc", "xs"], []], ["det_root", "整體防衛構想重整", { readiness: 2 }], [
    ["不對稱戰力", [
      ["det_a1", "分散式防衛規劃", 2, { readiness: 2 }],
      ["det_a2", "不對稱防衛思維", 3, { readiness: 2 }, { spirit: "asym_doctrine" }],
      ["det_a3", "國防科技研發基金", 3, { budget: -4, gdp: 1 }],
      ["det_a4", "無人化與韌性後勤", 4, { readiness: 4 }],
    ]],
    ["後備與民防", [
      ["det_r1", "後備制度新制", 3, { readiness: 2, approval: -1 }, { spirit: "reserve_reform" }],
      ["det_r2", "地方民防網絡", 2, { stability: 2 }],
      ["det_r3", "全社會防衛韌性", 3, { stability: 1 }, { spirit: "civil_defense" }],
      ["det_r4", "全社會韌性演練", 3, { readiness: 2, stability: 1 }, { unlock: "fx_tw_civil_drill" }],
    ]],
    ["能源與物資", [
      ["det_e1", "分散式電網", 3, { budget: -4 }, { spirit: "green_grid" }],
      ["det_e2", "糧食自給率提升", 3, { stability: 1, gdp: -1 }],
      ["det_e3", "戰略儲備擴充", 3, { budget: -5 }, { spirit: "strategic_reserve" }],
      ["det_e4", "國防財政特別條例", 4, { budget: 8, debt: 8, legitimacy: -1 }],
    ]],
  ]),
  tree("tw_pragmatic", "taiwan", "務實交流與風險管理", [["ca", "xs"], ["hc"]], ["prg_root", "兩岸政策整體評估", { tension: -2 }], [
    ["溝通管道", [
      ["prg_c1", "事務性協商恢復", 2, { tension: -2, "relations.china": 3 }],
      ["prg_c2", "兩岸溝通管道", 3, { tension: -2 }, { spirit: "dialogue_channel" }],
      ["prg_c3", "危機管理備忘錄", 3, { tension: -3, "relations.usa": -2 }],
      ["prg_c4", "兩岸危機熱線", 3, { tension: -2 }, { unlock: "fx_tw_crisis_hotline" }],
    ]],
    ["社會互信", [
      ["prg_s1", "朝野兩岸政策對話", 2, { stability: 2, approval: -1 }],
      ["prg_s2", "社會互信修復", 3, { stability: 1 }, { spirit: "social_trust" }],
      ["prg_s3", "交流監督透明化", 3, { legitimacy: 2 }],
      ["prg_s4", "兩岸政策公民審議", 4, { legitimacy: 2, stability: 1 }],
    ]],
    ["風險控管", [
      ["prg_r1", "防衛為主、避免刺激", 2, { tension: -2, readiness: -1 }],
      ["prg_r2", "盟友說明與再保證", 3, { "relations.usa": 3, "relations.japan": 2 }],
      ["prg_r3", "經貿往來風險分級", 3, { trade: 2 }, { excl: ["prg_r3b"] }],
      ["prg_r3b", "經貿往來全面審查", 3, { trade: -2, stability: 1 }, { excl: ["prg_r3"], pre: ["prg_r2"] }],
    ]],
  ]),
  tree("tw_economy_first", "taiwan", "經濟優先與降低對抗", [["ca", "xs"], ["hc"]], ["eco_root", "經濟發展總體規劃", { gdp: 1 }], [
    ["產業升級", [
      ["eco_i1", "產業創新條例", 2, { gdp: 2 }],
      ["eco_i2", "關鍵產業人才計畫", 3, { gdp: 2, budget: -3 }],
      ["eco_i3", "研發投資抵減", 3, { gdp: 2 }, { spirit: "tech_self_reliance" }],
      ["eco_i4", "新興產業聚落", 4, { gdp: 3, trade: 2 }],
    ]],
    ["市場多元", [
      ["eco_t1", "新市場拓展計畫", 2, { trade: 2 }],
      ["eco_t2", "市場多元布局", 3, { trade: 2 }, { spirit: "trade_diversified" }],
      ["eco_t3", "區域經貿協定申請", 3, { trade: 3, "relations.japan": 2 }],
      ["eco_t4", "區域經貿協定談判", 4, { trade: 2 }, { unlock: "fx_tw_trade_pact" }],
    ]],
    ["財政與民生", [
      ["eco_f1", "財政紀律", 3, { budget: 3 }, { spirit: "fiscal_discipline" }],
      ["eco_f2", "社會住宅擴建", 3, { budget: -5, approval: 3 }],
      ["eco_f3", "薪資成長方案", 3, { approval: 2, gdp: -1 }],
      ["eco_f4", "投資信心", 3, { gdp: 1 }, { spirit: "investor_confidence" }],
    ]],
  ]),
  tree("cn_growth_order", "china", "穩增長與內部整頓", [[], []], ["gro_root", "經濟工作會議定調", { stability: 1 }], [
    ["穩增長", [
      ["gro_g1", "擴大內需", 2, { gdp: 2 }],
      ["gro_g2", "內需與外貿雙循環", 3, { gdp: 1 }, { spirit: "dual_circulation" }],
      ["gro_g3", "新型基礎建設", 3, { gdp: 2, budget: -2 }],
      ["gro_g4", "新型基建刺激", 4, { gdp: 2 }, { unlock: "fx_cn_stimulus" }],
    ]],
    ["化解風險", [
      ["gro_r1", "地方債務摸底", 2, { "fisc.localDebt": -4 }],
      ["gro_r2", "房地產平穩過渡", 3, { stability: 1, budget: -2 }],
      ["gro_r3", "化解房地產風險", 4, { "spirit.cn_property_drag": -1, budget: -3 }],
      ["gro_r4", "財政紀律", 3, { budget: 3 }, { spirit: "fiscal_discipline" }],
    ]],
    ["社會治理", [
      ["gro_s1", "基層治理強化", 2, { stability: 2 }],
      ["gro_s2", "共同富裕", 3, { approval: 2 }, { spirit: "common_prosperity", excl: ["gro_s2b"] }],
      ["gro_s2b", "穩定壓倒一切", 3, { stability: 2 }, { spirit: "stability_first", excl: ["gro_s2"], pre: ["gro_s1"] }],
      ["gro_s3", "生育支持政策", 4, { approval: 2, stability: 1, budget: -2 }, { pre: ["gro_s1"] }], // 補貼有人領，人口結構不會因此變回來
    ]],
  ]),
  tree("cn_hardline", "china", "對外強硬施壓", [[], []], ["hrd_root", "對台工作方針強化", { approval: 1, tension: 2 }], [
    ["軍事現代化", [
      ["hrd_m1", "聯合訓練強化", 2, { readiness: 2 }],
      ["hrd_m2", "軍隊現代化", 3, { readiness: 2 }, { spirit: "military_modern" }],
      ["hrd_m3", "海上力量投送", 4, { readiness: 2, tension: 2 }, { spirit: "maritime_power" }],
      ["hrd_m4", "戰備動員體系整合", 3, { readiness: 3, budget: -2 }],
    ]],
    ["對外宣示", [
      ["hrd_d1", "強硬外交", 2, { approval: 1 }, { spirit: "wolf_warrior" }],
      ["hrd_d2", "對外統戰布局", 3, { tension: 1 }, { spirit: "united_front" }],
      ["hrd_d3", "全方位施壓宣示", 3, { tension: 3, approval: 2 }, { unlock: "fx_cn_pressure_campaign" }],
      ["hrd_d4", "國際輿論引導", 3, { "relations.usa": -2, approval: 1 }],
    ]],
    ["經濟韌性", [
      ["hrd_e1", "能源進口多元化", 3, { trade: 1, budget: -2 }],
      ["hrd_e2", "戰略儲備擴充", 3, { budget: -2 }, { spirit: "strategic_reserve" }],
      ["hrd_e3", "反制裁法律工具", 3, { legitimacy: 1, trade: -1 }],
      ["hrd_e4", "內需與外貿雙循環", 4, { gdp: 1 }, { spirit: "dual_circulation" }],
    ]],
  ]),
  tree("cn_tech", "china", "科技自立與供應鏈", [[], []], ["tec_root", "科技發展中長期規劃", { gdp: 1 }], [
    ["關鍵技術", [
      ["tec_k1", "基礎研究投入倍增", 3, { budget: -2, gdp: 1 }],
      ["tec_k2", "科技自立", 3, { gdp: 1 }, { spirit: "tech_self_reliance" }],
      ["tec_k3", "半導體產業基金", 4, { gdp: 2, budget: -2 }, { unlock: "fx_cn_chip_fund" }],
      ["tec_k4", "國家實驗室體系", 3, { gdp: 2 }],
    ]],
    ["供應鏈", [
      ["tec_s1", "供應鏈安全審查", 2, { stability: 1, trade: -1 }],
      ["tec_s2", "關鍵礦產布局", 3, { trade: 2, "relations.usa": -2 }],
      ["tec_s3", "國產替代計畫", 3, { gdp: 1, trade: -1 }],
      ["tec_s4", "供應鏈多元化", 4, { trade: 2 }, { spirit: "trade_diversified" }],
    ]],
    ["人才與開放", [
      ["tec_p1", "高端人才計畫", 2, { gdp: 1, budget: -2 }],
      ["tec_p2", "科技對外合作", 3, { trade: 2, "relations.japan": 2 }, { excl: ["tec_p2b"] }],
      ["tec_p2b", "全面自主路線", 3, { stability: 1, trade: -2 }, { excl: ["tec_p2"], pre: ["tec_p1"] }],
      ["tec_p3", "數位經濟發展", 4, { gdp: 2 }, { pre: ["tec_p1"] }],
    ]],
  ]),
  tree("cn_pragmatic_trade", "china", "務實緩和與經貿", [[], []], ["ptr_root", "對外經貿總體方針", { trade: 1 }], [
    ["兩岸經貿", [
      ["ptr_c1", "對台經貿優惠", 2, { "relations.taiwan": 3, budget: -2 }],
      ["ptr_c2", "兩岸交流擴大", 3, { tension: -2 }],
      ["ptr_c3", "兩岸經貿論壇", 3, { trade: 1 }, { unlock: "fx_cn_trade_forum" }],
      ["ptr_c4", "和平發展形象", 3, { tension: -2 }, { spirit: "peaceful_image" }],
    ]],
    ["大國關係", [
      ["ptr_d1", "對美溝通管道", 2, { "relations.usa": 3 }],
      ["ptr_d2", "經貿協議談判", 3, { trade: 2, "relations.usa": 2 }],
      ["ptr_d3", "區域經貿整合", 3, { trade: 2, "relations.japan": 2 }],
      ["ptr_d4", "投資信心", 3, { gdp: 1 }, { spirit: "investor_confidence" }],
    ]],
    ["國內改革", [
      ["ptr_r1", "營商環境改善", 2, { gdp: 1 }],
      ["ptr_r2", "市場准入放寬", 3, { trade: 2, stability: -1 }],
      ["ptr_r3", "國企改革", 3, { budget: 3, stability: -1 }],
      ["ptr_r4", "共同富裕", 4, { approval: 2 }, { spirit: "common_prosperity" }],
    ]],
  ]),
];

export const FOCUS_MAP = Object.fromEntries(FOCUS_TREES.flatMap((t) => t.focuses.map((f) => [f.id, { ...f, tree: t.id }])));
export const TREE_MAP = Object.fromEntries(FOCUS_TREES.map((t) => [t.id, t]));
export const FOCUS_RUSH_PC = 5; // 加速：花政治資本讓剩餘時間 −1 季（每項一次）
export const FOCUS_SLOTS_MAX = 2;
