// 人物畫像：程式畫的簡筆肖像（SVG），同一個人每次長得一樣。人物皆為虛構。
// 劇情人物用 CAST 指定外貌；閣員與中國開局的人物在 src/data/looks.js。
import { RIVALS } from "../data/events/rivals.js";
import { ADVISOR_MAP, slotName } from "../data/advisors.js";
import { chainWho } from "../engine/chains.js";
import { faceOf, focusNow, gone, holder, CAST as ROOM } from "../engine/cast.js";
import { presName } from "../engine/oppstory.js";
import { ADVISOR_LOOKS, CN_CAST, CN_NOBODY } from "../data/looks.js";
import { partnerOf } from "../engine/roles.js";

const SKIN = ["#f1c9a5", "#e0b08a", "#c98f66", "#a8714c"];
const HAIR = ["#1d1a18", "#3a2a1e", "#6b4a2e", "#9a9a9a", "#d8d2c4", "#b9853f"];
const SUIT = ["#2b3442", "#3c3a36", "#4a2f2f", "#26403a", "#5a5f68"];

/** 劇情人物：事件 id 前綴 → 名字、身分與外貌。 */
export const CAST = {
  arc_hai: { name: "陳阿海", role: "東嶼漁民", look: { skin: 3, hair: 3, style: "short", age: 2, wear: "work", suit: 3 } },
  arc_lisa: { name: "莉莎・韓森", role: "美國對台特使", look: { skin: 0, hair: 5, style: "bob", age: 1, wear: "suit", suit: 0, glasses: true } },
  arc_zhou: { name: "周明遠", role: "對岸密使", look: { skin: 1, hair: 3, style: "side", age: 2, wear: "mao", suit: 1, glasses: true } },
  arc_lin: { name: "林若安", role: "調查記者", look: { skin: 1, hair: 1, style: "long", age: 0, wear: "casual", suit: 4 } },
  arc_huang: { name: "黃振宇", role: "海軍上校", look: { skin: 2, hair: 0, style: "crew", age: 1, wear: "navy", suit: 0 } },
  arc_chen: { name: "陳立衡", role: "黨內對手", look: { skin: 1, hair: 3, style: "side", age: 2, wear: "suit", suit: 2 } },
};
/** 來作客的人：只在有戲的那一季出現。 */
export const GUESTS = {
  dulan: { name: "凱瑟琳・杜蘭", role: "美國眾議院議長", look: { skin: 0, hair: 3, style: "bob", age: 2, wear: "suit", suit: 2 } },
  shen: { name: "沈慧如", role: "你最大的對手", look: { skin: 1, hair: 0, style: "bob", age: 1, wear: "suit", suit: 3 } },
  saeki: { name: "佐伯真理", role: "日本國會議員", look: { skin: 0, hair: 0, style: "long", age: 1, wear: "suit", suit: 0 } },
  liang: { name: "梁敬堯", role: "晶片公司董事長", look: { skin: 1, hair: 4, style: "side", age: 2, wear: "suit", suit: 4, glasses: true } },
  hong: { name: "洪啟文", role: "在廈門三十年的台商", look: { skin: 2, hair: 3, style: "short", age: 2, wear: "casual", suit: 1 } },
  jiang: { name: "江以寧", role: "白色力量黨創黨祕書長", look: { skin: 1, hair: 3, style: "bob", age: 2, wear: "suit", suit: 4, glasses: true } },
  meng: { name: "孟景川", role: "白色力量黨創黨主席", look: { skin: 1, hair: 3, style: "short", age: 2, wear: "suit", suit: 3, glasses: true } },
  hezx: { name: "賀知行", role: "你們派進內閣的部長", look: { skin: 1, hair: 3, style: "crew", age: 2, wear: "suit", suit: 3, glasses: true } },
  wu: { name: "吳秀琴", role: "一位水兵的母親", look: { skin: 2, hair: 2, style: "bob", age: 2, wear: "casual", suit: 2 } },
};
/** 辦公室裡的人與幾位常客。 */
const STAFF = {
  wen: { name: "溫季真", role: "總統府機要室", look: { skin: 1, hair: 3, style: "bob", age: 2, wear: "suit", suit: 1, glasses: true } },
  chief: { name: "幕僚長", role: "總統府", look: { skin: 1, hair: 1, style: "short", age: 1, wear: "suit", suit: 0 } },
  granary: { name: "倉儲主任", role: "國家儲備", look: { skin: 2, hair: 3, style: "crew", age: 2, wear: "work", suit: 1 } },
  mango: { name: "芒果縣長", role: "農業縣縣長", look: { skin: 3, hair: 0, style: "short", age: 1, wear: "casual", suit: 3 } },
  mango_old: { name: "芒果縣長", role: "卸任了，回去種芒果", look: { skin: 3, hair: 3, style: "short", age: 2, wear: "work", suit: 3 } },
  mango_girl: { name: "芒果縣長的女兒", role: "要選同一個位子", look: { skin: 2, hair: 0, style: "long", age: 0, wear: "casual", suit: 3 } },
  coast: { name: "海巡署長", role: "海巡署", look: { skin: 2, hair: 0, style: "crew", age: 1, wear: "navy", suit: 0 } },
  daughter: { name: "陳怡君", role: "陳阿海的女兒", look: { skin: 2, hair: 0, style: "long", age: 0, wear: "casual", suit: 3 } },
  master: { name: "老師傅", role: "高職夜間班老師", look: { skin: 2, hair: 4, style: "short", age: 2, wear: "work", suit: 1, glasses: true } },
  aunt: { name: "麵店老闆娘", role: "嫁來台灣二十六年", look: { skin: 2, hair: 2, style: "bob", age: 2, wear: "work" } },
  bookshop: { name: "書店老闆", role: "從香港來的", look: { skin: 1, hair: 3, style: "side", age: 1, wear: "casual", suit: 0, glasses: true } },
  yan: { name: "嚴可欣", role: "對岸對台官員", look: { skin: 0, hair: 1, style: "bob", age: 1, wear: "suit", suit: 1 } },
  yan_top: { name: "嚴可欣", role: "對岸主位", look: { skin: 0, hair: 1, style: "bob", age: 1, wear: "suit", suit: 1 } },
  watch: { name: "值班的軍官", role: "代替黃振宇", look: { skin: 1, hair: 0, style: "crew", age: 0, wear: "navy", suit: 0 } }, // 照實報的那一位被調開以後，視訊裡換了人
  yue: { name: "岳志遠", role: "對岸對台官員", look: { skin: 1, hair: 0, style: "side", age: 1, wear: "suit", suit: 0 } }, // 嚴可欣退休以後接位子的人（中國開局同一位）
};
/** 還不知道是誰寫的字條：畫紙，不畫臉。 */
const NOTE = { name: "沒有署名", role: "一張字條", svg: `<svg class="portrait" viewBox="0 0 100 100" width="72" height="72" role="img" aria-label="一張沒有署名的字條"><rect width="100" height="100" fill="#d9d2c3"/><g transform="rotate(-6 50 50)"><rect x="24" y="18" width="52" height="64" fill="#f4f1ea" stroke="#9a9280" stroke-width="1"/><path d="M50 18 V82 M24 50 H76" stroke="#d3cbb8" stroke-width="1.4"/><path d="M31 32 H66 M31 40 H58" stroke="#3a3a3a" stroke-width="2" stroke-linecap="round"/></g></svg>` };
const SLOT = { defense: ["defense", "國防首長"], foreign: ["foreign", "外交首長"], finance: ["finance", "財經首長"], intel: ["intel", "情報首長"], politics: ["chief", "政務首長"] };
/** 在野與戰時場次的客人（其餘寫在事件的 guest 欄）。 */
const GUEST_OF = { sv_speaker_visit: "dulan", sv_speaker_ask: "dulan", opp_m1_speaker: "dulan", arc_zhou_lunch: "hong", opp_m1_zhou: "hong", opp_m1_huang: "wu", opp_m2_06: "saeki", opp_coalition_offer: "shen", opp_m2_pact: "shen", opp_t_2032: "shen", opp_m2_03: "liang" };
const WHO_OF = { ...Object.fromEntries(["h1", "h2", "h3a", "h3b", "h4", "h5", "h6"].map((k) => [`opp_cn_${k}`, "intel"])), opp_m1_hai: "daughter", opp_f_hai: "daughter", opp_m1_lin: "arc_lin", opp_m2_lin: "arc_lin", opp_m1_lisa: "arc_lisa", opp_m2_05: "arc_lisa", opp_m1_mango: "mango", opp_m1_brief: "intel", opp_m0_open: "chief", opp_m3_after: "arc_hai", opp_m2_hai: "arc_hai", opp_f_huang: "arc_huang", opp_coalition_offer: "chief", opp_m2_pact: "chief", opp_m3_reef: "wen", sv_speaker_leak: "arc_lin", sv_m3_evac: "arc_hai", war_sue_call: "yan", war_rival_fracture: "yan", tw_l38_local_campaign: "mango_girl", arc_chen_4b: "arc_chen" };
const country = (S) => S.countries[S.player];
const person = (p, extra = {}) => ({ ...p, svg: portraitSvg(p.look, 72, p.name), ...extra });
const seenOf = (S) => S?.countries?.[S.player]?.mem?.seen ?? {};
/** 沈慧如現在是不是總統（你自己當總統時當然不是）。 */
const shenRules = (S) => !!S?.politics && S.role !== "president" && presName(S) !== "總統";
/** 杜蘭來過，2030 年那次國會改選才說得到她；總統換了人，送椅子和收協議的就不是沈慧如。 */
export const guestOf = (event, S) => {
  const id = event?.id;
  if (id === "sv_us_mid" && !(S?.year === 2030 && seenOf(S).sv_speaker_visit)) return null;
  if ((id === "opp_coalition_offer" || id === "opp_m2_pact") && S?.politics && !shenRules(S)) return null;
  if (id === "case_6") return S?.story?.trial?.result === "keep" ? GUESTS.jiang : GUESTS.meng; // 維持原判：人沒有回來，信是江以寧拿來的
  return GUESTS[event?.guest ?? GUEST_OF[id]] ?? null;
};
/** 客人現在的身分：沈慧如當過總統、洪啟文搬回來以後，名牌要換。 */
const guestRole = (S, g) => g === GUESTS.shen ? (shenRules(S) ? "總統" : S.goals?.party !== "hc" || S.politics?.past?.some((x) => x.party === "ca") ? "前任總統" : g.role) : g === GUESTS.hong && seenOf(S).arc_zhou_5 ? "從廈門搬回來的台商" : g === GUESTS.hezx && !partnerOf(S) ? "剛搬回黨部的前部長" : g.role;

