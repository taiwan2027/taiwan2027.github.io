// 事件內容都在同資料夾的 JSON 檔裡，新增事件只需要編輯 JSON。格式說明與靈感來源見 docs/EVENTS.md。
import economy from "./economy.json" with { type: "json" };
import politics from "./politics.json" with { type: "json" };
import security from "./security.json" with { type: "json" };
import diplomacy from "./diplomacy.json" with { type: "json" };
import country from "./country.json" with { type: "json" };
import wargameLadder from "./wargame_ladder.json" with { type: "json" };
import wargameCrisis from "./wargame_crisis.json" with { type: "json" };
import focus from "./focus.json" with { type: "json" };
import institutions from "./institutions.json" with { type: "json" };
import calendar from "./calendar.json" with { type: "json" };
import tech from "./tech.json" with { type: "json" };
import constitution from "./constitution.json" with { type: "json" };
import polling from "./polling.json" with { type: "json" };
import referendum from "./referendum.json" with { type: "json" };
import parties from "./parties.json" with { type: "json" };
import cnPartyState from "./cn_partystate.json" with { type: "json" };
import influence from "./influence.json" with { type: "json" };
import intel from "./intel.json" with { type: "json" };
import wartime from "./wartime.json" with { type: "json" };
import roles from "./roles.json" with { type: "json" };
import opposition from "./opposition.json" with { type: "json" };
import partyStyle from "./party_style.json" with { type: "json" };
import military from "./military.json" with { type: "json" };
import warTheater from "./war_theater.json" with { type: "json" };
import crossStrait from "./cross_strait.json" with { type: "json" };
import fiscal from "./fiscal.json" with { type: "json" };
import statecraft from "./statecraft.json" with { type: "json" };
import supply from "./supply.json" with { type: "json" };
import alliance from "./alliance.json" with { type: "json" };
import warStory from "./war_story.json" with { type: "json" };
import mainline from "./mainline.json" with { type: "json" };
import sideMilitaryIntel from "./side_military_intel.json" with { type: "json" }; // 六大支線（docs/sidelines/）
import sideDiplomacyParty from "./side_diplomacy_party.json" with { type: "json" };
import sideHomeElection from "./side_home_election.json" with { type: "json" };
import sideV2 from "./side_v2.json" with { type: "json" }; // 支線 v2：外交、選舉高潮與選後回收
import { STORY_EVENTS } from "./story.js";
import { ARC_EVENTS } from "./arcs.js";
import { LATE_EVENTS, LATE_ARCS } from "./late.js";
import { STORYLET_EVENTS } from "../storylets.js";
import { OPP_MORE } from "./script_opp_more.js"; // 在野劇情補充與停火後重建
import { OPP_WAR } from "./script_opp_war.js"; // 戰時在野與停火之後
import { OPP_HOME } from "./script_opp_home.js"; // 國會攻防、地方執政、自己人當總統、2033 年以後
import { OPP_CO } from "./script_opp_co.js"; // 入閣以後：坐在別人的內閣裡
import { OPP_SCRIPT, OPP_REWRITE, RECALLS } from "./script_opp.js"; // 劇本：在野全本與兩黨支線
import chains from "./chains.json" with { type: "json" }; // 劇本：十二條因果鏈的開場、印記與下一句話
import { CASE_SCRIPT, CASE_RECALL } from "./script_case.js"; // 劇本增補篇甲：創黨主席的案子
import { SEQUEL_EVENTS } from "./sequels.js";
import { KM_SCRIPT } from "./script_kinmen.js"; // 增補篇己：金門
import { SEAT_SCRIPT, SEAT_RECALL } from "./script_seat.js"; // 增補篇乙：主位空著的那幾天
import { TALK_SCRIPT } from "./script_talk.js"; // 增補篇戊：坐下來談
import { PURSE_SCRIPT } from "./script_purse.js"; // 增補篇丙：錢從哪裡來
import { TURNOUT_SCRIPT } from "./script_turnout.js"; // 增補篇丁：今天有多少人出門
import { GOV_SCRIPT } from "./script_gov.js"; // 劇本：總統的新場次
import { MAIN_A } from "./script_main.js"; // 劇本：主線的開場、對白、印記與日後
import { MAIN_B, TAILS } from "./script_main2.js";
import { SCRIPT_CN_MAIN } from "./script_cn_main.js"; // 中國開局：會議室的主線
import { SCRIPT_CN_PEOPLE } from "./script_cn_people.js"; // 中國開局：老百姓與社會議題
import { SCRIPT_CN_WAR } from "./script_cn_war.js"; // 中國開局：圍海、戰時與戰後
import { SCRIPT_CN_LATE } from "./script_cn_late.js"; // 中國開局：2036 到 2040
import { AFTER_SCRIPT } from "./script_after.js"; // 最大的那幾個決定做完以後（台灣開局）
import { SCRIPT_CN_AFTER } from "./script_cn_after.js"; // 同上（中國開局）
import { SCRIPT_BJ_EVENTS } from "./script_bj.js"; // 玩台灣時，北京那一頭的事怎麼傳過來

