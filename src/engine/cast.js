// 中國開局：會議室裡的人換了，後面的場次就由接手的人說話，不會讓已經離開的人繼續開會。
//   離開有三種：場次裡走的（旗標）、年紀到了（until）、你自己換掉部門主管。只用於中國玩家，不消耗亂數。
import { mem, country, addLog, quarterOf } from "./state.js";
import { ADVISORS, ADVISOR_MAP, SLOTS, slotName } from "../data/advisors.js";

const nowQ = (S) => S.year * 4 + quarterOf(S.month);
/** desk：位子空著時怎麼稱呼；flags：哪些旗標代表人已經不在；away：旗標之後幾季不在；next：場次裡走掉時由誰接部門。 */
export const CAST = {
  qin: { name: "秦衛東", he: "他", slot: "defense", id: "cn_def_qin", desk: "管國防的那一位", away: { cn_qin_rest: 4 } },
  yan: { name: "嚴可欣", he: "她", slot: "foreign", id: "cn_for_yan", desk: "管對台的那一位", flags: ["cn_yan_out", "cn_yan_left"], next: "cn_for_yue" },
  luo: { name: "駱榮華", he: "他", slot: "finance", id: "cn_fin_luo", desk: "管錢的那一位", flags: ["cn_luo_left"], next: "cn_fin_gan" },
  li: { name: "黎正川", he: "他", slot: "intel", id: "cn_int_li", desk: "管情報的那一位" },
  gong: { name: "鞏德全", he: "他", slot: "chief", id: "cn_chf_gong", desk: "管人事的那一位", flags: ["cn_gong_out"], until: 2037 * 4 + 4, next: "cn_chf_bu" },
  nie: { name: "聶立冬", he: "他", desk: "新的記錄員", flags: ["cn_nie_out", "cn_nie_left"] },
};
const left = (S, p) => { const f = mem(S).flags; return !!p.flags?.some((k) => f[k] != null) || (!!p.until && nowQ(S) > p.until); };
const resting = (S, p) => Object.entries(p.away ?? {}).some(([k, n]) => mem(S).flags[k] != null && S.turn - mem(S).flags[k] < n);
/** 這個人現在不在會議室裡。S.cn.cast：開局時五個部門就由這五個人主管（舊存檔沒有這一欄，只看旗標）。 */
export function gone(S, who) {
  const p = CAST[who];
  if (!p || !S.cn) return false;
  return left(S, p) || resting(S, p) || (!!p.slot && !!S.cn.cast && country(S).cabinet?.[p.slot] !== p.id);
}
/** 接手的人怎麼稱呼。人事那個位子的候選人本來就在會議室裡，所以只說職務。 */
function standIn(S, p) {
  const a = p.slot && p.slot !== "chief" && !resting(S, p) ? ADVISOR_MAP[country(S).cabinet?.[p.slot]] : null;
  return a && a.id !== p.id ? { as: a.name, he: a.he ?? "他" } : { as: p.desk, he: p.he };
}
/** 這位人選在場次裡已經離開（退休、被請走），不能再任命。 */
export const leftRoom = (S, id) => !!S.cn && Object.values(CAST).some((p) => p.id === id && left(S, p));
/** 現在要換掉的名字。 */
export const swaps = (S) => (S.cn ? Object.entries(CAST).filter(([k]) => gone(S, k)).map(([who, p]) => ({ who, name: p.name, was: p.he, flags: [...(p.flags ?? []), ...Object.keys(p.away ?? {})], ...standIn(S, p) })) : []);
/** 部門主管（給畫像用）：人不在時，由誰坐在那裡。 */
export const holder = (S, who) => { const p = CAST[who]; return p?.slot && p.slot !== "chief" ? ADVISOR_MAP[country(S).cabinet?.[p.slot]] ?? null : null; };

