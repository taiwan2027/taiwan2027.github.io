import { briefView } from "../engine/world.js";
import { stanceView } from "../engine/stance.js";
import { rivalIntent } from "../engine/intel.js";
import { revenueRows, fiscView } from "../engine/fiscal.js";
import { ACTIONS } from "../data/actions.js";
import { actionStatus } from "../engine/actions.js";
import { country, pollValue, AP_PER_TURN, fiscalFlow, quarterOf, referendumView } from "../engine/index.js";
import { renderCivic } from "./politics-panel.js";
import { militaryPanel } from "./military-panel.js";
import { intelSection } from "./p2-panel.js";
import { groupsHtml, rebuildCard, groupIds, tabNote, more } from "./groups-view.js";
import { mountMap, updateUnits } from "./map.js";
import { PLAYABLE } from "../data/playable.js";
import { UI_TABS } from "../data/ui-groups.js";
import { stampBox } from "./ink.js";
import { mainlineView } from "../engine/mainline.js";
import { keepersView, EVENT_MAP } from "../engine/index.js";
import { CAST, GUESTS, guestOf, portraitSvg, cnFace } from "./portrait.js";
import { cnView } from "../engine/cnstory.js";
import { serialView } from "../engine/serial.js";
import { cnUi, uiWord } from "../data/ui-china.js";
import { CN_CAST } from "../data/looks.js";
import { cabinetGate, cabinetMissing, cabFree } from "../engine/statecraft.js";
import { reefGuests } from "../engine/reef.js";
import { storyView } from "../engine/story.js";
import { spiritsCard, focusLine, supplyCard, allianceCard } from "./hoi-panel.js";
import { warStatusCard, warSummaryCard } from "./war-panel.js";
import { roleOf, roleLabel, styleOf, wartimeView, intelView, warApBonus, goalsView, raceOutlook } from "../engine/index.js";
import { DOCTRINE_MAP, DOCTRINE_DOMAINS, doctrinesFor } from "../data/doctrines.js";
import { DOCTRINE_COOLDOWN, DOCTRINE_CHANGE_AP } from "../engine/index.js";

const $ = (id) => document.getElementById(id);
// 兩岸態度與最近一次回應（前因後果：你的兩岸選擇會改變對岸態度）
const csLine = (S) => {
  const cs = S.crossStrait; if (!cs) return "";
  const hot = { war: "交戰中", blockade: "封鎖中" }[S.phase]; // 圍著、打著的時候，態度的分數沒有意義
  const at = cs.attitude >= 65 ? 0 : cs.attitude >= 45 ? 1 : cs.attitude >= 25 ? 2 : 3, truce = S.wartime?.truceAt != null && S.turn - S.wartime.truceAt < 12; // 停火三年內，分數再高也只是停火以後的樣子
  const mood = (truce ? ["停火以後，肯談", "停火以後，還在觀望", "停火以後，仍在施壓", "停火以後，敵意沒有退"] : ["緩和", "觀望", "施壓", "敵對"])[at];
  const who = S.player === "china" ? "你最近對台灣的姿態" : "對岸對你的態度";
  return `<p><span class="tag">兩岸</span> ${who}：${hot ?? `${mood}（${cs.attitude}）`}${cs.response && S.turn - cs.turn <= 1 ? `｜最新回應：${cs.response}` : ""}</p>`;
};
const br = (t) => String(t).replace(/\n/g, "<br>");
const LOG_SHORT = 5;

// 數值列：名稱、數字、斜線陰影的刻度條（像紙本表格上用鉛筆塗的格子）；低於 35 以紅字標示
const stat = (c, label, key) =>
  `<div class="stat${c[key] < 35 ? " low" : ""}"><div class="metric"><span>${label}</span><strong>${c[key]}</strong></div><div class="bar"><span style="width:${c[key]}%"></span></div></div>`;

