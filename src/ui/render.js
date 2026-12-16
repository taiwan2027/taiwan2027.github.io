import { briefView } from "../engine/world.js";
import { rivalIntent } from "../engine/intel.js";
import { revenueRows, fiscView } from "../engine/fiscal.js";
import { country, pollValue, AP_PER_TURN, fiscalFlow, quarterOf, referendumView } from "../engine/index.js";
import { renderCivic } from "./politics-panel.js";
import { militaryPanel } from "./military-panel.js";
import { intelSection } from "./p2-panel.js";
import { groupsHtml, groupIds, tabNote } from "./groups-view.js";
import { mountMap, updateUnits } from "./map.js";
import { PLAYABLE } from "../data/playable.js";
import { UI_TABS } from "../data/ui-groups.js";
import { stampBox } from "./ink.js";
import { mainlineView } from "../engine/mainline.js";
import { spiritsCard, focusLine, supplyCard, allianceCard } from "./hoi-panel.js";
import { warStatusCard, warSummaryCard } from "./war-panel.js";
import { roleOf, roleLabel, styleOf, wartimeView, intelView, warApBonus } from "../engine/index.js";
import { DOCTRINE_MAP, DOCTRINE_DOMAINS, doctrinesFor } from "../data/doctrines.js";
import { DOCTRINE_COOLDOWN, DOCTRINE_CHANGE_AP } from "../engine/index.js";

const $ = (id) => document.getElementById(id);
// 兩岸態度與最近一次回應（前因後果：你的兩岸選擇會改變對岸態度）
const csLine = (S) => {
  const cs = S.crossStrait; if (!cs) return "";
  const mood = cs.attitude >= 65 ? "緩和" : cs.attitude >= 45 ? "觀望" : cs.attitude >= 25 ? "施壓" : "敵對";
  const who = S.player === "china" ? "你的對台態度" : "對岸對你的態度";
  return `<p><span class="tag">兩岸</span> ${who}：${mood}（${cs.attitude}）${cs.response && S.turn - cs.turn <= 1 ? `｜最新回應：${cs.response}` : ""}</p>`;
};
const br = (t) => String(t).replace(/\n/g, "<br>");
const LOG_SHORT = 5;

// 數值列：名稱、數字、斜線陰影的刻度條（像紙本表格上用鉛筆塗的格子）；低於 35 以紅字標示
const stat = (c, label, key) =>
  `<div class="stat${c[key] < 35 ? " low" : ""}"><div class="metric"><span>${label}</span><strong>${c[key]}</strong></div><div class="bar"><span style="width:${c[key]}%"></span></div></div>`;

