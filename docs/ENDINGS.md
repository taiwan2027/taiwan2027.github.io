# 結局設計規格（給接手實作的人）

> 狀態：**v0.4 已實作最小版本**（見下方），其餘仍為設計稿。
>
> **已實作（`src/engine/endings.js`，狀態存在 `S.gameOver = { id, title, text, turn }`，存檔版本 4）**
> - 台灣「任期結束」：`tw_term_end_turnover`（總統選舉政黨輪替）、`tw_term_end_recall`（罷免通過）、`tw_term_end_impeachment`（彈劾成立），三種文字不同。
> - 中國「領導層更替」：`cn_leadership_change`，合法性與穩定同時 < 15 連續 3 回合（計數存在 `S.streaks.cnCollapse`）。
> - 「長期僵持」：`frozen_stalemate`，第 120 回合（2036 年 12 月）結束時觸發，時間上限暫定 120 回合而非下文建議的 252 回合；依玩家國家七項數值平均 ×0.8 ＋（100 − 緊張度）×0.2 評分，分 勝／慘勝／平／敗／慘敗。
> - 台灣三種「任期結束」附任內評分（同長期僵持的算法），可選「就此收手」（保持結局）或「以新任總統繼續」（`continueAsNewPresident`：結局記入 `S.endingsSeen` 供最後回顧，清除 `gameOver` 後照常進行）。長期僵持與領導層更替不能繼續。
> - 結局後 `endTurn`、`performAction`、`assignTask`、`resolveEvent` 都回傳失敗；畫面沿用 `#modal` 顯示結局與按鈕。
> - **TODO**：`annexation`、`regime_collapse`、`intl_stabilization`、`mutual_ruin`、`negotiated_framework`、`surrender_without_war`、`endings.json` 資料格式、背景國家模擬、結局回顧畫面。
>
> 原設計稿：本文件定義結局清單、各國勝負、觸發條件骨架、資料格式與引擎需求。
> 數值門檻與指標權重都是**起始建議值**，需要用平衡測試調整。
> 寫給：負責實作結局系統的人。請先讀 `docs/EVENTS.md`（事件與條件語法）與 `docs/ROADMAP.md`。

## 0. 設計原則

1. **結局是少數、難達成的終局。** 擬真世界裡，二十年內最常見的結果是「沒有結局」，也就是長期僵持。所以大多數遊戲會走到時間上限，才依指標評分。
2. **沒有一個結局能靠單一數值達成。** 一律要「多項指標、持續數回合、再加一個轉折事件」，避免數值剛好碰到門檻就結束。
3. **結局是因果鏈的終點。** 每個結局都要能追溯到玩家做過的選擇（見 §6 回顧畫面）。
4. **勝負因玩家而異。** 同一個結局，四個國家的評價不同（見 §3）。
5. **軍事維持國家層級抽象。** 結局不描寫作戰過程，只描寫戰略後果。
6. **中立。** 不預設任何「正確」結局；每個結局的文字都要呈現代價。

## 1. 結局清單

| ID | 名稱 | 類型 | 頻率（目標） |
|---|---|---|---|
| `annexation` | 中國統一台灣 | 終局，有三條路徑 | 罕見 |
| `regime_collapse` | 台灣守住、中共政權瓦解 | 終局，有後續分岔 | 極罕見 |
| `intl_stabilization` | 政權崩潰後的國際穩定與託管 | 終局，只能接在 `regime_collapse` 之後 | 極罕見 |
| `frozen_stalemate` | 長期僵持（時間到） | 時間上限結局，依指標評分 | **最常見** |
| `mutual_ruin` | 兩敗俱傷 | 失敗型終局 | 罕見 |
| `negotiated_framework` | 談判後的框架性安排 | 終局 | 很罕見 |
| `surrender_without_war` | 台灣不戰而屈 | 終局，是「內部演變」路徑的獨立版本 | 罕見 |

> 使用者原本的三個結局是前三個。其中「他國與台灣佔領中國」依 §2.3 改成「政權崩潰後的國際穩定與託管」。
> 原因：核武國家加上 14 億人口，直接軍事佔領在現實中幾乎不可能，把它當一般結局會破壞擬真。
> 如果之後仍想保留「軍事佔領」版本，請做成**隱藏、近乎不可達**的分支，且途中必須經過高核升級風險事件（見 §2.3 末段）。

## 2. 各結局的條件骨架

### 前置條件（重要，必須先處理）
目前引擎只模擬**玩家控制的國家**，其他國家的數值不會隨時間變化。因此以下指標在玩家不是該國時是靜態的：

- 「中國政權壓力」需要中國的 `legitimacy`、`stability`、`gdp`、`budget`、`approval` 會隨時間變化。
- 「台灣抵抗力」需要台灣的對應數值，同理。