/** 財政旁邊的明細：這一季每一筆增減，和現在按得下去的補法。 */
function fiscWhy(S, ui) {
  if (S.player !== "taiwan") return "";
  const by = new Map(), sg = (d) => (d > 0 ? `+${d}` : `−${-d}`);
  for (const x of S.fiscLog ?? []) if (x.t === S.turn) by.set(x.label, (by.get(x.label) ?? 0) + x.d);
  const rows = [...by].filter(([, d]) => d).sort((a, b) => a[1] - b[1]), sum = rows.reduce((a, [, d]) => a + d, 0);
  const fix = roleOf(S) === "president" ? ACTIONS.filter((a) => a.group === "fiscal" && a.effects?.budget > 0 && actionStatus(S, a).ok).sort((a, b) => b.effects.budget - a.effects.budget).slice(0, 4).map((a) => `${a.label} +${a.effects.budget}`) : [];
  return `<details class="fiscwhy" data-grp="fiscwhy"${ui.open?.fiscwhy ? " open" : ""}><summary>這一季${sum ? ` ${sg(sum)}` : "沒有增減"}，看明細</summary>
    ${rows.length ? `<table>${rows.map(([l, d]) => `<tr><td>${l}</td><td class="${d < 0 ? "neg" : ""}">${sg(d)}</td></tr>`).join("")}</table>` : ""}
    ${fix.length ? `<p class="small">現在能補：${fix.join("、")}（內政／財政）</p>` : ""}</details>`;
}

/** 本季待辦與風險：依急迫程度排序，最多 3 項。 */
function todoItems(S, c, wv) {
  const out = [], ff = fiscalFlow(c);
  if (S.pendingEvent) out.push(["待決", "有一份電報等你批示。"]);
  if (["blockade", "war"].includes(wv.phase)) out.push(["戰時", `${wv.phaseLabel}${wv.active ? `：補給 ${wv.supply}、民心 ${wv.will}` : ""}；到「軍事」${roleOf(S) === "caucus" ? "看戰況" : "調度兵力"}。`]);
  else if (S.tension >= 70) out.push(["風險", `台海緊張 ${S.tension}，封鎖風險升高；可考慮${S.player === "china" ? "「外交與對台」的熱線與降溫" : "「外交與兩岸」的危機溝通"}。`]);
  if (c.budget <= 15 || ff.net < -3) out.push(["財政", `財政能力 ${c.budget}、本季淨額 ${ff.net >= 0 ? "+" : ""}${ff.net}；到「內政／財政」處理。`]);
  else { const fv = fiscView(c); if (fv.ratingIndex >= 2 || fv.localDebt >= 60) out.push(["財政", fv.localDebt >= 60 ? `地方債務 ${fv.localDebt}，違約風險升高。` : `信用評等 ${fv.rating}，借款利率 ${Math.round(fv.rate * 1000) / 10}%。`]); }
  if (S.electionIn <= 2) out.push(S.player === "china" ? ["人事", `距離年底的民主生活會 ${S.electionIn} 季。`] : ["選舉", `距離全國性選舉 ${S.electionIn} 季。`]);
  const soon = (S.delayed ?? []).filter((d) => d.due - S.turn <= 1);
  if (soon.length) out.push(["到期", `下季生效：${soon.map((d) => d.log).slice(0, 2).join("；")}`]);
  const ref = S.player === "taiwan" ? referendumView(S).proposals.find((p) => p.stage === "announced" && p.monthsToVote != null && p.monthsToVote <= 3) : null;
  if (ref) out.push(["公投", `「${ref.title}」約 ${ref.monthsToVote} 個月後投票。`]);
  if (c.stability < 35) out.push(["風險", `社會穩定 ${c.stability}，偏低。`]);
  return out.slice(0, 3);
}

