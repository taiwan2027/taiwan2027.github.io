// 政治分頁的國會與政黨區塊（身分、黨內團結、法案、聯合政府、意識形態），以及情報分頁的能力與預算區塊。
// 只讀引擎檢視、呼叫引擎動作；不含遊戲規則。
import { parliamentView, coalitionChance, intelView, intelCost, INTEL_KEYS, ALLOC_MAX, ALLOC_TOTAL_MAX, COALITION_TERMS } from "../engine/index.js";
import { BILLS, billTitle, billPasses } from "../data/bills.js";
import { courtChance, courtTarget, STANCES, inCoalition, joinChance, CALM_STABILITY } from "../engine/parliament.js";
import { partyName } from "../engine/politics.js";
import { chairLabel } from "../engine/roles.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
const IDEO_KEYS = ["sovereignty", "exchange", "defense", "usRelations"];
const IDEO_SHORT = { sovereignty: "統獨", exchange: "對中交流", defense: "國防優先", usRelations: "對美合作" };

export function partySection(S, st) {
  if (S.player !== "taiwan") return { role: "", unity: "", bill: "", ideo: "" };
  const v = parliamentView(S);
  const ideo = `<div class="card"><strong>各黨意識形態（−2…+2，虛構政黨）</strong><table class="fisc"><tr><th>政黨</th><th>席次</th>${IDEO_KEYS.map((k) => `<th>${IDEO_SHORT[k]}</th>`).join("")}</tr>
    ${v.ideology.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.seats}</td>${IDEO_KEYS.map((k) => `<td>${sign(p[k])}</td>`).join("")}</tr>`).join("")}</table>
    <p class="small">統獨光譜：正值偏向主權獨立，負值偏向兩岸整合；數值為遊戲設定，不代表任何真實政黨。</p></div>`;
  const role = v.role === "caucus"
    ? `<div class="card"><strong>身分：${esc(v.partyName)}${S.goals?.chair ? chairLabel(S) : "立法院黨團領袖"}</strong><p>議事影響力 ${Math.round(v.caucus.influence)}／100｜黨團動能 ${sign(Math.round(v.caucus.momentum * 10) / 10)}${v.caucus.nominee ? "｜已獲本黨總統提名" : ""}</p>
       <p class="small">影響力越高，預算刪減、議程與修正案越容易成功；動能會轉成下次選舉的得票。${S.goals?.chair ? "你是黨主席，本黨贏得大選就由你進總統府。" : "大選前 6 季內可「爭取總統提名」。"}</p>
       ${v.govBrief ? govBriefHtml(v.govBrief) : ""}</div>`
    : v.role === "president_elect" ? `<div class="card"><strong>身分：總統當選人（${esc(v.partyName)}）</strong><p class="small">就職前沒有行政權，只能做黨務、媒體與交接準備。</p></div>`
    : `<div class="card"><strong>身分：總統（${esc(v.partyName)}）</strong></div>`;
  const unity = `<div class="card"><strong>黨內團結 ${v.unity}／100</strong>${v.factions.map((f) => `<p>${esc(f.name)}：滿意度 ${f.mood}<span class="small">｜黨內比重 ${Math.round(f.weight * 100)}%</span></p>`).join("")}
    <p class="small">團結度影響表決時的黨紀與選舉得票；派系協調、黨紀、初選、徵召與黨務改革在下方「施政與黨務」群組。</p></div>`;
  let bill = "";
  if (v.role === "president") {
    const b = BILLS.find((x) => x.id === st.bill) ?? BILLS[0];
    bill = `<div class="card"><strong>總統提案（2 點）</strong>${v.bill ? `<p>審議中：${esc(v.bill.title)}（${esc(v.bill.clauseLabel)}）｜${v.bill.stage === "committee" ? "委員會審查" : "院會表決"}</p>` : `
      <p><select data-pol="bill">${BILLS.map((x) => `<option value="${x.id}"${x.id === b.id ? " selected" : ""}>${esc(billTitle({ id: x.id, rev: billPasses(S.politics, x.id) }))}</option>`).join("")}</select>
      <select data-pol="clause">${b.clauses.map((c, i) => `<option value="${i}"${i === (st.clause ?? 1) ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></p>
      <p class="small">${esc(b.desc)}</p><button data-pol="propose">送立法院</button>`}
      ${v.billsDone.length ? `<p class="small">近期結果：${v.billsDone.slice(0, 4).map((x) => `${esc(x.title)}${x.pass ? "三讀" : "未過"}`).join("；")}</p>` : ""}</div>`;
    const partners = v.ideology.filter((p) => p.id !== v.party && p.seats > 0);
    const pid = st.partner && partners.some((p) => p.id === st.partner) ? st.partner : partners[0]?.id;
    const terms = { partner: pid, cabinet: st.cabinet ?? 1, premier: !!st.premier, platform: !!st.platform, budget: !!st.budget, crossStrait: !!st.crossStrait };
    bill += v.coalition
      ? `<div class="card"><strong>聯合政府：與${esc(v.coalition.partnerName)}</strong><p>穩定度 ${Math.round(v.coalition.stability)}｜政策共識 ${Math.round(v.coalition.consensus)}</p><p class="small">穩定度過低會觸發破裂事件；法案表決時夥伴黨較支持你。</p></div>`
      : `<div class="card" id="coalitionForm"><strong>籌組聯合政府（2 點）</strong><p>對象 <select data-pol="partner">${partners.map((p) => `<option value="${p.id}"${p.id === pid ? " selected" : ""}>${esc(p.name)}（${p.seats} 席）</option>`).join("")}</select>
        部會席次 <select data-pol="cabinet">${[0, 1, 2, 3].map((n) => `<option${n === terms.cabinet ? " selected" : ""}>${n}</option>`).join("")}</select></p>
        <p>${["premier", "platform", "budget", "crossStrait"].map((k) => `<label><input type="checkbox" data-pol="term" data-id="${k}"${terms[k] ? " checked" : ""}> ${esc(COALITION_TERMS[k].label)}</label>`).join("　")}</p>
        <p class="small">預估成功率 ${Math.round(coalitionChance(S, pid, terms) * 100)}%（意識形態越近越容易；讓步越多黨內越不滿）</p><button data-pol="coalition">開始協商</button></div>`;
  }
  if (v.role === "caucus") {
    bill = caucusBillHtml(S, v, st);
    if (v.coalition) bill += `<div class="card"><strong>聯合政府：${esc(partyName(S.politics.presidentParty))}＋${esc(v.coalition.partnerName)}</strong><p>穩定度 ${Math.round(v.coalition.stability)}｜政策共識 ${Math.round(v.coalition.consensus)}</p><p class="small">${inCoalition(S) ? "本黨在政府裡：支持共同法案、開協調會可以穩住聯盟；公開反對、質詢、刪預算會消耗它；不信任案投贊成，就等於退出。穩定度 " + CALM_STABILITY + " 以上，本黨每季會幫忙降低兩岸緊張。" : "本黨不在這個聯合政府裡。"}</p></div>`;
    else if (S.caucus.party === "xs") bill += `<div class="card"><strong>加入聯合政府</strong><p class="small">預估成功率 ${Math.round(joinChance(S) * 100)}%。用下方「加入執政黨的聯合政府」開始協商；議事影響力越高越容易。入閣能通過跨黨法案，也要分擔執政的壓力。</p></div>`;
  }
  return { role, unity, bill, ideo };
}

