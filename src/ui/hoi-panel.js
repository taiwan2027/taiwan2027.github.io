// v0.9 大戰略機制的畫面：國家精神（總覽）、法律與閣員（政治分頁子頁）。
// 按鈕一律 data-pol="hoi" data-op=… data-id=… data-arg=…，由 politics-panel.js 的 bindCivic 轉給引擎 hoiOp。
import { stanceView } from "../engine/stance.js";
import { country } from "../engine/index.js";
import { SPIRITS } from "../data/spirits.js";
import { STAT_LABELS, CATEGORY_LABELS } from "../data/labels.js";
import { lawsOf, lawCost } from "../data/laws.js";
import { SLOTS, ADVISOR_MAP, slotName } from "../data/advisors.js";
import { cnUi } from "../data/ui-china.js";
import { portraitSvg, advisorLook } from "./portrait.js";
import { lawStatus, appointStatus, advisorsFor, pcGain, PC_MAX, appointPrice, cabFree, cabinetMissing, cabinetGate, dismissPrice, dismissStatus } from "../engine/statecraft.js";
import { focusStatus, rushStatus, focusTurns, treesFor } from "../engine/focus_tree.js";
import { FOCUS_MAP, FOCUS_RUSH_PC } from "../data/focus_trees.js";
import { supplyView } from "../engine/supply.js";
import { allianceView } from "../engine/alliance.js";
import { more } from "./groups-view.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const sgn = (d) => (d > 0 ? `+${d}` : `${d}`);
const LBL = { gdp: "經濟", budget: "財政", stability: "穩定", approval: "支持率", legitimacy: "合法性", trade: "貿易", readiness: "戰備", tension: "緊張", pc: "政治資本" };
/** 修正來源的一行說明：每季／每年效果、收支 %、事件與行動加成。 */
export function modText(m, S) {
  const name = (k, d) => (k.startsWith("spirit.") ? `${d > 0 ? "取得" : "移除"}「${SPIRITS[k.slice(7)]?.name}」` : k.startsWith("relations.") ? `對${{ usa: "美", japan: "日", china: "中", taiwan: "台" }[k.slice(10)]}關係${sgn(d)}` : `${(S?.player === "china" && k === "approval" ? "民心" : LBL[k]) ?? STAT_LABELS[k] ?? k}${sgn(d)}`);
  const fx = (o) => Object.entries(o ?? {}).map(([k, d]) => name(k, d)).join("、");
  return [m.tick && `每季 ${fx(m.tick)}`, m.every4 && `每年 ${fx(m.every4)}`, m.income && `收入 ${sgn(m.income)}%`, m.upkeep && `固定支出 ${sgn(m.upkeep)}%`,
    m.eventMods && `事件：${Object.entries(m.eventMods).map(([k, v]) => `${CATEGORY_LABELS[k] ?? k}${v > 1 ? "↑" : "↓"}`).join("、")}`, m.boost?.length && `強化 ${m.boost.length} 類行動`].filter(Boolean).join("｜") || "沒有加減";
}
const btn = (op, id, arg, label, st) => `<button data-pol="hoi" data-op="${op}" data-id="${id}"${arg != null ? ` data-arg="${arg}"` : ""}${st.ok ? "" : ` disabled title="${esc(st.message)}"`}>${label}</button>`;

/** 總覽：政治資本與國家精神。 */
export function spiritsCard(S, ui) {
  const c = country(S); if (!c.spirits) return "";
  const rows = c.spirits.map((s) => { const d = SPIRITS[s.id]; return `<tr><td>${d.name}</td><td class="small">${s.until ? `剩 ${s.until - S.turn} 季` : "長期"}</td><td class="small">${esc(d.desc)}<br>${modText(d, S)}</td></tr>`; }).join("");
  return `<div class="card"><strong>政治資本 ${c.pc}／${PC_MAX}（每季 +${pcGain(S, c)}）</strong><p class="small">用來換${S.player === "china" ? "部門主管" : "閣員"}、改法律、加速國策。</p>${more(ui, "spirits", `<table class="fisc">${rows}</table>`, `國家的長期特性（${c.spirits.length}）`)}</div>`;
}

