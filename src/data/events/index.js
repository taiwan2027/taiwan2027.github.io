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

export const EVENTS = [
  ...economy, ...politics, ...security, ...diplomacy, ...country,
  ...wargameLadder, ...wargameCrisis, ...focus, ...institutions, ...calendar, ...tech,
  ...constitution, ...polling, ...referendum,
  ...parties, ...cnPartyState, ...influence, ...intel, ...wartime, ...roles, ...partyStyle, ...military, ...warTheater, ...crossStrait, ...fiscal, ...statecraft, ...supply, ...alliance, ...warStory, ...mainline,
];