可選方案：
- **A（建議）：加一個「背景國家模擬」。** 非玩家國家每回合依簡單規則漂移（回歸均值、受全球景氣與緊張度影響、受事件旗標影響），並偶爾以規則式 AI 做出政策選擇。不用做得很細，但要讓指標會動。這也是 `docs/ROADMAP.md` 中「AI 國家自主行動」的最小版。
- **B：** 結局只由 `tension`、`world`、`relations.*` 與旗標決定，不讀對方國家的內部數值。簡單，但擬真度低，且瓦解類結局幾乎無法觸發。

下列條件骨架以方案 A 為前提。

### 衍生指標（引擎每回合計算，不存檔）
以 0–100 表示，權重是起始值：

- `twResilience`（台灣抵抗力）= 0.25 readiness + 0.2 stability + 0.2 legitimacy + 0.15 trade + 0.1 relations.usa + 0.1 relations.japan（以台灣數值計）
- `twErosion`（內部侵蝕）= 由影響力作戰相關旗標與民調推得：假訊息、滲透案曝光後未處理、信任下滑、政黨極化。**資料來源是 parties-influence 與 const-poll 兩個工作階段的成果**，細節等它們完成後對接。
- `cnPressure`（中國政權壓力）= 0.3 (100 − legitimacy) + 0.25 (100 − stability) + 0.2 (100 − gdp) + 0.15 (100 − budget) + 0.1 (100 − approval)（以中國數值計）
- `cnCohesion`（黨內凝聚）= 由中共黨政運作事件的旗標決定（派系、反腐、地方落差）。
- `escalation`（升級程度）= `tension` 與升級階梯旗標（`ladder_*`）、危機事件的組合。
- `intlSupport`（國際支持）= `relations.*` 與國際機構、多邊旗標（`legal_record`、`multilateral_credibility`、`trade_network`）的組合。

### 2.1 `annexation` 中國統一台灣（三條路徑，同一結局、不同結語）
共同條件：`turn ≥ 60`，且 `twResilience < 35` 持續 **8 回合**。

| 路徑 | 額外條件 | 結語重點 |
|---|---|---|
| 軍事強制 | `escalation ≥ 85` 持續 6 回合，`relations.usa < 30` 或 `ally_wavering` 旗標，且已經過升級階梯最後階段 | 代價沉重、國際反應、後續治理困難 |
| 封鎖加政治瓦解 | `ladder_energy_quarantine` 已發生，`twErosion ≥ 60`，能源與金融韌性旗標（`energy_buffer`、`financial_backstop`）皆未建立 | 非全面戰爭，但經濟與社會被逼到談判桌 |
| 內部演變 | 與 `surrender_without_war` 同源，但以「選舉與制度結果」呈現 | 見下 |

玩家若曾通過轉折事件（例如 `offramp_window` 中選擇重大讓步），可在條件中加權重，但**一定要保留玩家挽回的機會**：結局觸發前一至兩回合要有「最後關頭」事件，給出明確的轉折選項。

### 2.2 `regime_collapse` 台灣守住、中共政權瓦解
條件：
- `turn ≥ 80`
- `cnPressure ≥ 65` 持續 **12 回合**
- `cnCohesion < 35`
- 台灣仍然自主（`annexation` 條件未成立且 `twResilience ≥ 45`）
- 並且出現一個**引爆事件**（需新寫，例如經濟金融危機疊加高層權力鬥爭）

**重點：台灣守住不會直接讓政權垮台。** 瓦解只能來自長期內部指標惡化。外部壓力（制裁、孤立）可以加速，但不能單獨造成。

結局後的分岔（做成後續事件或結語選項）：
- 有序轉型
- 區域分裂
- 軍人干政
- 長期內亂

> 核武控制權是現實中最大的風險，請用**抽象事件**處理（例如「核指揮控制不確定性」引發各國高度緊張與協調），不要描寫任何具體的指揮鏈或技術細節。

### 2.3 `intl_stabilization` 政權崩潰後的國際穩定與託管
條件：
- 只能在 `regime_collapse` 已發生之後觸發
- `intlSupport ≥ 55`
- 國際機構旗標顯示有多邊授權基礎（例如 `multilateral_credibility`）
- 區域不穩定事件已被處理（避難、核設施安全、跨境衝突）

內容：以**穩定與人道行動**為主，不是征服。結語要呈現：主權爭議、地方抗拒、各國利益拉扯、重建成本。

> 可選的隱藏分支「軍事佔領」：只有在 `regime_collapse` 之後、且 `escalation ≥ 90` 並累積多個核升級風險事件時才可能出現；整體機率要極低，且結局文字要說明這是極端、高風險的情境。