const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const STYLES = ["short", "side", "crew", "bob", "long", "bald"];

/** 閣員的外貌：照名單，沒有寫的依 id 固定。 */
export function advisorLook(id) {
  if (ADVISOR_LOOKS[id]) return ADVISOR_LOOKS[id];
  const h = hash(id);
  return { skin: h % 3, hair: (h >>> 3) % 5, style: STYLES[(h >>> 6) % STYLES.length], age: (h >>> 9) % 3, wear: "suit", suit: (h >>> 11) % SUIT.length, glasses: (h >>> 14) % 3 === 0 };
}

/** 孩子會長大：到了那一年換一張臉和一行小字。 */
const grown = (p, S) => (p.grown && S.year >= p.grown.from ? { role: p.grown.role, look: p.grown.look } : { role: p.role, look: p.look });

/** 中國開局：這個代號現在是誰。人已經不在會議室時，畫接手的人；位子空著就只寫職務。 */
export function cnFace(S, who) {
  const p = CN_CAST[who];
  if (!p) return null;
  if (!ROOM[who] || !gone(S, who)) return { name: p.name, ...grown(p, S), ...(!p.look && { look: advisorLook(p.adv) }) };
  const a = holder(S, who);
  return a && a.id !== p.adv ? { name: a.name, role: p.role, look: advisorLook(a.id) } : { name: ROOM[who].desk, role: p.role, look: CN_NOBODY };
}

