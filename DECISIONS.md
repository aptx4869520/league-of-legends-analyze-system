# 技術決策紀錄（Append-only）

規則：只新增，不改寫或刪除舊決策。推翻舊決策時新增一筆，註明取代的編號、原因與 migration 影響。

## ADR-001：將資料真實性視為一級領域概念

- 日期：2026-11-02
- 狀態：Accepted
- 決策：每筆比賽狀態必須帶來源、取得／觀測時間、可信度與 `dataMode`（`live`、`delayed`、`manual`、`simulated`、`historical`）。UI 永遠顯示模式與 freshness。
- 原因：目前無法確認個人專案可取得官方職業賽即時資料；若只在 UI 文案臨時標示，日後容易把模擬或延遲資料誤當 live。
- 代價：資料模型與測試較複雜；所有 provider 都需包裝 provenance metadata。

## ADR-002：MVP 不依賴職業賽即時 feed

- 日期：2026-11-02
- 狀態：Accepted
- 決策：以 Data Dragon、手動資料、可匯入 JSON/CSV 與自製 fixture 完成端到端 MVP；真實職業賽 live provider 在授權與技術 gate 通過前維持 blocked。
- 原因：避免不可得或未授權資料使產品無法交付，也避免把未文件化網站端點變成長期技術債。
- 代價：第一版不會是全自動 live score 服務；需設計高效率手動控制台與可信 demo。

## ADR-003：採 provider adapters 與 canonical domain model

- 日期：2026-11-02
- 狀態：Accepted
- 決策：外部資料先經 adapter 驗證與正規化，UI 與 domain 不直接依賴 provider schema；外部 ID 另表映射。
- 原因：賽事資料來源、schema、授權與覆蓋可能更換；隔離變動能保留 UI 與歷史資料。
- 代價：初期多一層轉換與契約測試。

## ADR-004：以模組化單體作第一版部署形態

- 日期：2026-11-02
- 狀態：Accepted
- 決策：第一版使用單一 repository／process 的 Web 應用與本地資料庫；依 domain 模組分層，不拆微服務。
- 原因：單人本地工具沒有證據需要分散式系統；模組化單體可降低維運與除錯成本，同時保留後續拆出 sync worker 的邊界。
- 代價：長時間同步任務可能與 Web process 共用資源；只有量測證明需要時再拆分。

## ADR-005：暫定 TypeScript＋SQLite，框架於 Gate 0 確認

- 日期：2026-11-02
- 狀態：Proposed（需使用者確認後改由新 ADR 接受或替代）
- 決策：優先評估 TypeScript 全端方案、SQLite、SSE／輪詢；以 repository 與 HTTP 契約保留 PostgreSQL／其他 UI 框架替換能力。
- 原因：同語言共享 schema、低本地部署成本、作品集可讀性高；但尚未檢查實際 prototype 與使用者偏好，不應在文件階段鎖定框架。
- 代價：Gate 0 需做小型 spike，正式開發前多一個確認點。

## ADR-006：數字由模型計算，LLM 只負責解讀

- 日期：2026-11-02
- 狀態：Accepted
- 決策：勝率、BP 統計與所有數字由 `analytics`／`draft` 模組計算並可回測；AI 分析師只能透過白名單工具取得結構化結果再撰寫回答，回答中的數字必須能對應工具結果。LLM provider 透過介面替換。
- 原因：使用者需要 AI 分析勝率、選角與 BP（前提 8），但 LLM 直接產生數字無法驗證，且易捏造。
- 代價：需維護工具定義、回答檢查與評估問題集。

## ADR-007：歷史職業賽資料僅本機匯入，不再散布

- 日期：2026-11-02
- 狀態：Accepted
- 決策：勝率與 BP 分析所需的歷史職業賽資料（如使用者自行下載的 Oracle's Elixir CSV、Leaguepedia 等）只透過本機匯入 adapter 進入本地資料庫，不提交進 repository、不用於公開 demo；公開 demo 使用自製合成資料並標示 `simulated`。每個來源仍需完成 `DATA_SOURCES.md` 條款審查。
- 原因：分析功能必須有歷史資料，但再散布授權不明確；自用與公開展示需分開處理。
- 代價：公開 demo 的分析數字不具真實意義，只用於展示流程；新環境需自行下載資料。