### 2.4 `frozen_stalemate` 長期僵持
條件：到達時間上限（建議 **2047 年 12 月 = 第 252 回合**）且未觸發其他結局。
依據指標評分：`twResilience`、`cnPressure`、`escalation`、`intlSupport`、各國數值，給出各國的「結語等級」（見 §3）。這是最常見的結局，**也是最需要認真寫結語的一個**。

### 2.5 `mutual_ruin` 兩敗俱傷
條件：`escalation ≥ 90` 持續 4 回合，`world ≤ 25`（全球景氣崩盤），且有至少兩個重大危機事件已發生。所有玩家都算失敗，只依「損失程度」排名。

### 2.6 `negotiated_framework` 談判後的框架性安排
條件：`tension` 曾經很高，之後 `tension ≤ 30` 持續 10 回合，雙方都完成領袖峰會事件（`leaders_summit_offer` 之類）並且都有重大讓步旗標。內容必須呈現**各方都不完全滿意**的妥協，且含不確定的後續風險。

### 2.7 `surrender_without_war` 台灣不戰而屈
條件：`twErosion ≥ 70` 持續 10 回合，`legitimacy < 30`，`approval < 30`，且沒有任何有效的反制旗標（媒體素養、反滲透法制、查核機制）。
這是「內部演變」路徑的獨立版本，強調：**沒有發生戰爭，但社會信任與制度被逐步掏空**。結語必須呈現過度反應（獵巫、寒蟬）與反應不足兩邊的風險，不指控任何具體群體。

## 3. 各國勝負評價

每個結局為四個國家各寫一段結語與等級：`勝 / 慘勝 / 平 / 敗 / 慘敗`。

| 結局 | 台灣 | 中國 | 美國 | 日本 |
|---|---|---|---|---|
| `annexation` | 慘敗 | 勝（或慘勝，看路徑與代價） | 敗（戰略挫敗） | 敗 |
| `regime_collapse` | 慘勝／勝 | 慘敗 | 勝，但需承擔後續責任 | 慘勝 |
| `intl_stabilization` | 勝（看自主程度） | 敗（政權不再） | 慘勝 | 慘勝 |
| `frozen_stalemate` | 依指標 | 依指標 | 依指標 | 依指標 |
| `mutual_ruin` | 慘敗 | 慘敗 | 慘敗 | 慘敗 |
| `negotiated_framework` | 平／慘勝 | 平／慘勝 | 平 | 平 |
| `surrender_without_war` | 慘敗 | 勝 | 敗 | 敗 |

「等級」建議用分數算出，不要寫死：把四國各自的 `gdp`、`stability`、`legitimacy`、`readiness`、`relations`，以及人道與國際形象指標加權，再依結局類型調整基準。

## 4. 資料格式建議（`src/data/endings.json`）

沿用事件的條件語法，讓接手的人**幾乎不用寫引擎程式**：

```jsonc
{
  "id": "annexation",
  "title": "…",
  "minTurn": 60,
  "requires": [ /* 沿用 conditions 語法；可含衍生指標與持續條件 */ ],
  "sustained": { "condition": [ { "stat": "twResilience", "lt": 35 } ], "turns": 8 },
  "lastChance": "annexation_last_chance",   // 觸發前的最後關頭事件 id
  "variants": [                              // 同一結局的不同路徑
    { "id": "coercion", "if": [ /* 條件 */ ], "text": "…" }
  ],
  "outcomes": {                              // 各國視角
    "taiwan": { "grade": "defeat", "text": "…" },
    "china":  { "grade": "win",    "text": "…" },
    "usa":    { "grade": "defeat", "text": "…" },
    "japan":  { "grade": "defeat", "text": "…" }
  }
}
```

結局檢查每回合在事件之後執行；一旦觸發，寫入 `S.ending = { id, variant, turn }`，停用「結束回合」並顯示結局畫面。

## 5. 引擎需求清單

1. **持續條件**：`sustained`（連續 N 回合成立）。需要在狀態中記錄各條件的連續回合數，**要進存檔**。
2. **衍生指標**：在 `src/engine/` 新增模組計算 §2 的指標，不存檔，每回合重算。
3. **結局檢查**：新增 `src/engine/endings.js`，在 `endTurn` 事件之後呼叫；提供 `checkEndings(S)`、`ending` 狀態。
4. **背景國家模擬**：見 §2 前置條件。
5. **結局畫面與「繼續觀察」選項**：UI 新模組，不要塞進 `render.js` 的大函式。
6. **存檔**：`S.ending`、持續條件計數、回顧資料都要進存檔。**存檔版本號目前由 const-poll 工作階段升到 3，請等它完成後再升到 4**，並寫遷移。
7. **驗證器**：擴充 `validateEvents` 或新增 `validateEndings`：檢查結局 id 唯一、`lastChance` 事件存在、四國結語齊全、條件鍵合法。
8. **測試**：
   - 每個結局都有一條可到達的路徑（用腳本推到該狀態），**且大多數隨機遊戲不會誤觸結局**。
   - 持續條件的邊界值。
   - 同一回合多個結局條件成立時的優先順序（建議：`mutual_ruin` ＞ `annexation` ＞ `regime_collapse` ＞ 其他，並寫在文件中）。
   - 結局後存檔載入仍停在結局畫面。
   - 時間上限結局在第 252 回合觸發。

