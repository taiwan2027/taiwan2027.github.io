// 北礁之夜的五個問題（docs/SCRIPT.md 三之一）：前四個由前面的選擇決定你手上有什麼，第五個才是選擇。只讀登記簿，不存狀態。
import { findMark, lastRow } from "./ledger.js";

const pick = (S, id) => lastRow(S, id)?.c;
/** 天亮前先做的事（請東京核對、回覆杜蘭），記在 S.story.night，只在同一季有效；那句話是真是假從第一步起固定。 */
const nightOf = (S) => (S.story?.night?.turn === S.turn ? S.story.night : {});
/** 杜蘭：來過台北才有聲明。授過勳的局她 2030 年底卸任議長，由國會接待的局她留任到 2034 年（同 sv_us_mid）。 */
const dulanAt = (S) => { const c = pick(S, "sv_speaker_visit"); return ![0, 2].includes(c) ? null : S.year > (c === 0 ? 2030 : 2034) ? "former" : "speaker"; };
/** 和佐伯真理有交情：她把私人電話寫給你，或你在野時簽過跨黨備忘錄。 */
const friendly = (S) => lastRow(S, "sv_m2_06", "you")?.c === 1 || lastRow(S, "opp_m2_06", "you")?.c === 0;
export function nightStep(S, key) {
  const r = reefState(S);
  S.story.night = { turn: S.turn, truth: r.truth, ...nightOf(S), ...(key === "tokyo" ? { tokyo: r.next } : { dulan: key }) };
}
/** see 看得見、ship 船到得了、crew 人夠；line 那條線；truth「不是中央」是不是真話；hands 手上有幾樣。 */
export function reefState(S) {
  const has = (k) => !!findMark(S, k), lin = pick(S, "arc_lin_1");
  const see = lin == null || lin === 0 || [1, 3].includes(pick(S, "arc_lin_2"));
  const ship = has("dongyu_back") ? "now" : has("dongyu_quiet") ? "far" : "soon";
  const crew = !has("crew");
  const line = ["hot", "cold", "cut", "denied", "broken"].find((k) => has(`line_${k}`)) ?? "none";
  const W = S.story?.W ?? 50, n = nightOf(S), truth = n.truth ?? (has("steps") ? W < 70 : W < 50); // 嚴可欣佔上風時是真話，秦衛東佔上風時是假話
  // 請東京核對：有交情十分鐘；沒有交情要二十分鐘，船還沒到或又要層層請示的那一夜就趕不上天亮，手上也少一樣
  const next = friendly(S) ? "fast" : ship !== "now" || pick(S, "arc_huang_2") === 1 ? "late" : "slow";
  const first = !S.story?.used?.sv_m3_01; // 重演的那一次內文較短，不再打電話
  const ask = first && !n.tokyo && !(has("warn_good") && ["hot", "cold"].includes(line));
  const dulan = first && !n.dulan && dulanAt(S) === "speaker";
  return { see, ship, crew, line, truth, next, ask, dulan, tokyo: n.tokyo, hands: +see + +(ship !== "far") + +crew - +(n.tokyo === "late") };
}
/** 事件條件 { reef: 鍵 }。 */
export const REEF_KEYS = {
  can: (r) => r.hands >= 2, clean: (r) => r.hands === 3, blood: (r) => r.hands === 2,
  hot_true: (r) => r.line === "hot" && r.truth, hot_false: (r) => r.line === "hot" && !r.truth,
  cold_true: (r) => r.line === "cold" && r.truth, cold_false: (r) => r.line === "cold" && !r.truth,
  ask: (r) => r.ask, dulan: (r) => r.dulan, ask_fast: (r) => r.next === "fast",
  ask_late_true: (r) => r.next === "late" && r.truth, ask_late_false: (r) => r.next === "late" && !r.truth,
  owned: (r) => ["denied", "broken"].includes(r.line), cut: (r) => ["cut", "none"].includes(r.line),
};
export const reefIs = (S, k) => REEF_KEYS[k](reefState(S));