const domesticHtml = (S, ui, c) => {
  const ff = fiscalFlow(c), fv = fiscView(c), pend = (S.delayed ?? []).map((d) => `${d.due - S.turn} 季後：${d.log}`);
  const rows = revenueRows(c).filter((r) => Math.round(r[2]) > 0);
  const cats = [...new Set(rows.map((r) => r[0]))];
  const rev = cats.map((k) => { const rs = rows.filter((r) => r[0] === k); return `<tr><td>${k}</td><td>${Math.round(rs.reduce((a, r) => a + r[2], 0))}</td><td class="small">${rs.map((r) => `${r[1]} ${Math.round(r[2])}`).join("、")}</td></tr>`; }).join("");
  const risk = [`債務 ${fv.debt}（債務率 ${fv.ratio}%）`, `信用評等 ${fv.rating}（利率 ${Math.round(fv.rate * 1000) / 10}%）`, `稅負感 ${fv.burden}${fv.burden >= 3 ? "（偏高）" : ""}`,
    S.player === "china" ? `地方債務 ${fv.localDebt}${fv.localDebt >= 60 ? "（高風險）" : ""}` : "", `所得與營業稅以外最大來源「${fv.depName}」占 ${fv.dependency}%`,
    fv.special ? `特別稅剩 ${fv.special} 季` : "", fv.swap ? `互換協議剩 ${fv.swap} 季` : ""].filter(Boolean);
  const fisc = `<div class="card"><table class="fisc"><tr><th colspan="3">收入 ${ff.income}</th></tr>${rev}
    <tr><td>固定支出</td><td>${ff.upkeep ? `−${ff.upkeep}` : 0}</td><td class="small">戰備與社會維持</td></tr><tr><td>利息</td><td>${ff.interest ? `−${ff.interest}` : 0}</td><td class="small">公債${fv.localDebt ? "與地方債" : ""}</td></tr>
    <tr><th>本季淨額</th><th>${ff.net >= 0 ? "+" : ""}${ff.net}</th><td class="small">財政 ≤ 5 時${uiWord(S, "approval", null) ?? "支持率"}與穩定下滑</td></tr></table>
    <p class="small">${risk.join("｜")}</p>
    ${pend.length ? `<p class="small">待生效：${pend.join("；")}</p>` : ""}</div>`;
  return groupsHtml(S, ui, groupIds("domestic"), { rebuild: rebuildCard(S), fiscal: fisc, supply: supplyCard(S) });
};

const foreignHtml = (S, ui, c) =>
  `<div class="card"><strong>主要雙邊關係</strong><p>${Object.entries(c.relations).map(([k, v]) => `${S.countries[k].name} ${v}`).join("｜")}｜貿易連結 ${c.trade}</p>${csLine(S)}</div>` +
  groupsHtml(S, ui, groupIds("foreign"), { alliance: allianceCard(S) });

const militaryHtml = (S, ui) => {
  const mp = militaryPanel(S, ui), [first, ...rest] = groupIds("military");
  return warStatusCard(S, ui) + `<div class="grid2 top">${groupsHtml(S, ui, [first], { mil_force: mp.overview })}${mp.deploy}</div>` + groupsHtml(S, ui, rest, { mil_procure: mp.procure }, false) + mp.ref;
};

const intelHtml = (S, ui) => {
  const v = intelView(S);
  const cases = S.log.filter((x) => /情報|滲透|反情報|共諜|間諜|投誠|預警|誤判/.test(x)).slice(0, 3);
  const assess = `<div class="card"><strong>評估與案件</strong><p>研判對手意圖：${rivalIntent(S)}（信心${v.confidence}）</p>
    ${cases.length ? cases.map((x) => `<p class="small">${br(x)}</p>`).join("") : `<p class="small">近期沒有情報相關案件。</p>`}</div>`;
  return intelSection(S, ui.civic ??= { section: "policy", tier: "standard", refTemplate: "status_quo_reaffirm", refSource: "citizen" }) + assess + groupsHtml(S, ui, groupIds("intel"));
};