/** 政治分頁「法律與閣員」。 */
export function cabinetPage(S, ui) {
  const c = country(S); if (!c.laws) return "";
  const U = cnUi(S), laws = Object.entries(lawsOf(S)).map(([k, def]) => {
    const cur = c.laws[k];
    const lv = def.levels.map((l, i) => `<span class="${i === cur ? "tag" : "small"}">${l.name}</span>`).join(" → ");
    const cd = (S.hoi.lawCd[k] ?? 0) > S.turn ? `｜冷卻至第 ${S.hoi.lawCd[k]} 回合` : "";
    return `<tr><td>${def.name}</td><td>${lv}<br><span class="small">${esc(def.levels[cur].desc)} ${modText(def.levels[cur], S)}${cd}</span></td><td>
      ${cur > 0 ? btn("law", k, cur - 1, `降為「${def.levels[cur - 1].name}」（${lawCost(cur - 1)}）`, lawStatus(S, k, cur - 1)) : ""}
      ${cur < def.levels.length - 1 ? btn("law", k, cur + 1, `升為「${def.levels[cur + 1].name}」（${lawCost(cur + 1)}）`, lawStatus(S, k, cur + 1)) : ""}</td></tr>`;
  }).join("");
  const pool = advisorsFor(S), miss = cabinetMissing(S), total = Object.keys(SLOTS).length, forming = S.player === "taiwan" && S.role !== "caucus" && (cabFree(S) || miss.length > 0);
  const slots = Object.keys(SLOTS).map((slot) => {
    const name = slotName(S, slot), now = ADVISOR_MAP[c.cabinet[slot]];
    const cands = pool.filter((a) => a.slot === slot).map((a) => `<p class="small advrow">${portraitSvg(advisorLook(a.id), 44, a.name)}<span><strong>${a.name}</strong>（${a.stance}｜能力 ${"★".repeat(a.ability)}｜忠誠 ${"★".repeat(a.loyalty)}）<br>${modText(a, S)}${a.unlock ? "｜解鎖專屬行動" : ""}${a.clash.length ? "｜與部分路線衝突" : ""}
      ${now?.id === a.id ? `<span class="tag">在任</span> ${btn("dismiss", slot, null, dismissPrice(S) ? `免職（${dismissPrice(S)} 政治資本）` : "免職", dismissStatus(S, slot))}` : btn("appoint", a.id, null, `任命（${appointPrice(S, a) ? `${appointPrice(S, a)} 政治資本` : "免費"}）`, appointStatus(S, a.id))}</span></p>`).join("");
    return `<details${(forming ? !now : ui.open?.["cab_" + slot]) ? " open" : ""} data-grp="${forming ? "form" : "cab"}_${slot}"><summary>${now ? portraitSvg(advisorLook(now.id), 22, now.name) : ""} ${name}：${now ? now.name : "出缺"}</summary>${cands}${more(ui, `bio_${slot}`, pool.filter((a) => a.slot === slot).map((a) => `<p class="small">${a.name}：${esc(a.bio)}</p>`).join(""), "人物背景")}</details>`;
  }).join("");
  const lawCard = `<div class="card"><strong>三大法律</strong><p class="small">政治資本 ${c.pc}／${PC_MAX}。${U?.law ?? "一次調一級，之後要等 4 季才能再調；有些級別要立法院過半。"}</p><table class="fisc laws">${laws}</table></div>`;
  const cabCard = `<div class="card" id="cabinetCard"><strong>${U?.cabTitle ?? "內閣與顧問"}${forming ? `（已選 ${total - miss.length}／${total}）` : ""}</strong>${forming ? `<p><span class="tag">${!miss.length ? "已完成" : cabFree(S) ? "組閣中" : "出缺"}</span> ${miss.length ? cabinetGate(S).message : "內閣已經選完，可以結束本季。"}</p>` : ""}<p class="small">${S.player === "taiwan" ? (cabFree(S) ? "這一季任命免費，之後撤換要花政治資本。" : "撤換要花政治資本，補缺免費。") : cabFree(S) ? `<strong>${U.cabFree}</strong>` : ""}${U?.cabHint ?? "立場和國家路線衝突、忠誠又低的閣員，可能請辭或洩密。人物皆為虛構。"}</p>${slots}</div>`;
  return forming ? cabCard + lawCard : lawCard + cabCard; // 組閣期先看到內閣
}

/** 國策進度一行（季簡報、總覽用）。 */
export function focusLine(S) {
  const a = S.focus?.active ?? [];
  return a.length ? a.map((x) => `「${FOCUS_MAP[x.id].name}」剩 ${x.left} 季`).join("、") : "目前沒有推動中的國策";
}

