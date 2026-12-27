// 「政治」分頁：施政與黨務、國會與憲政（國會、行政院長、解散、緊急命令、聯合政府）、選舉與民調（民調、公投）、黨團、非常手段。
// 只讀引擎的檢視函式（civicView／pollView／referendumView）與呼叫引擎動作；本檔不含任何遊戲規則。
import { hintOf } from "../engine/actions.js";
import {
  civicView, pollView, referendumView, appointPremier, dissolveLegislature, issueEmergencyDecree, liftEmergency,
  commissionPoll, proposeReferendum, campaignReferendum, commissionReferendumPoll, setReferendumDayRule,
  PREMIER_STANCES, EMERGENCY_KINDS, extremeBrief, independenceView,
} from "../engine/index.js";
import { POLL_TIERS, PARTIES, REFERENDUM_BY_ID } from "../data/politics.js";
import { partySection } from "./p2-panel.js";
import { groupsHtml, groupView, groupIds, secHtml } from "./groups-view.js";
import { POLITICS_PAGES } from "../data/ui-groups.js";
import { cnUi, uiWord } from "../data/ui-china.js";
import { yearlyCharts, bindYearly } from "./yearlyPoll.js";
import { cabinetPage, focusPage } from "./hoi-panel.js";
import { hoiOp } from "../engine/statecraft.js";
import { country, pollValue, roleOf } from "../engine/index.js";
import { proposeBill, performAction, setIntelAlloc, requirePower } from "../engine/index.js";

