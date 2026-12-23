// 策略對照：node tools/strategies.mjs（對話、軍備、強硬、經濟四種偏好，各跑 80 局，看結局與數值）
import { createGame, country, performAction, endTurn, resolveEvent, getPendingEvent, choiceViews, continueAsNewPresident } from "../src/engine/index.js";
import { cabinetMissing, autofillCabinet } from "../src/engine/statecraft.js";
import { ACTIONS } from "../src/data/actions.js";
const STRATS = {
  dialogue: (a) => /^(cs_hotline|cs_track_two|cs_exchange|cs_official_talks|cs_trade_talks|dip_china|deescalate|ca_cross_strait_forum|cn_incentives|cn_hotline|cn_talks_offer)$/.test(a.id),
  arms: (a) => /^(buy_|cn_buy_|ex_|cn_ex|readiness|training|reserve)/.test(a.id),
  hawk: (a) => /^(cs_statement|cs_refuse|cs_conditions|cn_drills|cn_trade_pressure|cn_squeeze|cn_statement|ex_annual|cn_ex_joint|hc_identity)/.test(a.id),
  economy: (a) => /^(infrastructure|industry|invest_promo|tax_reform|dip_trade|welfare)$/.test(a.id),
};
let r = 7; const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32);
for (const player of ["taiwan", "china"]) for (const [name, pick] of Object.entries(STRATS)) {
  const titles = {}, st = { tension: 0, gdp: 0, budget: 0, approval: 0, war: 0, att: 0, score: 0 }; const N = +(process.env.GAMES ?? 80);
  for (let g = 0; g < N; g++) {
    const S = createGame({ seed: g * 13 + 5, player });
    const acts = ACTIONS.filter((a) => pick(a) && (!a.countries || a.countries.includes(player)));
    for (let t = 0; t < 40; t++) {
      if (S.gameOver?.continuable) continueAsNewPresident(S);
      if (S.gameOver) break;
      for (let i = 0; i < 6; i++) performAction(S, acts[Math.floor(rnd() * acts.length)].id);
      if (cabinetMissing(S).length) autofillCabinet(S); // 內閣有空缺就先補滿
      endTurn(S);
      for (let k = 0; S.pendingEvent && k < 8; k++) { const v = choiceViews(S, getPendingEvent(S)).filter((x) => x.available); resolveEvent(S, v[Math.floor(rnd() * v.length)].index); }
    }
    const c = country(S); titles[S.gameOver?.title ?? "未結束"] = (titles[S.gameOver?.title ?? "未結束"] ?? 0) + 1;
    st.tension += S.tension; st.gdp += c.gdp; st.budget += c.budget; st.approval += c.approval; st.war += S.wartime?.warStart ? 1 : 0; st.att += S.crossStrait?.attitude ?? 50;
    st.score += +(/綜合評分 (\d+)/.exec(S.gameOver?.text ?? "")?.[1] ?? 0);
  }
  console.log(player, name, Object.fromEntries(Object.entries(st).map(([k, v]) => [k, Math.round(v / N)])), JSON.stringify(titles));
}
