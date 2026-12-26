// 事件初稿的檢查（tools/lint-draft.js）。規則逐條寫在本機的規格裡，沒有放進公開倉庫；這裡每一條都有一項測試。
import test from "node:test";
import assert from "node:assert/strict";
import { lintDraft } from "../tools/lint-draft.js";

const good = () => ({
  id: "opp_x_vote",
  title: "一票之差",
  text: "年金改革表決，差一票。\n\n她傳訊息來：「推我去，我可以按。」",
  choices: [
    { label: "叫她別來，輸就輸", out: "差一票沒過。她在病房看轉播。", effects: { stability: 1, approval: -1 }, later: [{ in: 4, text: "開刀的那位委員回來開會那天，兩黨的人都站起來。" }] },
    { label: "讓她來", out: "輪椅進場，全場鼓掌。", effects: { legitimacy: 1, stability: -1 } },
  ],
});
/** 改一個地方，看多出哪些問題。 */
const codes = (change) => { const e = good(); change(e); return lintDraft(e).map((p) => `${p.code}@${p.where}`).sort(); };
const one = (change, want) => assert.deepEqual(codes(change), [].concat(want).sort());

test("好的稿子沒有問題；不改輸入；回傳的每一項都有 code、where、message", () => {
  const e = good(), before = structuredClone(e);
  assert.deepEqual(lintDraft(e), []); assert.deepEqual(e, before);
  const bad = lintDraft({}); assert.ok(bad.length >= 4);
  for (const p of bad) for (const k of ["code", "where", "message"]) assert.ok(typeof p[k] === "string" && p[k].length > 0, k);
});

test("不是物件：只回報 event", () => {
  for (const x of [null, undefined, 3, "事件", [], [good()]]) assert.deepEqual(lintDraft(x).map((p) => [p.code, p.where]), [["event", "event"]]);
});

test("欄位都沒有：id、title、text、choices 各報一次", () => {
  assert.deepEqual(lintDraft({}).map((p) => p.code).sort(), ["choices", "id", "text", "title"]);
});

test("id", () => {
  for (const id of ["Opp_x", "1abc", "opp-x", "", " opp", 5, null]) one((e) => { e.id = id; }, "id@id");
  one((e) => { e.id = "a"; }, []); one((e) => { e.id = "a_1"; }, []);
});

test("標題：1 到 18 個字，不能有引號", () => {
  one((e) => { e.title = "字".repeat(18); }, []); one((e) => { e.title = "字".repeat(19); }, "title@title");
  one((e) => { e.title = ""; }, "title@title"); one((e) => { e.title = 7; }, "title@title");
  one((e) => { e.title = "他說「好」"; }, "title-quote@title");
  one((e) => { e.title = "「" + "字".repeat(18) + "」"; }, ["title@title", "title-quote@title"]);
});

test("內文：1 到 150 個字", () => {
  one((e) => { e.text = "字".repeat(150); }, []); one((e) => { e.text = "字".repeat(151); }, "text@text"); one((e) => { e.text = ""; }, "text@text"); one((e) => { delete e.text; }, "text@text");
});

test("選項：2 到 5 個；不是陣列就不往下看；某一項壞掉不影響別項", () => {
  const c = () => ({ label: "好", out: "好。", effects: { stability: 1, approval: -1 } });
  one((e) => { e.choices = [c()]; }, "choices@choices"); one((e) => { e.choices = []; }, "choices@choices");
  one((e) => { e.choices = Array.from({ length: 5 }, c); }, []); one((e) => { e.choices = Array.from({ length: 6 }, c); }, "choices@choices");
  one((e) => { e.choices = "兩個"; }, "choices@choices"); one((e) => { e.choices = null; }, "choices@choices");
  one((e) => { e.choices = [{ out: "好。", effects: { stability: 1, approval: -1 } }]; }, ["choices@choices", "label@choices[0].label"]);
  for (const bad of [null, "字", [], 4]) one((e) => { e.choices[1] = bad; e.choices[0].label = ""; }, ["choice@choices[1]", "label@choices[0].label"]);
});

test("選項的名稱和結果", () => {
  one((e) => { e.choices[1].label = "字".repeat(30); }, []); one((e) => { e.choices[1].label = "字".repeat(31); }, "label@choices[1].label");
  one((e) => { e.choices[0].out = "字".repeat(90); }, []); one((e) => { e.choices[0].out = "字".repeat(91); }, "out@choices[0].out");
  one((e) => { delete e.choices[1].out; }, "out@choices[1].out"); one((e) => { e.choices[1].out = ""; e.choices[0].label = 3; }, ["out@choices[1].out", "label@choices[0].label"]);
});