## 6. 結局回顧畫面（研究用途）

結局畫面除了結語，還要提供：
- **年表**：依回合列出關鍵事件與玩家選擇。
- **因果鏈**：顯示「哪幾個選擇或旗標把你帶到這個結局」，例如升級階梯走到哪一階、哪些反制旗標有／沒有建立。
- **各國指標曲線**：整局的 `twResilience`、`cnPressure`、`escalation`、`intlSupport` 折線圖。
- **反事實提示**（選配）：「如果在第 N 回合選了另一個選項，結局可能不同」，只列出關鍵轉折，不做精確預測。

需要在遊戲過程中每回合記錄一份輕量歷史（指標與關鍵選擇），並進存檔（注意大小，必要時只存關鍵回合）。

## 7. 與其他工作的銜接

| 工作 | 對結局的影響 |
|---|---|
| const-poll（民調、憲政、公投） | 提供 `legitimacy`／民調資料與公投結果，供 `twErosion` 與 `negotiated_framework` 使用；公投與修憲事件可作為結局的轉折事件 |
| parties-influence（政黨、中共黨政、影響力作戰） | 提供 `twErosion` 與 `cnCohesion` 的旗標來源；滲透、認知作戰事件是 `surrender_without_war` 與 `annexation` 內部演變路徑的前置 |
| real-map（地圖） | 區域特性與劇情鉤子（`src/data/map/hooks.js`）可補充結局回顧中的地理脈絡，非必要 |
| 科技戰與 AI（`tech.json`） | 旗標 `chip_resilience`、`ai_standards`、`rd_talent` 納入 `twResilience` 或 `intlSupport` |

## 8. 風險與待查證

- 所有門檻與權重為起始建議值，需用大量模擬調整，使「大多數局走到僵持」。
- 「核武控制」與「政權瓦解後的區域情勢」是高度推測性的主題，結局文字請維持**情境描述**，不要寫成預測。
- 與真實政黨、真實人物有關的結語不得指名或指控（沿用 `docs/EVENTS.md` 的邊界）。
- 國際託管類結語若引用具體國際法機制或聯合國程序，請對照官方資料查證後再寫。

## 9. 建議的實作順序

1. 背景國家模擬（最小版）與衍生指標。
2. `endings.json` 格式、`checkEndings`、`sustained` 條件、驗證器與測試。
3. 先做 `frozen_stalemate`、`mutual_ruin`（最容易）。
4. 再做 `annexation` 三路徑與「最後關頭」事件。
5. 再做 `regime_collapse`、`intl_stabilization` 與引爆事件。
6. 最後做 `negotiated_framework`、`surrender_without_war`、結局回顧畫面與平衡調整。

## 中國開局的結局（現況）

內文在 `src/data/cn_endings.js`，由 `src/engine/cnending.js` 照這一局發生過的事挑選，尾聲最多三句。

| ID | 名稱 | 什麼時候發生 |
|---|---|---|
| `war_annexation_coercion` | 以武力完成統一 | 開戰後台灣的戰力連續兩季見底 |
| `cn_war_leadership_change` | 戰時領導層更替 | 前線一直打不下去，補給、民心歸零連續兩季而合法性還有 60 以上，或仗還在打的時候被會議室裡的人換下來 |
| `war_regime_collapse_cn` | 政權動盪 | 補給、民心歸零連續兩季，合法性不到 60 |
| `war_mutual_ruin` | 兩敗俱傷 | 兩邊的意志都見底 |
| `cn_leadership_change` | 領導層更替 | 平時合法性和穩定連續兩季都不到 15、清洗失敗、會議室裡的人換掉你（`cx_dinner`、養病的那三個星期）、民心低迷滿七季又打發走上門來談的人（`cx_low2`，合法性不到 35），或你自己說累了 |
| `frozen_stalemate` | 和緩共處的年代、長期僵持、疲憊的僵持、漂亮的報表、目標年還掛在牆上、沒有人說話的海峽、劍拔弩張的僵局 | 走到 2040 年第 4 季、沒有打過仗：先看家裡的經濟與穩定，再看會議室的真話與急迫感，最後看對台關係（`chinaRest`） |
| `frozen_stalemate` | 戰後的脆弱和平、戰爭未止 | 走到 2040 年第 4 季，已經停火，或還在打 |

「宣布完成統一」的三條路（威嚇、談判、內部演變）在 `src/engine/extreme.js`。
