// 中國開局的版本：同一件舊事件，換成北京那張長桌邊會聽到、會說出口的話。
//   1. CN_SKIP：只有台灣才說得通的事（選前壓力、對岸封鎖演練、我方打仲裁…），中國玩家不會遇到。
//   2. CN_VIEW：標題、內文、選項、結果的中國說法；沒有寫影響的選項，照舊事件的影響。
//   3. 沒有另外寫的部分一律清掉台灣那一邊的旁白、日後與印記，再補上中國玩家用得到的欄位。
import { VIEW_HOME } from "./cn_view_home.js";
import { VIEW_OUT } from "./cn_view_out.js";
import { VIEW_MAIN } from "./cn_view_main.js";
import { VIEW_WAR } from "./cn_view_war.js";
import { CN_AGAIN } from "./cn_view_again.js";
import { CN_MORE } from "./cn_view_more.js";

export const CN_SKIP = new Set([
  "pre_election_pressure", "gray_zone_pressure", // 對岸對台灣的動作：中國玩家自己就是下決定的人，另有 cx_pre28、cx_shift
  "ladder_inspection_regime", "ladder_energy_quarantine", "ladder_offramp", "ship_release_outcome", // 台灣被攔檢、被圍的那條線：中國開局由 cx_fert、cx_zone、war_blockade_* 演
  "arbitration_nonparticipation", "arbitration_award_outcome", // 台灣提的仲裁
  "techwar_countermeasures", "techwar_truce_offramp", // 對方（北京）的反制：中國玩家另有 cn_techwar_*
  "focus_energy_milestone", "focus_finance_milestone", "focus_civil_milestone", // 台灣國策樹的里程碑
  "cn_cs_tw_election", "cn_cs_work_meeting", // 由 cx_vote28／32／36／40 與每年一月的對台工作會議演
]);
/** 圍上去或打起來以後就說不通的：練習怎麼圍、請里長來參觀、「今天是六十」、三邊的救難隊輪班。 */
const CALM = new Set(["cn_blockade_drill", "cn_mil_exercise", "tension_threshold_60", "cn_ladder_decision", "cn_taiwan_affairs_turf", "cn_inf_united_front_resources", "cn_inf_exchange_reciprocity",
  "mil_disaster_conflict", "all_jp_debate", "export_boom", "sc_reform_window", "detente_opportunity", "natural_disaster", "intel_early_warning", "cn_inf_outsourced_content", "international_forum_invite", "allied_consultation"]);
/** 圍著的時候還說得通，打起來就不行：靠近到十五公尺、雙方各退兩架、中美談怎麼不要出事、新的出口管制（早就全面斷了），還有太平日子的事（大蒜買房、升官的表、聊天機器人）。 */
const NO_WAR = new Set(["regional_military_activity", "crisis_escalation_spiral", "airspace_incident", "offramp_window", "intel_misjudgment", "leaders_summit_offer", "summit_followup", "hotline_followup", "cn_crisis_decision_lag",
  "partner_initiative", "icj_advisory_request", "cn_cs_econ_tradeoff", "cn_pla_party_control", "all_sanction_coord", "all_cn_us_inward", "cn_foreign_policy_coordination", "cn_mixed_signals_incident",
  "all_cn_alliance_tight", "un_ai_governance_dialogue", "ai_labor_disruption", "ai_military_governance", "cn_ai_governance_rules", "cn_cadre_evaluation", "cn_inf_exposure_response", "cn_security_vs_economy", "sc_austerity",
  "cn_international_law_posture", "fin_property_slump", "cn_grassroots_governance_cost", "cn_private_sector_party", "fin_dependency_shock", "cn_taiwan_party_channels", "intel_false_alarm", "trade_slowdown", "cn_export_controls"]);
/** 前面真的打起來才有的：前線送回來的清單、戰時公債。 */
const FRONT = new Set(["cn_war_logistics", "war_story_war_bonds"]);
/** 打過一場以後，就不用再猜的：演練怎麼圍、美日會不會來、各國會不會一起制裁。 */
const UNFOUGHT = new Set(["cn_blockade_drill", "cn_cs_misjudge", "all_sanction_coord"]);
/** 停火以後三年內、解圍以後一年內還不會發生的：里長來參觀、一年四百場交流、新的惠台措施、對台的工具箱。 */
const LATER = new Set(["cn_ladder_decision", "cn_taiwan_affairs_turf", "cn_inf_united_front_resources", "cn_inf_exchange_reciprocity", "cn_cs_exchange"]);
export const CN_MISFIT = { CALM, NO_WAR, FRONT, UNFOUGHT, LATER };
/** 這件事跟現在的局勢對不上。since：開戰或停火以後過了幾季，沒打過是 null；lifted：解圍以後過了幾季，沒圍過是 null。 */
export const cnMisfit = (id, phase, since = null, lifted = null) => (lifted != null && (id === "cn_blockade_drill" || lifted < 4 && LATER.has(id))) || (phase === "war" ? CALM.has(id) || NO_WAR.has(id) : phase === "blockade" && (CALM.has(id) || FRONT.has(id))) || (since != null && (UNFOUGHT.has(id) || since < 12 && LATER.has(id)));
export const CN_VIEW = { ...VIEW_HOME, ...VIEW_OUT, ...VIEW_MAIN, ...VIEW_WAR };

/** 舊事件裡寫給台灣玩家的效果：對中關係換成對台關係，台灣的民意、主軸、選票、美國國內空間不適用。 */
const TW_ONLY = /^(opinion|story|vote|us)\./;
const cnFx = (f = {}) => Object.fromEntries(Object.entries(f).filter(([k]) => !TW_ONLY.test(k)).map(([k, d]) => [k === "relations.china" ? "relations.taiwan" : k, d]));
const clean = (c) => { const { later, marks, out, outs, cases, ...x } = c; return { ...x, effects: cnFx(c.effects), ...(c.random && { random: c.random.map((r) => ({ ...r, effects: cnFx(r.effects) })) }) }; };

const cache = new WeakMap();
/** 中國玩家看到的事件。中國開局自己的場次（ev.cn）原樣；其餘先清掉台灣那一邊的字句，再換上中國的說法。 */
export function cnEvent(ev) {
  if (!ev?.choices || ev.cn) return ev;
  if (!cache.has(ev)) {
    const { chain, chainOpen, recall, recallMax, who, guest, textVariants, ...base } = ev, { c, ...view } = CN_VIEW[ev.id] ?? {};
    const two = CN_AGAIN[ev.id], more = CN_MORE[ev.id], again = [...(view.again ?? []), ...(two?.again ?? []), ...(more?.again ?? [])]; // 第二次、第三次來的說法，照順序接起來
    const outs = (i) => [...(two?.outs?.[i] ?? c?.[i]?.outs ?? []), ...(more?.outs?.[i] ?? [])];
    cache.set(ev, { ...base, ...(!view.text && textVariants && { textVariants }), ...view, ...(again.length && { again }), ...(more?.titles && { titles: more.titles }), ...(more?.againFirst && { againFirst: true }),
      choices: ev.choices.map((x, i) => ({ ...clean(x), ...c?.[i], ...(outs(i).length && { outs: outs(i) }) })) });
  }
  return cache.get(ev);
}
