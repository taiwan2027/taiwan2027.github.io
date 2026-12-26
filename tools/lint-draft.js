export function lintDraft(event) {
  const problems = [];
  const push = (code, where, message) => {
    problems.push({ code, where, message });
  };

  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  if (!isObj(event)) {
    push("event", "event", "事件必須是一個物件。");
    return problems;
  }

  // id
  if (typeof event.id !== "string" || !/^[a-z][a-z0-9_]*$/.test(event.id)) {
    push("id", "id", "id 必須是小寫字母開頭、只含小寫字母、數字與底線的字串。");
  }

  // title
  if (typeof event.title !== "string" || event.title.length === 0 || event.title.length > 18) {
    push("title", "title", "標題必須是非空字串，且長度不可超過 18。");
  }
  if (typeof event.title === "string" && (event.title.includes("「") || event.title.includes("」"))) {
    push("title-quote", "title", "標題不可使用引號「」。");
  }

  // text
  if (typeof event.text !== "string" || event.text.length === 0 || event.text.length > 150) {
    push("text", "text", "內文必須是非空字串，且長度不可超過 150。");
  }

  // choices
  const choicesIsArray = Array.isArray(event.choices);
  if (!choicesIsArray || event.choices.length < 2 || event.choices.length > 5) {
    push("choices", "choices", "選項必須是陣列，且數量需介於 2 到 5 之間。");
  }

  if (choicesIsArray) {
    event.choices.forEach((choice, ci) => {
      const base = `choices[${ci}]`;
      if (!isObj(choice)) {
        push("choice", base, "選項必須是一個物件。");
        return;
      }

      if (typeof choice.label !== "string" || choice.label.length === 0 || choice.label.length > 30) {
        push("label", `${base}.label`, "選項標籤必須是非空字串，且長度不可超過 30。");
      }

      if (typeof choice.out !== "string" || choice.out.length === 0 || choice.out.length > 90) {
        push("out", `${base}.out`, "選項結果必須是非空字串，且長度不可超過 90。");
      }

      const effects = choice.effects;
      if (!isObj(effects)) {
        push("effects", `${base}.effects`, "效果必須是一個物件，且至少要有兩個非零的有限數字欄位。");
        push("cost", `${base}.effects`, "效果必須至少包含一項代價。");
      } else {
        let nonzeroCount = 0;
        let hasCost = false;
        for (const [key, value] of Object.entries(effects)) {
          if (typeof value === "number" && Number.isFinite(value) && value !== 0) {
            nonzeroCount++;
          }
          if (typeof value === "number" && Number.isFinite(value)) {
            if (key === "tension" ? value > 0 : value < 0) {
              hasCost = true;
            }
          }
        }
        if (nonzeroCount < 2) {
          push("effects", `${base}.effects`, "效果至少要有兩個非零的有限數字欄位。");
        }
        if (!hasCost) {
          push("cost", `${base}.effects`, "效果必須至少包含一項代價。");
        }
      }

      if (choice.later !== undefined) {
        if (!Array.isArray(choice.later)) {
          push("later", `${base}.later`, "後續事件必須是陣列。");
        } else {
          choice.later.forEach((item, li) => {
            const lbase = `${base}.later[${li}]`;
            if (!isObj(item)) {
              push("later-in", `${lbase}.in`, "後續事件的 in 必須是 1 到 40 之間的整數。");
              push("later-text", `${lbase}.text`, "後續事件的文字必須是非空字串，且長度不可超過 120。");
              return;
            }
            if (!Number.isInteger(item.in) || item.in < 1 || item.in > 40) {
              push("later-in", `${lbase}.in`, "後續事件的 in 必須是 1 到 40 之間的整數。");
            }
            if (typeof item.text !== "string" || item.text.length === 0 || item.text.length > 120) {
              push("later-text", `${lbase}.text`, "後續事件的文字必須是非空字串，且長度不可超過 120。");
            }
            if (typeof item.text === "string" && (item.text.startsWith("他") || item.text.startsWith("她"))) {
              push("later-who", `${lbase}.text`, "後續事件的文字不可以「他」或「她」開頭。");
            }
          });
        }
      }
    });
  }

  // 文字段落檢查
  const bannedWords = ["—", "賬", "妳", "用印", "民進黨", "國民黨", "民眾黨"];
  const simplifiedChars = ["国", "两", "发", "对", "这", "说", "时", "过", "还", "为", "来", "们", "会", "个", "经", "济", "军", "门", "问", "题", "岁", "选", "举", "党", "长", "车", "东", "风", "书", "话", "应", "该", "让", "吗", "见", "听", "请", "谁", "钱", "费"];
  const allowedPlaceholders = new Set(["gov", "pres", "tp", "you", "seats", "days", "minister", "reef", "bill", "sign", "turnout", "unanswered", "recap"]);

  const checkText = (value, where) => {
    if (typeof value !== "string") return;

    if (bannedWords.some((w) => value.includes(w))) {
      push("banned", where, "文字中含有禁止使用的字詞。");
    }

    const openCount = (value.match(/「/g) || []).length;
    const closeCount = (value.match(/」/g) || []).length;
    if (openCount !== closeCount) {
      push("quote", where, "文字中的引號「與」數量不一致。");
    }

    if (/([。，、！？])\1/.test(value)) {
      push("punct", where, "文字中同一個標點連續出現了兩次以上。");
    }

    let hasBadPlaceholder = false;
    for (const m of value.matchAll(/\{([^{}]*)\}/g)) {
      if (!allowedPlaceholders.has(m[1])) {
        hasBadPlaceholder = true;
        break;
      }
    }
    if (hasBadPlaceholder) {
      push("placeholder", where, "文字中含有不被允許的佔位符。");
    }

    if (simplifiedChars.some((c) => value.includes(c))) {
      push("simplified", where, "文字中含有簡體字。");
    }
  };

  checkText(event.title, "title");
  checkText(event.text, "text");

  if (choicesIsArray) {
    event.choices.forEach((choice, ci) => {
      if (!isObj(choice)) return;
      const base = `choices[${ci}]`;
      checkText(choice.label, `${base}.label`);
      checkText(choice.out, `${base}.out`);
      if (Array.isArray(choice.later)) {
        choice.later.forEach((item, li) => {
          if (isObj(item)) {
            checkText(item.text, `${base}.later[${li}].text`);
          }
        });
      }
    });
  }

  return problems;
}