function hairPath(style, col) {
  switch (style) {
    case "bald": return `<path d="M27 36 Q26 30 30 28 M73 36 Q74 30 70 28" stroke="${col}" stroke-width="4" fill="none"/>`;
    case "crew": return `<path d="M28 38 Q28 16 50 15 Q72 16 72 38 Q66 26 50 25 Q34 26 28 38Z" fill="${col}"/>`;
    case "side": return `<path d="M27 42 Q24 14 52 13 Q76 15 73 42 Q70 28 60 24 Q44 30 30 30Z" fill="${col}"/>`;
    case "bob": return `<path d="M24 62 Q18 14 50 12 Q82 14 76 62 L70 62 Q72 34 62 26 Q46 32 30 30 Q28 40 30 62Z" fill="${col}"/>`;
    case "long": return `<path d="M22 86 Q14 14 50 11 Q86 14 78 86 L70 86 Q72 36 64 27 Q50 34 32 30 Q28 46 30 86Z" fill="${col}"/>`;
    default: return `<path d="M27 40 Q26 15 50 14 Q74 15 73 40 Q68 27 50 26 Q32 27 27 40Z" fill="${col}"/>`;
  }
}

function clothes(wear, col) {
  const body = `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="${col}"/>`;
  switch (wear) {
    case "work": return `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="#4f6a78"/><path d="M40 70 L50 82 L60 70" stroke="#2c3e48" stroke-width="2" fill="none"/>`;
    case "casual": return `${body}<path d="M38 70 Q50 80 62 70" fill="#e9e4da"/>`;
    case "army": return `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="#4a5638"/><path d="M40 70 L50 84 L60 70Z" fill="#cfd3bd"/><path d="M48 74 L52 74 L53 90 L50 94 L47 90Z" fill="#39432b"/><rect x="17" y="80" width="14" height="5" rx="1" fill="#c9a94a"/><rect x="69" y="80" width="14" height="5" rx="1" fill="#c9a94a"/>`;
    case "white": return `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="#f2f0ea"/><path d="M40 70 L50 86 L60 70" stroke="#9aa3a8" stroke-width="2" fill="none"/><path d="M50 86 L50 100" stroke="#c9cdd0" stroke-width="1.5"/>`;
    case "mao": return `${body}<path d="M42 70 L50 76 L58 70 M50 76 L50 100" stroke="#00000055" stroke-width="2" fill="none"/>`;
    case "navy": return `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="#1d2a44"/><path d="M40 70 L50 84 L60 70Z" fill="#f4f1ea"/><rect x="20" y="84" width="12" height="3" fill="#d8b24a"/><rect x="68" y="84" width="12" height="3" fill="#d8b24a"/>`;
    default: return `${body}<path d="M40 70 L50 86 L60 70Z" fill="#f4f1ea"/><path d="M48 74 L52 74 L53 92 L50 96 L47 92Z" fill="#8a2f2f"/>`;
  }
}

