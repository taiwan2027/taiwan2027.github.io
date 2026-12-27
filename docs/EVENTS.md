# 事件撰寫指南

事件全部放在 `src/data/events/*.json`，新增事件**只需要編輯 JSON**，不必動程式。
改完執行 `npm test`：驗證器（`src/engine/validate.js`）會抓出拼錯的數值鍵、不存在的事件 id、
讀了卻從未設定的旗標、永遠不會出現的連鎖專用事件等。

## 事件格式

```jsonc
{
  "id": "unique_id",                // 必填，全體唯一
  "category": "crisis",             // economy | politics | security | diplomacy | country | crisis | focus
  "title": "標題", "text": "情境描述",
  "countries": ["taiwan", "usa"],   // 選填：只出現在這些國家（預設全部）
  "weight": 10,                     // 抽中的相對權重；0 = 只能由連鎖觸發（預設 10）
  "cooldown": 12,                   // 發生後幾回合內不會再被抽到（預設 12）
  "once": true,                     // 選填：一輩子只會發生一次
  "schedule": { "month": 3 },       // 選填：排程事件，固定在每年這個月發生（年度會議、峰會）
  "conditions": [ ... ],            // 全部成立才進入事件池（AND）
  "weightMods": [ { "if": [ ... ], "mult": 2 } ],  // 條件成立時權重乘上 mult
  "textVariants": [ { "if": [ ... ], "text": "..." } ], // 選填：依序取第一個條件成立的版本當內文，都不成立用 text
  "alwaysAsk": true,                // 選填（僅 calendar）：局勢平穩時也一定要決策
  "briefUnless": [ ... ],           // 選填（僅 calendar）：任一條件成立時，即使局勢平穩也要決策
  "choices": [ { ...選項... } ]
}
```

### 選項

```jsonc
{
  "label": "選項文字",
  "effects": { "budget": -5, "gdp": 2, "tension": 3, "relations.usa": 2 },
  "requires": [ ... ], "requiresText": "不可選時顯示的原因",  // 有 requires 就必須寫 requiresText
  "setFlags": ["flag_a"], "clearFlags": ["flag_b"],
  "trigger": [ { "event": "other_id", "delay": 3, "chance": 0.5, "if": [ ... ] } ],
  "random": [ { "weight": 7, "effects": {}, "text": "結果敘述" }, { "weight": 3, "effects": { ... }, "text": "..." } ]
}
```
- `effects` 的鍵：`gdp budget stability approval legitimacy trade readiness`（國家數值）、`tension world`（全球數值）、`relations.<國家id>`（雙邊關係，對象是自己時略過）。數值一律夾在 0–100。
- `trigger`：`delay` 回合後排入後續事件（預設 1）；`chance` 為機率（預設 1）；`if` 為條件式連鎖，條件不符就不排入。
- `random`：選項之外的不確定結果，依權重抽一個，文字會寫進會議紀錄。
- 每個事件**至少要有一個沒有 `requires` 的選項**，避免玩家卡死。

### 排程事件（年度行事曆）
- 有 `schedule.month` 的事件，每年到了那個月所在的那一季就會排進來，不受「平靜回合」機率影響，也不會出現在隨機事件池；仍受 `countries`、`conditions`、`cooldown` 限制（年度事件請設 `cooldown: 11`）。
- 同一季有好幾個排程事件時：台灣開局固定留一件給兩年內沒演過的，其餘排不進來就過期；中國開局的年度會議只在當季開，過了就寫成一行紀錄，聯大這種開得比較久的可以隔一季。
- **時效**：`events.js` 的 `DEADLINES` 列出其他有時效的事件最多等幾季；過期只留一行情報摘要，有 `settle` 的照該選項結算效果。
- 支線後一段會等前一段演完，而且不在同一季。
- 條件可用 `{ "stat": "month" }`、`{ "stat": "year" }`，例如每五年一次的大會：`{ "anyOf": [{ "stat": "year", "eq": 2027 }, { "stat": "year", "eq": 2032 }] }`。
- 遊戲 1 回合 = 1 季，從 2027 年第 1 季開始。事件在換季時抽，所以第一季沒有事件，一到三月的排程事件從 2028 年開始出現。
- **情報摘要（v0.4）**：`category: "calendar"` 的排程事件，在緊張度 < 50、沒有 `alwaysAsk`、`briefUnless` 條件都不成立時，不跳出決策視窗，只在會議紀錄寫一行「情報摘要｜標題：內文」，並記為已發生（冷卻照算）。目前中國自己的對台工作會議、兩會、黨代表大會、經濟工作會議設 `alwaysAsk`；台灣方的研判事件在出現 `ladder_accommodated`、`energy_drawdown` 旗標時仍要決策。
- **文字變體（v0.4）**：行事曆事件都有 `textVariants`（緊張度 ≥ 60、經濟 < 50 等版本），同一個年度會議每年讀起來會依局勢不同。

### 條件（`conditions`、`requires`、`weightMods.if`、`trigger.if` 通用）

| 形式 | 意義 |
|---|---|
| `{ "stat": "tension", "gte": 50, "lt": 80 }` | 數值比較，可同時寫多個（lt/lte/gt/gte/eq）。`stat` 可為國家數值、`tension`、`world`、`turn`、`electionIn` |
| `{ "relation": "usa", "lt": 65 }` | 與某國關係 |
| `{ "flag": "x" }` / `{ "noFlag": "x" }` | 旗標 |
| `{ "since": "x", "within": 9 }` | 旗標 x 記下的回合距今不超過 N 個月 |
| `{ "passed": "法案 id" }` | 該法案已三讀通過 |
| `{ "seen": "id", "within": 6 }` / `{ "notSeen": "id" }` | 某事件是否發生過（`within`：最近 N 回合內） |
| `{ "chose": "id", "choice": 1 }` | 上次在某事件選了第幾個選項 |
| `{ "ext": "declare_independence", "end": "ok", "within": 36 }` | 做過某個不可逆的大決定（`src/engine/extreme.js`）；`end` 是哪一種結果、`within` 是幾個月內，都可以不寫 |
| `{ "anyOf": [...] }` / `{ "allOf": [...] }` / `{ "not": {...} }` | 組合 |

旗標、已發生事件、後續事件佇列都是**每個國家各自獨立**的（切換玩家國家不會共用）。

