# CURRENT_STATE

## 目標

建立個人自用《英雄聯盟（League of Legends）觀賽分析系統》的可查證文件基線；先確認資料、授權與限制，再進入正式應用程式開發。

## 目前狀態

- 文件階段已完成並經審核（`docs/SPEC_REVIEW.md`）；已建立 Git repository，尚未建立應用程式或安裝依賴。
- 已補上分析與 AI 模組（`docs/AI_ANALYSIS.md`、ADR-006）及歷史資料本機匯入原則（ADR-007）。
- 已建立產品需求、架構、資料來源、研究、路線圖、任務、測試、決策、專案規則與 AI 交接文件。
- 已確認 Data Dragon 可作版本化靜態資料；Riot Standard APIs 適合一般玩家／對局資料，但不保證職業賽 live telemetry。
- Riot 官方職業賽 near-real-time 資料目前由 GRID 供商業用途；非商用 LDP 仍在規劃，因此此能力為 blocked。
- MVP 基線是 Data Dragon＋手動賽程／名單＋手動／模擬事件；每筆狀態標示來源、時間、可信度與 `dataMode`。

## 已知問題

- 未確認 GRID 對個人／非商用作品集的資格、費用、合約、區域與開放時程。
- 未用合法 Riot key 實測 Match-v5／Spectator-v5；文件只記錄官方契約，不宣稱特定帳號或職業賽覆蓋。
- 魚丸工具只可確認公開單排帳號追蹤方向；缺少公開 URL、完整功能、資料源與授權規格。
- 技術棧 ADR-005 仍是 Proposed；正式寫程式前需使用者確認或以 Gate 0 spike 決定。

## 試過但放棄的做法與原因

- 未採 LoL Esports 未文件化端點／爬蟲：缺少受支援契約、授權與 SLA，不適合作核心依賴。
- 未把 Riot Spectator-v5 當職業賽 live feed：官方未承諾該覆蓋。
- 未以微服務或桌面 App 作預設：尚無足以抵銷維運與打包成本的需求證據。

## 關鍵檔案

- `README.md`：入口與現階段結論。
- `docs/PRD.md`：目標、情境、範圍與待決事項。
- `docs/ARCHITECTURE.md`：模組、資料模型、API、同步與暫定技術方案。
- `docs/DATA_SOURCES.md`／`docs/RESEARCH_SOURCES.md`：採用判斷與來源證據。
- `docs/TASKS.md`／`docs/TESTING.md`：實作順序與驗收。
- `DECISIONS.md`：append-only 決策；ADR-005 尚待確認。
- `docs/AI_ANALYSIS.md`：勝率、BP、AI 分析師設計。
- `docs/SPEC_REVIEW.md`：規格審核與修正紀錄。

## 注意事項

- 不得把 Riot 玩家 API、網站內部端點或第三方頁面描述成官方職業賽即時 API。
- UI 必須區分 `live`、`delayed`、`manual`、`simulated`、`historical`；未知延遲不可填 0。
- personal key 不可支撐公開服務；公開部署是需重新查政策與授權的獨立階段。

## 下一步

1. 使用者確認 MVP 首要聯賽／賽事、語系及手動輸入深度 → 預期得到明確第一個垂直切片 → 若未決，預設只做一場自製 BO3 fixture。
2. 決定是否申請 Riot personal key、是否接受 TypeScript＋SQLite 方向，以及 G0-06／G0-07 → 預期新增 ADR 接受或替代 ADR-005 → 若不申請，Phase 1 完全離線。
3. 完成 `TASKS.md` Gate 0 後才初始化程式 → 預期乾淨 clone 可執行 fixture demo → 失敗先查 runtime、package scripts 與 schema 契約。

## 驗證方式

- 文件清單、總行數與關鍵 live／blocked／personal-key 敘述已重新搜尋檢查。
- 研究筆記已由不同代理撰寫並由主代理完整讀回；主文件已依其 GRID／魚丸證據校正。
- 尚未執行應用程式、API、瀏覽器或建置測試，因本階段沒有正式程式碼。