## ADR-008：採用 Next.js＋SQLite（取代 ADR-005）

- 日期：2026-11-02
- 狀態：Accepted（使用者確認）
- 取代：ADR-005（Proposed）
- 決策：以 Next.js（TypeScript）作 UI 與本地 API 的模組化單體，SQLite 作本地資料庫；資料存取經 repository ports，日後可換 PostgreSQL。G0-03 的雙方案 spike 取消。
- 原因：使用者已熟悉 Next.js；單一 process 本地啟動，符合 ADR-004。
- 代價：日後若需 Python 訓練模型，以離線腳本匯出參數加入，不另開常駐服務。
- Migration：無（尚無程式碼）。

## ADR-009：Gate 0 範圍決策

- 日期：2026-11-02
- 狀態：Accepted（使用者確認）
- 決策：
  1. **首版賽事**：LCK 與世界賽（Worlds）；其他賽事由 adapter 與設定擴充，不寫死。
  2. **Live**：研究型 live adapter 維持關閉（G0-06 = 否）；比賽中以 manual／simulated 模式運作。
  3. **AI provider**：預設 Claude API（`LLM_PROVIDER=anthropic`）；`LLMProvider` 介面保留替換能力；key 只在 server-side `.env`。
  4. **語系**：`zh_TW` 為主，`en_US` 為 fallback。
  5. **Riot personal key**：首版不申請（G0-02 = 否）；Phase 1 以 Data Dragon＋fixture／manual 運作。使用者日後可另行決定。
- 原因：縮小第一個垂直切片，先完成可離線展示的 MVP。
- 代價：比賽中需手動輸入或播放模擬資料；其他賽區暫無資料。

## ADR-010：首版賽事加入 LPL（修訂 ADR-009 第 1 點）

- 日期：2026-11-02
- 狀態：Accepted（使用者確認）
- 修訂：ADR-009 第 1 點；其餘各點不變。
- 決策：首版賽事為 **LCK、LPL 與世界賽（Worlds）**。
- 原因：使用者觀賽需求。
- 代價與風險：
  - LPL 隊伍／選手常有中文名、英文名與縮寫多種寫法，必須靠 `ExternalIdentity` 映射，不可用顯示名稱當鍵。
  - 社群歷史資料對 LPL 的欄位完整度可能低於其他賽區（例如部分進階數據缺漏），匯入 adapter 需逐欄位標示 coverage，缺漏值為 `null` 而非 0；實際缺漏情形需在 H-01 匯入時驗證。
  - 官方 live 資料本就 blocked，對 LPL 無額外影響。
- Migration：無（尚無程式碼）。

## ADR-011：骨架工具鏈（better-sqlite3、Vitest、系統字型）

- 日期：2026-11-02
- 狀態：Accepted
- 決策：
  1. SQLite driver 用 `better-sqlite3`（Next.js 16 內建列為 server external package，官方文件有同步 driver 搭配 `connection()` 的範例）。
  2. Migration 用自寫的最小 runner（`src/server/db/migrations.ts`）：版本遞增、只新增不修改、每筆獨立交易。暫不引入 ORM；schema 變多後再評估。
  3. 測試用 Vitest；格式化用 Prettier；Node.js ≥ 22.13（`.nvmrc`）。
  4. 字型用系統字型，不用 `next/font/google`，確保建置與 demo 可完全離線（AC-06）。
  5. `typecheck` 先跑 `next typegen` 產生路由型別，讓乾淨 clone 不需先 build 也能通過。
- 原因：依賴最少、可離線、與 Next.js 16 慣例一致。
- 代價：自寫 migration runner 功能有限（無 down migration）；需要時以新 ADR 換成工具。

## ADR-012：隊伍與選手的顯示名稱