/** 那一夜桌上有什麼。opp：你在野，凌晨兩點十分才到。 */
export function reefText(S, opp = false) {
  const r = reefState(S), has = (k) => !!findMark(S, k), out = [];
  const punished = pick(S, "arc_huang_2") === 1;
  out.push(`一、看得見嗎？\n${punished && !opp ? "代替黃振宇的人說：「請長官核示是否起飛。」你核示了，天亮前的時間少了二十分鐘。" : "海軍上校黃振宇放了三架無人機。"}${r.see ? "三架都有畫面。六個人，沒有武器，有一個人在發抖。" : has("chill") ? "兩架黑畫面。一位軍官站起來說：「長官，這批零件我三個月前就知道有問題。」沒有人問他為什麼不早說。" : "兩架黑畫面。第三架拍到一根長的東西，看不出是第二根旗桿還是槍。"}`);
  const ship = { now: "第一艘海巡艇已經到了，值班的是阿海的兒子陳志航。無線電裡的聲音很平：「我看得到他們。他們也看得到我。請指示。」", soon: "最近的船十五分鐘後到，阿海的兒子陳志航在第二艘上。", far: "最近的船被調去別處，天亮以後才到，船上是許柏安。阿海的兒子陳志航沒有穿制服，站在家裡的窗戶旁邊。" }[r.ship];
  out.push(`二、誰在現場？\n${ship}艇上該有八個人，${r.crew ? "今晚是八個" : "今晚是五個"}。`);
  const n = nightOf(S), tokyo = opp ? pick(S, "sv_m2_06") === 1 || friendly(S) : ["fast", "slow"].includes(r.tokyo), told = has("warn_good") || tokyo;
  const line = { hot: "四十分鐘後，台商洪啟文傳來一張手寫字條的照片：「不是中央。給一個晚上。」", cold: "台商洪啟文說，字條寫了，要兩天才送得到。", broken: "台商洪啟文回了電話：「他現在不能寫字給任何人。他家裡的人說，你們錄了音。」", denied: "台商洪啟文只回了一句：「你們說過沒有這條線。」", cut: "沒有回音。情報首長說：「我判斷是中央授權。」信心四成。", none: "沒有人可以問。情報首長說：「我判斷是中央授權。」信心四成。" }[r.line];
  const noted = ["hot", "cold"].includes(r.line);
  const check = !told || (!noted && !tokyo) ? (r.line === "hot" ? "沒有人能告訴你，這句話是不是真的。" : "")
    : !noted ? `${r.tokyo === "slow" ? "東京花了二十分鐘，天還沒亮就回了電話：" : "日本議員佐伯真理直接打給該問的人，十分鐘就有答案："}${r.truth ? "「那艘船是今天傍晚臨時改的班。」多半是下面的人搶功，上面還沒決定要不要認。" : "「那艘船的港務排班，是前天填的。」這件事，中央事前就知道。"}`
    : `${r.tokyo === "slow" ? "東京花了二十分鐘，天還沒亮就回了電話：" : tokyo ? "日本議員佐伯真理直接打給該問的人，十分鐘就有答案：" : "情報首長遞來一張紙："}${r.truth ? "「那艘船是今天傍晚臨時改的班。」這句話多半是真的。" : "「那艘船的港務排班，是前天填的。」臨時起意的人，不會前天排班。"}`;
  const phone = opp ? "" : r.tokyo === "late" ? "\n東京說會有答案，但是要等到天亮以後。這二十分鐘已經用掉了，艇隊少了一段黑夜。"
    : r.ask ? (r.next === "fast" ? "\n佐伯真理的私人電話，還壓在你桌上的玻璃墊底下。" : "\n外交首長：「可以請東京幫忙核對。那邊沒有我們熟的人，要二十分鐘，不一定趕得上天亮。」") : "";
  out.push(`三、這是誰下的令？\n${line}${check}${phone}`);
  const ally = has("provoke") ? "華府的電話通了，對方第一句話是：「你們做了什麼？」" : has("kept") ? "美國特使韓森打來：「我在你開口之前就先打了。你要我說什麼？」" : has("hedge") ? "華府值班的人說：「我們正在確認事實。」聲明會晚一天。" : "華府的電話通了，值班的人請你們再等一等。";
  const table = opp ? "你凌晨兩點十分到了，外套扣錯一顆。總統府的值班祕書下樓來接你。" : has("table") ? "沈慧如凌晨兩點十分到了，外套扣錯一顆。她把一張摺過很多次的紙放在桌上：「聲明寫好了，只差你怎麼決定。」" : "電視上，兩個黨在同一個畫面裡罵對方。";
  const dulan = !dulanAt(S) ? "" : dulanAt(S) === "former" ? "杜蘭已經不是議長了，她的聲明還是來了，只是沒有人轉播。"
    : `杜蘭的辦公室三點前就發了聲明，比白宮早，也比你早，用詞比你想說的重。${{ thank: "你打電話謝謝她。她說：「我還沒睡。」", wait: "你請她先等一等。她說好，然後問你，要等到幾點。" }[n.dulan] ?? ""}`;
  out.push(`四、誰站在你旁邊？\n${ally}${table}${dulan}`);
  return out.join("\n\n");
}
/** 那一夜來到現場或在電話另一頭的客人（訪客卡用）；選過東京核對才有佐伯真理。 */
export function reefGuests(S, opp) {
  if (!opp && (S.story?.used?.sv_m3_01 ?? 0) > (S.pendingEvent === "sv_m3_01" ? 0 : 1)) return []; // 重演的短版沒有客人
  const r = reefState(S), has = (k) => !!findMark(S, k);
  return [dulanAt(S) === "speaker" && "dulan", !opp && has("table") && "shen",
    (opp ? friendly(S) : r.tokyo && friendly(S)) && "saeki", !["cut", "none"].includes(r.line) && "hong"].filter(Boolean);
}
