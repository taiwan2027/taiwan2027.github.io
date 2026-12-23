// 人物畫像：程式畫的簡筆肖像（SVG），同一個人每次長得一樣。人物皆為虛構。
// 劇情人物用 CAST 指定外貌；閣員依 id 雜湊決定外貌。
import { RIVALS } from "../data/events/rivals.js";
import { ADVISOR_MAP } from "../data/advisors.js";
import { chainWho } from "../engine/chains.js";

const SKIN = ["#f1c9a5", "#e0b08a", "#c98f66", "#a8714c"];
const HAIR = ["#1d1a18", "#3a2a1e", "#6b4a2e", "#9a9a9a", "#d8d2c4", "#b9853f"];
const SUIT = ["#2b3442", "#3c3a36", "#4a2f2f", "#26403a", "#5a5f68"];

/** 劇情人物：事件 id 前綴 → 名字、身分與外貌。 */
export const CAST = {
  arc_hai: { name: "陳阿海", role: "東嶼漁民", look: { skin: 3, hair: 3, style: "short", age: 2, wear: "work", suit: 3 } },
  arc_lisa: { name: "莉莎・韓森", role: "美國對台特使", look: { skin: 0, hair: 5, style: "bob", age: 1, wear: "suit", suit: 0, glasses: true } },
  arc_zhou: { name: "周明遠", role: "對岸密使", look: { skin: 1, hair: 0, style: "side", age: 2, wear: "mao", suit: 1, glasses: true } },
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
  meng: { name: "孟景川", role: "白色力量黨創黨主席", look: { skin: 1, hair: 3, style: "side", age: 2, wear: "suit", suit: 1, glasses: true } },
  wu: { name: "吳秀琴", role: "一位水兵的母親", look: { skin: 2, hair: 2, style: "bob", age: 2, wear: "casual", suit: 2 } },
};
/** 辦公室裡的人與幾位常客。 */
const STAFF = {
  wen: { name: "溫季真", role: "總統府機要室", look: { skin: 1, hair: 3, style: "bob", age: 2, wear: "suit", suit: 1, glasses: true } },
  chief: { name: "幕僚長", role: "總統府", look: { skin: 1, hair: 1, style: "short", age: 1, wear: "suit", suit: 0 } },
  granary: { name: "倉儲主任", role: "國家儲備", look: { skin: 2, hair: 3, style: "crew", age: 2, wear: "work", suit: 1 } },
  mango: { name: "芒果縣長", role: "農業縣縣長", look: { skin: 3, hair: 0, style: "short", age: 1, wear: "casual", suit: 3 } },
  coast: { name: "海巡署長", role: "海巡署", look: { skin: 2, hair: 0, style: "crew", age: 1, wear: "navy", suit: 0 } },
  daughter: { name: "陳怡君", role: "陳阿海的女兒", look: { skin: 2, hair: 0, style: "long", age: 0, wear: "casual", suit: 3 } },
  master: { name: "老師傅", role: "高職夜間班老師", look: { skin: 2, hair: 4, style: "short", age: 2, wear: "work", suit: 1, glasses: true } },
  yan: { name: "嚴可欣", role: "對岸對台官員", look: { skin: 0, hair: 1, style: "bob", age: 1, wear: "suit", suit: 1 } },
};
const SLOT = { defense: ["defense", "國防首長"], foreign: ["foreign", "外交首長"], finance: ["finance", "財經首長"], intel: ["intel", "情報首長"], politics: ["chief", "政務首長"] };
/** 在野與戰時場次的客人（其餘寫在事件的 guest 欄）。 */
const GUEST_OF = { sv_speaker_visit: "dulan", sv_speaker_ask: "dulan", opp_m1_speaker: "dulan", arc_zhou_lunch: "hong", opp_m1_zhou: "hong", opp_m1_huang: "wu", opp_f_huang: "wu", opp_m2_06: "saeki", opp_coalition_offer: "shen", opp_m2_pact: "shen", opp_m2_03: "liang" };
const WHO_OF = { ...Object.fromEntries(["h1", "h2", "h3a", "h3b", "h4", "h5", "h6"].map((k) => [`opp_cn_${k}`, "intel"])), opp_m1_hai: "daughter", opp_f_hai: "daughter", opp_m1_lin: "arc_lin", opp_m2_lin: "arc_lin", opp_m1_lisa: "arc_lisa", opp_m2_05: "arc_lisa", opp_m1_mango: "mango", opp_m1_brief: "intel", opp_m0_open: "chief", opp_m3_after: "arc_hai", opp_m2_hai: "arc_hai", opp_m3_reef: "wen", sv_speaker_leak: "arc_lin", sv_m3_evac: "arc_hai", war_sue_call: "yan", war_rival_fracture: "yan", tw_l38_local_campaign: "mango", arc_chen_4b: "arc_chen" };
const person = (p, extra = {}) => ({ ...p, svg: portraitSvg(p.look, 72, p.name), ...extra });
/** 杜蘭只在 2030 年那次國會改選來，之後的期中選舉沒有她。 */
export const guestOf = (event, S) => event?.id === "sv_us_mid" && S?.year !== 2030 ? null : event?.id === "case_6" && S?.story?.trial?.result !== "keep" ? GUESTS.meng : GUESTS[event?.guest ?? GUEST_OF[event?.id]] ?? null;

const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const STYLES = ["short", "side", "crew", "bob", "long", "bald"];