- 日期：2026-11-02
- 狀態：Accepted（使用者確認）
- 決策：
  - **選手**：以遊戲內 ID（`handle`，例如 Faker、Bin）為主要顯示名稱；真實姓名只作選填附註。
  - **隊伍**：以英文名稱與縮寫（`name`、`code`，例如 Bilibili Gaming／BLG）顯示，不使用中文隊名。LPL 亦同。
  - 中文名稱可存為搜尋用別名，不作顯示。
  - 英雄、道具名稱不受此決策影響，仍依 Data Dragon `zh_TW`。
- 原因：使用者觀賽習慣；遊戲內 ID 與英文縮寫是轉播與社群最一致的稱呼，也降低 LPL 多種中文寫法造成的混淆。
- 代價：中文搜尋需靠別名表；內部仍以穩定 ID 與 `ExternalIdentity` 映射，顯示名稱不作識別。

## ADR-013：UI 以魚丸工具功能為主要參考，呈現以簡潔為主

- 日期：2026-11-02
- 狀態：Accepted（使用者指示）
- 決策：
  1. 功能與資訊架構主要參考使用者提供的魚丸實況截圖（Tier 表、BP 看板、英雄池矩陣、全域篩選、資料時間）；Sheep Esports 只借鏡賽前／賽中／賽後架構。
  2. 呈現以簡潔為主：預設精簡、細節收進 hover 卡與展開區；深色主題優先。
  3. 選角評分、禁用預測、評分的公式由本專案自行定義並公開（`AI_ANALYSIS.md` §6），不推測或複製他人公式。
  4. 單排（積分）功能列為條件式，在 ADR-009（不申請 Riot key）下關閉。
  5. 截圖不存入 repository；觀察以文字記錄於 `RESEARCH_SOURCES.md` §6.3。
- 原因：使用者的觀賽情境與魚丸工具高度重疊；但資訊密度需配合「簡潔」要求。
- 代價：BP 看板多數指標依賴歷史資料（Epic H），完整功能需到 Phase 3。

## ADR-014：版面與視覺以 Sheep Esports 為主，分析頁以魚丸工具為主（修訂 ADR-013 第 1 點）

- 日期：2026-11-02
- 狀態：Accepted（使用者提供 Sheep 截圖作為 UI 參考）
- 修訂：ADR-013 第 1 點（原本 Sheep 只借鏡賽前／賽中／賽後架構）。
- 決策：
  1. 全站外框、一般頁面（賽程、隊伍、賽事）與視覺語言參考 Sheep：三欄式、近黑中性底、細邊框、小灰字區塊標籤、顏色只表達勝負與強調。
  2. 分析頁（BP 看板、Tier 表、單局控制台）沿用 ADR-013，參考魚丸工具，全寬版面。
  3. 不做 Sheep 的新聞、轉會、文章與多遊戲切換；選手照片不抓取他站，未授權時用剪影。
  4. 比賽列的勝率欄只在預測模組上線後顯示，不以假資料佔位。
- 原因：Sheep 的乾淨版面最符合使用者「簡潔為主」的要求；魚丸工具的分析功能最符合觀賽 BP 需求。
- 代價：I-01 需把骨架配色由藍灰調整為近黑中性。

## ADR-015：申請 Riot personal key，啟用單排趨勢的開發（修訂 ADR-009 第 5 點）

- 日期：2026-11-02
- 狀態：Accepted（使用者確認會申請）
- 修訂：ADR-009 第 5 點（原為首版不申請）。
- 決策：
  1. 使用者向 Riot Developer Portal 申請 **personal key**（開發期間可先用 24 小時失效的 development key）。
  2. Key 只存在使用者本機 `.env` 的 `RIOT_API_KEY`，只在 server-side 使用；不得出現在 repository、前端 bundle、日誌、截圖或對話中。
  3. 用途限個人本機使用（personal key 不可支撐公開服務）；公開作品集 demo 仍只用 fixture（ADR-007、AC-06）。
  4. 首先支援的功能：職業選手單排趨勢（I-08）與英雄池矩陣的「一週單排選用數」；由 Riot adapter（F-01）實作 rate limit、429 退避與 key 遮罩。
  5. CI 與測試不使用真實 key；真實呼叫只作本機 opt-in smoke test（F-02）。