## 節奏
- 每回合先處理到期的後續事件（一定觸發）；否則以 `0.65 + 0.003 × 緊張度` 的機率抽一個隨機事件，其餘回合為「平靜回合」。
- 緊張度 > 50 時，`category: "crisis"` 的事件權重 ×2。緊張度連續 2 回合 ≥ 60 時，引擎直接排入升級階梯入口（台灣：`ladder_admin_pressure`；中國：`cn_ladder_decision`）。每 3 回合的緊張度漂移為 −3～+6（略偏上升）。
- **降級出口規則**：會升級的危機事件（有選項提高緊張度或排入後續危機）都必須有一個不需條件、不再升級的選項；升級階梯頂端 `ladder_energy_quarantine` 的每個選項都必定接上 `ladder_offramp`。由 `tests/balance.test.js` 檢查。
- **v0.4 數值規則**（常數在 `src/engine/turn.js`、`src/engine/actions.js`）：每月 3 行動點（大型政策 2 點）；每月財政收入 `round(gdp×0.06 + trade×0.04)`、固定支出 `round(readiness×0.03 + stability×0.02)`；同一行動同月或連續兩月重複，效果減半（支出不減）；指派部隊任務每次 1 點；國家數值與雙邊關係每月回歸（> 85 −2、> 70 −1、< 30 +1、< 15 +2）。
- 平衡檢查：`node tools/simulate.mjs [局數] [回合數]`（加 `IDLE=1` 模擬什麼都不做；`WATCH=事件id,…` 統計指定事件出現的局數）。
- 這個「平靜／多事」的節奏參考自 [島嶼共和國](https://island-republic-tw.netlify.app/) 的季度突發事件設計。常數在 `src/engine/events.js`。

## 兵推靈感來源與設計取捨
事件文字與數值均為**原創**，只借鏡這些作品的「結構」，不複製其文字或內容。
下表只涵蓋我實際查閱過的公開資料，不是「所有兵推」；之後可再補。

| 來源 | 借鏡的結構 | 對應事件 |
|---|---|---|
| CSIS〈Lights Out?〉封鎖情境兵推（公開報告） | **升級階梯**：每一階都有選項、多數對局存在降溫出口；升級程度取決於雙方選擇 | `ladder_admin_pressure` → `ladder_inspection_regime` → `ladder_energy_quarantine` → `ladder_offramp`；`cn_ladder_decision`（中國視角） |
| FDD／CIDS 能源與金融兵推（公開備忘錄） | 能源、金融、網路面的脆弱性往往先於軍事面浮現；早期手段法律上模糊、可否認 | `ladder_energy_quarantine`、`financial_stress_rumors`、`financial_resilience_exercise`、`energy_diversification_offer` |
| CSDS 歐洲桌推（2025） | 第三方即使不出兵，也會因生產、物流、經濟壓力被捲入；灰色地帶以行政名義起步 | `third_party_spillover`、`shipping_insurance_spike`、`ladder_admin_pressure` |
| 《Twilight Struggle》（卡牌戰略遊戲） | 事件即取捨、全球警戒等級的門檻效應、危機管理與時機 | `tension_threshold_60`（門檻一次性事件）、`offramp_window`、`leaders_summit_offer` |
| 《鋼鐵雄心 IV》 | 國家焦點（長期選擇、之後改變可用選項）、世界緊張度、各國獨立事件 | `resilience_plan` 與三個階段事件（`focus`）、國別事件、`tension` 門檻 |
| 矩陣兵推（Matrix game） | 多方行動者、時間壓力、以論證裁決的結果不確定性 | `nationals_abroad_crisis`、`ship_detained`／`ship_release_outcome`、`random` 結果 |

## 國際機構與國際法事件（`institutions.json`）
| 機構／議題 | 事件 | 遊戲中的現實約束 |
|---|---|---|
| 聯合國大會、安理會 | `un_unga_resolution_vote`、`unsc_emergency_session`、`unsc_lobbying`、`tw_un_participation_campaign` | 只有美、中有常任理事國否決權；日本、台灣只能遊說；台灣不是會員，只能爭取專業議題參與 |
| 國際法院、海洋法仲裁 | `legal_track_initiated` → `arbitration_nonparticipation` → `arbitration_award_outcome`、`icj_advisory_request`、`tw_legal_standing_gap`、`cn_international_law_posture` | 管轄權取決於當事方同意；缺席不阻止程序；裁決缺乏執行機制（法律勝利 ≠ 現場改變）；訴訟當事方限於國家，台灣無法直接提訟 |
| WTO | `wto_dispute` → `wto_ruling` | 四方皆為成員；上訴程序運作受阻，勝訴結果可能懸而未決 |
| G20 | `g20_summit`（美、中、日）、`tw_g20_outside`（台灣） | 台灣不是成員，只能透過 APEC 與友好成員國影響議程 |
| APEC | `apec_trade_facilitation`、`tw_apec_chinese_taipei` | 共識與自願原則、無法律拘束力；台灣以「中華台北」名義參與 |
| 長期計畫 | `multilateral_plan` → 三個階段事件 | 設定 `legal_record`／`multilateral_credibility`／`trade_network` 旗標，解鎖選項或提高相關事件頻率 |

**事實查證提醒**：上述機構規則（會員資格、否決權、名稱、WTO 上訴機構現況等）是依撰寫時的一般知識整理，
並未逐條對照最新官方文件。正式發行前，請對照聯合國、WTO、APEC、G20 官方網站與條約文本再確認一次。

## 年度會議行事曆（`calendar.json`、部分 `institutions.json`）
| 月份 | 事件 | 視角 |
|---|---|---|
| 1 | `cn_taiwan_work_conference`（全國對台工作會議）、`signal_taiwan_work_conference` | 中國決策／台美日研判 |
| 3 | `cn_two_sessions`（兩會：成長目標、國防預算）、`signal_two_sessions`、`tw_two_sessions_language`（台灣解讀對台表述） | 同上 |
| 4 | `cn_politburo_economy`（政治局經濟形勢會議） | 中國 |
| 6 | `g7_ai_process`（G7 AI 國際規範） | 日、美 |
| 8 | `cn_beidaihe`（夏季非正式議事，結果以隨機呈現其不透明） | 中國 |
| 9 | `un_unga_resolution_vote`（聯大） | 美、中、日（台灣非會員） |
| 10 | `cn_autumn_plenum`（中央全會），或每五年一次的 `cn_party_congress`（2027、2032、2037）與 `signal_party_congress` | 中國／台美日 |
| 11 | `apec_trade_facilitation`、`tw_apec_chinese_taipei` | 美中日／台灣 |
| 12 | `cn_central_economic_work`（中央經濟工作會議）、`signal_central_economic_work` | 中國／台美日 |

事件內容只模擬各種選擇的後果，**不預測任何實際人事或政策結果**，文字中也不點名任何個人。
會議的月份與名稱是依一般公開慣例整理（部分會議的實際日期每年會變動），發行前請再對照官方資料。

## 科技戰與 AI 管控（`tech.json`）
| 主題 | 事件 | 設計重點 |
|---|---|---|
| 出口管制與反制階梯 | `us_export_controls_decision`／`techwar_new_controls` → `techwar_countermeasures` → `techwar_truce_offramp`；中國視角 `cn_techwar_decision` → `cn_techwar_blowback` | 與升級階梯同構：每一階都有降溫出口；反制短期是槓桿、長期推動對手去風險化 |
| 供應鏈與產業政策 | `tw_chip_supply_leverage`、`cn_chip_self_reliance`、`jp_semiconductor_revival`、`cn_rare_earth_leverage`、`ai_chip_smuggling` | 台灣的戰略價值與集中風險；關鍵礦產出口管理既是管理工具也是槓桿 |
| AI 治理 | `us_ai_regulation_debate`、`cn_ai_governance_rules`、`g7_ai_process`、`un_ai_governance_dialogue`、`ai_military_governance` | 各國各有優先事項；軍事 AI 規範以「核武決策由人類掌握」這類廣泛討論的原則為起點 |
| 社會衝擊 | `ai_deepfake_crisis`、`ai_labor_disruption`、`ai_compute_race` | 深偽在危機中放大資訊戰；來源驗證旗標會降低其頻率 |
| 長期計畫 | `tech_governance_plan` → 三個階段事件 | 設定 `chip_resilience`／`ai_standards`／`rd_talent`，解鎖對應的強力選項 |

**事實查證提醒**：出口管制、關鍵礦產管理、AI 監管框架、聯合國 AI 治理機制與軍事 AI 共識等，
是依撰寫時的一般知識整理，並未逐條對照最新官方文件；請在正式發行前查證。

**邊界**：軍事相關事件一律維持國家層級、抽象化的數值效果，不描述部署、路線、時程等作戰細節。
兵推報告本身也強調：這些推演不是預測，只是探索「在不同選擇下局勢可能如何發展」。本遊戲同理。

## 政黨態度、中共黨政運作、影響力作戰（`parties.json`、`cn_partystate.json`、`influence.json`）
新增兩個類別：`party`（政黨與黨政）、`influence`（影響力作戰）。共 69 個事件（`party` 31、`influence` 38）。
測試在 `tests/party_influence.test.js`（20 項）。

### 一、台灣各政黨的態度（`src/data/parties.js` ＋ `parties.json`）
**資料檔**：八個政黨（有席次的民進黨、國民黨、民眾黨，以及時代力量、台灣基進、親民黨、新黨、綠黨）。
每黨有六個面向的「立場剖面」（兩岸政策、國防預算與徵兵、美日關係、經濟與能源、公投與憲政、對中交流底線）、
一組抽象化的立場軸（`axes`，−2～＋2，**只是遊戲內部對照，不是量表**）與 `confidence`。
- **查證日期**：2026-12-15（`PARTIES_META.verifiedOn`）。
- **來源**：各黨官方網站政綱／黨章、中選會第 11 屆立委選舉結果公告（2024-01-13：國民黨 52、民進黨 51、民眾黨 8、無黨籍 2）、
  公開新聞與智庫分析（Brookings、Focus Taiwan 對國防預算攻防的報導）。
- **查證程度（誠實說明）**：席次是交叉查核過的；立場概述是依公開政綱與新聞整理的**概括語氣**，並未逐黨逐議題對照最新官方文件，
  `confidence: "low"` 的項目（民眾黨與五個小黨）尤其需要再查證，**請勿視為各黨的正式主張**。

**與 const-poll 的對接**：const-poll 的憲政／民調系統（`src/data/politics.js`）用的是**虛構政黨原型**
（綠色島嶼 `hc`、藍色太陽 `ca`、白色力量 `xs`、其他 `ot`），負責席次、倒閣、覆議、公投與民調；本檔的政黨則是對**真實政黨公開政策方向的概括**，負責敘事事件。
兩者以 `ARCHETYPE_LINK`（dpp→hc、kmt→ca、tpp→xs、其餘→ot）對照「結構上相近的角色」，**僅供教學，不代表等同，也不預測選舉**。
銜接方式：
1. 政黨態度存在 `mem.flags`（不改存檔結構、不動 `SAVE_VERSION`）：`pty_<id>_warm`（友善）、`pty_<id>_cold`（對立），互斥，皆無即中立。
   讀取用 `partyAttitude(flags, id)`、`partyAttitudes(flags)`、`legislativeCooperation(flags)`（至少兩個大黨不對立 → `smooth`）。
2. 預算案過關的判斷 = 兩個大黨不對立 **或** `{ "pol": "lyMajority", "eq": 1 }`（行政部門所屬黨在國會過半）。
3. `party_defense_budget` 與 `party_cross_party_forum` 的權重會讀 `pol.budgetDeadlock`、`pol.friction`。
4. 若干選項帶 `opinion.defenseSpending`／`chinaEngage`／`usaTrust`／`taiwanSupport` 效果，推動真實民意（非台灣玩家時略過）。
5. 之後若要在 UI 顯示各黨態度，直接用 `partyAttitudes(mem.flags)`；本次未改 UI。

**事件**（皆為台灣視角，除標明者外）：
| 事件 | 重點 |
|---|---|
| `party_defense_budget` → `party_budget_passed`／`party_budget_stalled` | 各選項改變三大黨態度；過關或卡關由態度與國會結構決定；卡關後可啟動協商 |
| `party_conscription_terms`、`party_exchange_red_lines`、`party_us_japan_policy`、`party_energy_clash`、`party_trade_deal_dispute`、`party_budget_tradeoff` | 各黨在役期、交流申報、美日與經貿、能源、稅源上的不同算盤；每個選項討好一方、得罪另一方 |
| `party_cross_party_forum`、`party_crisis_unity`、`party_crisis_blame`、`party_election_depoliticize_defense`、`party_referendum_mobilization`、`party_small_party_agenda` | 朝野協商平台（旗標 `cross_party_channel`）解鎖更強的選項；小黨的言論空間 |
| `signal_tw_party_politics`（美、日） | 與朝野各黨建立溝通，還是只與行政部門往來；公開偏袒的風險以隨機呈現 |
| `cn_taiwan_party_channels`（中國） | 對台灣各政黨工作的政治前提與管道取捨 |

### 二、中共黨政運作（`cn_partystate.json`，國家層級抽象）
不點名個人、不寫具體人事；與 `calendar.json` 的年度會議以 `{ "seen": ..., "within": ... }` 的 `weightMods` **銜接而非重複**
（兩會、中央全會、北戴河、對台工作會議、中央經濟工作會議之後，相關事件更常出現）。
| 主題 | 事件 | 取捨 |
|---|---|---|
| 中央與地方落差 | `cn_central_local_gap` → `cn_cadre_inaction`；`cn_cadre_evaluation`、`cn_grassroots_governance_cost` | 督查問責 vs. 基層「多做多錯」；考核指標決定行為 |
| 黨內紀律 | `cn_anti_corruption_wave` | 威信與效率；軍隊與國企的紀律審查短期影響戰備 |
| 宣傳系統 | `cn_propaganda_system` | 民族情緒、經濟信心與對外形象 |
| 軍隊與黨 | `cn_pla_party_control` | 政治可靠性 vs. 專業戰力 |
| 對外決策協調 | `cn_foreign_policy_coordination` → `cn_mixed_signals_incident`（旗標 `cn_unified_messaging` 解鎖進階選項）、`cn_taiwan_affairs_turf`（旗標 `cn_kpi_pressure`／`cn_taiwan_unified`）、`cn_security_vs_economy`、`cn_crisis_decision_lag` | 外交、統戰、國安、軍方、商務各有利益；訊號不一致會被對方解讀為升級 |
| 經濟與黨 | `cn_private_sector_party` | 信心與規範 |
| 他國視角 | `signal_cn_party_coordination`（台、美、日） | 研判對岸訊號是否一致，誤判的代價在危機時最高 |

### 三、認知作戰、滲透、反制（`influence.json`）
**敘事原則**：少數行為者、制度漏洞、社會信任成本；呈現過度反應（獵巫、寒蟬）的風險；每個反制選項都有代價
（測試 `每個選項都有取捨` 會擋下任何「只有好處、沒有代價」的選項，需旗標解鎖的強力選項除外）。
| 面向 | 事件 |
|---|---|
| 假訊息與敘事戰 | `inf_narrative_wave`、`inf_wartime_cognitive`（危機高峰）、`inf_content_farm_network`（某內容農場，虛構）、`inf_deepfake_election`（銜接 `ai_deepfake_crisis`）、`inf_influencer_sponsorship` |
| 統戰與交流 | `inf_united_front_exchange`、`inf_local_organization_influence`（強調個案而非整類團體）、`inf_political_donations`、`inf_media_ownership`、`party_exchange_red_lines` |
| 人員與資訊外洩 | `inf_retired_officer_exchange`、`inf_military_leak_case` → `inf_screening_morale`、`inf_critical_industry_leak`（銜接 `tw_tech_talent_security`） |
| 法制與司法 | `inf_espionage_law_debate` → `inf_law_review`；`inf_foreign_agent_transparency` → `inf_registry_ngo_concern`；`inf_intel_judicial`、`inf_platform_rules` |
| 選舉 | `inf_election_interference`、`inf_politicized_probe`、`us_inf_own_elections` |
| 反制的代價 | `inf_chilling_effect`（寒蟬）、`inf_misidentified_case`（誤傷）、`inf_witch_hunt`（獵巫）、`inf_speech_controversy`（言論自由）、`inf_factcheck_dilemma`（查核獨立性） |
| 反制工具 | `inf_media_literacy_program`、`inf_factcheck_dilemma`、`inf_intl_cooperation`、`inf_platform_rules` |
| 他國視角 | 中國：`cn_inf_united_front_resources`、`cn_inf_outsourced_content`、`cn_inf_exposure_response`、`cn_inf_exchange_reciprocity`、`cn_inf_ai_content`；美日：`allies_info_support`；日本：`jp_inf_espionage_gap`、`jp_inf_land_acquisition`、`jp_inf_narrative_wave` |

### 因果鏈
```
假訊息 inf_narrative_wave ──(建立查核網絡)──▶ 旗標 factcheck_network ─┬▶ 後續頻率 ×0.6
        │                                                              └▶ 解鎖 inf_wartime_cognitive／inf_content_farm_network 強力選項
        └─(不回應，隨機)──▶ trust_deficit ──▶ 頻率 ×1.6、解鎖 inf_witch_hunt
        └─(要求下架)────▶ inf_speech_controversy（言論自由爭議）

滲透案曝光 inf_military_leak_case ─▶ inf_espionage_law_debate ─┬(嚴修) chilling_effect ─▶ inf_chilling_effect／inf_misidentified_case
        └▶ inf_screening_morale（誤傷與士氣）                    ├(平衡版) ─▶ inf_law_review（8 回合後的日落檢討）
                                                                 └(協商平台) 朝野共同提案＋外部監督

國防預算 party_defense_budget ─(各黨態度旗標)─▶ 過關 party_budget_passed ／ 卡關 party_budget_stalled
        卡關 ─(啟動協商)─▶ cross_party_channel ─▶ 解鎖 party_defense_budget／party_crisis_unity／
        inf_espionage_law_debate／inf_deepfake_election 的跨黨派選項

交流底線 party_exchange_red_lines ─(嚴格版)─▶ exchange_rules_tight ─▶ inf_chilling_effect（機率）

中國：cn_central_local_gap ─(督查)─▶ cn_cadre_inaction；cn_foreign_policy_coordination ─(各部門發聲)─▶ cn_mixed_signals_incident
      cn_taiwan_affairs_turf ─(績效指標)─▶ cn_kpi_pressure ─▶ cn_inf_united_front_resources 更常出現
```

### 邊界說明
- **真實政黨與真實人物**：政黨立場只寫公開、可查證的一般性政策方向；事件**不**把任何真實政黨、政治人物、企業或宗教團體與間諜、收買、叛國等指控連在一起，也不編造任何真實人物的言行。
  影響力作戰事件裡的滲透者、內容農場、媒體、組織、案件全部是**虛構**，並在文字中標示「（虛構）」或以「某」泛稱；
  影響力作戰事件**完全不出現**真實政黨名稱。這些由測試強制檢查（真實人物、真實企業與宗教團體名單、指控用語與政黨名稱不得並存）。
- **政策與敘事層級**：只寫決策兩難、社會後果與反制取捨，**不寫**情報蒐集手法、技術操作細節、規避偵查步驟（測試會掃描相關用語）。
- **不把任何族群、宗教或政治群體整體描寫為不忠**：地方組織事件明講「處理個別行為者與制度漏洞，而不是這一整類團體」，並提供「過度反應」的後果（獵巫、寒蟬、誤傷）。
- **不預測選舉結果、不給單一「正確」立場**：每個選項都討好一方、得罪另一方，或付出合法性、支持率、財政或穩定的代價。

### 需要再查證的事實
1. 各黨的立場概述（尤其是民眾黨與五個小黨、能源／核能、役期、對修法版本的態度）；
2. 第 11 屆立法院席次在任期內的異動（補選、遞補、黨籍變動），以中選會公告為準；
3. 台灣現行反滲透、國安、兩岸條例、政治獻金法規的現況與修法進度（事件只描述抽象的取捨）；
4. 中國黨政機構的名稱與分工、日本相關法制的現況（事件已刻意用概括語氣）。

---

## 憲政、民調與公民投票（`constitution.json`、`polling.json`、`referendum.json`）

玩家為**台灣**時，遊戲依《中華民國憲法》及增修條文運作；**所有國家**都有民調系統。程式在 `src/engine/polls.js`、`constitution.js`（法定門檻與純計算）、`politics.js`（憲政運作）、`referendum.js`（公投），資料在 `src/data/politics.js`，介面在 `src/ui/politics-panel.js`（「憲政與民調」分頁）。三個模組各用**獨立的亂數串流**（`c.polls.rng`、`S.politics.rng`），不影響事件的亂數序列；同種子＋同操作結果完全相同。

### 事實查證（全國法規資料庫 law.moj.gov.tw，**查證日期 2026-12-15**）
資料庫頁面標示的整編截止日為民國 115 年 12 月 4 日。下表的「版本」為資料庫當時顯示的修正日期。

| 法規（版本） | 條文 | 遊戲中的實作 |
|---|---|---|
| 憲法增修條文（94.06.10） | 第 4 條第 1 項 | 立法院 113 席：區域 73、平地／山地原住民各 3（共 6）、不分區及僑居國外 34；任期 4 年；過半＝57 |
| 〃 | 第 4 條第 2 項 | 不分區依政黨名單、政黨票 **5%** 門檻（`electSeats`）。「婦女不得低於二分之一」不影響席次數，未建模 |
| 〃 | 第 2 條第 6 項；第 3 條第 1 項 | 總統任期 4 年，連選得連任一次；行政院長由總統任命，**不須立法院同意**（`appointPremier`） |
| 〃 | 第 2 條第 2 項 | 行政院長與依憲法經立法院同意任命人員之任免命令、解散立法院之命令，無須副署 |
| 〃 | 第 3 條第 2 項第 3 款 | **不信任案**：全體 1/3 以上連署（≥38）；提出 72 小時後、48 小時內記名投票；全體 1/2 以上贊成（≥57）才通過；通過後閣揆 10 日內辭職，並得呈請解散立法院；未通過，一年內不得對同一院長再提 |
| 〃 | 第 2 條第 5 項 | **解散立法院**：總統於立法院通過不信任案後十日內，經諮詢立法院院長後，得宣告解散；**戒嚴或緊急命令生效期間不得解散**；解散後 60 日內改選，選舉結果確認後 10 日內自行集會，任期重新起算（`dissolveLegislature`） |
| 〃 | 第 3 條第 2 項第 2 款；立法院職權行使法第 32–35 條 | **覆議**：行政院經總統核可，10 日內移請；立法院 15 日內表決（休會期間 7 日內集會）；超過全體 1/2（≥57）維持原決議，行政院長即應接受（`reconsiderBill`） |
| 〃 | 第 2 條第 3 項；憲法第 43 條；職權行使法第 15 條 | **緊急命令**：經行政院會議決議，10 日內提交立法院追認，不同意則立即失效；解散後、新任立委選舉投票日後發布的追認安排見第 4 條第 6 項 |
| 〃 | 第 4 條第 7 項；第 2 條第 10 項；職權行使法第 44 條；憲法訴訟法第 68–76 條 | **彈劾總統**：全體 1/2 以上提議（≥57）、2/3 以上決議（≥76），聲請憲法法庭；法庭 6 個月內裁判（第 76 條）；成立須大法官現有總額 **2/3** 以上同意（第 75 條，15 人→10 人）；成立則解職 |
| 〃 | 第 2 條第 9 項；職權行使法第 44-1 條；總統副總統選舉罷免法第 70–73 條 | **罷免總統**：全體 1/4 提議（≥29）、2/3 同意（≥76）；**就職未滿一年不得罷免**；通過後 60 日內投票，須選舉人總額**過半數投票**且有效票**過半數同意** |
| 〃 | 第 12 條；第 1 條第 1 項；第 4 條第 5 項 | **修憲／領土變更**：立委 1/4 提議、3/4 出席、出席 3/4 決議；公告半年後、三個月內由自由地區選舉人複決，**有效同意票過選舉人總額之半數**才通過 |
| 公民投票法（114.12.03） | 第 2 條 | 全國性公投適用：法律複決、立法原則創制、重大政策創制／複決（加上憲法規定的修憲、領土變更複決）。**預算、租稅、薪俸及人事事項不得提案** |
| 〃 | 第 9–13 條 | 公民提案：提案人 ≥ 選舉人總數 1/10,000；審核 ≤60 日；連署 ≥ **1.5%**（領連署書後 6 個月內）；戶政查對 ≤60 日；成立公告。主文 ≤100 字、一案一事項 |
| 〃 | 第 14、15 條 | 行政院提案（僅重大政策，經立法院同意，被否決 2 年內不得重提）；立法院提案（重大政策經院會通過；憲法複決案公告半年後 10 日內交付辦理） |
| 〃 | 第 16 條 | **防禦性公投**：國家遭受外力威脅致主權有改變之虞，總統經行政院院會決議交付；不適用提案連署與期間規定，**但通過門檻（第 29 條）仍適用**。遊戲以「緊張度 ≥70」作情境判斷，不是法律認定 |
| 〃 | 第 17、23 條 | 公告後投票；**第 23 條現行文字：公告成立後 3 個月起至 6 個月內舉行，期間內有全國性選舉者與該選舉同日**（`chooseVoteAbs`） |
| 〃 | 第 29 條 | **通過門檻**：有效同意票**多於**不同意票，且同意票達投票權人總額 **1/4 以上** |
| 〃 | 第 30、32 條 | 通過後果（法律複決失效、創制 3 個月內研擬、重大政策兩年內不得變更）；公告結果起 2 年內不得就同一事項重提 |
| 憲法（36.01.01） | 第 39、49 條 | 戒嚴須經立法院通過或追認（遊戲僅保留「戒嚴」旗標，見待查證）；總統缺位由副總統繼任至任期屆滿 |

### ⚠ 與原始需求不同之處（請決策）
1. **解散立法院不是總統的任意權力。** 增修條文第 2 條第 5 項限定「立法院通過不信任案後十日內」。遊戲照條文實作：平時無法解散，只有倒閣成功後才有窗口；「提前舉行選舉」行動對台灣已停用。
2. **「每兩年 8 月第四個星期六公投日」已不在現行公投法。** 資料庫顯示公投法最近一次修正為 114.12.03（僅修正第 23 條），現行第 23 條為「公告成立後 3 個月起至 6 個月內舉行，有全國性選舉則同日」。舊制條文資料庫不提供，**待查證**；為了比較仍保留可切換的 `dayRule: "legacy_august"`（奇數年 8 月，2027 年 8 月＝第 8 回合），預設使用現行法。
3. 「四類公投」：公投法第 2 條為三類（法律複決、立法原則創制、重大政策），憲法另有修憲複決與領土變更複決；遊戲共五種，門檻分兩組（一般 1/4；憲法複決須過選舉人半數）。

### 待查證／抽象化（沒有逐條核對或刻意簡化）
- **緊急命令追認門檻**：增修條文與職權行使法第 15 條只寫「記名投票」，未明定票數；遊戲以全體過半（57）近似。
- **預算審議時程與僵局**（預算法）：未查，`tw_budget_review` 為抽象化。
- **憲法訴訟法第 30 條第 4 項**對彈劾成立的人數規定與第 75 條（2/3 現有總額）的關係：遊戲採第 75 條（15 人→10 人）。法庭人數不足等現實爭議未建模。
- 被罷免／彈劾後繼任總統**是否計入連任次數**：未查，遊戲不重算。副總統補選、院長代行職權等未建模。
- **戒嚴**（憲法第 39 條及戒嚴法）：只有 `martialLaw` 旗標與「戒嚴不得解散」的檢查，沒有宣告戒嚴的行動。
- 立法院**會期**（2/1、9/1 報到，職權行使法第 2 條）與臨時會：未建模，所有程序視為隨時可進行。
- 選舉人總額 `ELECTORATE = 1,950 萬` 是**約數**，僅供換算門檻；公投審核、查對、連署的細節日程已壓縮為整月。
- 區域席次以 `share^1.7` 近似單一選區贏者通吃，不是真實選區劃分；平地／山地原住民各 3 席未區分。
- **v0.5 選舉時程（待查證）**：總統與立委選舉 2028 年 1 月（第 1 季）、新國會 2028 年 2 月就職、新總統 2028 年 5 月 20 日就職（第 2 季），之後每 4 年；縣市長選舉 2030 年 11 月（第 4 季），之後每 4 年。日期依記憶推算，尚未逐條核對選罷法與中選會公告。
- **縣市長選舉為抽象化**：只算 22 縣市各由哪一方勝出（藍／綠／其他，傾向為虛構），影響支持率與下一次大選動能；不模擬個別縣市與候選人。台灣玩家的局另外算無黨籍，席次由兩岸關係與內政治理共同決定。

### 時間與抽象化
**v0.5 起 1 回合 = 1 季**（2027 年第 1 季開局，2040 年第 4 季結束，共 56 回合）。事件資料裡的 cooldown、trigger.delay、within 仍以「月」書寫，引擎換算成季（無條件進位）；每季最多處理 4 件事件（`maxEventsPerTurn`），多的照上面的時效順延或過期。以下為 v0.4 月制時期的說明，月份換算成季即可：1 回合 = 1 個月；法定的「72 小時」「10 日」等短期程序在**同一回合內**處理（不信任案提出 → 當場表決 → 通過後當場決定解散，用「立即連鎖」事件達成，見下）；解散後 60 日內改選以 **1 回合**近似（≤60 日）。任期改採真實時程（見上方「v0.5 選舉時程」）。**政黨皆為虛構**（綠色島嶼黨、藍色太陽黨、白色力量黨、無黨籍及小黨），起始國會為少數政府（總統所屬黨 49／113），讓倒閣、覆議、解散有發揮空間；立場與席次不對應任何真實政黨，也**不預測真實選舉**。

### 民調系統
- 每個國家的 `c.polls`：`truth`（隱藏的真實民意）、`shown`（最新民調）、`history`（折線資料，每題最多 48 筆）。政府支持率的真值就是國家數值 `approval`；介面左欄與簡報**只顯示民調值**。
- 每回合有免費的**例行民調**（n=500）；玩家可**委託民調**（快速 n=800 財政 −1／標準 n=1500 −2／大型 n=4000 −5），每題每回合一次。誤差＝抽樣誤差 √(p(1−p)/n) ⊕ 非抽樣誤差（例行 1.6、委託 0.5），顯示 95% 誤差。
- 議題（台灣）：政府支持率；國家定位傾向三類（維持現狀／正式獨立／統一，合計 100）；支持提高國防投入；支持擴大兩岸交流對話；支持強化防衛與嚇阻；對美國可靠度的信任；四個政黨支持度（合計 100）。美、日有「支持對中強硬」「支持對台安全協助」，中國只有政府支持率與國防投入（抽象）。
- 統獨立場不能委託：每年第三季有一次「年度民意調查」（`src/engine/yearlyPoll.js`）。
- 事件可用 `{ "opinion.<議題>": ±n }` 推動真實民意（國家定位傾向的位移要數十個月才會消退）。

### 事件格式的新增項
| 項目 | 用途 |
|---|---|
| 條件 `{ "poll": "defenseSpending", "gte": 60 }` | 讀**民調顯示值**（含誤差），不讀真值；沒有此議題的國家視為不成立 |
| 條件 `{ "pol": "divided", "eq": 1 }` | 讀憲政欄位（僅台灣）：`lySeatsRuling lySeatsOpposition lyMajority divided dissolveWindow canDissolve lyDissolved dissolutions presTerms presMonths lyMonthsToElection premierMonths emergency martialLaw budgetDeadlock friction ncBar ncPending refActive refPassed refFailed`；正在跑的公投還有三個：`refCross`（北京會出聲的題目）、`refSign`（還在審核、連署、查對）、`refVote`（已經排定投票日） |
| 效果 `"opinion.independence": 2` | 推動真實民意（可用議題見 `OPINION_KEYS`） |
| 選項 `"acts": [ { "type": "ncVote" } ]`（`random` 的結果也可有 `acts`） | 呼叫憲政動作：`appointPremier`／`replacePremier`（`stance`: ruling／crossparty／technocrat）、`lobby`（`value`）、`ncVote`、`dissolve`、`campaignBoost`（`value`，改選時對總統所屬黨的得票加成）、`reconsider`、`budgetDeadlock`（`delta`）、`citizenInitiative`（`template`）、`emergencyDecree`（`kind`: crisis／fiscal）、`recall`（`turnout`、`share`：罷免總統的宣傳期，對投票率和同意票的加減）、`amend`（`turnout`：修憲案公告的半年，對投票率的加減）、`lean`（`d`：中國開局，對台灣下一次大選換人的機會加減） |
| 事件 `"engineQueued": true` | 由引擎排入、不靠 `trigger` 的事件（例如不信任案提出）；`weight` 設 0 |
| **立即連鎖** | `acts` 回傳 `chain` 時，`resolveEvent` 會立刻把 `S.pendingEvent` 設為下一個事件（不信任案通過後須當場決定解散與否）。畫面端要在成功處理後**繼續顯示待決事件**（`main.js` 已處理）；測試與腳本要用迴圈處理到 `pendingEvent === null` |

### 公投範本與國家定位議題的中立處理
範本在 `src/data/politics.js` 的 `REFERENDUM_TEMPLATES`：確認現狀、**國家定位與國號條款修正案**（修憲複決）、**領土範圍條款修正案**（領土變更）、兩岸重大協議須經複決、全民防衛政策原則、能源法律複決，以及一個**依法不得提案**的「國防預算金額上限案」（示範第 2 條第 4 項）。
- 不預設標準答案、文字不說教：通過或不通過都有後果；國家定位類**通過**後以多種**不確定**的外部反應呈現（緊張度、`relations.china/usa/japan`、貿易、全球景氣），美日反應並非單一方向。
- 「同意」支持度由真實民意經示意性的公式換算（例如國號條款 ≈ 0.9×傾向正式獨立＋0.1×維持現狀），各黨在立法院的傾向 `lean` 也是示意值。
- 政府可在公告後做**中立資訊宣導**（提高投票率、合法性 +1）或**政府表態**（支持／反對，合法性 −1，行政中立爭議；相關規範待查證），並委託**公投民調**。

## v0.5 P1：國情簡報、劇情主線、財政增收、兩岸對話

- **對岸國情簡報**（`src/engine/world.js`、`src/data/briefs.js`）：非玩家國家每季數值漂移（獨立亂數串流），簡報列出對方五項數值與變化、1–3 句政策或發言，美日各一句。句子為虛構措辭，不代表真實機關立場。
- **主線時間軸**（`src/data/storyline.js` 的 `TIMELINE`）：中共黨代表大會、台灣大選與就職、美國總統大選與期中選舉、日本參議院選舉、台灣縣市長選舉。**全部日期待查證**，只寫「會發生什麼」，不預測結果。
- **故事線**（`ARCS`）：能源安全、半導體管制、縣市選後僵局、兩岸交流與灰色地帶、國防預算、美國承諾、（中國）地方債、青年就業。每季最多推進一幕，資料值減半套用，作為背景壓力；每季至少一則「本季頭條」。
- **財政**：稅制改革、公債（每季付 5% 利息）、償債、資產活化、招商、支出刪減、特別預算；季末財政 ≤ 5 支持率與穩定下滑。
- **兩岸對話**：台灣 9 項（聯繫管道、官方／半官方會談（關係 ≥ 30）、二軌、青年交流、經貿談判（關係 ≥ 40）、談判前提、拒絕、聲明、國際斡旋）；中國 7 項（惠台、經貿施壓、例行演訓、壓縮國際空間、聯繫管道、會談邀請、官方表態）。
- **邊際遞減**：經濟、穩定、支持率、合法性、貿易、戰備在 75 以上時增加量減半（修正「貪婪玩法」把數值衝到 95 以上）。

## v0.5 P2 新增（待查證清單）

- **基礎軍力表**（`src/data/forces.js`）：艦艇、飛機、防空系統的類型與數量級整理自公開出版物（如 IISS《The Military Balance》、各國國防報告），年份約 2024–2025，**全部待查證**；只列類型與數量，不含任何部署位置。
- **能力等級 0–5**：遊戲設定，不是評估。軍購 4 季後交付（延遲時間為遊戲設定）。
- **法案範本**（`src/data/bills.js`）：13 個虛構法案，不代表任何真實草案；各黨支持度由虛構政黨的意識形態推算。
- **政黨統獨光譜**：虛構政黨（綠色島嶼黨、藍色太陽黨、白色力量黨）的示意值；真實政黨剖面（`src/data/parties.js` 的 sovereignty 軸）為一般性的公開印象整理，**待查證**，且遊戲中不使用真實黨名。
- **聯合政府、黨團領袖、不信任案**：程序依憲法增修條文第 3 條的不信任案（全體立委過半）抽象化；黨團議事影響力為遊戲設定。
- **情報與反情報**：只模擬能力高低 → 估計誤差、曝光機率與政治後果；案件全部虛構，不描述任何手法。
- **極端政治選項**：宣布獨立的修憲門檻以增修條文第 12 條（立委 3/4 出席、出席 3/4 同意，再經公投）抽象化為「執政與聯合夥伴席次 ≥ 85」，**待查證**；其餘門檻、機率為遊戲設定。罷免與倒閣依憲法與選罷法程序抽象化，不涉及任何非法手段。

## 場次：有人物、有先後的事件（scene／cn）

一般事件從事件池抽，場次由劇本排。兩種都是事件物件，多一個欄位決定什麼時候演。

| 欄位 | 給誰 | 引擎 | 檔案 |
|---|---|---|---|
| `scene: {…}` | 台灣開局（執政與在野） | `src/engine/oppstory.js` | `src/data/events/script_opp*.js`、`script_bj.js` |
| `cn: {…}` | 中國開局 | `src/engine/cnstory.js` | `src/data/events/script_cn_*.js` |

兩邊共通的條件：`from`／`to`（例如 `"2028-2"`，寫死那一季再加 `fixed: true`）、`after`＋`gap`（前一場演完幾季以後）、`if`（條件語法與一般事件相同）、`war`＋`wt`（開戰第幾季起）、`block`（只在圍海時演）、`postwar`（停火後第幾季起）＋`until`（停火後幾季就不再演，預設 `postwar + 8`）、`truce`（停火後幾季就能演的平時場次）、`any`（平時、圍海、打仗都能演）、`queued: true`（只由別場的 `later` 或 `cases` 引出來）。
- 中國開局另有 `pick`（前一場選了第幾個才接）、`luck`（只在這個比例的開局出現）、`people: true`（老百姓那一邊，每季最多一場）、`arc`（同一條線每季只演一幕）、`with: "場次 id"`（跟著那一場同一季演）、`extra: true`（另外多一場，不佔名額，例如四次大選的開票夜）、`top: true`（第一個能演的那一季一定演，而且排在最前面，例如開戰第六天、停火的第一個早上）。
- 台灣開局另有 `side`（`opp` 在野／`own` 自己人當總統／`both`）、`party`、`bj: true`（北京那一頭，每季最多一場）、`fill`（補空檔）、`act`（第幾幕；換幕以後至少三季才會再換）、`gov`（政府在這件事上的決定）、`sameGov`（前一場的執政黨下台後就不演）、`resolved`（終局用）、`co: true`（加入聯合政府以後的場次，每季最多一場、隔兩季才演下一場）、`sameCo`（前一場是上一次入閣的事，這一次入閣就不接）。
- 出場順序由開局種子算出，不消耗遊戲的亂數。寫死季度的先演，接著是續集和快過期的，再來是主線，最後才是補空檔的。停火以後，接著戰時那一場演的排在續集前面，不然窗口過了就演不到。
- 打過仗以後還會演到的場次，要有打過仗的寫法：中國開局用 `textVariants` 的 `{ flag: "fought" }`，台灣開局用 `{ flag: "truce" }`。結果也不一樣的，寫在 `cases`。
- 船圍上來或打起來的那一季，排好的平常場次先收回去（中國 `sceneOff`、台灣 `sceneTick` 再排一次），解圍後再演；中國開局的場次要等圍海、開戰、停火都算完才排（`cnSceneTick` 在 `cnTick` 之後）。

- 中國開局每季的名額：2027 年四場，之後三場；其中固定留一場給老百姓（`people: true`），不急的會議室場次一季一場，留一些給後面幾年。

### 加入聯合政府以後
- 在野黨入閣以後，條件可以讀 `{ "pol": "inCo", "eq": 1 }`（你的黨坐在別人的內閣裡）、`pol.coAge`（入閣幾季）、`pol.coStable`（聯合政府穩不穩，0 到 100）、`pol.coLeft`（離開內閣幾季，沒有入過閣是 99），以及 `my.coQuarters`、`my.coMax`、`my.coAgain`（又入閣幾次）、`my.breakups`。
- 入閣以後不能提案或連署倒閣（`parliament.js` 的 `CO_NO`）；不信任案由別人提出來時，照例投反對，投贊成就等於自己拆夥。只有在野才說得通的場次不演，換成 `script_opp_co.js` 的十四場。
- 縣市的事先看手上有沒有縣市：`{ "my": "counties", "gte": 1 }`。

### 最大的那幾個決定做完以後（`src/data/extremes.js`）
- 先開打、宣布獨立、接受統一、罷免總統與倒閣、黨內清洗、施壓換人、宣布統一：做完以後，結果記在 `S.extreme.did[代號] = { turn, end }`，接下來幾季的場次照 `AFTER[代號][結果]` 排進去（`[場次, 幾季以後]`）。台灣的場次在 `script_after.js`，中國的在 `script_cn_after.js`，同一局演過的不再演。
- 罷免總統（`politics.js` 的 `recallBar`、`recallTally`、`fileRecall`、`resolveRecallVote`）：就職滿一年、離大選半年以上才能提；立法院全體三分之二（76 票）同意才成立；下一季是宣傳期，再下一季全民投票，投票率和同意票都要過半；沒有過的，同一任不能再提。倒閣同一天表決，要 57 票，別的在野黨不一定跟（`NC_JOIN`）。打仗時投票日往後延。
- 宣布獨立成了以後（`extremeTick`）：第 4 季立法院表決修憲案（執政的一方要有 85 席，不然流會），公告半年以後全民複決（同意票要過選舉人總額的一半）；滿 8 季、緊張度 85 以下、對美關係 60 以上、沒有在打仗，才算站穩。換了別的黨執政，就停在那裡。
- 宣布獨立以後的一年（`newlyDeclared`，把宣布收回來的不算）：緊張度降到 55 以下也不退回承平；第一次年度民意調查，受訪的人會反問「現狀」是哪一個；年度會議的一行摘要用 `tw_briefs.js` 的 `after`。年度民意調查寫「這一年發生了什麼」時，這幾個決定排在最前面（`extreme.js` 的 `HEADLINE`）。
- 先開打、宣布獨立、施壓換人、宣布統一以後，「對岸對你的態度」（玩中國時是你對台灣的姿態）會掉到 `extreme.js` 的 `STANCE` 以下，再照平常每季往中間回來 1；圍著、打著的時候，畫面只寫「封鎖中」「交戰中」，不寫分數。
- 宣布獨立以後（還沒站穩、也沒收回來），每一季都算開戰機率，不必等窗口（`story.js` 的 `IND_WAR`：前兩季的倍數高，之後低）；對岸最多只肯等到 `stance.js` 的 `IND_WAIT`，不管哪一黨執政。
- 票數寫在內文的 `{rcYes}`、`{rcGap}`、`{amYes}` 這些欄位，只有內文會換，標題和結果不會。
- 舊場次在這幾個決定之後要換說法的，寫在 `tw_more_after.js`（`TW_AFTER`，只有 `v` 和 `cv`，接在原本的寫法前面）。

### 兩岸共用年表（`src/data/shared.js`）
同一件事兩邊都有一場時，要在這裡登記：`tw`、`cn` 是兩邊的場次 id，`when` 是事情發生的季度範圍，`facts` 是兩邊內文都要出現的日期、數字或原話。`how` 把台灣玩家的選擇對到一個代號，`did` 是中國玩家看到的「台北怎麼選」的機率（依當時的執政黨）。`tests/shared.test.js` 會檢查兩邊有沒有對上；改一邊的數字，另一邊也要跟著改。

### 中國玩家看到的舊事件（`src/data/events/cn_view*.js`）
原本從台灣角度寫的事件，中國玩家看到的是這裡的版本（標題、內文、選項文字與結果），效果沿用原事件。只有台灣才說得通的事件列在 `CN_SKIP`。
- `cn_view_again.js`、`cn_view_more.js`：同一件事第二次、第三次發生時的標題（`titles`）、內文（`again`）與結果（`outs`），三者的數目要一樣。寫了幾種，同一局最多就演幾次。
- 年度會議（兩會、七月政治局會議、北戴河、經濟工作會議…）：`ask` 是哪幾年要開會決定，其他年份用 `briefs` 寫成一行會議紀錄（圍海或打仗的那一年用 `hotBriefs`）；`textVariants` 可以寫圍海、打仗、停火以後的版本，加 `once` 就只演一次。會議只在當季開，過了就寫成摘要。`yearly()` 的 `hot` 有五種：`block` 圍海那一年、`war` 打仗那一年、`after` 停火以後三年內、`lifted` 沒有打起來、船撤回來以後一年內、`un` 宣布完成統一而台灣沒有接受以後一年內。
- `CN_MISFIT` 分五組：圍海或打仗時都不演、只有打仗時不演、只有圍海時不演、打過仗就不再演、停火（或開戰）滿 12 季、解圍滿 4 季才演。以最近一次開戰、停火或解圍（旗標 `lifted`，引擎設定）起算。
- 打仗時還會演的平常事件，換一種說法：選項加 `hot`（圍海或打仗的結果）或 `inWar(結果)`；內文用 `textVariants`，條件寫 `{ "phase": ["war"] }`，第一次才換的用 `WAR1(id)`。

### 中國開局的數字
- 會議室兩個數字：真話 `V`、急迫感 `W`（條件用 `{ "cn": "V", "gte": 60 }`）。`hot` 是急迫感連續幾季在 78 以上，`low` 是民心連續幾季在 20 以下。
- 民心連續低迷會有後果：先有人把數字晚交（`cx_low1`），再有人上門來談（`cx_low2`），最後可能換掉你（`cn_oust_elders`）；第四季起合法性每季往下掉。
- 對台關係有上限（`taiwanRoof`）：看對面誰執政、桌上多急、門開著沒有；圍海時最多 22、打仗時最多 8，停火後從 10 起每季回來 1.5。
- 開戰不會穩贏（`src/engine/wartime.js`）：平常聽到的真話決定仗打得準不準（`truthMult`：55 是一倍，每差 10 分差 6%）；同一招用越多次效果越差（`faded`），打得太順的那幾季收斂（`soften`），對面能撐多久開打以前算不準（`w.grit`），拖得越久意志、補給、國際支持都往下掉（`STRAIN_CN`）。連續失利滿 4 季，每季都可能被換下來（`OUSTED`、`oustChance`）。
- 停火以後，航道、補給、國際支持和兩邊的意志每季補回一成（`src/engine/postwar.js` 的 `easeWar`），隔得越久，下一場仗越像從頭開始。

### 台灣開局的文字層（`src/data/events/tw_more*.js`）
同一件事第二次、第三次來怎麼寫，圍海或打仗時怎麼寫，每個選擇當下發生什麼。只換文字，不動效果、條件和出現機會。

| 欄位 | 用途 |
|---|---|
| `text`、`title` | 第一次的內文、標題 |
| `again: […]` | 第二次起依序換 |
| `hot`、`war`、`block` | 圍海或打仗／打仗／圍海時的內文，可以是一串，依次數輪流 |
| `v: [[條件, 內文]…]` | 條件成立時優先；寫到 `phase` 的最先，其次是 `war`／`block`／`hot`，再來是其他條件 |
| `keep` | 保留原事件的 `textVariants` |
| `c: [[第一次, 第二次…]…]` | 每個選項的結果 |
| `h: […]` | 每個選項在圍海或打仗時的結果 |
| `cv: { 選項: [[條件, 結果, 日後那一句]…] }` | 依處境換的結果 |
| `l`、`lv: { 選項: [[條件, 標籤]…] }` | 換標籤；同一個立場，過半和沒過半時做的事不一樣 |
| `lt: [[…]…]` | 每個選項第二次起，幾季後翻回來的那一句 |
| `open` | 換掉因果鏈的開場（空字串＝不要開場） |
| `max` | 同一局最多演幾次；不寫就以寫了幾種為準 |

- 後來補的寫法放在 `TW_ADD`（接在 `again`、`c`、`v` 後面）和 `TW_ECHO`（接在 `lt` 後面）。
- 「第幾次」分開算：內文看這件事演過幾次，結果看**這一項**選過幾次。第二次以後的結果句常寫成「又做了一次」（`SAME` 認得出來）；這一項以前沒選過時，退回第一次的寫法，或用 `TW_FRESH`。
- `tw_briefs.js` 是每年都有的情報摘要（對岸兩會、經濟會議、APEC…），每年一種寫法，分平時、緊張、圍海或打仗三組。
- 因果鏈的開場：哪一件屬於哪一條鏈寫在 `chains.json`，由誰走進來寫在 `src/engine/chains.js`。`lead` 是走進來的第一句，依這條鏈演過幾件輪流；`then` 是那個人不在以後由誰接手；`shut` 是那條線斷了以後改由誰帶進來；`known` 是演過其中一件，才知道這個人是誰。

### 什麼時候不演
- `CALM_ONLY`：圍海、打仗時都不會發生的事（去對岸開論壇、返鄉包機…）。`fitsWar`：打仗時只演寫了戰時版的，或列在 `WAR_TOO` 的（選舉、內閣、財政、天災…）。
- `TOO_SOON`：停火一年內、解圍半年內還不會來的事（論壇、包機、對岸的大單、做給選民看的軍演）。
- `ONLY_IN`、`TRUCE_ASK`：談判和求和的電話只在那個局面裡演；電話裡已經答應停火，或對面已經沒有人接電話，同一季不再問要不要談。
- 金門那條線剛要走下一幕就圍海或開戰，那一幕不演，退回前一步，等海面平靜了再來（`kinmen.js` 的 `unsent`）。
- `NO_TABLE`：宣布獨立以後就不會再有的事（對岸的論壇、惠台名單、談判桌、要不要把「和平協議」寫進政見、「九二共識」的辯論題）。沒有成功的那一次，兩年內不演。
- `CAMPAIGN`：選前才說得通的事，離下一次全國選舉超過幾季就不演。
- `DEADLINES`：有時效的事件，過了就寫成一行摘要；`settle` 是過期時照哪一項結算。
- `TAKEOVER`：就職那一季先交接，再組閣，再談蜜月期，其他的事排在後面。
- 前一任政府處理過的事，你上任後不會再從頭演一次（條件 `byGov: "事件 id"` 可以寫出「前一任決定的」那種說法）。
- 在野時不替玩家提案：不信任案改成 `opp_nc_vote`（先說差幾票，再問投贊成、反對還是不領票），罷免要就職滿一年，同一任期最多一次。

### 換了人
- `src/engine/cast.js`：會退休或離職的人都有接手的人（中國 `cn_kit.js` 的班子、台灣 `TW_LEFT`），內文的名字和代名詞會跟著換。
- 畫面上的臉和頭銜在 `src/ui/portrait.js`：總統換了人、議長來訪、台商搬回來，都看當時的處境。
- 部會首長每一局不同，所以內文不寫他們的代名詞；人名用 `{minister}`。
- 點名某一位首長的事（`cab_dissent`、`cab_resign`、`cab_initiative`、`party_cab_demand`）排進佇列時就記下是誰（`who`）；輪到它時，這個人已經不在那個位子上，就不演了。
- 人物第一次出場要先說他是誰（「海軍上校黃振宇」「台商洪啟文」）；提到一件事以前，先確定玩家演過（用 `seen` 分兩種寫法）。

### 國情簡報與頭條
- `src/data/briefs.js` 的每一句可以加：`at`（`block` 圍海、`war` 打仗、`hot` 兩者都用；沒有寫的只在平常用）、`calm`（緊張度 70 以上、或停火三年內不用）、`q`（只在這幾季用，例如春運、防汛、供暖）。同一句說過以後先輪別的，輪完才會再來。
- 圍海、打仗的句子有先後：`into: [起, 迄]` 是圍上來或打起來以後第幾季才說得通（0 是剛開始那一季，沒有寫迄就是一直可以）。停火以後的一年寫 `truce: 1` 到 `truce: 4`，那一季先說它。每一池在任何一季都要剩三句以上（`tests/briefs_data.test.js` 會查）。
- 最大的那幾個決定做完以後三季，對方的第一句和美國、日本的那一句先說它：句子加 `ext: ["declare_independence", "ok"]`（決定、一種或幾種結果），一句只說一次；這種句子的 `at` 可以寫 `any`，平常和打仗都能用。下一季的頭條寫在 `storyline.js` 的 `BIG_HEADS`。`player` 是只給這一邊開局的玩家看（先開打的是誰，各國說的話不一樣）。
- 簡報寫好以後，同一季船才圍上來、才開打：`world.js` 的 `newsNow` 把句子換成那個時候的，頭條先說這件事（`HOT_HEADS`）。
- 圍海、打仗到第二季以後，停火以後的四季，頭條第一則也是這件事：`storyline.js` 的 `HOT_NEXT`，兩邊各一份，`block`、`war`、`truce` 照順序一季說一句，說完就不再說；在野的時候停火由政府談成，當季就先說第一則，下一季換 `after`；船退走的那一季說 `lift`。
- `src/data/storyline.js` 的 `TIMELINE` 可以加 `hot`：那一季正在圍海或打仗時的寫法；`truce`：停火三年內的寫法。

### 支線（`src/data/sidelines.js`）
- 六條線，每局抽三條，一段接一段演。`cycle: true` 的那一條（選舉）每一屆大選的前一年春天從頭來一次，只演你還沒有親手處理過的那幾段；獎勵只算走得最遠的那一次，不會重複加。

### 財政條件
- `{ "fisc": "tariff", "gte": 2 }` 讀的是 `src/engine/fiscal.js` 的 `fiscView`：`aid tariff soe land debt ratio rating ratingIndex rate burden localDebt dependency swap special`。寫了別的名字，`validate.js` 會報錯。

### 日後的句子（`later`）
- 幾季以後翻回來的那一句，前面不一定有上下文：第一個提到的人要叫得出名字，不要用「他」「她」開頭；時間、季節、選舉要和實際隔的季數對得上。
- 走進來的人說「上次〈…〉，您選了…」，指的一定是更早的季，不會是同一季剛決定的事。
- 圍海或打仗的時候，平常日子的那一句多半接不上，另外寫在 `src/data/events/later_hot.js`（只換文字，效果和時間不變；兩岸同一件事，兩邊要一起改）：
  - `LATER_HOT`：圍海、打仗時做的決定，日後那一句接著當時的結果寫。台灣的選項寫了 `h` 又有日後的，一定要有一筆；平常那一句接得上，就寫 `KEEP`。
  - `NOW_HOT`：平常做的決定，翻回來的時候正在圍海或打仗。一個選項有好幾種日後的，用 `{ 原句: 新句 }` 寫。這一季船才圍上來的，同一季剛翻回來的那幾句也會跟著換（`relineNow`）。

### 那一頭（`src/data/serial.js`）
每季一到兩句，寫對岸同一季在發生什麼，或對岸怎麼看你上一季的決定（`ev`＋`pick`）。上一季做的是最大的那幾個決定之一（宣布獨立、罷免總統、先開打……），先說那一句：用 `big(決定, 結果, 地方, 內文, 條件…)` 寫，決定和結果的名字和 `src/data/extremes.js` 一樣。只給畫面看，不改數值。`min`／`max` 是開戰後第幾季才說得通；`told` 記下說過的那一句，同名的不再說；`needs` 要先說過那個名字，`skip` 說過那個名字就不說。剛圍上來、剛打起來的那一季，不說對岸怎麼看你上一季平常日子的決定（`turned`）。

### 六個人物的那一句（`src/data/register.js`、`register_cn.js`）
平常寫在 `first` 和 `lines`。圍海或打仗的時候說不通的，另外寫：`hot` 是圍著、打著都換（這一季戰時場次剛留下的印記不換），`war` 只在打仗時換，`fought` 是打過仗以後一直換。

### 做不到的目標
已經沒有機會的目標寫在 `goals.js` 的 `LOST`，畫面打 ✗ 並說明原因，「下一步」不再建議它。

### 寫法
- 內文 150 字以內，結果 90 字以內；每個選項至少兩項看得見的效果，其中至少一項是代價。
- 旁白用「你」，對白用「您」。人名、小地名和對話都是虛構的，不寫真實政治人物、真實政黨名稱。

### 先檢查初稿
- 新場次先寫成 JSON（一件，或好幾件的陣列；欄位是 `id`、`title`、`text`、`choices`，每個選項有 `label`、`out`、`effects`，可以有 `later`），跑 `node tools/check-draft.mjs 初稿.json`，沒有問題再搬進資料檔。
- 它看的是寫稿最常犯的錯：字數、選項數、至少兩個影響和一項代價、日後的句子用「他」「她」開頭、引號不成對、標點重複、不認得的 `{名字}`、不能用的字詞、簡體字。
- 代價寫在委員會動作（`caucus`）裡的在野場次，會被報成「沒有代價」，確認過就可以不管。劇情前後對不對得上，仍然要靠下面的測試和從頭讀一局。

### 相關測試
- `tests/lint_draft.test.js`：初稿檢查的每一條規則。
- `tests/shared.test.js`：兩邊的日期、數字、原話有沒有對上。
- `tests/tw_layer.test.js`：文字層的格式（條件、選項數、字數、重複）。
- `tests/tw_flow.test.js`：玩 24 局台灣，檢查重複、季節、選前選後、打仗時混進平時的事、換人。
- `tests/china_flow.test.js`：玩 22 局中國，檢查年度會議的季節、圍海與戰時的場次、停火的順序、會議室的人。
- `tests/continuity.test.js`：日後的句子認不認得出人、時間和季節對不對、圍海和打仗時有沒有換說法、做了決定以後後果等不等得到、同一局有沒有兩件事同名、選舉那條線每一屆會不會來。
- `tests/coalition.test.js`：入閣以後的規則和十四場戲。
- `tests/after.test.js`：最大的那幾個決定做完以後，該來的場次有沒有來，罷免和修憲有沒有照規定走。
- `tests/world.test.js`：國情簡報的輪流和戰時用句。