// 代名詞跟著換：指的是最近一次提到的那個人；選項和結果裡沒有寫名字的，接著內文最後在談的那個人，免得把別人也改了
const OTHER_SHE = /曾月娥|許苡寧|姚桂芬|田靜|單雨|溫季真|林若安|沈慧如|杜蘭|佐伯|陳怡君|太太|媽媽|女兒|奶奶|老太太|婆婆|姐|妹|護士|新娘|姑姑|祁淑蘭|聞若冰/;
const OTHER_HE = /秦衛東|黎正川|鞏德全|駱榮華|聶立冬|周明遠|馮長順|馮小滿|石磊|蘇懷遠|岳志遠|陳阿海|洪啟文|兒子|爸爸|先生|老闆|船長|市長|縣長|老人|士官|將軍|司令|工友|醫生/;
const PEOPLE = [...new Set([...ADVISORS.filter((a) => a.country === "china").map((a) => a.name), ...Object.values(CAST).map((p) => p.name)])].join("|");
/** 沒有名字的人：代名詞也可能是在說他們。 */
const SOMEONE = "一位|那位|這位|(?<!沒)有人|一個人|那個人|的人(?![們口民])|年輕人|孩子|學生|主管|工程師|學者|書記|艦長|教授|校長|老師|記者|特使|警察|代表|翻譯|師傅|收銀員|店長|助產士|會計|調停|衛兵|外婆|孫子|[院校省廠局站隊班連]長|分析官|第[一二三四]個|有一家";
/** 「他們、其他、他國」不是在說這個人。 */
const PRON = { 他: "(?<!其)他(?![們國鄉])", 她: "她(?!們)" };
/** 旁白裡的代名詞，指最近一次提到的人；引號裡的，指前面談到的人，不是正在說話的人（名字後面接「：「」「說」「問」的）。start：這一段開始以前，談的是不是這個人；topic：這一段結束時談的是不是他。 */
export function repron(t, x, start = false) {
  const re = new RegExp(`(${x.as})|(${PEOPLE}|${OTHER_SHE.source}|${OTHER_HE.source}|${SOMEONE})|(「)|(」)|${PRON[x.was]}`, "g");
  let last = start, topic = start, ref = start, quote = false;
  const text = t.replace(re, (m, me, other, open, close, at) => {
    if (me || other) { if (quote) ref = !!me; else { ref = last = !!me; if (!/^(：「|說|問)/.test(t.slice(at + m.length, at + m.length + 2))) topic = last; } }
    else if (open) { quote = true; ref = topic; }
    else if (close) { quote = false; ref = last; }
    else { if (!ref) return m; if (!quote) topic = true; return x.he; }
    return m;
  });
  return { text, topic };
}
const strings = (ev) => [ev.title, ev.text, ...Object.values(ev.briefs ?? {}).filter((t) => typeof t === "string"), ...(ev.textVariants ?? []).map((v) => v.text), ...(ev.again ?? []), ...ev.choices.flatMap((c) => [c.label, c.out, c.requiresText, ...(c.outs ?? []), ...(c.later ?? []).map((l) => l.text), ...(c.random ?? []).map((r) => r.text), ...(c.cases ?? []).flatMap((x) => [x.out, ...(x.later ?? []).map((l) => l.text)])])].filter(Boolean).join("\n");
/** 換名字的函式：f(文字, 這段話的條件, 前一段說到哪裡)。f.end 是這一段結束時，每個被換的人是不是正在被談的那一位，給下一段接著用。 */
function fixer(ev, subs) {
  const all = strings(ev), list = subs.filter((x) => all.includes(x.name) && !(ev.asIs === true || ev.asIs?.includes(x.who)));
  const f = (t, cond = [], from = {}) => {
    f.end = { ...from };
    return t && list.reduce((s, x) => {
      if (JSON.stringify(cond).includes(`"${x.who}"`) || x.flags.some((k) => JSON.stringify(cond).includes(`"${k}"`))) return s;
      const u = s.replaceAll(x.name, x.as).replaceAll(`${x.as}的鉛筆`, `${x.as}的筆`);
      if (x.he === x.was) return u;
      const r = repron(u, x, from[x.who]);
      f.end[x.who] = r.topic;
      return r.text;
    }, t);
  };
  return f;
}
const cache = new WeakMap();
/** 把已經離開的人的名字換成接手的人。條件本身就在講這個人離開的變體與結果，照原文。 */
export function castEvent(S, ev) {
  if (!ev?.choices || !S.cn) return ev;
  const subs = swaps(S);
  if (!subs.length) return ev;
  const key = subs.map((x) => `${x.who}:${x.as}`).join("|");
  if (!cache.has(ev)) cache.set(ev, new Map());
  const box = cache.get(ev);
  if (!box.has(key)) {
    const f = fixer(ev, subs), later = (l, c, from) => l?.map((x) => ({ ...x, text: f(x.text, c, from) }));
    const text = f(ev.text), told = f.end; // 選項接著內文說，結果接著選項說，日後接著結果說
    box.set(key, { ...ev, title: f(ev.title), text, ...(ev.again && { again: ev.again.map((t) => f(t)) }),
      ...(ev.briefs && { briefs: Array.isArray(ev.briefs) ? ev.briefs.map((t) => f(t)) : Object.fromEntries(Object.entries(ev.briefs).map(([y, t]) => [y, typeof t === "string" ? f(t) : t])) }),
      ...(ev.hotBriefs && { hotBriefs: ev.hotBriefs.map((t) => f(t)) }),
      ...(ev.textVariants && { textVariants: ev.textVariants.map((v) => ({ ...v, text: f(v.text, v.if) })) }),
      choices: ev.choices.map((c) => {
        const label = f(c.label, [], told), said = { ...f.end, ...Object.fromEntries(subs.filter((x) => c.label?.includes(x.name)).map((x) => [x.who, true])) }, // 選項點了誰的名，結果就是在說誰
          out = f(c.out, [], said), after = f.end;
        return { ...c, label, out, ...(c.outs && { outs: c.outs.map((t) => f(t, [], said)) }), ...(c.requiresText && { requiresText: f(c.requiresText, [], told) }), ...(c.later && { later: later(c.later, [], after) }),
          ...(c.random && { random: c.random.map((r) => ({ ...r, text: f(r.text, [], after) })) }), ...(c.cases && { cases: c.cases.map((x) => ({ ...x, out: f(x.out, x.if, said), ...(x.later && { later: later(x.later, x.if, after) }) })) }) };
      }) });
  }
  return box.get(key);
}
// 台灣開局：離開職位、或換了位子的人，後面的事不再照舊稱呼。when 什麼時候算；own 不套用的事件，only 只套用的事件；name 換成 as（$1 是前面的「對岸」）；he 接手的人用哪個代名詞，her 整件事都在說這個人；then 是畫像改用誰。
const saw = (...ids) => (S) => ids.some((x) => mem(S).seen[x]);
const from = (y) => (S) => S.year >= y;
/** 對岸主位換了人，坐上去的是不是這一位。 */
const onTop = (who) => (S) => S.story?.seat?.state === "new" && S.story.seat.who === who;
const YAN = { who: "yan", name: /(?<!接替|對岸的)(?:(對岸)?(?:管對台的|發言人))?嚴可欣(?!退休|要退休)/g, as: "$1接替嚴可欣的人", he: "他", her: /^(tk_sign|sv_m4b_01)$/, then: "yue" };
const DESK = /^(tk_|cs_)/; // 坐到桌子對面談的事
const TW_LEFT = [
  { who: "arc_lisa", when: saw("arc_lisa_3", "arc_lisa_4", "arc_lisa_5"), own: /^arc_lisa_/, name: /(?<!接替)(?:美國特使)?(?:莉莎・)?韓森(?!女士|繼任|的回憶錄|要我)/g, as: "新的特使", then: "foreign" },
  { who: "arc_huang", when: saw("arc_huang_4"), own: /^arc_huang_/, name: /(?<!接替|代替|不是)(?:海軍上校)?黃振宇(?:上校)?(?!留下)/g, as: "接替黃振宇的人", then: "defense" },
  { ...YAN, when: (S) => !onTop("yan")(S) && (saw("bj_yan")(S) || from(2040)(S)), own: /^bj_yan$/ },
  { ...YAN, when: onTop("yan"), only: DESK }, // 嚴可欣坐上主位：對台的事由接手的人來談
  { who: "yan", when: onTop("yan"), own: /^(opp_)?cn_h|^(tk_|cs_)/, name: /(對岸)?(?:管對台的|發言人)(?=嚴可欣)/g, as: "$1主位上的", then: "yan_top" },
  { who: "qin", when: onTop("qin"), own: /^(opp_)?cn_h/, name: /(對岸)?管軍隊的(?=秦衛東)/g, as: "$1主位上的" },
  { who: "mango", when: from(2035), own: /^tw_l38_local_campaign$/, name: /(?<!卸任的)芒果縣長/g, as: "卸任的芒果縣長", then: "mango_old" }, // 縣市長連選得連任一次：2026 年底就職，做到 2034 年底
  { who: "pei", when: from(2035), name: /(?:縣長)?裴敬遠/g, as: "縣長" },
];
const twLeft = (S, id = "") => (S.player === "taiwan" ? TW_LEFT.filter((p) => !p.own?.test(id) && (!p.only || p.only.test(id)) && p.when(S)) : []);
/** 換名字；接手的人代名詞不同，這段話裡也沒有別的女士，「她」就跟著換。 */
function twSwap(t, p, id) {
  const s = t.replace(p.name, p.as);
  return p.he && (s !== t || p.her?.test(id)) && !OTHER_SHE.test(s) ? s.replace(/她(?!們)/g, p.he) : s;
}
/** 一句話裡的名字（日後回收時，人可能已經換了）。id 是這句話出自哪一件事。 */
export const castText = (S, t, id) => (!t ? t : S.cn ? swaps(S).reduce((s, x) => s.replaceAll(x.name, x.as), t) : twLeft(S, id).reduce((s, p) => twSwap(s, p, id), t));
/** 主線點名的主管：排好以後人才離開的，改指接手的人；還沒有人接，就只說職務（id 是 null）。 */
export function focusNow(S) {
  const f = S.main?.focus;
  if (!f || !S.cn) return f ?? null;
  const name = castText(S, f.name), id = country(S).cabinet?.[f.slot];
  return name === f.name ? f : { ...f, id: ADVISOR_MAP[id]?.name === name ? id : null, name };
}
/** 台灣開局：這個人已經離開，畫像改用誰（沒有離開就回傳原來的人）。 */
export const faceOf = (S, who, id) => twLeft(S, id).find((p) => p.who === who)?.then ?? who;