/** 閣員的外貌（依 id 固定）。 */
export function advisorLook(id) {
  const h = hash(id);
  return { skin: h % 3, hair: (h >> 3) % 5, style: STYLES[(h >> 6) % STYLES.length], age: (h >> 9) % 3, wear: "suit", suit: (h >> 11) % SUIT.length, glasses: (h >> 14) % 3 === 0 };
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
    case "mao": return `${body}<path d="M42 70 L50 76 L58 70 M50 76 L50 100" stroke="#00000055" stroke-width="2" fill="none"/>`;
    case "navy": return `<path d="M10 100 Q12 74 36 70 L64 70 Q88 74 90 100Z" fill="#1d2a44"/><path d="M40 70 L50 84 L60 70Z" fill="#f4f1ea"/><rect x="20" y="84" width="12" height="3" fill="#d8b24a"/><rect x="68" y="84" width="12" height="3" fill="#d8b24a"/>`;
    default: return `${body}<path d="M40 70 L50 86 L60 70Z" fill="#f4f1ea"/><path d="M48 74 L52 74 L53 92 L50 96 L47 92Z" fill="#8a2f2f"/>`;
  }
}

/** 一張肖像的 SVG 字串。size 是像素邊長。 */
export function portraitSvg(look, size = 64, title = "") {
  const skin = SKIN[look.skin] ?? SKIN[0], hair = HAIR[look.hair] ?? HAIR[0];
  const lines = look.age >= 2 ? `<path d="M38 40 Q42 38 46 40 M54 40 Q58 38 62 40" stroke="#00000033" fill="none"/><path d="M36 60 Q40 62 42 60 M58 60 Q60 62 64 60" stroke="#00000033" fill="none"/>` : "";
  const glasses = look.glasses ? `<g stroke="#222" stroke-width="1.6" fill="none"><circle cx="41" cy="46" r="6"/><circle cx="59" cy="46" r="6"/><path d="M47 46 L53 46"/></g>` : "";
  const cap = look.wear === "navy" ? `<path d="M26 30 Q50 14 74 30 L74 34 L26 34Z" fill="#f4f1ea"/><rect x="26" y="32" width="48" height="5" fill="#1d2a44"/><circle cx="50" cy="26" r="3" fill="#d8b24a"/>` : "";
  return `<svg class="portrait" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${title}">
<rect width="100" height="100" fill="#d9d2c3"/>${look.style === "long" ? hairPath("long", hair) : ""}${clothes(look.wear, SUIT[look.suit] ?? SUIT[0])}
<rect x="43" y="58" width="14" height="14" fill="${skin}"/><ellipse cx="50" cy="44" rx="20" ry="24" fill="${skin}"/>
<ellipse cx="29" cy="46" rx="3" ry="5" fill="${skin}"/><ellipse cx="71" cy="46" rx="3" ry="5" fill="${skin}"/>
${look.style === "long" ? `<path d="M30 30 Q50 22 70 30 Q66 24 50 22 Q34 24 30 30Z" fill="${hair}"/>` : hairPath(look.style, hair)}${cap}
<circle cx="41" cy="46" r="2" fill="#222"/><circle cx="59" cy="46" r="2" fill="#222"/>
<path d="M38 39 L44 38 M56 38 L62 39" stroke="${hair === HAIR[4] ? "#888" : hair}" stroke-width="2"/>
<path d="M50 48 L48 55 L51 55" stroke="#00000044" fill="none"/><path d="M44 61 Q50 64 56 61" stroke="#7a3b33" stroke-width="1.6" fill="none"/>
${lines}${glasses}</svg>`;
}

/** 事件要配的人物：劇情人物，或被點名的閣員。沒有就回傳 null。 */
export function eventPerson(event, S) {
  const guest = guestOf(event, S), who = event.who ?? WHO_OF[event.id] ?? chainWho(S, event);
  if (guest) return person(guest, { role: `訪客｜${guest === GUESTS.shen && S.politics?.presidentParty === "ca" ? "總統" : guest.role}` });
  if (who === "chief" && S.role === "caucus") return person(STAFF.chief, { role: "黨主席辦公室" }); // 在野時幕僚長是黨部的人
  if (who === "arc_lisa" && event.id !== "arc_lisa_3" && ["arc_lisa_3", "arc_lisa_5"].some((id) => S.countries[S.player]?.mem?.seen?.[id])) return person(CAST.arc_lisa, { role: "前任美國對台特使" });
  const rival = who === "arc_chen" || event.id.startsWith("arc_chen_") ? RIVALS[S.goals?.party] : null; // 藍、白的黨內對手是自己黨的人
  if (rival) return person({ name: rival.name, role: rival.role, look: rival.look });
  if (CAST[who] ?? STAFF[who]) return person(CAST[who] ?? STAFF[who]);
  if (SLOT[who]) { const a = ADVISOR_MAP[S.countries[S.player]?.cabinet?.[SLOT[who][0]]]; if (a && S.role !== "caucus") return person({ name: a.name, role: SLOT[who][1], look: advisorLook(a.id) }); }
  const key = Object.keys(CAST).find((k) => event.id.startsWith(k + "_"));
  if (key) return { ...CAST[key], svg: portraitSvg(CAST[key].look, 72, CAST[key].name) };
  const c = S.countries[S.player];
  const id = event.id === "adv_leak" ? c?.cabinet?.[c.leaker] : /^(cab_|party_cab_)/.test(event.id) ? S.main?.focus?.id : null;
  const a = id && ADVISOR_MAP[id];
  return a ? { name: a.name, role: `閣員（${a.stance}）`, svg: portraitSvg(advisorLook(a.id), 72, a.name) } : null;
}
