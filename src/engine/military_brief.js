// 戰備與軍購簡報（v0.6）：軍事分頁每季顯示。國家層級抽象，不涉及部署與目標。
import { country } from "./state.js";
import { CAP_LABELS } from "../data/forces.js";
import { RIVAL } from "./world.js";

const isProcure = (d) => Object.keys(d.effects ?? {}).some((k) => k.startsWith("cap."));

export function militaryBrief(S) {
  const c = country(S), rival = S.countries[RIVAL[S.player]], pending = (S.delayed ?? []).filter(isProcure);
  const lines = [];
  lines.push(["交貨進度", pending.length ? pending.map((d) => `${d.label ?? "採購案"} 剩 ${Math.max(0, d.due - S.turn)} 季`).join("；") : "目前沒有待交貨的採購案"]);
  lines.push(["預算執行", c.budget < 20 ? `財政 ${Math.round(c.budget)}，偏緊：新案難推、交貨可能延遲` : c.budget < 40 ? `財政 ${Math.round(c.budget)}，可再推 1–2 案` : `財政 ${Math.round(c.budget)}，尚有空間`]);
  const gaps = Object.entries(CAP_LABELS).filter(([k]) => (c.cap?.[k] ?? 0) + 1 < (rival.cap?.[k] ?? 0)).map(([, l]) => l);
  lines.push(["能力缺口", gaps.length ? gaps.join("、") : "主要能力與對手差距不大"]);
  if (S.player === "taiwan") {
    const u = c.relations.usa;
    lines.push(["盟友軍售", u >= 70 ? "審批順利，可望加速" : u >= 50 ? "審批放緩，需要溝通" : "審批停滯，交貨恐延後"]);
  } else {
    const u = rival.relations.usa;
    lines.push(["對手軍購", u >= 70 ? "美方對台軍售審批順利（估計）" : u >= 50 ? "美方對台軍售放緩（估計）" : "美方對台軍售停滯（估計）"]);
  }
  const t = S.tension, ph = S.phase ?? "peace";
  lines.push([S.player === "china" ? "我方演訓態勢" : "對岸演訓", ph === "war" ? "武裝衝突中" : ph === "blockade" ? "封鎖管控中" : t >= 75 ? "封鎖演練級別" : t >= 60 ? "大規模聯合演習" : t >= 40 ? "灰色地帶活動增加" : "例行巡航"]);
  return lines;
}

/** 推遲或加速第一個待交貨的採購案（事件 acts 用）。回傳說明文字。 */
export function shiftProcurement(S, turns) {
  const d = (S.delayed ?? []).filter(isProcure).sort((a, b) => a.due - b.due)[0];
  if (!d) return "";
  d.due = Math.max(S.turn + 1, d.due + turns);
  return `${d.label ?? "採購案"}交貨${turns > 0 ? "延後" : "提前"} ${Math.abs(turns)} 季。`;
}