/** 一張肖像的 SVG 字串。size 是像素邊長。 */
export function portraitSvg(look, size = 64, title = "") {
  const skin = SKIN[look.skin] ?? SKIN[0], hair = HAIR[look.hair] ?? HAIR[0];
  const captain = look.cap ? `<path d="M27 32 Q50 15 73 32 L73 35 L27 35Z" fill="#26344f"/><path d="M24 35 Q50 29 76 35 L74 39 Q50 33 26 39Z" fill="#141c2b"/><circle cx="50" cy="27" r="2.6" fill="#d8b24a"/>` : "";
  const tash = look.tash ? `<path d="M41 58.5 Q45 54.5 50 57 Q55 54.5 59 58.5 Q54 60 50 59 Q46 60 41 58.5Z" fill="${hair}"/>` : "";
  const scarf = look.kid ? `<path d="M37 71 Q50 80 63 71 L60 76 L53 80 L57 94 L50 87 L43 94 L47 80 L40 76Z" fill="#b3352b"/>` : "";
  const lines = look.age >= 2 ? `<path d="M38 40 Q42 38 46 40 M54 40 Q58 38 62 40" stroke="#00000033" fill="none"/><path d="M36 60 Q40 62 42 60 M58 60 Q60 62 64 60" stroke="#00000033" fill="none"/>` : "";
  const glasses = look.glasses ? `<g stroke="#222" stroke-width="1.6" fill="none"><circle cx="41" cy="46" r="6"/><circle cx="59" cy="46" r="6"/><path d="M47 46 L53 46"/></g>` : "";
  const cap = look.wear === "navy" ? `<path d="M26 30 Q50 14 74 30 L74 34 L26 34Z" fill="#f4f1ea"/><rect x="26" y="32" width="48" height="5" fill="#1d2a44"/><circle cx="50" cy="26" r="3" fill="#d8b24a"/>` : "";
  return `<svg class="portrait" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${title}">
<rect width="100" height="100" fill="#d9d2c3"/>${look.style === "long" ? hairPath("long", hair) : ""}${clothes(look.wear, SUIT[look.suit] ?? SUIT[0])}
<rect x="43" y="58" width="14" height="14" fill="${skin}"/><ellipse cx="50" cy="44" rx="20" ry="24" fill="${skin}"/>
<ellipse cx="29" cy="46" rx="3" ry="5" fill="${skin}"/><ellipse cx="71" cy="46" rx="3" ry="5" fill="${skin}"/>
${look.style === "long" ? `<path d="M30 30 Q50 22 70 30 Q66 24 50 22 Q34 24 30 30Z" fill="${hair}"/>` : hairPath(look.style, hair)}${cap}${captain}${scarf}
<circle cx="41" cy="46" r="2" fill="#222"/><circle cx="59" cy="46" r="2" fill="#222"/>
<path d="M38 39 L44 38 M56 38 L62 39" stroke="${hair === HAIR[4] ? "#888" : hair}" stroke-width="2"/>
<path d="M50 48 L48 55 L51 55" stroke="#00000044" fill="none"/><path d="M44 61 Q50 64 56 61" stroke="#7a3b33" stroke-width="1.6" fill="none"/>
${tash}${lines}${glasses}</svg>`;
}

