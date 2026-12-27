// 戰況面板（v0.10）：階段、戰力與損耗、四量表與趨勢、制空制海等級、戰時指揮、勝負與停火條件、戰爭日誌。
// 國家層級抽象：沒有地圖座標、部署地點、目標或戰術。
import { country, can, roleLabel, wartimeView, intelView } from "../engine/index.js";
import { superiority, warConditions, trendOf, freshLog, commandOptions } from "../engine/warcommand.js";

const opt = (obj, cur, lab = (v) => v.label) => Object.entries(obj).filter(([, v]) => v).map(([k, v]) => `<option value="${k}"${String(cur) === k ? " selected" : ""} title="${v.hint ?? ""}">${lab(v)}</option>`).join("");

/** 完整戰況（軍事分頁最上方）。非戰時回傳空字串。 */
export function warStatusCard(S, ui) {
  const wv = wartimeView(S, intelView(S).margin), w = S.wartime;
  if (!wv.active || !w) return "";
  const c = country(S), sup = superiority(S), margin = intelView(S).margin;
  const units = c.units ?? [], power = units.length ? Math.round(units.reduce((a, u) => a + u.strength, 0) / units.length) : 0;
  const q = S.turn - (S.phaseSince ?? S.turn) + 1, now = freshLog(S), loss = now && w.lastLoss;
  const gauge = (label, key, v, unit = "") => `<tr><td>${label}</td><td><strong>${v}${unit}</strong></td><td class="small">${(now && trendOf(w, key)) || "（下季起顯示趨勢）"}</td></tr>`;
  const { ALERT, DEFENSE, RETAL, SUPPLY_PRI } = commandOptions();
  const cmd = can(S, "military");
  const sel = (name, obj, cur) => cmd ? `<select data-warcmd="${name}">${opt(obj, cur)}</select>` : `${obj[cur]?.label ?? ""}`;
  const conds = warConditions(S, margin).map((r) => `<tr><td><span class="tag">${r.kind}</span></td><td class="small">${r.label}<br>目前：${r.now}${r.gap && !r.met ? `｜${r.gap}` : ""}</td><td class="${r.met ? "up" : r.danger ? "down" : ""}">${r.met ? "已達成" : r.danger ? "危險" : "未達成"}</td></tr>`).join("");
  const journal = (w.journal ?? []).slice().reverse();
  return `<div class="card"><strong>戰況面板｜${wv.phaseLabel}第 ${q} 季</strong>
    <table class="fisc">
      <tr><td>我方整體戰力</td><td><strong>${power}</strong></td><td class="small">戰備 ${c.readiness}${loss ? `｜上季損耗：我方 ${loss.own}、對方 ${loss.enemy}` : ""}</td></tr>
      <tr><td>對方持續力（估計）</td><td><strong>${wv.enemy}</strong></td><td class="small">${now && trendOf(w, "enemy") ? "趨勢 " + trendOf(w, "enemy") : "情報誤差 ±" + margin}</td></tr>
      <tr><td>制空／制海</td><td><strong>${sup.air}／${sup.sea}</strong></td><td class="small">依雙方能力與兵力比重評估的抽象等級</td></tr>
      ${gauge("航道暢通", "lanes", w.lanes)}${gauge("補給", "supply", w.supply, " 季")}${gauge("國際支持", "intl", w.intl)}${gauge("民心士氣", "will", w.will)}
    </table>
    <p class="small">${[wv.martial && "戒嚴中", wv.mobilized && "全民動員", wv.cnEmergency && "緊急狀態"].filter(Boolean).join("・")}</p>
  </div>
  <div class="card"><strong>戰時指揮${cmd ? "（不花行動點，每季可調）" : ""}</strong>
    <table class="fisc">
      <tr><td>戰備等級</td><td>${cmd ? `<select data-warcmd="ready">${ALERT.map((a, i) => a ? `<option value="${i}"${w.ready === i ? " selected" : ""}>${a.label}</option>` : "").join("")}</select>` : ALERT[w.ready]?.label}</td><td class="small">越高損耗越小、越能消耗對方；每季花錢、升級風險↑</td></tr>
      <tr><td>防禦重點</td><td>${sel("defense", DEFENSE, w.defense)}</td><td class="small">${DEFENSE[w.defense]?.hint ?? ""}（抽象類別，不指名地點）</td></tr>
      <tr><td>反擊強度</td><td>${cmd ? `<select data-warcmd="retal">${RETAL.map((r, i) => `<option value="${i}"${w.retal === i ? " selected" : ""}>${r.label}</option>`).join("")}</select>` : RETAL[w.retal]?.label}</td><td class="small">${RETAL[w.retal]?.hint ?? ""}</td></tr>
      <tr><td>補給優先</td><td>${sel("supplyPri", SUPPLY_PRI, w.supplyPri)}</td><td class="small">${SUPPLY_PRI[w.supplyPri]?.hint ?? ""}</td></tr>
    </table>
    ${cmd ? `<button class="primary" data-act="warcmd">下達指令</button>` : `<p class="small">${roleLabel(S)}沒有軍隊指揮權。</p>`}
    <p class="small">軍種之間的兵力比重在下方「兵力調度」設定；遭到攻擊時會跳出回應決策，可用的回應受反擊強度指令限制。</p>
  </div>
  <div class="card"><strong>勝負、停火與調停條件</strong><table class="fisc">${conds}</table>
    <p class="small">升級的出口：「釋出降級信號」「請求第三方斡旋」「主動提出停火／解除封鎖談判」（在下方「⑤ 戰時」）。</p></div>
  <div class="card"><strong>戰爭日誌</strong>${journal.length ? journal.slice(0, 4).map((j) => `<p class="small"><span class="tag">${j.when}</span>${j.text}</p>`).join("") : `<p class="small">第一季結算後開始記錄。</p>`}
    ${journal.length > 4 ? `<details class="small"><summary>更早的紀錄（${journal.length - 4} 則）</summary>${journal.slice(4).map((j) => `<p><span class="tag">${j.when}</span>${j.text}</p>`).join("")}</details>` : ""}</div>`;
}

/** 總覽的精簡戰況。 */
export function warSummaryCard(S) {
  const wv = wartimeView(S, intelView(S).margin), w = S.wartime;
  if (!wv.active || !w) return "";
  const sup = superiority(S), last = freshLog(S);
  return `<div class="card"><strong>戰況｜${wv.phaseLabel}</strong>
    <div class="metric"><span>航道暢通</span><strong>${wv.lanes}</strong></div><div class="metric"><span>補給（季）</span><strong>${wv.supply}</strong></div>
    <div class="metric"><span>國際支持</span><strong>${wv.intl}</strong></div><div class="metric"><span>民心士氣</span><strong>${wv.will}</strong></div>
    <div class="metric"><span>對手持續力（估計）</span><strong>${wv.enemy}</strong></div>
    <p class="small">制空${sup.air}、制海${sup.sea}${last ? `｜${last.text}` : ""}</p>
    <p class="small"><button data-act="tab" data-id="military">到「軍事」看完整戰況、下達指令</button></p></div>`;
}