/** 在野：執政黨每季施政彙報（施政、國策進度、內閣、送審法案）。 */
function govBriefHtml(g) {
  return `<p><span class="tag">執政動向</span>${g.moves.map((m) => esc(m)).join("；")}</p>
    ${g.focus?.length ? `<p class="small">政府推動國策：${g.focus.map((f) => `${esc(f.name)}（剩 ${f.left} 季）`).join("、")}</p>` : ""}
    ${g.bill ? `<p class="small">審議中法案：${esc(g.bill.title)}（${g.bill.by === "caucus" ? "本黨提案" : "政府提案"}｜${g.bill.stage === "committee" ? "委員會" : "院會"}${g.bill.stance ? `｜你的立場：${esc(g.bill.stance)}` : ""}）</p>` : ""}
    ${g.cabinet?.length ? `<p class="small">內閣：${g.cabinet.map(esc).join("、")}</p>` : ""}`;
}

/** 在野：黨團提案、協商、對政府法案的立場。 */
function caucusBillHtml(S, v, st) {
  const b = S.politics.bill;
  const done = v.billsDone.length ? `<p class="small">近期結果：${v.billsDone.slice(0, 4).map((x) => `${esc(x.title)}${x.by === "caucus" ? "（本黨提案）" : ""}${x.pass ? "三讀" : "未過"}`).join("；")}</p>` : "";
  if (b?.by === "caucus") {
    const deals = Object.keys(b.deals ?? {}).map(partyName);
    return `<div class="card"><strong>本黨提案審議中：${esc(v.bill.title)}</strong><p>${esc(v.bill.clauseLabel)}｜${b.stage === "committee" ? "委員會審查" : "院會表決"}</p>
      <p class="small">已談成支持：${deals.length ? deals.map(esc).join("、") : "尚無"}。協商成功率：${esc(partyName(courtTarget(S, "third")))} ${Math.round(courtChance(S, "third") * 100)}%、執政黨 ${Math.round(courtChance(S, "gov") * 100)}%（在「國會黨團」行動群組）。</p>${done}</div>`;
  }
  if (b) return `<div class="card"><strong>政府法案審議中：${esc(v.bill.title)}</strong><p>${esc(v.bill.clauseLabel)}｜${b.stage === "committee" ? "委員會審查" : "院會表決"}｜你的立場：${b.opp ? esc(STANCES[b.opp].label) : "未表態"}</p>${done}</div>`;
  const x = BILLS.find((y) => y.id === st.bill) ?? BILLS[0];
  return `<div class="card"><strong>黨團提案（2 點）</strong>
    <p><select data-pol="bill">${BILLS.map((y) => `<option value="${y.id}"${y.id === x.id ? " selected" : ""}>${esc(billTitle({ id: y.id, rev: billPasses(S.politics, y.id) }))}</option>`).join("")}</select>
    <select data-pol="clause">${x.clauses.map((c, i) => `<option value="${i}"${i === (st.clause ?? 1) ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></p>
    <p class="small">${esc(x.desc)}｜執政黨原則上會反對在野提案；送審後可以拉攏第三勢力或找執政黨協商。</p><button data-pol="propose">黨團送案</button>${done}</div>`;
}

export function intelSection(S, st) {
  const v = intelView(S), a = st.alloc ?? Object.fromEntries(v.gauges.map((g) => [g.key, g.alloc]));
  const total = INTEL_KEYS.reduce((x, k) => x + a[k], 0);
  return `<div class="card"><strong>情報評估｜信心等級：${v.confidence}</strong><p>對手的數字可能差 ±${v.margin}。情報蒐集越高，看得越準。</p>
    ${v.infil ? `<p>影響力布局等級 ${v.infil.level}｜曝光風險 ${Math.round(v.infil.exposure)}</p>` : ""}${v.rivalInfil != null ? `<p>對岸影響力滲透（估計）${Math.round(v.rivalInfil)}</p>` : ""}</div>
    <div class="card"><strong>能力量表與每季預算</strong><table class="fisc">${v.gauges.map((g) => `<tr><td>${g.label}</td><td>${g.value}</td><td><select data-pol="alloc" data-id="${g.key}">${Array.from({ length: ALLOC_MAX + 1 }, (_, n) => `<option${n === a[g.key] ? " selected" : ""}>${n}</option>`).join("")}</select> 點／季</td></tr>`).join("")}</table>
    <p class="small">合計 ${total}／${ALLOC_TOTAL_MAX} 點，每季從財政扣除 ${intelCost(a)}。審查 2 點以上或反情報 3 點會傷到自由與合法性；蒐集 2 點以上會傷到與對手的關係。</p>
    <button data-pol="allocSave">套用分配</button></div>
    <p class="small">案件皆為虛構。</p>`;
}