/** 因果鏈的日後代價：支票會到期，遮掩會被問，寒蟬與人手不足會慢慢扣分。 */
const DUE = { cheque: { budget: -1, approval: -1 }, cover: { legitimacy: -1, approval: -1 }, chill: { legitimacy: -1 }, crew: { readiness: -1 } };
const MAIN = { ...MAIN_A, ...MAIN_B };
/** 把劇本的開場、對白、印記與日後蓋到既有事件上：t 取代內文；open 接在原本的內文前面（原本的變體保留）。 */
function staged(e, m) {
  const lead = (t) => (m.open ? `${m.open}\n\n${t}` : t), keep = m.keepVariants || !m.t;
  const opened = (m.openWhen ?? []).map(([cond, t]) => ({ if: cond, text: `${t}\n\n${e.text}` }));
  const variants = [...(m.variants ?? []).map(([cond, text]) => ({ if: cond, text })), ...opened, ...(keep ? (e.textVariants ?? []).map((v) => ({ ...v, text: lead(v.text) })) : [])];
  if (TAILS[e.id]) variants.push(...TAILS[e.id][1].map((t, i) => ({ if: [{ chose: TAILS[e.id][0], choice: i }], text: `${m.t}\n\n${t}` }))); // 支線的「合」：依高潮的選擇多一句
  const { textVariants, ...rest } = e;
  return { ...rest, text: m.t ?? lead(e.text), ...(variants.length && { textVariants: variants }), choices: [...e.choices, ...(m.add ?? [])].map((c, i) => ({ ...c, ...m.choices[i] })),
    ...((m.recall || e.recall) && { recall: [...(m.recall ?? []), ...(e.recall ?? [])] }), ...(m.recallMax && { recallMax: m.recallMax }), ...(m.scene && { scene: m.scene }), who: m.who, guest: m.guest, ...(m.againFirst && { againFirst: true }) };
}

export const EVENTS = [
  ...economy, ...politics, ...security, ...diplomacy, ...country,
  ...wargameLadder, ...wargameCrisis, ...focus, ...institutions, ...calendar, ...tech,
  ...constitution, ...polling, ...referendum,
  ...parties, ...cnPartyState, ...influence, ...intel, ...wartime, ...roles, ...opposition, ...partyStyle, ...military, ...warTheater, ...crossStrait, ...fiscal, ...statecraft, ...supply, ...alliance, ...warStory, ...mainline, ...sideMilitaryIntel, ...sideDiplomacyParty, ...sideHomeElection, ...sideV2, ...STORY_EVENTS, ...ARC_EVENTS, ...LATE_EVENTS, ...LATE_ARCS, ...STORYLET_EVENTS, ...OPP_SCRIPT, ...OPP_MORE, ...OPP_WAR, ...OPP_HOME, ...OPP_CO, ...GOV_SCRIPT, ...CASE_SCRIPT, ...SEAT_SCRIPT, ...KM_SCRIPT, ...SEQUEL_EVENTS, ...PURSE_SCRIPT, ...TURNOUT_SCRIPT, ...TALK_SCRIPT,
  ...SCRIPT_CN_MAIN, ...SCRIPT_CN_PEOPLE, ...SCRIPT_CN_WAR, ...SCRIPT_CN_LATE, ...SCRIPT_CN_AFTER, ...AFTER_SCRIPT, ...SCRIPT_BJ_EVENTS,
].map((e) => {
  const w = OPP_REWRITE[e.id], r = RECALLS[e.id], lead = (t) => `${w.open}\n\n${t}`;
  const x = !w && !r ? e : { ...e, ...(r && { recall: r }), ...(w && { text: lead(e.text), ...(e.textVariants && { textVariants: e.textVariants.map((v) => ({ ...v, text: lead(v.text) })) }), choices: e.choices.map((c, i) => ({ ...c, ...w.choices[i] })) }) };
  const y0 = MAIN[e.id] ? staged(x, MAIN[e.id]) : x, cr = CASE_RECALL[e.id] ?? SEAT_RECALL[e.id], y = cr ? { ...y0, recall: [...cr, ...(y0.recall ?? [])] } : y0, k = chains[e.id];
  return !k ? y : { ...y, chain: k.chain, chainOpen: k.open, choices: y.choices.map((c, i) => ({ ...c, ...(k.c[i][0] && { marks: [...(c.marks ?? []), ...k.c[i][0].split(" ")] }), later: [...(c.later ?? []), { in: 5, text: k.c[i][1], effects: DUE[k.c[i][0]] ?? {}, chain: k.chain }] })) }; // 五季內同一條鏈有人再進來就由他說，沒有就由登記簿翻回來
});