/** 依狀態 S 與純畫面狀態 ui 重畫整個畫面。 */
export function render(S, ui) {
  const c = country(S);
  const approvalShown = Math.round(pollValue(S, "govApproval") ?? c.approval); // 畫面只顯示「民調值」；真實支持率是隱藏的
  const apMax = AP_PER_TURN + warApBonus(S);

  $("turnLabel").innerHTML = `<b>${S.year} 年第 ${quarterOf(S.month)} 季</b><small>第 ${S.turn} 回合｜行動點數 ${S.ap}/${apMax}</small>`;
  const cab = cabinetGate(S);
  $("apHint").innerHTML = !cab.ok ? `${cabFree(S) ? `還差 ${cabinetMissing(S).length} 位閣員，選完才能結束本季。` : cab.message} <button data-act="cabinet">去選內閣</button>` : S.ap === 0 && !S.gameOver ? "行動點已用完，請結束本季" : "";
  const sty = styleOf(S);
  $("roleBadge").textContent = (S.player === "taiwan" && roleOf(S) !== "president" ? `台灣・${roleLabel(S)}` : PLAYABLE.find((p) => p.id === S.player)?.title ?? c.name) + (sty && roleOf(S) === "president" ? `｜${sty.title}` : ""); // 角色選定後不能更換
  const sub = document.querySelector(".mast .sub");
  if (sub) sub.firstChild.textContent = sty && roleOf(S) === "president" ? `${sty.title}・季度決策卷宗　` : cnUi(S)?.sub ?? "國家安全會議・季度決策卷宗　";
  $("countryStats").innerHTML =
    ["gdp", "budget", "stability", "approval", "legitimacy", "trade", "readiness"].map((k) => stat(k === "approval" ? { approval: approvalShown } : c, uiWord(S, "stat", k), k) + (k === "budget" ? fiscWhy(S, ui) : "")).join("");

  $("tensionText").textContent = `${S.tension} / 100`;
  $("tensionBar").style.width = S.tension + "%";
  $("tensionBar").parentElement.classList.add("hot");
  $("worldText").textContent = S.world > 70 ? "景氣擴張" : S.world > 45 ? "穩定" : "景氣低迷";
  const wv = wartimeView(S, intelView(S).margin);
  const phaseText = wv.phase === "peace" ? (S.tension < 25 ? "承平・緩和" : S.tension < 50 ? "承平・競爭與施壓" : "承平・緊張升高") : wv.phaseLabel;
  $("crisisText").textContent = phaseText;
  $("crisisText").classList.toggle("down", ["blockade", "war"].includes(wv.phase));
  $("warBox").innerHTML = wv.active ? `<p class="small">補給 ${wv.supply}｜民心 ${wv.will}｜國際支持 ${wv.intl}（完整量表見「總覽」）</p>` : "";
  $("leftSum").textContent = `財政 ${c.budget}｜穩定 ${c.stability}｜${uiWord(S, "approval", null) ?? "支持"} ${approvalShown}｜緊張 ${S.tension}｜${phaseText}`; // 手機版收合時的摘要列
  $("nextTurn").disabled = !!S.pendingEvent || !!S.gameOver;

  // 分頁
  document.querySelectorAll("#tabs button").forEach((b) => { b.textContent = uiWord(S, "tabs", b.dataset.id) ?? UI_TABS.find(([t]) => t === b.dataset.id)[1]; const on = b.dataset.id === ui.tab; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  UI_TABS.forEach(([t]) => ($("tab-" + t).hidden = t !== ui.tab));
  const note = (tab) => { const n = tabNote(S, tab); return n ? `<div class="notice">${n}</div>` : ""; };

  // 總覽：待辦與風險、地圖、戰時量表、國情簡報、國家路線
  mountMap();
  updateUnits(c.units, ui.selectedUnit); // 依經緯度定位，點選行為由 main.js 的 data-act="unit" 事件委派處理
  const todo = todoItems(S, c, wv);
  $("ovTodo").innerHTML = `<div class="toprow"><div class="card todo"><strong>本季待辦與風險</strong>${todo.length ? todo.map(([k, t]) => `<p><span class="tag">${k}</span>${t}</p>`).join("") : `<p class="small">目前沒有急迫事項。</p>`}</div>${farCard(S)}</div>`;
  $("ovWar").innerHTML = warSummaryCard(S);
  const b = briefView(S), heads = S.sim?.headlines ?? [];
  $("briefBox").innerHTML = goalCard(S, ui) + peopleCard(S) + mainlineCard(S, ui) + (heads.length ? `<strong>本季頭條</strong>${heads.map((h) => `<p class="head">${h}</p>`).join("")}` : "") +
    (b ? `<strong>${b.name}國情簡報｜${b.year} 年第 ${b.quarter} 季</strong><table class="fisc">${b.margin ? `<tr><td colspan="3" class="small"><span class="tag">受情報影響</span>信心${b.confidence}，數字誤差約 ±${b.margin}</td></tr>` : ""}${b.stats.map((s) => `<tr><td>${s.label}</td><td>${s.value}</td><td class="${s.delta > 0 ? "up" : s.delta < 0 ? "down" : ""}">${s.delta > 0 ? "▲" : s.delta < 0 ? "▼" : "▬"}${s.delta ? Math.abs(s.delta) : ""}</td></tr>`).join("")}</table>
      <p><span class="tag">受情報影響</span>研判意圖：${rivalIntent(S)}</p>
      ${csLine(S)}
      <p><span class="tag">國策</span> ${focusLine(S)}</p>
      <details${ui.open?.brief_items ? " open" : ""} data-grp="brief_items"><summary class="small">對方動向與各國表態（${b.items.length + b.others.length} 則）</summary>
      ${b.items.map((x) => `<p><span class="tag">${x.kind === "policy" ? "政策" : "發言"}</span>${x.text}</p>`).join("")}
      ${b.others.map((o) => `<p class="small">${o.name}：${o.text}</p>`).join("")}<p class="small">措辭為虛構，不代表真實機關立場。</p></details>` : `<p class="small">第一季結束後送達國情簡報。</p>`);
  const dd = S.doctrine && DOCTRINE_MAP[S.doctrine.id];
  $("ovDoctrine").innerHTML = S.role === "caucus" ? `<div class="card"><strong>國家路線</strong><p class="small">由執政的政府決定。贏得大選就職後，由你選定。</p></div>` + spiritsCard(S, ui) : `<div class="card"><strong>國家路線：${dd ? dd.title : "未選定"}</strong>${dd ? `<p>${Object.entries(DOCTRINE_DOMAINS).map(([k, l]) => `<span class="tag">${l}</span>${dd.tags[k]}`).join("　")}</p>` : ""}
    ${more(ui, "doctrine", `<p><select id="doctrineSel">${doctrinesFor(S.player).filter((d) => d.id !== dd?.id).map((d) => `<option value="${d.id}">${d.title}</option>`).join("")}</select>
    <button data-act="doctrine">調整路線（${DOCTRINE_CHANGE_AP} 點）</button></p><p>代價：合法性 −3、穩定 −1，新路線的起始效果減半；每次至少隔 ${DOCTRINE_COOLDOWN} 季。</p>`, "調整路線")}</div>` + spiritsCard(S, ui);

  // 其他分頁只在開啟時重畫
  if (ui.tab === "domestic") $("domesticRoot").innerHTML = note("domestic") + domesticHtml(S, ui, c);
  if (ui.tab === "foreign") $("foreignRoot").innerHTML = note("foreign") + foreignHtml(S, ui, c);
  if (ui.tab === "military") $("militaryRoot").innerHTML = note("military") + militaryHtml(S, ui);
  if (ui.tab === "intel") $("intelRoot").innerHTML = note("intel") + intelHtml(S, ui);
  renderCivic(S, ui); // 政治分頁（src/ui/politics-panel.js）

  // 右欄：本季電報、會議紀錄（預設最近 5 筆）
  $("eventBox").innerHTML = `<strong>本季情勢</strong><p>${br(S.lastEvent)}</p>`;
  const logs = ui.logAll ? S.log : S.log.slice(0, LOG_SHORT);
  $("log").innerHTML = (logs.map((x) => {
    const [head, ...rest] = String(x).split("｜"); // 紀錄格式「第 N 回合｜內容」：回合放左欄，像會議紀錄的日期欄
    return rest.length ? `<div><time>${head.replace(/第\s*(\d+)\s*回合/, "$1")}</time><span>${br(rest.join("｜"))}</span></div>` : `<div><time></time><span>${br(x)}</span></div>`;
  }).join("") || "<div><time></time><span>尚無會議紀錄。</span></div>") +
    (S.log.length > LOG_SHORT ? `<button class="full" data-act="logmore">${ui.logAll ? "只看最近 5 筆" : `展開全部（${S.log.length} 筆）`}</button>` : "");
  stampBox($("turnStamp"), { seed: S.turn }); // 日期章：每回合換一次筆跡
}

/** 數值走勢圖：每季快照畫成折線（SVG），讓玩家看到哪個數值正在走低。 */
const TREND = [["gdp", "經濟", "#3a7"], ["budget", "財政", "#c93"], ["approval", "支持率", "#47b"], ["stability", "穩定", "#7a5"], ["tension", "緊張度", "#c44"], ["P", "統一壓力", "#a4a"]];
function trendCard(S) {
  const h = (S.history ?? []).slice(-24);
  if (h.length < 3) return "";
  const W = 260, H = 90, x = (i) => (i / (h.length - 1)) * (W - 4) + 2, y = (v) => H - 2 - (Math.max(0, Math.min(100, v)) / 100) * (H - 4);
  const lines = TREND.filter(([k]) => h.some((r) => typeof r[k] === "number")).map(([k, , col]) => `<polyline fill="none" stroke="${col}" stroke-width="1.6" points="${h.map((r, i) => (typeof r[k] === "number" ? `${x(i).toFixed(1)},${y(r[k]).toFixed(1)}` : "")).filter(Boolean).join(" ")}"/>`).join("");
  const legend = TREND.filter(([k]) => typeof h[h.length - 1][k] === "number").map(([k, n, col]) => `<span style="color:${col}">■</span> ${k === "approval" ? uiWord(S, "approval", null) ?? n : n} ${Math.round(h[h.length - 1][k])}`).join("　");
  return `<div class="card"><strong>數值走勢（近 ${h.length} 季）</strong><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="數值走勢圖"><rect width="${W}" height="${H}" fill="none" stroke="currentColor" opacity=".15"/>${lines}</svg><p class="small">${legend}</p></div>`;
}

/** 本黨目標卡：三項目標的進度、難度與專屬失敗警告（台灣）。 */
function goalCard(S, ui) {
  const v = goalsView(S), o = v && !S.politics.president.pending ? raceOutlook(S) : null;
  return v ? `<div class="card" id="goalCard"><strong>${v.title}｜難度 ${v.level}｜${v.rows.filter((r) => r.done).length}／3 項</strong>
    ${v.rows.map((r) => `<p>${r.prov ? "◐" : r.done ? "✓" : r.lost ? "✗" : "○"} ${r.label}${r.prov ? "（暫計）" : ""}<br><span class="small">${r.now}</span></p>`).join("")}
    ${v.ach.length ? `<p><span class="tag">成就</span>${v.ach.join("、")}</p>` : ""}${v.warn ? `<p class="small warnnote">${v.warn}</p>` : ""}
    ${o ? `<p class="small" id="raceOutlook">黨內推估：現在投票，贏得總統大選的機率${o.chance < 0.05 ? "不到 5%" : `約 ${Math.round(o.chance * 20) * 5}%`}。${o.rally >= 1 ? `你領先，${o.rivalName}會動員追回約 ${Math.round(o.rally)} 個百分點。` : "你還落後，先追上支持度。"}</p>` : ""}
    ${more(ui, "goalhow", `${v.rows.filter((r) => !r.done).map((r) => `<p>${r.label}：${r.how}。</p>`).join("")}<p>選舉後結算，達成就永久保留；標「暫計」的到結局才定案。被迫統一、封鎖屈服、政府崩解、戰敗或停止選舉，都不算贏。</p>`, "怎麼達成")}</div>` : "";
}

/** 那一頭：海峽另一邊的人這一季在做什麼；由你上一季的決定帶出來的，註明是哪一件事。 */
function farCard(S) {
  const v = serialView(S);
  return v.length ? `<div class="card" id="farCard"><strong>那一頭</strong>${v.map((x) => `<p><span class="tag">${x.at}</span>${x.text}${x.by ? `<br><span class="small">上一季的〈${x.by}〉，傳到了這裡。</span>` : ""}</p>`).join("")}</div>` : "";
}

/** 固定六位主角各一句話；客人只在有戲的那一季多一張訪客卡。 */
function peopleCard(S) {
  const v = keepersView(S);
  if (!v.length) return "";
  const seen = S.countries[S.player].mem.seen, now = Object.keys(seen).filter((id) => seen[id].turn === S.turn && !seen[id].brief).concat(S.pendingEvent ?? []);
  const reef = now.find((id) => ["sv_m3_01", "opp_m3_reef"].includes(id));
  const guests = [...new Set([...now.map((id) => guestOf(EVENT_MAP[id], S)), ...(reef ? reefGuests(S, reef === "opp_m3_reef").map((k) => GUESTS[k]) : [])].filter(Boolean))];
  if (S.player === "china") return roomCard(S, v, now);
  const cell = (p, line, tag = "") => `<div class="person${tag ? " guest" : ""}">${portraitSvg(p.look, 44, p.name)}<div>${tag ? `<span class="tag">${tag}</span>` : ""}<strong>${p.name}</strong><p class="small">${line}</p></div></div>`;
  return `<div class="card"><strong>走進辦公室的人</strong><div class="people" id="people">${v.map((k) => cell(k.who ?? CAST[k.id], k.line)).join("")}${guests.map((g) => cell(g, g.role, "訪客")).join("")}</div></div>`;
}

/** 中國開局：會議室裡的六個人怎麼看你，和這一季遇到的人（老百姓、對岸的人），最多三位。 */
function roomCard(S, rows, now) {
  const evs = now.map((id) => EVENT_MAP[id]).filter((e) => e?.cn), six = new Set(rows.map((r) => r.id));
  const met = [...new Set(evs.flatMap((e) => [e.who, e.guest]))].filter((w) => CN_CAST[w] && !six.has(w) && w !== "aide").slice(0, 3);
  const cell = (p, line, cls = "", tag = "") => `<div class="person${cls}">${portraitSvg(p.look, 44, p.name)}<div>${tag ? `<span class="tag">${tag}</span>` : ""}<strong>${p.name}</strong><p class="small">${line}</p></div></div>`;
  return `<div class="card"><strong>他們怎麼看你</strong><div class="people" id="people">${rows.map((r) => (r.out ? cell({ ...CN_CAST[r.id], look: CN_CAST[r.id].look ?? cnFace({ ...S, cn: null }, r.id).look }, r.line, " out", "已離開") : cell(cnFace(S, r.id), r.line))).join("")}${met.map((w) => cell(cnFace(S, w), CN_CAST[w].role, " guest", "這一季")).join("")}</div></div>`;
}

/** 中國開局的主線卡：會議室的四章、真話與急迫感、對面由誰執政、前情提要、部門主管。 */
function roomStory(S) {
  const v = mainlineView(S), r = cnView(S), pct = v.progress == null ? 0 : Math.max(0, Math.min(100, Math.round((v.progress / v.target) * 100)));
  const done = Object.entries(v.results).map(([n, ok]) => `第${n}章${ok ? "✓" : "✗"}`).join("　");
  return `<div class="card" id="mainCard"><strong>會議室｜第 ${v.chapter} 章：${v.title}</strong>
    <p class="small">${v.goal}${v.path ? `（選的路：${v.path}）` : ""}${done ? `｜${done}` : ""}</p>
    ${v.axisLabel ? `<div class="metric"><span>本章目標：${v.axisLabel}累積</span><strong>${v.progress}／${v.target}｜剩 ${v.turnsLeft} 季</strong></div><div class="bar"><span style="width:${pct}%"></span></div>` : `<p class="small">到 2040 年底，還有 ${v.turnsLeft} 季。</p>`}
    <div class="metric"><span>聽得到多少真話</span><strong>${r.V}</strong></div><div class="bar"><span style="width:${r.V}%"></span></div><p class="small">${r.vText}。</p>
    <div class="metric"><span>${r.wLabel}</span><strong>${r.W}</strong></div><div class="bar${r.W >= 65 ? " hot" : ""}"><span style="width:${r.W}%"></span></div><p class="small">${r.wText}。</p>
    <p class="small">對面：${r.twText}</p>
    <p class="small">${v.axes.map((a) => `${a.label} ${a.value}`).join("｜")}</p>
    ${v.recap.length ? `<p class="small"><strong>前情提要</strong></p>${v.recap.map((x) => `<p class="small">${x.text}</p>`).join("")}` : ""}
    ${v.cabinet.length ? `<p class="small">部門主管對你的信任：${v.cabinet.map((m) => `${m.name} ${m.mood}`).join("、")}</p>` : ""}</div>`;
}

/** 主線卡：章節、目標進度、四條主線軸、前情提要、閣員信任度。 */
function mainlineCard(S, ui) {
  if (S.story) return storyCard(S, ui) + trendCard(S);
  if (S.player === "china") return roomStory(S) + trendCard(S);
  const v = mainlineView(S), pct = v.progress == null ? 0 : Math.max(0, Math.min(100, Math.round((v.progress / v.target) * 100)));
  const done = Object.entries(v.results).map(([n, ok]) => `第${n}章${ok ? "✓" : "✗"}`).join("　");
  return `<div class="card" id="mainCard"><strong>主線「十年局」第 ${v.chapter} 章：${v.title}</strong>
    <p class="small">${v.goal}${v.path ? `（主路：${v.path}）` : ""}${done ? `｜${done}` : ""}</p>
    ${v.axisLabel ? `<div class="metric"><span>本章目標：${v.axisLabel}累積</span><strong>${v.progress}／${v.target}｜剩 ${v.turnsLeft} 季</strong></div><div class="bar"><span style="width:${pct}%"></span></div>` : ""}
    <p class="small">${v.axes.map((a) => `${a.label} ${a.value}`).join("｜")}</p>
    ${v.recap.length ? `<p class="small"><strong>前情提要</strong></p>${v.recap.map((r) => `<p class="small">${r.text}</p>`).join("")}` : ""}
    ${v.cabinet.length ? `<p class="small">內閣信任度：${v.cabinet.map((m) => `${m.slot}${m.name} ${m.mood}（重${m.axis}）`).join("、")}</p>` : ""}</div>`;
}

/** 對岸怎麼看你：願不願意等、催談壓力、你的姿態，和盟友為什麼在退。 */
function stanceLines(S) {
  const t = stanceView(S); if (!t) return "";
  return `<p class="small"><strong>對岸怎麼看你</strong>：${t.waitText}（${t.toneText}）｜催談壓力 ${t.push}／100</p><p class="small">${t.ruling}</p>`;
}

/** 台灣：主軸 v2 狀態卡（四幕、統一壓力、戰爭窗口、美國、選民）。 */
function storyCard(S, ui) {
  const v = storyView(S), lv = v.levels, cab = mainlineView(S).cabinet;
  const win = v.note ? `<p class="small" id="warWindow">${v.note}</p>`
    : v.ind ? `<p class="small" id="warWindow"><strong>宣布獨立以後</strong>：不必等窗口，每一季都可能動手。開戰機率約 ${Math.round(v.ind.chance * 100)}%／季</p>`
    : v.warWin ? `<p class="small" id="warWindow"><strong>戰爭窗口 ${v.warWin.label}</strong>：${v.warWin.state === "closed" ? "已事前關窗" : `開啟中，開戰機率約 ${Math.round(v.warWin.chance * 100)}%／季`}</p>`
    : v.nextWindow ? `<p class="small" id="warWindow">下一個戰爭窗口：${v.nextWindow.label}（${v.nextWindow.in} 季後）</p>` : "";
  return `<div class="card" id="storyCard"><strong>主軸・${v.actTitle}${v.resolved ? "（化解路線）" : ""}</strong>
    <div class="metric"><span>統一壓力</span><strong>${v.P}／100</strong></div><div class="bar"><span style="width:${v.P}%"></span></div>
    ${v.note ? "" : `<p class="small">越高越容易升級成軍演、封鎖或開戰。</p>`}${win}${stanceView(S)?.warn ? `<p class="small"><strong>${stanceView(S).warn}</strong></p>` : ""}
    <p class="small">韌性 ${lv.R}｜外部支持 ${lv.S}｜兩岸溝通 ${lv.C}｜內部團結 ${lv.U}</p>
    ${more(ui, "story", `<p>對岸急迫感 ${v.W}｜誤判風險 ${v.M}</p>${stanceLines(S)}<p>美國：${v.us.type}${v.us.next ? `（${v.us.next}）` : ""}｜承諾 ${v.us.cred}｜交易要求 ${v.us.deal}｜國內空間 ${v.us.room}</p>
    <p>選民：${v.voters.map((g) => `${g.label} ${g.value}`).join("、")}${v.base.length ? `（基本盤：${v.base.join("、")}）` : ""}</p>
    ${cab.length ? `<p>內閣信任度：${cab.map((m) => `${m.slot}${m.name} ${m.mood}`).join("、")}</p>` : ""}`)}
    ${v.log.length ? v.log.map((t) => `<p class="small">${t.text}</p>`).join("") : ""}</div>`;
}