/** 本季待辦與風險：依急迫程度排序，最多 3 項。 */
function todoItems(S, c, wv) {
  const out = [], ff = fiscalFlow(c);
  if (S.pendingEvent) out.push(["待決", "有一份電報等你批示。"]);
  if (["blockade", "war"].includes(wv.phase)) out.push(["戰時", `${wv.phaseLabel}：補給 ${wv.supply}、民心 ${wv.will}；到「軍事」調度兵力。`]);
  else if (S.tension >= 70) out.push(["風險", `台海緊張 ${S.tension}，封鎖風險升高；可考慮「外交與兩岸」的危機溝通。`]);
  if (c.budget <= 15 || ff.net < -3) out.push(["財政", `財政能力 ${c.budget}、本季淨額 ${ff.net >= 0 ? "+" : ""}${ff.net}；到「內政／財政」處理。`]);
  else { const fv = fiscView(c); if (fv.ratingIndex >= 2 || fv.localDebt >= 60) out.push(["財政", fv.localDebt >= 60 ? `地方債務 ${fv.localDebt}，違約風險升高。` : `信用評等 ${fv.rating}，借款利率 ${Math.round(fv.rate * 1000) / 10}%。`]); }
  if (S.electionIn <= 2) out.push(["選舉", S.player === "china" ? `距離黨內人事檢討 ${S.electionIn} 季。` : `距離全國性選舉 ${S.electionIn} 季。`]);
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
    <tr><td>固定支出</td><td>−${ff.upkeep}</td><td class="small">戰備與社會維持</td></tr><tr><td>利息</td><td>−${ff.interest}</td><td class="small">公債${fv.localDebt ? "與地方債" : ""}</td></tr>
    <tr><th>本季淨額</th><th>${ff.net >= 0 ? "+" : ""}${ff.net}</th><td class="small">財政 ≤ 5 時支持率與穩定下滑</td></tr></table>
    <p class="small">${risk.join("｜")}</p>
    ${pend.length ? `<p class="small">待生效：${pend.join("；")}</p>` : ""}</div>`;
  return groupsHtml(S, ui, groupIds("domestic"), { fiscal: fisc, supply: supplyCard(S) });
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
  $("apHint").textContent = S.ap === 0 && !S.gameOver ? "行動點已用完，請結束本季" : "";
  const sty = styleOf(S);
  $("roleBadge").textContent = (S.player === "taiwan" && roleOf(S) !== "president" ? `台灣・${roleLabel(S)}` : PLAYABLE.find((p) => p.id === S.player)?.title ?? c.name) + (sty && roleOf(S) === "president" ? `｜${sty.title}` : ""); // 角色選定後不能更換
  const sub = document.querySelector(".mast .sub");
  if (sub) sub.firstChild.textContent = sty && roleOf(S) === "president" ? `${sty.title}・季度決策卷宗　` : "國家安全會議・季度決策卷宗　";
  $("countryStats").innerHTML =
    stat(c, "經濟韌性", "gdp") + stat(c, "財政能力", "budget") + stat(c, "社會穩定", "stability") +
    stat({ approval: approvalShown }, "政府支持率（民調）", "approval") + stat(c, "民主／政權合法性", "legitimacy") +
    stat(c, "貿易連結", "trade") + stat(c, "整體戰備", "readiness");

  $("tensionText").textContent = `${S.tension} / 100`;
  $("tensionBar").style.width = S.tension + "%";
  $("tensionBar").parentElement.classList.add("hot");
  $("worldText").textContent = S.world > 70 ? "景氣擴張" : S.world > 45 ? "穩定" : "景氣低迷";
  const wv = wartimeView(S, intelView(S).margin);
  const phaseText = wv.phase === "peace" ? (S.tension < 25 ? "承平・緩和" : S.tension < 50 ? "承平・競爭與施壓" : "承平・緊張升高") : wv.phaseLabel;
  $("crisisText").textContent = phaseText;
  $("crisisText").classList.toggle("down", ["blockade", "war"].includes(wv.phase));
  $("warBox").innerHTML = wv.active ? `<p class="small">補給 ${wv.supply}｜民心 ${wv.will}｜國際支持 ${wv.intl}（完整量表見「總覽」）</p>` : "";
  $("leftSum").textContent = `財政 ${c.budget}｜穩定 ${c.stability}｜支持 ${approvalShown}｜緊張 ${S.tension}｜${phaseText}`; // 手機版收合時的摘要列
  $("nextTurn").disabled = !!S.pendingEvent || !!S.gameOver;

  // 分頁
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.id === ui.tab));
  UI_TABS.forEach(([t]) => ($("tab-" + t).hidden = t !== ui.tab));
  const note = (tab) => { const n = tabNote(S, tab); return n ? `<div class="notice">${n}</div>` : ""; };

  // 總覽：待辦與風險、地圖、戰時量表、國情簡報、國家路線
  mountMap();
  updateUnits(c.units, ui.selectedUnit); // 依經緯度定位，點選行為由 main.js 的 data-act="unit" 事件委派處理
  const todo = todoItems(S, c, wv);
  $("ovTodo").innerHTML = `<div class="card todo"><strong>本季待辦與風險</strong>${todo.length ? todo.map(([k, t]) => `<p><span class="tag">${k}</span>${t}</p>`).join("") : `<p class="small">目前沒有急迫事項。</p>`}</div>`;
  $("ovWar").innerHTML = warSummaryCard(S);
  const b = briefView(S), heads = S.sim?.headlines ?? [];
  $("briefBox").innerHTML = mainlineCard(S) + (heads.length ? `<strong>本季頭條</strong>${heads.map((h) => `<p class="head">${h}</p>`).join("")}` : "") +
    (b ? `<strong>${b.name}國情簡報｜${b.year} 年第 ${b.quarter} 季</strong><table class="fisc">${b.margin ? `<tr><td colspan="3" class="small"><span class="tag">受情報影響</span>信心${b.confidence}，數字誤差約 ±${b.margin}</td></tr>` : ""}${b.stats.map((s) => `<tr><td>${s.label}</td><td>${s.value}</td><td class="${s.delta > 0 ? "up" : s.delta < 0 ? "down" : ""}">${s.delta > 0 ? "▲" : s.delta < 0 ? "▼" : "▬"}${s.delta ? Math.abs(s.delta) : ""}</td></tr>`).join("")}</table>
      <p><span class="tag">受情報影響</span>研判意圖：${rivalIntent(S)}</p>
      ${csLine(S)}
      <p><span class="tag">國策</span> ${focusLine(S)}</p>
      <details${ui.open?.brief_items ? " open" : ""} data-grp="brief_items"><summary class="small">對方動向與各國表態（${b.items.length + b.others.length} 則）</summary>
      ${b.items.map((x) => `<p><span class="tag">${x.kind === "policy" ? "政策" : "發言"}</span>${x.text}</p>`).join("")}
      ${b.others.map((o) => `<p class="small">${o.name}：${o.text}</p>`).join("")}<p class="small">措辭為虛構，不代表真實機關立場。</p></details>` : `<p class="small">第一季結束後送達國情簡報。</p>`);
  const dd = S.doctrine && DOCTRINE_MAP[S.doctrine.id];
  $("ovDoctrine").innerHTML = `<div class="card"><strong>國家路線：${dd ? dd.title : "未選定"}</strong>${dd ? `<p>${Object.entries(DOCTRINE_DOMAINS).map(([k, l]) => `<span class="tag">${l}</span>${dd.tags[k]}`).join("　")}</p>` : ""}
    <p><select id="doctrineSel">${doctrinesFor(S.player).filter((d) => d.id !== dd?.id).map((d) => `<option value="${d.id}">${d.title}</option>`).join("")}</select>
    <button data-act="doctrine">調整路線（${DOCTRINE_CHANGE_AP} 點）</button></p><p class="small">調整代價：合法性 −3、穩定 −1，新路線起始效果只生效一半；兩次調整至少間隔 ${DOCTRINE_COOLDOWN} 季。</p></div>` + spiritsCard(S);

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

/** 主線卡：章節、目標進度、四條主線軸、前情提要、閣員信任度。 */
function mainlineCard(S) {
  const v = mainlineView(S), pct = v.progress == null ? 0 : Math.max(0, Math.min(100, Math.round((v.progress / v.target) * 100)));
  const done = Object.entries(v.results).map(([n, ok]) => `第${n}章${ok ? "✓" : "✗"}`).join("　");
  return `<div class="card"><strong>主線「十年局」第 ${v.chapter} 章：${v.title}</strong>
    <p class="small">${v.goal}${v.path ? `（主路：${v.path}）` : ""}${done ? `｜${done}` : ""}</p>
    ${v.axisLabel ? `<div class="metric"><span>本章目標：${v.axisLabel}累積</span><strong>${v.progress}／${v.target}｜剩 ${v.turnsLeft} 季</strong></div><div class="bar"><span style="width:${pct}%"></span></div>` : ""}
    <p class="small">${v.axes.map((a) => `${a.label} ${a.value}`).join("｜")}</p>
    ${v.recap.length ? `<p class="small"><strong>前情提要</strong></p>${v.recap.map((r) => `<p class="small">${r.text}</p>`).join("")}` : ""}
    ${v.cabinet.length ? `<p class="small">內閣信任度：${v.cabinet.map((m) => `${m.slot}${m.name} ${m.mood}（重${m.axis}）`).join("、")}</p>` : ""}</div>`;
}
