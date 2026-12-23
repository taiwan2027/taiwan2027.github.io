// 創黨主席的案子（docs/SCRIPT.md 增補篇甲）：判決與宣判的季開局就抽好，玩家的任何選擇都不影響。
import { subSeed, nextFloatOf } from "./rng.js";
import { quarterOf, addLog } from "./state.js";
const FIRST = 2028 * 4 + 3, TEXT = { clear: "撤銷原判決，改判無罪", less: "撤銷原判決，改判較輕的刑，確定", keep: "上訴駁回，維持原判，確定" };
export const VERDICTS = Object.keys(TEXT);
export function drawTrial(seed) { const r = { rng: subSeed(seed, "trial") }; return { result: VERDICTS[Math.floor(nextFloatOf(r) * 3)], at: FIRST + Math.floor(nextFloatOf(r) * 4) }; }
const nowQ = (S) => S.year * 4 + quarterOf(S.month);
/** 條件 verdict：known 已宣判、guilty 有罪確定、clear／less／keep 哪一種（宣判以前都不成立）。 */
export function verdictIs(S, k) { const t = S.story?.trial; return !!t && nowQ(S) >= t.at && (k === "known" || (k === "guilty" ? t.result !== "clear" : t.result === k)); }
/** 每季：舊存檔補抽；宣判那一季寫進日誌（戰時不演這一場，判決照樣宣布）。 */
export function trialTick(S) {
  const t = (S.story.trial ??= drawTrial(S.story.rng));
  if (nowQ(S) === t.at) addLog(S, `法院宣判：白色力量黨創黨主席孟景川的案子，${TEXT[t.result]}。`);
}
