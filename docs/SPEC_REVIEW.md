# 規格審核紀錄（2026-11-02）

審核對象：Codex 產出的文件基線（README、AGENTS、CURRENT_STATE、DECISIONS、PRD、ARCHITECTURE、DATA_SOURCES、RESEARCH_SOURCES、ROADMAP、TASKS、TESTING、HANDOFF）。
審核基準：使用者的 8 項產品前提。

## 1. 總評

整體品質高，**採用為基線**。資料真實性（`dataMode`）、provider adapter、外部 ID 映射、append-only 決策、無秘密 demo、降級而不中斷等設計都正確且可擴充。對 Riot API／GRID／LoL Esports 端點的授權判斷保守但有依據，保留。

## 2. 前提對照

| # | 使用者前提 | Codex 規格 | 判定 |
|---|---|---|---|
| 1 | 不商用、自用 | 已明確非商用，公開部署另設 gate | ✅ |
| 2 | 可擴充、不寫死 | adapter、capabilities、repository ports、ADR-005 暫不鎖框架 | ✅ |
| 3 | 作品集展示 | 無秘密 fixture demo（AC-06）、Phase 4 選配部署 | ✅ |
| 4 | 搭配看比賽 | 賽前／賽中／賽後、第二螢幕 | ✅ |
| 5 | 英雄／道具／選手／比賽／即時 | 前四項 ✅；即時為 blocked，改用手動／模擬 | ⚠️ 合理，但需讓使用者知情（見 §3.3） |
| 6 | 本地運行、可轉作品集 | 模組化單體＋SQLite，部署演進路徑清楚 | ✅ |
| 7 | 參考 Sheep / 魚丸 | 有查證與邊界，只借鏡資訊架構 | ✅ |
| 8 | **AI 分析勝率、選角、BP** | **完全缺漏**；PRD 甚至寫「成功不是預測勝負」、非目標含「即時勝率承諾」 | ❌ 必須補 |

## 3. 修正內容

### 3.1 補上 AI 分析模組（前提 8）

- 新增 `docs/AI_ANALYSIS.md`：勝率模型、BP 統計／建議、AI 分析師的設計、評估方法與限制。
- PRD：新增 UC-06／UC-07、P1 能力列與成功指標；將原非目標改寫為「不提供下注與必勝承諾」，但**允許附不確定性的勝率估計**。
- ARCHITECTURE：新增 `analytics`、`draft`、`ai-analyst` 模組。
- DECISIONS：新增 ADR-006（數字由模型計算、LLM 只解讀）。
- TASKS：新增 Epic H（分析與 AI）。ROADMAP：新增 Phase 3.5。

### 3.2 補上歷史職業賽資料來源路徑

勝率與 BP 統計需要大量歷史職業賽資料（選角、禁用、勝負、patch）。原規格把 Oracle's Elixir、Leaguepedia 都列為 `conditional` 但沒有後續路徑，導致前提 8 無資料可用。

修正：新增 ADR-007「歷史資料僅本地匯入、不再散布」：

- 使用者自行下載的公開資料（如 Oracle's Elixir CSV）或 Leaguepedia（CC BY-SA，需署名）只在本機匯入，**不提交進 repo、不在公開 demo 使用**。
- 公開 demo 的分析畫面使用自製合成資料，並標示 `simulated`。
- 每個來源仍需完成 DATA_SOURCES §2.3 的條款審查表後才進 adapter。

### 3.3 即時資料：維持 blocked，但列為使用者決策

Codex 將 LoL Esports 非文件化端點判為不可作核心依賴，這個判斷正確。但「看比賽時要手動輸入擊殺」對使用體驗衝擊大，使用者應明確知道這個取捨。新增 Gate 0 決策 G0-06：是否允許一個「預設關閉、僅本機、永不進 demo、標示為 `delayed / unverified`」的研究型 adapter。決定權在使用者，未決定前維持 blocked。

### 3.4 小修正

- `ARCHITECTURE.md` 上傳了兩份相同內容，只保留一份於 `docs/`。
- 新增 `.gitignore`、`.env.example`，落實 AGENTS「禁止提交 `.env*`」與 `data/` 不入庫。
- README 新增 AI 分析能力列與本文件連結。
- 補上 repo 名稱 `league-of-legends-analyze-system`（GitHub 不接受空白）。

## 4. 未修改但建議注意

- ADR-005 技術棧仍為 Proposed。審核建議：MVP 採 TypeScript 全端（Next.js）＋SQLite；Bradley–Terry、Monte Carlo 與基本統計在 TypeScript 中即可實作，Python 只在日後需要 LightGBM 等訓練時以「離線訓練腳本 → 匯出模型參數」加入，不另開常駐服務。
- 手動事件控制台建議 MVP 只做「scoreboard 級」（比分、塔、龍、巴龍、經濟差），事件級時間線放後期，降低觀賽時的操作負擔（對應 PRD 待決事項 3）。
