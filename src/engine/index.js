// 遊戲引擎對外介面：純邏輯，不依賴 DOM，可在 Node 測試，也可原封不動搬進 APP。
export { createGame, country, clamp, AP_PER_TURN, MAX_TURN, quarterOf, MONTHS_PER_TURN } from "./state.js";
export { performAction, actionStatus, actionCost, actionFor, isDiminished } from "./actions.js";
export { endGame, stalemateScore, continueAsNewPresident, continueAfterTerm } from "./endings.js";
export { endTurn, nextQuarter, holdElection, partyReview, fiscalFlow } from "./turn.js";
export { resolveEvent, getPendingEvent, choiceViews, eligibleEvents, scheduledEvents, pickEvent, scheduleEvent, checkCondition, EVENT_MAP, eventText, eventFor } from "./events.js";
export { commissionPoll, pollValue, pollView, pollSeries, pollTrend, marginOfError } from "./polls.js";
export {
  civicView, appointPremier, dissolveLegislature, dissolutionStatus, issueEmergencyDecree, liftEmergency, reconsiderBill,
  resolveNoConfidence, polFields, PREMIER_STANCES, EMERGENCY_KINDS,
} from "./politics.js";
export { proposeReferendum, campaignReferendum, commissionReferendumPoll, referendumView, setReferendumDayRule } from "./referendum.js";
export { saveGame, loadGame, clearSave, serialize, deserialize, hasUnreadableSave, canResume } from "./save.js";
export { proposeBill, parliamentView, coalitionChance, negotiateCoalition, continueAsCaucusLeader, roleOf, COALITION_TERMS } from "./parliament.js";
export { intelView, setIntelAlloc, intelCost, INTEL_KEYS, INTEL_LABELS, ALLOC_MAX, ALLOC_TOTAL_MAX } from "./intel.js";
export { extremeBrief, EXTREME, independenceView } from "./extreme.js";
export { chooseDoctrine, changeDoctrine, doctrineOf, isBoosted, isCostly, DOCTRINE_COOLDOWN, DOCTRINE_CHANGE_AP } from "./doctrine.js";
export { wartimeView, warApBonus, PHASES } from "./wartime.js";
export { can, powerOf, requirePower, roleLabel } from "./roles.js";
export { styleOf, partyFits, handoverBrief, rulingParty } from "./party_style.js";
export { goalsView } from "./goals.js";
export { raceOutlook } from "./politics.js";
export { setForces, forcesOf, forcePool, SECTORS, STANCES, STANCE_HINT } from "./theater.js";
export { keepersView, lastPageView, writeLastPage, recalledPages, turnedPages, pageTitle, pageChoice, pageCard } from "./register.js";
export { recallsFor } from "./events.js";
export { chainWho, chainPage } from "./chains.js";
export { latestPoll, yearlyPrev, yearlyRead } from "./yearlyPoll.js";
export { stanceView } from "./stance.js";
