# 台海2027（國家戰略模擬器）

遊戲從 **2027 年第 1 季**開始，一回合代表一季（到 2036 年第 4 季，共 40 回合），每季 6 點行動點數。開局只能選台灣總統或中國最高領導層，選定後不能更換；可選角色定義在 src/data/playable.js。

回合制國家戰略模擬（抽象化數值，非真實作戰模擬）。

## 指令
```
npm install        # 第一次
npm run dev        # 開發伺服器（http://localhost:5173）
npm test           # 引擎單元測試（Node 內建 test runner）
npm run build      # 打包到 dist/
```

## 結構
```
src/
  data/      純資料：國家、事件、行動、單位任務（之後擬真化主要改這裡）
  engine/    純邏輯，不碰 DOM：state / actions / turn / save / rng
  ui/        畫面：render（重畫）、overlay（事件視窗與提示）
  main.js    把引擎與畫面接起來（事件委派、自動存檔）
tests/       引擎測試
docs/ROADMAP.md   擬真化路線圖與網頁／APP 決策
```

## 設計重點
- **引擎與畫面分離**：引擎只吃 `S`（狀態物件）並回傳 `{ ok, message }`，不使用 `alert` 或 `document`，所以網頁版與 APP 版可共用。
- **種子亂數**：狀態內存 `rng`，同樣的種子與操作會得到同樣的結果；用於測試、除錯與平衡性模擬。
- **自動存檔**：每次操作後寫入 `localStorage`；若停在事件決策時重新整理，會接續顯示該事件。
- **宣告式資料**：行動與事件的效果是資料而非函式，可存檔、可測試、之後可改成 JSON 載入或給非程式人員編輯。