- 已知限制（需實測確認）：
  - LPL 選手多在騰訊營運的中國伺服器進行單排，預期不在 Riot API 範圍內；LPL 單排趨勢可能只涵蓋選手在韓服等 Riot 伺服器的帳號，UI 需標示覆蓋範圍。
  - 選手 ↔ 帳號對應需人工維護並記錄來源、確認日期與可信度；不可考者留空。
  - personal key 配額為每區 20 req/s、100 req/2 min，需排程與快取。
- 原因：使用者需要魚丸工具中的單排觀察功能。
- 代價：新增 Riot adapter、帳號對應表與配額管理；雲端開發環境需放行 Riot API 網域或改在本機實測。

## ADR-016：示範資料自製、Data Dragon 圖片由瀏覽器直接載入（G0-04）

- 日期：2026-11-02
- 狀態：Accepted
- 決策：
  1. 測試與離線 demo 使用 `data/fixtures/ddragon/` 的自製資料：英雄／道具名稱為事實資訊，技能與道具說明為自行撰寫並標示「[示範]」，數值為示範值。不提交實際下載的 Data Dragon 檔案。
  2. 真實資料由使用者在本機執行 `npm run sync:catalog` 取得，存在不入庫的 `data/app.sqlite`。
  3. 圖片以 Data Dragon CDN URL 由瀏覽器直接載入（`next/image` `unoptimized`），伺服器不代為下載或快取；離線時顯示名稱縮寫，不出現破圖。
  4. 同步失敗時保留既有 active 版本並顯示警示（AC-01、AC-05）；要求的版本不存在時明示 fallback（AC-07）。
- 原因：Riot 允許使用 Data Dragon，但 repository 不需要也不應再散布其原始檔；自製示範資料足以驗證流程。
- 代價：離線 demo 只有 4 位英雄、4 件裝備；圖片需要網路。

## ADR-017：Polymarket 盤口只做唯讀參考（F-05）

- 日期：2026-11-02
- 狀態：Accepted（使用者確認）
- 決策：
  1. 只讀取 Polymarket 公開市場資料中的比賽盤口價格，與模型估計勝率並列顯示，標示來源、取得時間與交易量。
  2. 不放下注或市場連結、不串接錢包、不做任何交易或帳號登入。
  3. 功能開關 `marketOdds` 預設關閉；使用者在本機開啟後才會對外連線。
  4. 比賽 ↔ 市場以手動對照表為主；對不上時不顯示，不猜測。交易量過低時標示參考價值有限。
  5. 盤口價格不作為模型輸入，也不與模型數字混算；兩者分開標示。
- 原因：使用者想在觀賽時對照市場看法；唯讀並列可提供參考，又不讓本工具變成下注入口。
- 前置：實作前在 DATA_SOURCES §7 完成條款（資料使用、署名）與使用地區限制的確認；確認前 provider 維持 `review-required`。
- 排程：排在 H-08／H-09 AI 分析師之後。

## ADR-018：金鑰可在本機設定頁輸入（修訂 ADR-015 的存放位置）

- 日期：2026-11-02
- 狀態：Accepted（使用者要求提供輸入頁面）
- 決策：
  1. 新增 `/settings/api-keys`，可輸入、更換、移除 Riot 與 Anthropic API key，並可測試 Riot key（呼叫平台狀態端點，不涉及玩家資料）。
  2. 頁面輸入的金鑰存在 `data/local-secrets.json`（gitignore、權限 0600、原子寫入）；`.env` 的同名變數優先，頁面不可覆寫或移除。
  3. 只回傳遮罩後的狀態（末 4 碼）；金鑰不進 URL、log、錯誤訊息、client bundle。
  4. 頁面與 Server Actions 只接受 `localhost`／`127.0.0.1`／`[::1]` 的請求；Server Action 每次重新驗證來源與輸入。
  5. 分層：`src/server/secrets` 只能由 services 使用；UI 與 provider 不可匯入（eslint 邊界規則與測試）；provider 由參數取得金鑰。
- 原因：使用者希望直接在介面輸入；寫入本機忽略檔與 `.env` 的安全性相同，且免去重新啟動。
- 代價：未來若部署為公開網站，此頁會因非本機來源而只顯示提示，不提供輸入。