/** 中國開局：被點名的部門主管、會議室的人或老百姓；兩個人真的碰面的場次，兩張一起畫。 */
function cnPerson(event, S) {
  const a = ADVISOR_MAP[/^cab_/.test(event.id) ? focusNow(S)?.id : null];
  if (a) return person({ name: a.name, role: slotName(S, a.slot), look: advisorLook(a.id) });
  const p = cnFace(S, event.who), g = cnFace(S, event.guest);
  if (p && g && event.cn?.people) return { name: `${p.name}、${g.name}`, role: `${p.role}；${g.role}`, svg: portraitSvg(p.look, 72, p.name) + portraitSvg(g.look, 72, g.name) };
  return g ?? p ? person(g ?? p) : null;
}
/** 事件要配的人物：劇情人物，或被點名的閣員。沒有就回傳 null。 */
export function eventPerson(event, S) {
  if (S.player === "china") return cnPerson(event, S);
  const guest = guestOf(event, S), who = faceOf(S, event.id === "case_4" && S.role === "caucus" ? "chief" : event.who ?? WHO_OF[event.id] ?? chainWho(S, event), event.id); // 人已經離開就換接手的部門；溫季真只在總統身邊
  if (guest) return person(guest, { role: `訪客｜${guestRole(S, guest)}` });
  if (who === "arc_huang" && ["sv_m2_01", "sv_m3_01"].includes(event.id) && seenOf(S).arc_huang_2?.choice === 1) return person(STAFF.watch);
  if (who === "note") return NOTE;
  if (who === "chief" && S.role === "caucus") return person(STAFF.chief, { role: "黨主席辦公室" }); // 在野時幕僚長是黨部的人
  if (who === "arc_lisa" && event.id !== "arc_lisa_3" && ["arc_lisa_3", "arc_lisa_5"].some((id) => S.countries[S.player]?.mem?.seen?.[id])) return person(CAST.arc_lisa, { role: "前任美國對台特使" });
  const rival = who === "arc_chen" || event.id.startsWith("arc_chen_") ? RIVALS[S.goals?.party] : null; // 藍、白的黨內對手是自己黨的人
  if (rival) return person({ name: rival.name, role: rival.role, look: rival.look });
  const far = who?.startsWith("cn_") ? CN_CAST[who.slice(3)] : null; // 對岸的老百姓：兩邊看到的是同一張臉
  if (far) return person({ ...far, ...grown(far, S) });
  const pair = event.with && CN_CAST[event.with.slice(3)], me = CAST[who] ?? STAFF[who];
  if (pair && me) { const o = { ...pair, ...event.as }; return { name: `${me.name}、${o.name}`, role: `${me.role}；${o.role}`, svg: portraitSvg(me.look, 72, me.name) + portraitSvg(o.look, 72, o.name) }; }
  if (me) return person(me);
  if (SLOT[who]) { const a = ADVISOR_MAP[S.countries[S.player]?.cabinet?.[SLOT[who][0]]]; if (a && S.role !== "caucus") return person({ name: a.name, role: SLOT[who][1], look: advisorLook(a.id) }); }
  const key = Object.keys(CAST).find((k) => event.id.startsWith(k + "_"));
  if (key) return { ...CAST[key], svg: portraitSvg(CAST[key].look, 72, CAST[key].name) };
  const c = S.countries[S.player];
  const id = event.id === "adv_leak" ? c?.cabinet?.[c.leaker] : /^(cab_|party_cab_)/.test(event.id) ? S.main?.focus?.id : null;
  const a = id && ADVISOR_MAP[id];
  return a ? { name: a.name, role: `閣員（${a.stance}）`, svg: portraitSvg(advisorLook(a.id), 72, a.name) } : null;
}