/** 開局：五個部門由會議室裡的五個人主管。 */
export function initCast(S) {
  const c = country(S);
  if (!c.cabinet) return;
  for (const p of Object.values(CAST)) if (p.slot) c.cabinet[p.slot] = p.id;
  S.cn.cast = 1;
}
const picks = (S, slot) => { const c = country(S); return ADVISORS.filter((a) => a.country === "china" && a.slot === slot && a.id !== c.cabOut?.[slot] && !Object.values(CAST).some((p) => p.id === a.id && left(S, p))).sort((x, y) => y.loyalty - x.loyalty || x.ability - y.ability); };
/** 每季：場次裡走掉的人交出部門；空了一整季還沒有人補的部門，由組織部門補上。 */
export function castTick(S) {
  const c = country(S), s = S.cn;
  if (!s?.cast || !c.cabinet) return;
  for (const p of Object.values(CAST)) {
    if (!p.slot || c.cabinet[p.slot] !== p.id || !left(S, p)) continue;
    c.cabinet[p.slot] = p.next;
    addLog(S, `${p.name}離開會議室，${slotName(S, p.slot)}交給${ADVISOR_MAP[p.next].name}。`);
  }
  s.vacant ??= {};
  for (const slot of Object.keys(SLOTS)) {
    if (c.cabinet[slot]) { delete s.vacant[slot]; continue; }
    if (s.vacant[slot] == null) { s.vacant[slot] = S.turn; continue; }
    const a = picks(S, slot)[0];
    if (!a) continue;
    c.cabinet[slot] = a.id; delete s.vacant[slot];
    addLog(S, `${slotName(S, slot)}空了一季，組織部門讓${a.name}補上。`);
  }
}
