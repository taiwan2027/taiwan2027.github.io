// 軍事分頁的資訊區塊：①戰力總覽 ②兵力調度 ③軍購交貨表 與基礎軍力表；行動按鈕由 groups-view.js 依群組產生。
import { country, forcesOf, forcePool, SECTORS, STANCES, STANCE_HINT, can, roleLabel, wartimeView, intelView } from "../engine/index.js";
import { militaryBrief } from "../engine/military_brief.js";
import { more } from "./groups-view.js";
import { CAP_LABELS, FORCES, FORCES_META } from "../data/forces.js";

const bar = (v) => `<div class="bar"><span style="width:${v}%"></span></div>`;

export function militaryPanel(S, ui) {
  const c = country(S), f = forcesOf(S), pool = forcePool(S), wv = wartimeView(S, intelView(S).margin);
  const d = (ui.forces ??= { alloc: { ...f.alloc }, stance: { ...f.stance }, turn: S.turn });
  if (d.turn !== S.turn && !d.dirty) Object.assign(d, { alloc: { ...f.alloc }, stance: { ...f.stance }, turn: S.turn });
  const usedPts = Object.values(d.alloc).reduce((a, b) => a + b, 0), cmd = can(S, "military");

  const overview = `<div class="card">
    ${c.units.map((u) => `<div class="metric"><span>${u.type}　兵力 ${u.strength}｜整備 ${u.readiness}｜士氣 ${u.morale}</span></div>${bar(u.strength)}`).join("")}
    <p class="small">能力等級：${Object.entries(CAP_LABELS).map(([k, l]) => `${l} ${"■".repeat(c.cap?.[k] ?? 0)}${"□".repeat(5 - (c.cap?.[k] ?? 0))}`).join("　")}</p></div>`;

  const rows = Object.entries(SECTORS).map(([k, s]) => `<tr><td>${s.label}</td>
    <td>${cmd ? `<button data-act="fminus" data-id="${k}">−</button>` : ""} <strong>${d.alloc[k] ?? 0}</strong> ${cmd ? `<button data-act="fplus" data-id="${k}">＋</button>` : ""}</td>
    <td>${cmd ? `<select data-fstance="${k}">${Object.entries(STANCES).map(([sk, sl]) => `<option value="${sk}"${d.stance[k] === sk ? " selected" : ""} title="${STANCE_HINT[sk]}">${sl}</option>`).join("")}</select>` : STANCES[d.stance[k]]}</td></tr>`).join("");
  const deploy = `<div class="card"><strong>② 兵力調度｜${wv.active ? "戰區調度" : "平時部署與訓練"}</strong>
    <p>兵力池 ${usedPts}／${pool}${wv.active && wv.report ? `｜上季戰況：${wv.report}` : ""}</p>
    <table class="fisc"><tr><th>部門</th><th>兵力點數</th><th>態勢</th></tr>${rows}</table>
    ${cmd ? `<button class="primary" data-act="fapply"${usedPts > pool ? " disabled" : ""}>確定調度（不花行動點）</button>` : `<p class="small">${roleLabel(S)}沒有軍隊指揮權。</p>`}
    ${more(ui, "stances", Object.entries(STANCE_HINT).map(([k, h]) => `<p>${STANCES[k]}：${h}</p>`).join(""), "五種態勢差在哪")}</div>`;

  const procure = `<table class="fisc">${militaryBrief(S).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>`;
  const F = FORCES[S.player], list = (l) => l.map(([k, n]) => `${k} ${n}`).join("、");
  const ref = F ? `<details class="card small"><summary>基礎軍力表（公開資料概估，${FORCES_META.asOf}）</summary><p>${F.personnel}</p><p>海軍：${list(F.navy)}</p><p>空軍：${list(F.air)}</p><p>防空：${list(F.airDefense)}</p><p>其他：${list(F.other)}</p><p>${FORCES_META.note}</p></details>` : "";
  return { overview, deploy, procure, ref };
}