test("效果：至少兩項不是 0 的數字，其中一項是代價；緊張度上升是代價，下降不是", () => {
  const fx = (effects, want) => one((e) => { e.choices[0].effects = effects; }, [].concat(want).map((c) => `${c}@choices[0].effects`));
  fx({ stability: 1, approval: 1 }, "cost"); fx({ stability: 2, tension: 1 }, []); fx({ stability: 1, tension: -2 }, "cost"); fx({ tension: 3, approval: 0 }, "effects");
  fx({ stability: -1 }, "effects"); fx({ stability: 1, approval: 0 }, ["effects", "cost"]); fx({}, ["effects", "cost"]);
  fx(null, ["effects", "cost"]); fx([1, -1], ["effects", "cost"]); fx("穩定", ["effects", "cost"]); fx(undefined, ["effects", "cost"]);
  fx({ stability: "1", approval: -1 }, "effects"); fx({ stability: NaN, approval: -1, budget: Infinity }, "effects"); fx({ "relations.china": -2, stability: 1 }, []);
});

test("日後：可以沒有；幾季後是 1 到 40 的整數；文字 1 到 120 個字，不能用他、她開頭", () => {
  const later = (x, want) => one((e) => { e.choices[0].later = x; }, want);
  later(undefined, []); later([], []); later({}, "later@choices[0].later"); later(null, "later@choices[0].later"); later("四季後", "later@choices[0].later");
  for (const n of [1, 40]) later([{ in: n, text: "好。" }], []);
  for (const n of [0, 41, 2.5, "4", undefined, NaN]) later([{ in: n, text: "好。" }], "later-in@choices[0].later[0].in");
  later([{ in: 2, text: "字".repeat(120) }], []); later([{ in: 2, text: "字".repeat(121) }], "later-text@choices[0].later[0].text"); later([{ in: 2 }], "later-text@choices[0].later[0].text");
  later([{ in: 2, text: "好。" }, { in: 3, text: "他回來了。" }, { in: 3, text: "她回來了。" }], ["later-who@choices[0].later[1].text", "later-who@choices[0].later[2].text"]);
  later([{ in: 2, text: "阿海說他回來了。" }], []);
  later([null, "字"], [0, 1].flatMap((k) => [`later-in@choices[0].later[${k}].in`, `later-text@choices[0].later[${k}].text`]));
});

test("不能用的字詞：每一段文字各報一次", () => {
  for (const w of ["—", "賬", "妳", "用印", "民進黨", "國民黨", "民眾黨"]) one((e) => { e.text += w; }, "banned@text");
  one((e) => { e.text += "——妳賬"; }, "banned@text");
  one((e) => { e.title = "賬單"; e.choices[1].label = "用印"; e.choices[0].out += "妳"; e.choices[0].later[0].text += "—"; }, ["banned@title", "banned@choices[1].label", "banned@choices[0].out", "banned@choices[0].later[0].text"]);
});

test("引號成對、標點不重複", () => {
  one((e) => { e.text = "他說：「好。"; }, "quote@text"); one((e) => { e.choices[0].out = "好。」"; }, "quote@choices[0].out"); one((e) => { e.text = "「一」「二」"; }, []);
  for (const m of "。，、！？") one((e) => { e.choices[1].out = `好${m}${m}`; }, "punct@choices[1].out");
  one((e) => { e.text = "真的？！"; }, []); one((e) => { e.text = "好。\n。"; }, []); one((e) => { e.text = "好。。好，，好"; }, "punct@text");
});

test("大括號裡的名字要認得", () => {
  for (const k of ["gov", "pres", "tp", "you", "seats", "days", "minister", "reef", "bill", "sign", "turnout", "unanswered", "recap"]) one((e) => { e.text = `好{${k}}。`; }, []);
  for (const k of ["name", "", "Pres", " pres", "總統", "constructor"]) one((e) => { e.text = `好{${k}}。`; }, "placeholder@text");
  one((e) => { e.choices[0].out = "{pres}和{abc}和{abd}"; }, "placeholder@choices[0].out"); one((e) => { e.text = "只有一邊 { 不算"; }, []);
});

test("簡體字", () => {
  for (const c of "国两发对这说时过还为来们会个经济军门问题岁选举党长车东风书话应该让吗见听请谁钱费") one((e) => { e.choices[0].later[0].text = `好${c}。`; }, "simplified@choices[0].later[0].text");
  one((e) => { e.text = "國兩發對這說時過還為來們會個經濟軍門問題歲選舉黨長車東風書話應該讓嗎見聽請誰錢費"; }, []);
  one((e) => { e.title = "两国"; e.text += "说话"; }, ["simplified@title", "simplified@text"]);
});

test("好幾個地方同時有問題，全部列出來；同樣的輸入結果一樣", () => {
  const make = () => { const e = good(); e.id = "X"; e.title = "「a」"; e.text = "好。。妳"; e.choices[0].effects = { stability: 1 }; e.choices[0].later[0].in = 0; e.choices[1].out = "{x}"; return e; };
  const got = lintDraft(make()).map((p) => `${p.code}@${p.where}`).sort();
  assert.deepEqual(got, ["banned@text", "cost@choices[0].effects", "effects@choices[0].effects", "id@id", "later-in@choices[0].later[0].in", "placeholder@choices[1].out", "punct@text", "title-quote@title"]);
  assert.deepEqual(lintDraft(make()), lintDraft(make()));
});
