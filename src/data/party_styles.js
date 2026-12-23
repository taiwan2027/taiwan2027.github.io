// 執政風格（v0.6）：台灣可執政的三個虛構政黨各有不同玩法。
// 數值為遊戲設計示意，不代表任何真實政黨。
export const PARTY_STYLES = {
  hc: {
    party: "hc", title: "綠色島嶼黨政府：主權與防衛優先",
    priorities: ["國防自主與嚇阻", "對美日安全合作", "降低對中經濟依賴"],
    allies: { usa: 6, japan: 4, china: -6 },
    blocked: ["accept_unification"], costly: ["cs_official_talks", "cs_trade_talks", "cs_exchange"],
    eventMods: { security: 1.4, diplomacy: 1.2, influence: 1.2 },
    factionNote: "本土派反對擴大交流；交流行動多 1 點。",
    startDoctrine: "tw_deterrence", score: { readiness: 2, legitimacy: 1.5, "relations.usa": 1.5 },
    scoreText: "戰備、合法性、對美關係",
  },
  ca: {
    party: "ca", title: "藍色太陽黨政府：交流與經濟優先",
    priorities: ["兩岸交流降溫", "經貿與內需", "地方建設"],
    allies: { usa: -2, japan: 0, china: 8 },
    blocked: ["declare_independence"], costly: ["buy_seaair", "buy_strike", "ex_annual"],
    eventMods: { economy: 1.5, diplomacy: 1.3, security: 0.8 },
    factionNote: "地方派重民生；大型軍購與年度大演習多 1 點。",
    startDoctrine: "tw_pragmatic", score: { gdp: 2, trade: 1.5, tensionLow: 1.5 },
    scoreText: "經濟、貿易、低緊張",
  },
  xs: {
    party: "xs", title: "白色力量黨政府：改革與少數執政",
    priorities: ["開放政府與廉能", "青年與居住", "跨黨協商"],
    allies: { usa: 2, japan: 2, china: 0 },
    blocked: [], costly: ["war_decree_*", "war_martial", "emergency_*"],
    eventMods: { party: 1.5, polling: 1.3, institution: 1.3 },
    factionNote: "國會僅約 10 席，要靠聯合政府；緊急命令類行動多 1 點。",
    startDoctrine: "tw_economy_first", score: { approval: 2, legitimacy: 2, stability: 1 },
    scoreText: "支持度、合法性、穩定",
  },
};
export const GOVERNING_PARTIES = Object.keys(PARTY_STYLES);
