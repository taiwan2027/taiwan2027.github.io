// 最大的那幾個決定（宣布獨立、接受統一、罷免總統、黨內清洗、施壓換人、宣布統一、先開打）：會有哪幾種結果、做完以後接哪幾場。
// 引擎在 src/engine/extreme.js；場次在 src/data/events/script_after.js（台灣）與 script_cn_after.js（中國）。

/** 每一個決定可能的結果。ok 成了、no 沒有成、first 你先動手；罷免：filed 送交全民投票、half 只倒了內閣、short 立法院兩案都沒有過，投票以後才是 ok 或 no。 */
export const EXT_ENDS = {
  open_conflict: ["first"],
  declare_independence: ["ok", "no"],
  accept_unification: ["ok", "no"],
  cc_topple: ["filed", "half", "short", "ok", "no"],
  cn_purge: ["ok", "no"],
  cn_regime_pressure: ["ok", "no"],
  declare_unification: ["ok", "no"],
};

/** 做完以後接哪幾場：[場次, 隔幾季]。同一局演過的不再演。照事情的進度才演的（修憲案、罷免開票）由引擎排，不在這裡。 */
export const AFTER = {
  open_conflict: { first: [["x_fs_ask", 1], ["cx_fs_name", 1]] },
  declare_independence: { ok: [["x_ind_calls", 1], ["x_ind_eight", 1], ["x_ind_year", 3]], no: [["x_ind_alone", 1], ["x_ind_eight", 2], ["x_ind_back", 5]] },
  accept_unification: { no: [["x_uni_paper", 1], ["x_uni_us", 2], ["x_uni_echo", 4]] },
  cc_topple: { filed: [["opp_x_rc_days", 1]], half: [["opp_x_rc_floor", 1]], short: [["opp_x_rc_floor", 1]] },
  cn_purge: { ok: [["cx_pg_seats", 1], ["cx_pg_good", 4]], no: [["cx_pg_lost", 1], ["cx_pg_back", 4]] },
  cn_regime_pressure: { ok: [["cx_rp_hush", 1]], no: [["cx_rp_list", 1], ["cx_rp_phone", 4]] },
  declare_unification: { no: [["cx_un_stamp", 1], ["cx_un_page", 4]] },
};

/** 宣布獨立以後的進度（季）：立法院表決修憲案、公告半年後全民複決、滿兩年看有沒有站穩。 */
export const IND_STEPS = { bill: 4, vote: 3, hold: 8 };
/** 站穩的條件：緊張度低於、對美關係至少。 */
export const IND_HOLD = { tension: 85, usa: 60 };