const $ = (id) => document.getElementById(id);
const STAGE = { review: "審核中（≤60 日）", signature: "連署中", verify: "戶政查對中", announced: "已公告", voted: "已投票", abandoned: "連署逾期", rejected: "立法院否決" };
const SOURCE = { citizen: "公民提案", executive: "行政院提案", legislature: "立法院提案", defensive: "防禦性公投（總統）" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export const civicState = (ui) => (ui.civic ??= { section: "policy", tier: "standard", refTemplate: "status_quo_reaffirm", refSource: "citizen" });

const bar = (pct, color = "var(--accent)") => `<div class="bar"><span style="width:${Math.max(0, Math.min(100, pct))}%;background:${color}"></span></div>`;

function seatBar(v) {
  const total = v.ly.total, maj = v.ly.majority;
  const segs = v.ly.parties.filter((p) => p.seats > 0)
    .map((p) => `<span class="seg" style="width:${(p.seats / total) * 100}%;background:${p.color}" title="${esc(p.name)} ${p.seats} 席">${p.seats >= 5 ? p.seats : ""}</span>`).join("");
  return `<div class="seatbar">${segs}<i class="majline" style="left:${(maj / total) * 100}%" title="過半 ${maj} 席"></i></div>
    <div class="small">立法院 ${total} 席（區域 73＋原住民 6＋不分區 34）｜過半 ${maj} 席｜虛線＝過半門檻</div>`;
}

// ───────── 憲政運作 ─────────
function govSection(S, ui) {
  const v = civicView(S);
  if (!v.active) return `<div class="card"><p>憲政運作（中華民國憲法增修條文）僅適用於台灣；中國的黨內運作見「施政與黨務」與「非常手段」。</p></div>`;
  const status = [];
  if (v.ly.status === "dissolved") status.push(`<span class="tag warn">立法院已解散，預定 ${v.ly.snap} 改選</span>`);
  if (v.emergency) status.push(`<span class="tag warn">緊急命令${v.emergency.ratified ? "（已追認）" : "（待追認）"}</span>`);
  if (v.martialLaw) status.push(`<span class="tag warn">戒嚴</span>`);
  if (v.recall) status.push(`<span class="tag warn">總統罷免案已成立，等全民投票</span>`);
  if (v.dissolution.open) status.push(`<span class="tag hot">解散窗口開啟中（不信任案通過後十日內）</span>`);
  if (v.ly.pending) status.push(`<span class="tag">新國會二月一日就職</span>`);
  const lv = v.lastVote;
  const pr = v.president, pm = v.premier;
  return `
  <div class="card">
    <strong>國會版圖</strong> ${status.join(" ")}
    ${seatBar(v)}
    <div class="parties">${v.ly.parties.map((p) => `<span><i style="background:${p.color}"></i>${esc(p.name)} <b>${p.seats}</b>${p.id === pr.party ? " （總統所屬）" : ""}<small>對政府立場 ${p.alignment > 0 ? "+" : ""}${p.alignment}</small></span>`).join("")}</div>
    <p>${v.ly.rulingMajority ? "總統所屬政黨在立法院過半。" : "總統所屬政黨<b>未過半</b>（少數政府）：覆議、預算與倒閣都更具變數。"}　本屆立法院為第 ${v.ly.termNo} 屆，任期至 ${v.ly.termEnd}，下次改選 ${v.ly.election}。</p>
    <div class="metric"><span>府會摩擦度</span><strong>${v.friction}</strong></div>${bar(v.friction, v.friction > 65 ? "var(--red)" : "var(--accent)")}
  </div>
  <div class="grid2">
    <div class="card"><strong>總統</strong>
      <p>${esc(pr.partyName)}籍｜第 ${pr.termsServed} 任（連選得連任一次）｜已就職 ${pr.monthsServed} 個月</p>
      <p>任期至 ${pr.termEnd}；總統選舉 ${pr.election}（任滿前三個月內）。</p>
      <p class="small">${pr.recallBarred ? "就職未滿一年，不得罷免。" : pr.recallDone ? "這一任的罷免案已經投過票，沒有通過，不能再提。" : "罷免須全體立委 1/4 提議、2/3 同意，再經選舉人過半投票、有效票過半同意。"}</p>
    </div>
    <div class="card"><strong>行政院長</strong>
      <p>第 ${pm.no} 任（${esc(pm.stanceLabel)}）${pm.vacant ? "｜<b>出缺，副院長暫代</b>" : `｜任職 ${pm.months} 個月`}</p>
      <p class="small">${pm.ncBarred ? `不信任案未通過，${esc(pm.ncBarUntil)}前不得對同一院長再提。` : "由總統任命，不須立法院同意。立法院過半可以倒閣。"}</p>
      <div class="actions">${Object.entries(PREMIER_STANCES).map(([k, s]) => `<button data-pol="appoint" data-id="${k}">任命：${esc(s.label)}<br><span class="small">${esc(s.hint)}</span></button>`).join("")}</div>
    </div>
  </div>
  ${secHtml(ui, "sec_const", "憲政動作（解散、緊急命令）", `<div class="card">
    <div class="actions">
      <button data-pol="dissolve" ${v.dissolution.ok ? "" : "disabled"}>解散立法院<br><span class="small">${v.dissolution.ok ? "不信任案通過後十日內；60 日內改選" : esc(v.dissolution.reason)}</span></button>
      ${v.emergency
        ? `<button data-pol="liftEmergency">解除緊急命令<br><span class="small">恢復一般法律秩序</span></button>`
        : Object.entries(EMERGENCY_KINDS).map(([k, e]) => `<button data-pol="emergency" data-id="${k}">發布緊急命令：${esc(e.label)}<br><span class="small">10 日內提交立法院追認；期間不得解散立法院</span></button>`).join("")}
    </div>
    <p class="small">短期程序在同一季內處理；解散後下一季改選。</p>
  </div>`)}
  ${lv ? `<div class="card"><strong>最近一次表決</strong><p>第 ${lv.turn} 回合｜${esc(lv.label)}：同意 ${lv.yes}／不同意 ${lv.no}${lv.skip ? `／未領票 ${lv.skip}` : ""}（門檻 ${lv.need ?? "—"}）→ ${lv.passed ? "通過" : "未通過"}</p></div>` : ""}
  ${secHtml(ui, "sec_chron", "憲政大事記", `<div class="card">${v.chronicle.length ? v.chronicle.map((c) => `<p class="small">${c.year}/${c.month}　${esc(c.text)}</p>`).join("") : `<p class="small">尚無憲政大事。</p>`}</div>`)}
  <div class="notice">政黨皆為虛構，不預測真實選舉。</div>`;
}

// ───────── 民調 ─────────
function spark(series) {
  if (series.length < 2) return `<svg class="spark" viewBox="0 0 120 34"></svg>`;
  const vals = series.map((e) => e.value), lo = Math.max(0, Math.min(...series.map((e) => e.value - e.margin)) - 2), hi = Math.min(100, Math.max(...series.map((e) => e.value + e.margin)) + 2);
  const x = (i) => (i / (series.length - 1)) * 116 + 2, y = (v) => 32 - ((v - lo) / (hi - lo || 1)) * 30;
  const band = series.map((e, i) => `${x(i).toFixed(1)},${y(e.value + e.margin).toFixed(1)}`).concat(series.map((e, i) => `${x(series.length - 1 - i).toFixed(1)},${y(series[series.length - 1 - i].value - series[series.length - 1 - i].margin).toFixed(1)}`)).join(" ");
  const line = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const dots = series.map((e, i) => (e.kind === "commissioned" ? `<circle cx="${x(i).toFixed(1)}" cy="${y(e.value).toFixed(1)}" r="2.2" class="cdot"/>` : "")).join("");
  return `<svg class="spark" viewBox="0 0 120 34" preserveAspectRatio="none"><polygon points="${band}" class="band"/><polyline points="${line}" class="line"/>${dots}</svg>`;
}

function pollSection(S, st) {
  const U = cnUi(S), rows = pollView(S).map((r) => ({ ...r, label: U?.issue[r.issue] ?? r.label }));
  const tiers = Object.entries(POLL_TIERS).map(([k, t]) => `<label class="tier"><input type="radio" name="tier" data-pol="tier" value="${k}" ${st.tier === k ? "checked" : ""}> ${U?.tiers[k] ?? t.label}（n=${t.n}，財政 −${t.cost}）</label>`).join("");
  const seenGroup = new Set();
  const row = (r, button) => {
    const e = r.entry;
    const arrow = r.trend > 0.25 ? "▲" : r.trend < -0.25 ? "▼" : "▬";
    const cls = r.trend > 0.25 ? "up" : r.trend < -0.25 ? "down" : "";
    const prev = r.series.at(-2), d = prev ? Math.round((e.value - prev.value) * 10) / 10 : null;
    const note = `${e.kind === "commissioned" ? `${U ? "派人去問" : "委託"}・n=${e.n}` : `${U ? "報上來的" : "例行"}・n=${e.n}`}${d == null ? "" : `・較前次 ${d > 0 ? "+" : ""}${d}`}`;
    return `<div class="pollrow"><div><strong>${esc(r.label)}</strong><div class="small">${note}</div></div>
      <div class="val">${e.value}%<small>±${e.margin}</small></div>
      <div class="${cls}">${arrow}</div>${spark(r.series)}${button}</div>`;
  };
  const body = rows.map((r) => {
    if (!r.entry) return "";
    if (!r.group) return row(r, `<button data-pol="poll" data-id="${r.issue}" title="${U ? "派人去問，看原來的數字" : "委託民調以縮小誤差"}">${U ? "派人去問" : "委託調查"}</button>`);
    if (seenGroup.has(r.group)) return "";
    seenGroup.add(r.group);
    if (r.group === "stance") return ""; // 統獨改看上面的年度民意調查
    // 同一群組（統獨三類、政黨支持）一張卡：三段式橫條＋各項數字，一個按鈕一次調查、只花一次費用
    const members = rows.filter((x) => x.group === r.group && x.entry);
    const bar = members.map((m, i) => `<span class="seg seg${i}" style="width:${m.entry.value}%" title="${esc(m.label)} ${m.entry.value}%">${m.entry.value >= 8 ? esc(m.label.replace(/^傾向|^政黨支持：/, "")) : ""}</span>`).join("");
    const title = "政黨支持度（合計 100%）";
    return `<div class="groupcard"><div class="grouphead">${title}<button data-pol="poll" data-id="${r.group}" title="一次調查整組，只花一次費用">委託政黨支持度民調</button></div>
      <div class="segbar">${bar}</div>${members.map((m) => row(m, "")).join("")}</div>`;
  }).join("");
  const yearly = S.player === "taiwan" ? `<div class="card small"><strong>年度民意調查</strong><p>每年第三季自動公布。它影響選舉、談統一的民意代價，以及國會的態度。</p>${yearlyCharts(S)}</div>` : "";
  return `${yearly}<div class="card"><strong>${U?.poll ?? "民調偵測系統"}</strong>
    <p class="small">${U?.pollNote ?? "民調有誤差，不等於真實民意。例行民調免費但較不準；委託民調要花錢，比較準。圖上陰影是誤差範圍，圓點是委託調查。"}</p>
    <div class="tiers">${tiers}</div></div>
    <div class="card pollcard">${body}</div>`;
}

// ───────── 公民投票 ─────────
function refSection(S, st) {
  const v = referendumView(S);
  if (S.player !== "taiwan") return `<div class="card"><p>公民投票機制僅適用於台灣。</p></div>`;
  const tpl = v.templates.find((t) => t.id === st.refTemplate) ?? v.templates[0];
  if (!tpl.sources.includes(st.refSource)) st.refSource = tpl.sources[0];
  const active = v.proposals.filter((p) => !["voted", "abandoned", "rejected"].includes(p.stage));
  const done = v.proposals.filter((p) => ["voted", "abandoned", "rejected"].includes(p.stage));
  const rule = v.dayRule === "legacy_august"
    ? "目前使用「舊制」：每二年 8 月第四個星期六（奇數年 8 月）；僅供比較。"
    : "現行公投法第 23 條：公告成立後 3 個月起至 6 個月內投票；期間內有全國性選舉則同日舉行（憲法複決：公告半年後、三個月內）。";
  const card = (p) => {
    const t = REFERENDUM_BY_ID[p.template];
    const last = p.polls.at(-1);
    const prog = p.stage === "signature" ? `<div class="small">連署進度 ${Math.round(p.signaturePct)}%（需選舉人總數 1.5%）</div>${bar(p.signaturePct)}` : "";
    const when = p.stage === "announced" ? `<div class="small">預定 ${p.monthsToVote} 個月後投票｜宣導 ${p.campaign.count}/4</div>` : "";
    const act = p.stage === "announced"
      ? `<div class="actions"><button data-pol="refCampaign" data-id="${p.id}" data-stance="info">中立資訊宣導</button><button data-pol="refCampaign" data-id="${p.id}" data-stance="for">政府表態支持</button><button data-pol="refCampaign" data-id="${p.id}" data-stance="against">政府表態反對</button><button data-pol="refPoll" data-id="${p.id}">委託民調（同意度）</button></div>` : "";
    return `<div class="card"><strong>${esc(t.title)}</strong> <span class="tag">${esc(SOURCE[p.source])}</span> <span class="tag">${esc(STAGE[p.stage])}</span>
      <p class="small">${esc(t.text)}</p>${prog}${when}
      ${last ? `<p class="small">最近民調：同意 ${last.value}%（±${last.margin}，n=${last.n}）</p>` : ""}${act}</div>`;
  };
  const result = (p) => {
    const r = p.result, t = REFERENDUM_BY_ID[p.template];
    if (!r) return `<div class="card"><strong>${esc(t.title)}</strong> <span class="tag">${esc(STAGE[p.stage])}</span></div>`;
    return `<div class="card"><strong>${esc(t.title)}</strong> <span class="tag ${r.pass ? "ok" : "warn"}">${r.pass ? "通過" : "不通過"}</span>
      <p class="small">投票率 ${r.turnoutPct}%｜同意 ${(r.yes / 10000).toFixed(0)} 萬（占投票權人 ${r.yesPctOfElectorate}%）／不同意 ${(r.no / 10000).toFixed(0)} 萬${r.sameDay ? "｜與全國性選舉同日" : ""}</p>
      ${r.outcomeText ? `<p class="small">${esc(r.outcomeText)}</p>` : ""}</div>`;
  };
  const opts = v.templates.map((t) => `<option value="${t.id}" ${t.id === st.refTemplate ? "selected" : ""}>${esc(t.title)}（${esc(t.kindLabel)}）</option>`).join("");
  const srcOpts = tpl.sources.map((s) => `<option value="${s}" ${s === st.refSource ? "selected" : ""}>${SOURCE[s]}</option>`).join("");
  return `<div class="card"><strong>公民投票</strong>
    <p class="small">${rule}</p>
    <p class="small">同意票要多於不同意票，且達投票權人的 1/4 才通過（修憲與領土變更要過 1/2）。預算、租稅、薪俸、人事不能公投；同一案 2 年內不能重提。</p>
    <label class="small"><input type="checkbox" data-pol="dayRule" ${v.dayRule === "legacy_august" ? "checked" : ""}> 改用舊制投票日（每二年 8 月）</label></div>
  <div class="card"><strong>提出公投案</strong>
    <div class="formrow"><select data-pol="refTemplate">${opts}</select><select data-pol="refSource">${srcOpts}</select><button class="primary" data-pol="refPropose">提出</button></div>
    <p class="small">${esc(tpl.text)}</p>
    <p class="small">類型：${esc(tpl.kindLabel)}｜依據：${esc(tpl.basis)}${tpl.forbidden ? `｜<b>不得提案：${esc(tpl.forbidden.reason)}</b>` : ""}${tpl.locked ? "｜<b>二年內不得重提</b>" : ""}</p>
    <p class="small">國家定位類議題沒有標準答案，後果會反映在緊張度、外交和經濟上。</p></div>
  ${active.length ? active.map(card).join("") : `<div class="card"><p class="small">目前沒有進行中的公投案。公民團體有時會自行發起連署（見事件）。</p></div>`}
  ${done.length ? `<h3>已結案</h3>${done.slice().reverse().map(result).join("")}` : ""}`;
}

// 非常手段：預設收合的朱紅警示框，逐項列出門檻是否已達
function extremeSection(S) {
  const v = groupView(S, "pol_extreme");
  if (!v.total) return `<div class="card"><p class="small">本身分沒有非常手段可選。</p></div>`;
  const met = new Set(v.avail.filter((x) => extremeBrief(S, x.def.id)?.met).map((x) => x.def.id)), ind = independenceView(S);
  const row = (a, ok, reason) => `<div class="exrow"><span class="tag ${met.has(a.id) ? "hot" : ""}">${met.has(a.id) ? "門檻已達" : ok ? "門檻未達" : "現在不能"}</span>
    <button data-act="action" data-id="${a.id}"${ok ? "" : " disabled"}>${esc(a.label)}<br><span class="small">${esc(ok ? hintOf(S, a) : reason)}</span></button></div>`;
  const since = ind ? `<div class="card"><strong>宣布獨立之後：第 ${ind.age} 季</strong><p class="small">滿 ${ind.hold} 季時，這三項都做到才算站穩：</p><table class="fisc chk">${ind.checks.map((x) => `<tr><td>${esc(x.label)}</td><td class="k">${esc(`${x.value}`)}</td><td>${x.need === x.value ? "" : esc(x.need)}</td><td>${x.ok ? "做到了" : "還沒有"}</td></tr>`).join("")}</table><p class="small">修憲案：${ind.vote ? `全民複決${ind.vote.pass ? "通過" : "沒有通過"}` : ind.bill ? (ind.bill.pass ? "立法院已通過，公告中，等全民複決" : "立法院沒有通過") : "還沒有進立法院"}。</p></div>` : "";
  return `${since}<details class="extreme"><summary>非常手段（${met.size}／${v.total} 項已達門檻）</summary>
    <p class="small">這些選項會根本改變局勢，多半不可逆；執行前會再送一次確認公文，上面寫著門檻和機率。</p>
    ${v.avail.map((x) => row(x.def, true)).join("")}${v.blocked.map((x) => row(x.def, false, x.reason)).join("")}</details>`;
}

/** 重畫政治分頁。 */
export function renderCivic(S, ui) {
  const root = $("civicRoot");
  if (!root || ui.tab !== "politics") return; // 分頁沒開時不重畫，省成本
  const st = civicState(ui);
  const pages = POLITICS_PAGES.filter(([k]) => (k !== "caucus" || roleOf(S) === "caucus") && (k !== "extreme" || groupView(S, "pol_extreme").total) && (k !== "congress" || S.player === "taiwan"));
  if (!pages.some(([k]) => k === st.section)) st.section = "policy"; // 舊版子頁名稱或身分改變後回到第一頁
  const nav = pages.map(([k, label]) => `<button role="tab" aria-selected="${st.section === k}" tabindex="${st.section === k ? 0 : -1}" data-pol="section" data-id="${k}">${uiWord(S, "page", k) ?? label}</button>`).join("");
  const ps = partySection(S, st), c = country(S);
  const env = `<div class="card"><strong>政治環境</strong><p>${uiWord(S, "stat", "approval")} ${Math.round(pollValue(S, "govApproval") ?? c.approval)}｜制度合法性 ${c.legitimacy}｜社會穩定 ${c.stability}</p><p>${S.player === "china" ? "距離年底的民主生活會" : "距離下一次全國性選舉"}：${S.electionIn} 季</p></div>`;
  const body = {
    policy: () => env + ps.unity + (groupsHtml(S, ui, groupIds("politics", "policy")) || `<p class="small">${S.player === "china" ? cnUi(S).noParty : "本身分沒有黨務行動。"}</p>`),
    congress: () => govSection(S, ui) + ps.role + ps.bill + groupsHtml(S, ui, groupIds("politics", "congress"), {}, false) + (ps.ideo && secHtml(ui, "sec_ideo", "各黨意識形態", ps.ideo)),
    polls: () => pollSection(S, st) + (S.player === "taiwan" ? secHtml(ui, "sec_ref", "公民投票", refSection(S, st)) : ""),
    caucus: () => groupsHtml(S, ui, groupIds("politics", "caucus")),
    cabinet: () => cabinetPage(S, ui),
    focus: () => focusPage(S, ui),
    extreme: () => extremeSection(S),
  }[st.section]();
  const note = groupIds("politics").some((g) => { const v = groupView(S, g); return v.visible && v.permitted; }) ? "" : `<div class="notice">本身分無此區可執行的行動，以下資訊僅供參考。</div>`;
  root.innerHTML = `${note}<div class="tabs sub" role="tablist" data-tabs="civic">${nav}</div>${body}`;
}

/** 綁定事件。getState：取得目前的 S；handle：main.js 的統一結果處理（提示＋存檔＋重畫）；prompt：顯示待決事件。 */
export function bindCivic({ getState, getUi, handle, prompt }) {
  const root = document; // 政治分頁與情報分頁都用 data-pol
  bindYearly(root);
  const run = (result) => { handle(result); if (getState().pendingEvent) prompt(); };
  root.addEventListener("change", (e) => {
    const el = e.target.closest("[data-pol]");
    if (!el) return;
    const st = civicState(getUi()), S = getState();
    if (el.dataset.pol === "refTemplate") { st.refTemplate = el.value; handle({ ok: true }); }
    else if (el.dataset.pol === "refSource") { st.refSource = el.value; }
    else if (el.dataset.pol === "tier") st.tier = el.value;
    else if (el.dataset.pol === "dayRule") run(setReferendumDayRule(S, el.checked ? "legacy_august" : "law_2025"));
    else if (el.dataset.pol === "bill") { st.bill = el.value; st.clause = 1; handle({ ok: true }); }
    else if (el.dataset.pol === "clause") st.clause = Number(el.value);
    else if (el.dataset.pol === "partner") { st.partner = el.value; handle({ ok: true }); }
    else if (el.dataset.pol === "cabinet") { st.cabinet = Number(el.value); handle({ ok: true }); }
    else if (el.dataset.pol === "term") { st[el.dataset.id] = el.checked; handle({ ok: true }); }
    else if (el.dataset.pol === "alloc") { st.alloc = { ...(st.alloc ?? S.intelAlloc), [el.dataset.id]: Number(el.value) }; handle({ ok: true }); }
  });
  root.addEventListener("click", (e) => {
    const el = e.target.closest("button[data-pol]");
    if (!el || el.disabled) return;
    const S = getState(), st = civicState(getUi()), { pol, id, stance } = el.dataset;
    const need = { appoint: "appoint", dissolve: "appoint", emergency: "emergency", liftEmergency: "emergency", propose: S.role === "caucus" ? null : "bill", coalition: "appoint", allocSave: "intel", refPropose: st.refSource === "executive" || st.refSource === "defensive" ? "policy" : null }[pol];
    if (need) { const pw = requirePower(S, need); if (!pw.ok) return run(pw); }
    if (pol === "section") { st.section = id; handle({ ok: true }); }
    else if (pol === "hoi") run(hoiOp(S, el.dataset.op, id, el.dataset.arg));
    else if (pol === "appoint") run(appointPremier(S, id));
    else if (pol === "dissolve") run(dissolveLegislature(S));
    else if (pol === "emergency") run(issueEmergencyDecree(S, id));
    else if (pol === "liftEmergency") run(liftEmergency(S));
    else if (pol === "poll") run(commissionPoll(S, id, st.tier));
    else if (pol === "refPropose") run(proposeReferendum(S, st.refTemplate, st.refSource));
    else if (pol === "refCampaign") run(campaignReferendum(S, Number(id), stance));
    else if (pol === "refPoll") run(commissionReferendumPoll(S, Number(id), st.tier));
    else if (pol === "propose") run(proposeBill(S, st.bill ?? "defense_special_act", st.clause ?? 1));
    else if (pol === "coalition") run(performAction(S, "coalition_talks", { partner: st.partner ?? document.querySelector("[data-pol=partner]")?.value, cabinet: st.cabinet ?? 1, premier: !!st.premier, platform: !!st.platform, budget: !!st.budget, crossStrait: !!st.crossStrait }));
    else if (pol === "allocSave") { const r = setIntelAlloc(S, st.alloc ?? S.intelAlloc); if (r.ok) st.alloc = null; run(r); }
  });
}
