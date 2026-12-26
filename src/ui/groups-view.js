// 依 ui-groups.js 的群組表產生行動清單（可折疊群組、可用在前、「暫不可用」附原因）。
// 只讀引擎檢視；groupView／tabNote 不碰 DOM，可在 node 測試。
import { ACTIONS } from "../data/actions.js";
import { GROUPS, GROUP_MAP } from "../data/ui-groups.js";
import { uiWord } from "../data/ui-china.js";
import { rebuilding, rebuildView, planLine } from "../engine/postwar.js";
import { hintOf } from "../engine/actions.js";
import { actionStatus, actionCost, actionFor, isDiminished, isBoosted, isCostly, partyFits, roleOf, roleLabel } from "../engine/index.js";

// 這個國家／政黨／身分看得到的行動：別名（舊 id）、他國、他黨專屬、限定其他身分的不列；戰時行動不在階段內也不列（非常手段例外，要顯示門檻）
const listed = (S, a) => !a.alias && (!a.countries || a.countries.includes(S.player)) && partyFits(S, a) && (!a.own || a.own === S.caucus?.party) && (!a.roles || a.roles.includes(roleOf(S)))
  && (a.extreme || !a.needPhase || a.needPhase.includes(S.phase ?? "peace"))
  && (!a.rebuild || rebuilding(S))
  && (!a.needFocus || S.focus?.done.includes(a.needFocus)) && (!a.needAdvisor || Object.values(S.countries[S.player].cabinet ?? {}).includes(a.needAdvisor)); // 國策、閣員解鎖的行動：解鎖前不列

/** 身分是否有權執行（不看行動點、冷卻、財政）：用來判斷「本身分無此區」。 */
const permitted = (S, a) => actionStatus({ ...S, ap: 99, cooldowns: {} }, a).ok;

export function groupView(S, gid) {
  const g = { ...GROUP_MAP[gid], label: uiWord(S, "group", gid) ?? GROUP_MAP[gid].label }, acts = ACTIONS.filter((a) => a.group === gid && listed(S, a)).map((a) => actionFor(S, a));
  const avail = [], blocked = [];
  for (const a of acts) { const st = actionStatus(S, a); (st.ok ? avail : blocked).push({ def: a, reason: st.message }); }
  const roleOk = !g.roles || g.roles.includes(roleOf(S));
  const phaseOk = !g.phases || g.phases.includes(S.phase ?? "peace") || avail.length > 0;
  return { group: g, avail, blocked, total: acts.length, visible: acts.length > 0 && roleOk && phaseOk, permitted: acts.some((a) => permitted(S, a)) };
}

/** 分頁沒有任何本身分可執行的行動時，回傳說明文字；否則空字串。 */
export function tabNote(S, tab) {
  const any = GROUPS.filter((g) => g.tab === tab).some((g) => { const v = groupView(S, g.id); return v.visible && v.permitted; });
  return any ? "" : `本身分無此區可執行的行動（${roleLabel(S)}），以下資訊僅供參考。`;
}

const TAG = (a) => (a.decree || a.id.startsWith("war_martial") ? `<span class="tag">憲政</span>` : "") + (a.party || a.own ? "【本黨】" : "");
// 說明只留一行：花費與後果照寫，已達成的門檻和冷卻時間移到滑鼠提示
const brief = (h) => h.split("｜").filter((x, i) => !i || !/^(需|冷卻)/.test(x)).join("｜");
const roleReason = (r) => /沒有「.+」的權限/.test(r ?? "");
const btn = (S, a) => `<button class="act" data-act="action" data-id="${a.id}" title="${hintOf(S, a)}"><span>${TAG(a)}${a.label}</span><small>${brief(hintOf(S, a))}${isDiminished(S, a.id) ? "｜近期用過，效果減半" : ""}${isBoosted(S, a.id) ? "｜路線加成" : isCostly(S, a.id) ? "｜與路線不合" : ""}</small><span class="cost">${actionCost(a, S)} 點</span></button>`;
const off = (S, { def: a, reason }) => `<button class="act" data-id="${a.id}" disabled><span>${TAG(a)}${a.label}</span><small>${reason}</small><span class="cost"></span></button>`;

/** 一個可折疊群組。open 未指定時：第一個群組或本季有新可用行動時展開。extra 放在群組內、行動之前。 */
export function groupHtml(S, gid, { open = false, extra = "" } = {}) {
  const v = groupView(S, gid);
  if (!v.visible) return "";
  const gov = v.blocked.filter((x) => roleReason(x.reason)), rest = v.blocked.filter((x) => !roleReason(x.reason)); // 因身分不能做的，整組只說一次
  return `<details class="grp" data-grp="${gid}"${open ? " open" : ""}><summary>${v.group.label}<span class="cnt">${v.avail.length}/${v.total}</span></summary>${extra}
    ${v.avail.length ? `<div class="actions">${v.avail.map((x) => btn(S, x.def)).join("")}</div>` : ""}
    ${gov.length ? `<p class="small">在野時不能做，由政府決定${gov.length > 4 ? `（${gov.length} 項）` : `：${gov.map((x) => x.def.label).join("、")}`}。</p>` : ""}
    ${rest.length ? `<div class="blocked"><div class="small">暫不可用</div><div class="actions">${rest.map((x) => off(S, x)).join("")}</div></div>` : ""}</details>`;
}

/** 依 ui.open（玩家手動開合）與本季新出現的可用行動決定展開狀態，回傳整個分頁（或政治子頁）的群組 HTML。 */
export function groupsHtml(S, ui, gids, extras = {}, openFirst = true) {
  if (ui.groupTurn !== S.turn) { ui.prevAvail = ui.curAvail ?? null; ui.curAvail = {}; ui.open = {}; ui.groupTurn = S.turn; }
  let first = openFirst;
  return gids.map((gid) => {
    const v = groupView(S, gid);
    if (!v.visible) return "";
    const ids = v.avail.map((x) => x.def.id);
    ui.curAvail[gid] ??= ids;
    const fresh = !!ui.prevAvail && ids.some((id) => !(ui.prevAvail[gid] ?? []).includes(id));
    const html = groupHtml(S, gid, { open: ui.open[gid] ?? (first || fresh), extra: extras[gid] ?? "" });
    first = false;
    return html;
  }).join("");
}

export const groupIds = (tab, page) => GROUPS.filter((g) => g.tab === tab && (!page || g.page === page)).map((g) => g.id);

/** 次要說明收進「看細節」，預設收合（開合狀態也記在 ui.open）。 */
export const more = (ui, key, html, label = "看細節") => `<details class="more small" data-grp="${key}"${ui.open?.[key] ? " open" : ""}><summary>${label}</summary>${html}</details>`;

/** 非行動的資訊區塊也做成可折疊（開合狀態記在 ui.open，與群組同一套）。 */
export const secHtml = (ui, key, title, html, open = false) =>
  `<details class="grp" data-grp="${key}"${(ui.open?.[key] ?? open) ? " open" : ""}><summary>${title}</summary>${html}</details>`;

/** 停火後重建進度：三塊各恢復到戰前的幾成。 */
export const rebuildCard = (S) => { const v = rebuildView(S); return !v ? "" : `<p class="small">恢復到戰前的程度：${v.map((x) => `${x.label} ${x.pct}%（投入 ${x.level}／3）`).join("、")}。投入越多，每季恢復越快。${planLine(S)}</p>`; };