/** 政治分頁「國策」：四棵國策樹，目前路線的那棵預設展開。 */
export function focusPage(S, ui) {
  const st = S.focus; if (!st) return "";
  const c = country(S);
  const row = (f) => {
    const act = st.active.find((x) => x.id === f.id), fs = focusStatus(S, f.id);
    const state = st.done.includes(f.id) ? `<span class="tag">已完成</span>` : act ? `<span class="tag">推動中・剩 ${act.left} 季</span> ${btn("rush", f.id, null, `加速（${FOCUS_RUSH_PC}）`, rushStatus(S, f.id))}`
      : btn("focus", f.id, null, `推動（${focusTurns(S, f.id)} 季）`, fs);
    const gain = [modText({ tick: f.effects }, S).replace("每季 ", "完成時 "), f.spirit && `精神「${SPIRITS[f.spirit].name}」`, f.unlock && "解鎖行動", f.slots && "推動槽 +1", f.excl && `與「${f.excl.map((e) => FOCUS_MAP[e].name).join("、")}」互斥`].filter((x) => x && x !== "—").join("｜");
    return `<tr><td>${f.name}</td><td class="small">${gain}</td><td>${state}</td></tr>`;
  };
  const trees = treesFor(S).map((t) => {
    const key = "focus_" + t.id, open = ui.open?.[key] ?? S.doctrine?.id === t.id, done = t.focuses.filter((f) => st.done.includes(f.id)).length;
    const branches = [-1, 0, 1, 2].map((b) => { const fs = t.focuses.filter((f) => f.branch === b); return `<tr><th colspan="3">${b < 0 ? "起點" : fs[0].branchName}</th></tr>${fs.map(row).join("")}`; }).join("");
    const fit = S.player === "taiwan" ? (t.fit.includes(S.politics?.presidentParty) ? "｜與執政黨風格相合（每項 −1 季）" : t.misfit.includes(S.politics?.presidentParty) ? "｜與執政黨風格不合（每項 +1 季）" : "") : "";
    return `<details${open ? " open" : ""} data-grp="${key}"><summary>${t.title}（${done}／${t.focuses.length}）${S.doctrine?.id === t.id ? "【目前路線】" : "｜非目前路線，每項 +1 季"}${fit}</summary><table class="fisc">${branches}</table></details>`;
  }).join("");
  return `<div class="card"><strong>國策</strong><p class="small">推動槽 ${st.active.length}／${st.slots}｜${focusLine(S)}｜政治資本 ${c.pc}。完成後套用效果、授予國家精神或解鎖行動；可隨時規劃其他路線的國策。</p>${trees}</div>`;
}

/** 內政「補給與能源」：四種庫存、本季變化與進口流量；戰時改由戰時量表結算。 */
export function supplyCard(S) {
  const v = supplyView(S); if (!v) return "";
  const rows = v.rows.map((r) => `<tr><td>${r.name}</td><td>${Math.round(r.v)}</td><td class="small">${v.delta ? `${v.delta[r.k] >= 0 ? "+" : ""}${v.delta[r.k]}／季` : "戰時"}${r.low ? "（偏低）" : ""}</td></tr>`).join("");
  const war = ["blockade", "war"].includes(S.phase);
  return `<div class="card"><table class="fisc">${rows}</table><p class="small">${war ? "封鎖與戰爭期間，庫存跟著戰時量表的「補給」「航道」結算，不重複扣。" : `進口流量 ${v.flow}%（貿易、緊張度、貿易開放法律、制裁、海運量）。`}庫存低於 25 會拖累經濟與穩定，並觸發事件；開戰時的補給季數由庫存換算。</p></div>`;
}

/** 外交與兩岸「承諾與陣營」：美日的承諾強度、條約、軍售、制裁、AI 國策與國內壓力。 */
export function allianceCard(S) {
  const v = allianceView(S); if (!v) return "";
  const cn = S.player === "china";
  const rows = v.map((a) => `<tr><td>${a.name}</td><td>承諾 ${a.commit}</td><td class="small">${cn ? "對台安排" : "條約"}：${a.treaty}｜${cn ? "對台軍售" : "軍售審批"}：${a.arms}${cn ? `｜對你的制裁：${a.sanction}` : ""}<br>政策重點：${a.focus}｜國內壓力 ${a.pressure}${a.support ? `｜本次危機：${{ direct: "直接介入", indirect: "間接支援", none: "觀望" }[a.support]}` : ""}</td></tr>`).join("");
  const warn = cn ? "" : stanceView(S)?.warn;
  return `<div class="card"><table class="fisc">${rows}</table>${warn ? `<p class="small"><strong>${warn}</strong></p>` : ""}<p class="small">${cn ? "數字代表美日對台灣的承諾與對你的制裁；承諾越高，封鎖或衝突時越可能出手支援台灣。" : "承諾越高，封鎖或衝突時越可能出手（條約等級越高越可能直接介入）；承諾高又碰上高緊張，盟友會要求你克制；承諾太低會出現被拋棄的焦慮。"}國名與政策為抽象情境。</p></div>`;
}
