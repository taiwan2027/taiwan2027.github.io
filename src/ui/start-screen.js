import { PLAYABLE } from "../data/playable.js";
import { COUNTRIES } from "../data/countries.js";
import { doctrinesFor, DOCTRINE_DOMAINS } from "../data/doctrines.js";
import { STAT_LABELS } from "../data/labels.js";
import { PARTY_STYLES } from "../data/party_styles.js";
import { START, PARTIES } from "../data/politics.js";
import { PARTY_FACE, PARTY_GOALS } from "../data/goals.js";

const $ = (id) => document.getElementById(id);

const STAT_SHOW = [["gdp", "經濟韌性"], ["budget", "財政能力"], ["stability", "社會穩定"], ["legitimacy", "合法性"], ["readiness", "整體戰備"]];

/**
 * 開局畫面：只能在台灣與中國的領導人之間選一個。選定後整場遊戲都用這個角色，
 * 不能中途更換（要換只能重新開始）。onPick(id) 由呼叫端建立新遊戲。
 */
export function showStartScreen(onPick, { notice = "", onContinue = null } = {}) {
  const box = $("startCards");
  box.innerHTML = "";
  $("startNotice").textContent = notice;
  if (onContinue) { // 只有明確按下才接續上次存檔；重新整理預設是開新局
    const cont = document.createElement("button");
    cont.type = "button"; cont.className = "startcard startcontinue"; cont.dataset.continue = "1";
    cont.innerHTML = "<h3>繼續上次的進度</h3><p>接續瀏覽器裡保存的上一局。選下面任一角色則開新局並覆蓋舊進度。</p>";
    cont.onclick = () => { $("startScreen").classList.remove("open"); onContinue(); };
    box.append(cont);
  }
  for (const p of PLAYABLE) {
    const c = COUNTRIES[p.id];
    const card = document.createElement("button");
    card.type = "button";
    card.className = "startcard";
    card.dataset.pick = p.id;
    const h = document.createElement("h3");
    h.textContent = p.title;
    const t = document.createElement("p");
    t.textContent = p.tagline;
    const stats = document.createElement("div");
    stats.className = "small startstats";
    stats.textContent = "起始：" + STAT_SHOW.map(([k, label]) => `${label} ${c[k]}`).join("　");
    card.append(h, t, stats);
    card.onclick = () => (p.id === "taiwan" ? showPartyStep(p, onPick) : showDoctrineStep(p, onPick));
    box.append(withDetails(card, p.challenges));
  }
  $("startScreen").classList.add("open");
}

/** 卡片本身是按鈕，「詳細」放在卡片外面。 */
function withDetails(card, lines) {
  const w = document.createElement("div"), d = document.createElement("details"), s = document.createElement("summary"), ul = document.createElement("ul");
  w.className = "startwrap"; s.textContent = "詳細";
  for (const line of lines) { const li = document.createElement("li"); li.textContent = line; ul.append(li); }
  d.append(s, ul); w.append(card, d);
  return w;
}

const fxText = (fx) => Object.entries(fx).map(([k, v]) => `${k.startsWith("relations.") ? "對" + COUNTRIES[k.slice(10)].name + "關係" : k === "tension" ? "緊張度" : STAT_LABELS[k] ?? k} ${v > 0 ? "+" : ""}${v}`).join("、");

/** 台灣第二步：選政黨。綠色島嶼黨從執政開局；另外兩黨以黨主席身分在野開局，勝選後才進總統府（那時再選國家路線）。 */
function showPartyStep(p, onPick) {
  const box = $("startCards");
  box.innerHTML = "";
  $("startNotice").textContent = "選擇你帶領的政黨。第一次玩，建議選標準難度。";
  for (const st of Object.values(PARTY_STYLES)) {
    const card = document.createElement("button");
    card.type = "button"; card.className = "startcard"; card.dataset.party = st.party;
    const goal = PARTY_GOALS[st.party], opp = st.party !== START.presidentParty;
    const h = document.createElement("h3"); h.textContent = `${PARTIES[st.party].name}｜難度：${goal.level}`;
    const t = document.createElement("p"); t.textContent = `目標「${goal.name}」：${goal.pitch}`;
    const ul = document.createElement("ul");
    for (const line of [`開局：${goal.start}`, `對岸：${PARTY_FACE[st.party]}`, `小心「${goal.fail.name}」：${goal.fail.text}`]) { const li = document.createElement("li"); li.textContent = line; ul.append(li); }
    card.append(h, t, ul);
    card.onclick = () => { if (!opp) return showDoctrineStep(p, onPick, st.party); hideStartScreen(); onPick(p.id, null, st.party); };
    box.append(withDetails(card, [`優先：${st.priorities.join("、")}`, `${opp ? "執政後：" : ""}${st.factionNote}`, `國會席次：${START.seats[st.party]} / 113`]));
  }
  const back = document.createElement("button");
  back.type = "button"; back.textContent = "← 回到選角";
  back.onclick = () => showStartScreen(onPick);
  box.append(back);
}

/** 第二步：選國家路線（三大領域的影響預覽）。 */
function showDoctrineStep(p, onPick, party = null) {
  const box = $("startCards");
  box.innerHTML = "";
  $("startNotice").textContent = `${p.title}：選擇國家路線。之後可以改，但要付代價。`;
  for (const d of doctrinesFor(p.id)) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "startcard";
    card.dataset.doctrine = d.id;
    const h = document.createElement("h3");
    h.textContent = d.title + (party && PARTY_STYLES[party].startDoctrine === d.id ? "（本黨建議）" : "");
    const t = document.createElement("p");
    t.textContent = d.desc;
    const s = document.createElement("div");
    s.className = "small startstats";
    s.textContent = `起始調整：${fxText(d.start)}`;
    card.append(h, t, s);
    card.onclick = () => { hideStartScreen(); onPick(p.id, d.id, party); };
    box.append(withDetails(card, Object.entries(DOCTRINE_DOMAINS).map(([k, label]) => `${label}：${d.tags[k]}`)));
  }
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "← 回到選角";
  back.onclick = () => showStartScreen(onPick);
  box.append(back);
}

export const hideStartScreen = () => $("startScreen").classList.remove("open");
