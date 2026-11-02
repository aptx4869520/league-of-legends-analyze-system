# 路線圖

路線圖以 gate 而非日期承諾管理；每期只有在驗收與文件更新完成後才進下一期。

## Phase 0：證據與可行性（目前）

**交付**

- 產品、架構、資料來源、測試、任務與交接文件。
- Data Dragon、Riot API、職業賽 live data 的可用性與授權結論。
- 可替換架構與 `dataMode` 定義。

**Exit gate**

- 所有 P0 功能都有合法資料流程或 fixture/manual fallback。
- 使用者確認首版範圍、首要賽事與 ADR-005 技術方向。
- blocked 功能沒有被列為 MVP 必要條件。

## Phase 1：離線可展示的垂直切片

**交付**

- 專案骨架、schema、SQLite migration 與 seed fixture。
- Data Dragon 指定版本同步；英雄／裝備查詢。
- 一場系列賽的賽前頁、單局控制台、手動事件與模擬重播。
- provenance、stale/error UI 與基本 accessibility／RWD。

**Exit gate**

- 無網路、無 API key 可完成 demo。
- fixture schema、domain、API 與 UI 契約測試通過。
- 實際瀏覽器驗證桌面第二螢幕與窄版版面。

## Phase 2：受控的真實資料整合

**交付**

- 視決策加入 Riot personal key 的一般對局 provider。
- 經審核的賽程／名單匯入或第三方 provider。
- retry、rate limit、快取、來源健康狀態與 provider feature flags。

**Exit gate**

- 不用真實 key 的 CI 測試完整；真實 API 只做本地 opt-in smoke test。
- 429、403、schema drift、source outage 都有可見降級行為。
- 來源條款、覆蓋與退出步驟已記錄。

## Phase 3：觀賽分析體驗

**交付**

- 隊伍／選手比較、版本與英雄池筆記、事件時間線與衍生指標。
- 賽前／賽中／賽後資訊密度與導覽優化。
- 可重播的作品集案例與技術說明。

**Exit gate**

- 衍生指標公式有測試與來源說明。
- 使用者測試證明查詢速度與資訊層級優於分散開分頁。

## Phase 3.5：勝率、BP 與 AI 分析

**交付**

- 歷史資料本機匯入（ADR-007）與合成 fixture。
- 英雄／選手 BP 統計、勝率基準模型與多特徵模型、系列賽 Monte Carlo。
- BP 規則引擎與沙盤、AI 分析師（ADR-006）。

**Exit gate**

- 資料洩漏測試通過；回測優於基準並附校準圖與模型卡。
- AI 評估問題集中，回答數字 100% 可追溯到工具結果。
- 公開 demo 不含未授權資料。

## Phase 4：公開作品集部署（選配）

**前置條件**

- 重新查證 Riot 政策；需要 Riot API 時取得相符的 production access。
- 秘密管理、隱私政策、資料刪除、監控、成本上限與 abuse protection 完成。
- Demo 預設使用 fixture；真實 provider 可安全關閉。

**不自動進入此期**：公開部署會改變授權、隱私、維運與成本，需使用者再次確認。

## Phase X：官方職業賽 live provider（blocked）

只有 `docs/DATA_SOURCES.md` 的四項 live gate 全部通過才排期。未通過時，不以反向工程或未文件化端點繞過。

