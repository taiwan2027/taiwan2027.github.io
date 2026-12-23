// 把一局裡玩家看到的文字照順序寫成 Markdown（給人從頭讀到尾，檢查劇情）。由 war-endings.mjs 的 TEXT 模式呼叫。
import { mkdirSync, writeFileSync } from "node:fs";
import { choiceViews, eventText, roleOf, roleLabel, yearlyRead, latestPoll, recalledPages, recallsFor, chainPage, pageTitle, pageChoice } from "../src/engine/index.js";
import { eventPerson } from "../src/ui/portrait.js";
import { PARTIES } from "../src/data/politics.js";

const ROLE = { president: "總統", caucus: "在野黨主席", president_elect: "總統當選人" }, PHASE = { peace: "承平", crisis: "危機", blockade: "封鎖", war: "武裝衝突", ceasefire: "停火" };
const one = (t) => String(t).replace(/\n+/g, "\n\n");

export function transcript(play, job, dir, no) {
  const out = []; let log = [], role = null;
  const fresh = (S) => { const i = log.length ? S.log.indexOf(log[0]) : -1, x = (i < 0 ? S.log : S.log.slice(0, i)).slice().reverse(); log = S.log.slice(); return x.map((l) => l.replace(/^第 \d+ 回合｜/, "")); };
  const page = {
    quarter(S) {
      const r = roleOf(S), at = `${PARTIES[S.politics.presidentParty].name}執政`;
      out.push(`\n## ${S.year} 年第 ${S.quarter ?? Math.ceil(S.month / 3)} 季（第 ${S.turn} 回合）　${r === "caucus" ? roleLabel(S) : ROLE[r]}｜${PHASE[S.phase ?? "peace"]}｜緊張 ${S.tension}｜${at}`);
      if (role && role !== r) out.push(`**身分改變：${ROLE[role]} → ${ROLE[r]}**`); role = r;
      if (S.yearlyPage) out.push(`> 年度民意調查：${yearlyRead(S, latestPoll(S))}`);
      for (const x of S.results ?? []) out.push(`> 簽呈｜${x.title}${x.lead ? `：${x.lead}` : ""}　${(x.rows ?? []).map((y) => y.join(" ")).join("；")}${x.impact ? `　影響：${x.impact}` : ""}`);
      const l = fresh(S); if (l.length) out.push(l.map((x) => `- ${x}`).join("\n"));
    },
    event(S, ev) {
      const who = eventPerson(ev, S), past = recalledPages(S, recallsFor(S, ev), chainPage(S, ev));
      out.push(`### ${ev.title}　\`${ev.id}\`${who ? `　［${who.name}，${who.role}］` : ""}`);
      for (const x of past) out.push(`> 登記簿｜${pageTitle(S, x)}｜選案：${pageChoice(S, x)}｜${x.line ?? ""}`);
      out.push(one(eventText(S, ev)));
      out.push(choiceViews(S, ev).map((v) => `- ［${v.available ? " " : "不可選"}］${v.label}`).join("\n"));
    },
    picked(S) { const l = fresh(S); out.push(`**→** ${l.join("　／　")}`); },
    end(S) { const g = S.gameOver; if (g) { out.push(`\n## 結局：${g.title}\n\n${one(g.text)}`); if (g.register) out.push(`翻開登記簿的人：${g.register.who}\n\n${one(g.register.scene)}\n\n${g.register.pages.map((x) => `> ${x.title}｜選案：${x.choice}：${x.line}`).join("\n>\n")}${g.register.extra ? `\n\n最後多念了一句：「${g.register.extra}」` : ""}`); } },
  };
  const r = play({ ...job, page }), name = `${String(no).padStart(2, "0")}_${job.party}_${job.strategy}_${job.seed}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}.md`, `# ${PARTIES[job.party].name}｜${job.strategy}｜種子 ${job.seed}\n\n開戰 ${r.war ? r.warYear : "無"}｜主位 ${r.seat.path}${r.seat.who ? `（${r.seat.who}）` : ""}｜判決 ${r.verdict}｜結局 ${r.id}\n${out.join("\n\n")}\n`);
  console.log(name, r.war ? `戰 ${r.warYear}` : "沒開戰", r.seat.path, r.verdict, r.id, r.terms ? `贏 ${r.wins}/${r.terms}` : "");
}
