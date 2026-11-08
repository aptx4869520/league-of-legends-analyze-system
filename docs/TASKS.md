# 任務分解

狀態：`[ ]` 未開始、`[>]` 進行中、`[x]` 完成、`[!]` blocked。任務應對應一個可驗證輸出；不得把 blocked 項目混進 MVP Done。

## Gate 0：開發前決策

- [x] G0-01 使用者確認首版目標聯賽／賽事與語系：LCK＋LPL＋世界賽、`zh_TW`（ADR-009、ADR-010）。
- [x] G0-02 ~~首版不申請 Riot personal key~~ → 使用者將申請 personal key（ADR-015）；Phase 1 仍以 Data Dragon＋fixture/manual 為基線，不依賴 key。
- [x] G0-03 技術棧由使用者直接選定 Next.js＋SQLite，取消 spike（ADR-008）。
- [x] G0-04 定義 demo fixture 可用的自製資料與授權聲明（ADR-016、`data/fixtures/ddragon/README.md`）。
- [!] G0-05 取得官方職業賽 live feed：等待合法存取與契約；不阻塞 Phase 1。
- [x] G0-06（決定：否，維持關閉，ADR-009）使用者決定：是否允許「預設關閉、僅本機、永不進 demo、標示 `delayed/unverified`」的研究型 live adapter；未決定前維持 blocked。
- [x] G0-07 AI 分析師預設 provider：Claude API（ADR-009）。

## Epic A：專案骨架

- [x] A-01 初始化 Git、選定 package manager、runtime 版本與 formatter；驗證乾淨 clone 可啟動（Next.js 16＋SQLite＋Vitest，ADR-011）。
- [x] A-02 建立 domain/provider/api/ui 模組邊界與禁止反向依賴的 lint/test 規則（`eslint.config.mjs`、`src/architecture.test.ts`）。
- [x] A-03 建立環境變數範例與秘密掃描；範例不可含真 key（`scripts/check-secrets.mjs`、`npm run secrets`）。
- [x] A-04 建立 CI：秘密掃描、格式、lint、typecheck、unit、build（`.github/workflows/ci.yml`）；contract 測試隨 provider 加入。

## Epic B：資料模型與儲存

- [x] B-01 將 `ARCHITECTURE.md` 核心實體落成 schema 與 migration（migration 2 `core_schema`）。
- [x] B-02 實作 `SourceProvider`、`Observation`、`ExternalIdentity` 與 `ManualEdit`（`ProvenanceRepository`）。
- [>] B-03 建立 repository ports 與 SQLite adapters；測試日後換 PostgreSQL 不影響 domain service（provenance 完成；catalog 隨 C、esports 隨 D）。
- [ ] B-04 加入資料保存與刪除策略，特別是 raw payload 與個人筆記。

## Epic C：Catalog

- [x] C-01 實作 Data Dragon version discovery；fixture 測試多 build 與網路失敗。
- [x] C-02 同步指定 patch/locale 的 champion、item，先驗證再切 active（`npm run sync:catalog`；圖片由瀏覽器載入，ADR-016）。
- [>] C-03 英雄／裝備列表搜尋、詳情與合成路線完成；全站 Ctrl+K 搜尋待隊伍／選手資料加入後實作。
- [x] C-04 UI 顯示 patch、locale、同步時間、stale 與版本 fallback；瀏覽器驗證 RWD。

## Epic D：Esports 與手動資料

- [x] D-01 Competition/Series/Game/Team/Player repository 與 JSON import schema（CSV 待有實際來源格式時加入 adapter）。
- [x] D-02 外部 ID 映射、重複偵測、公式注入檢查與 import preview；`--confirm` 才寫入（`npm run import:esports`）。
- [x] D-03 自製賽事 fixture（虛構隊伍與選手；BO3／BO5、多局、名單、patch、進行中／已結束／待定）。
- [x] D-04 賽程列表、系列賽詳情、隊伍與選手頁。

## Epic E：觀賽控制台

- [x] E-01 `GameEvent` schema、clientEventId 去重、作廢與更正稽核（migration 3）。
- [x] E-02 手動 scoreboard／物件／經濟差輸入、快速鍵、復原與更正；勝負自動同步系列賽比分；系列賽頁可開始下一局。選角輸入併入 I-06。
- [x] E-03 模擬重播：播放、暫停、倍速、重設，固定標示「模擬」且不寫入資料庫。
- [x] E-04 輪詢 `GET /api/v1/games/{id}/state`（3 秒），斷線保留最後資料並顯示過期與錯誤。
- [x] E-05 瀏覽器驗證 16:9、窄版、鍵盤快速鍵與雙視窗同步。

## Epic F：真實 provider（選配）

- [ ] F-01 Riot API adapter（進行中：金鑰設定頁與平台狀態驗證已完成，ADR-018）：routing、rate-limit headers、429 backoff、403/404/5xx 與 key 遮罩。
- [ ] F-02 只用使用者授權的 key 執行本地 smoke test；記錄實測端點，不保存帳號私密資料。
- [>] F-03 候選賽事 provider（進行中）：Leaguepedia Cargo adapter、匯入服務與 `npm run import:leaguepedia` 已完成並有測試（DATA_SOURCES §8.1）；2026 世界賽、LCK、LPL 已實際匯入，世界賽與 Sheep 交叉比對一致。待辦：一週穩定性觀察（匯入時伺服器 SQLITE_CORRUPT 已修正，ADR-076）。
- [x] F-07 單排爬取（ADR-026）：Riot API 韓服菁英單排，`npm run crawl:soloq`（昨天／3 天／7 天），英雄頁可切換單排數據。
- [x] F-06 Wiki 係數（ADR-022、ADR-023）：Meraki adapter、`npm run sync:wiki`（存 `data/cache/meraki/items.json`、`champions.json`）；裝備比價格與屬性、技能比冷卻與消耗，只顯示通過檢查的數值；英雄頁加等級屬性、資訊欄與資料表檢視。
- [x] F-08 Oracle's Elixir 只補欄位（ADR-030）：`npm run enrich:oracles`，2026 年已補 2,576 局的首物件旗標。
- [x] F-09 Oracle's Elixir 歷史匯入（ADR-031，方案 B），依序：
  - [x] F-09a（2026-11-03 完成，備份 `data/backups/app-20261103T135157-before-team-merge.sqlite`；合併後重跑補欄位，本機 2026 年對局 2,630 局中 2,620 局有首物件）合併改名造成的重複隊伍（3 組）：`npm run merge:teams` 預覽 → 備份 → 確認；改寫 series／game／參賽者／名單／隊伍數據／外部 ID 對應，刪除舊隊伍列。驗收：DK 以外的 BRION、DRX、MVK 隊伍頁戰績合併、無孤兒資料。
  - [x] F-09b（2026-11-03 完成；年份以 `scheduled_at` 的公曆年計，LCP 2025-10 的升降級賽 18 局因此歸 2025 年，其他 2026 年數字不變）賽事分段鍵加年份（`lck~2024~Spring`），英雄、裝備頁職業賽數據預設今年並可切換年份。驗收：現有頁面數字不變（目前只有 2026 年資料）。
  - [x] F-09c（2026-11-03 完成，ADR-032；`npm run import:oracles-history -- --year <年>`，2024 年預覽：2,474 局、LCK 10 隊全部對上、無錯誤，尚未寫入）歷史匯入器：OE 代碼→本機賽事對照（含聯盟沿革）、2025-10-01 截止、隊伍／選手對應（名稱、冠名規則、人工對照檔 `data/oe-team-aliases.json`），每年預覽列出新增隊伍與對不到的名稱；`--confirm` 前備份。驗收：用 2024 年檔案預覽，LCK 隊伍全部對到本機。
  - [x] F-09d 使用者已下載 2014–2026 年 CSV（2026-11-03），放在 `data/imports/oracles/`。OE 代碼盤點：LCK 自 2016 年（2014 無、2015 僅 8 局）、LPL 自 2016 年；EU LCS（–2018）→LEC、NA LCS（–2018）→LCS、LMS（2015–2019）與 PCS（2020–2024）→LCP、LTA N／LTA S（2025）→LCS／CBLOL；2025 年的 PCS 已是 LCP 底下的次級聯賽，不併入；VCS、LJL、LLA 不在收錄範圍；2025 年 `LTA`（南北合併季後賽 40 局）歸屬待定。
  - [x] F-09e（2026-11-03 完成，備份 `data/backups/app-20261103T142745-before-oracles-2025.sqlite`）逐年匯入（由新到舊），每年抽查一支隊伍的勝負與 OE 頁面一致。2014–2025 共 28,000 餘局；12 年抽查全部一致（以 OE CSV 為準）。
  - [x] F-09f（2026-11-03 完成）Elo 休賽季回歸（`elo-k32-v2`）與回測更新；隊伍頁雷達、平均時長比較限定同年份。全部 27,845 局回測：Log Loss 0.6390 → 0.6371、Brier 0.2237 → 0.2232。
- [!] F-04 職業賽 live adapter：需先完成 DATA_SOURCES live gate。
- [ ] F-05 Polymarket 盤口（唯讀參考，ADR-017 已確認方式）：完成條款審查後，以公開唯讀 API 取得比賽盤口價格，與模型估計並列顯示並標示來源與時間；預設關閉、不串接錢包、不做交易。詳見 DATA_SOURCES §7。

## Epic H：分析與 AI（詳見 `AI_ANALYSIS.md`）

- [x] H-01 歷史職業賽 CSV 本機匯入（Oracle's Elixir 格式 adapter：欄位名稱讀取、聯賽代碼設定、英雄名稱對應、BO 推定提示、隊伍縮寫覆寫檔；預覽 → `--confirm` 寫入；資料不入庫）。條款確認由使用者在本機進行。
- [x] H-02 自製合成 CSV fixture（虛構隊伍與選手），供測試使用。
- [>] H-03 英雄 Pick/Ban/Presence、勝率（Wilson 95% 區間、樣本 < 10 不顯示百分比）、主要位置，依賽事篩選；顯示於英雄詳情與英雄列表「職業賽數據」。選手英雄池已於 I-06；組合／對位統計待做。
- [x] H-04 `asOf` 截斷（只用比賽開始前的對局）與資料洩漏測試（注入未來與同時刻對局結果不變）。
- [x] H-05 Elo 基準（`elo-k32-v1`）、時間序列回測、Log Loss／Brier 與一律 50% 基準比較、校準表、模型卡（`/predictions`）。多特徵模型待真實資料。
- [x] H-06 BO1/BO3/BO5 系列賽勝率與比分分布（獨立假設下以二項式精確計算，等同 Monte Carlo 且可重現）。
- [ ] H-07 BP 規則檔（standard、fearless）與規則引擎、沙盤 UI。
- [x] H-10 賽後統計匯入：選手 K/D/A、CS、經濟、傷害，隊伍小龍／巴龍／塔／首殺等（Oracle's Elixir 欄位）；供單局數據表、傷害分布、隊伍物件數據、選手 KDA 與賽事統計使用。已完成：migration 4、匯入格式 `stats`／`teamStats`、OE 欄位對應（缺欄位提示、未知為 null）、單局數據（擊殺、禁用、物件、經濟條、選手表、傷害分布）、隊伍物件平均與首殺／首塔／首龍／首巴龍率、名單與選手 KDA、選手分均與 15 分差距。出裝、符文、技能加點不在 OE 資料中，暫不提供。
- [ ] H-08 `LLMProvider` 介面、白名單工具、回答數字檢查。
- [ ] H-09 AI 分析師頁面與評估問題集（20–50 題）。

## Epic I：觀賽 UI（詳見 `UI_DESIGN.md`）

- [x] I-01 全站框架（賽事膠囊併入 I-09、搜尋併入 C-03，避免先做無作用的 UI）：三欄式外框（Sheep 參考）、頂部列（賽事膠囊、分頁、搜尋、資料時間、⚙ 字級／縮放／主題）、近黑中性深色主題。
- [ ] I-02 全域篩選列（賽事、賽段、版本、時間、最少場數、隊伍、資料來源、路線）與 URL 同步。
- [ ] I-03 共用英雄圖示元件（計數、外框狀態、路線角標、hover／focus 卡、圖例）。
- [x] I-04 Tier 表（手動）：自訂 Tier 列（新增、改名、換色、排序、刪除）、拖放＋數字鍵操作、英雄池（搜尋、職業篩選）、自動儲存、多份、JSON 匯出／匯入（預覽後另存新份）。依路線分組與統計 hover 待職業賽統計（H-03）。
- [x] I-05 Data Dragon 版本差異比對（英雄數值、技能名稱／冷卻／消耗／說明），顯示於英雄詳情；hover 卡待 I-03。
- [x] I-06 BP 看板：規則設定（標準、Fearless）、搜尋＋Enter 輸入、略過禁用、復原（稽核）、最近一手、雙方英雄池矩陣（只有他會用、本局已用）；選角評分與可能禁待 H-03 後接上。
- [ ] I-07 選角評分指數與下一手禁用預測（AI_ANALYSIS §6），含回測與模型卡。
- [ ] I-04b Tier 表擴充（UI_DESIGN §5.3 補充）：依路線分欄／路線角標兩種排版、版本／日期／場數／隊伍篩選、加強削弱外框、hover 卡統計（需 I-03、H-10）。
- [ ] I-08 單排趨勢（積分）：依 ADR-015；前置 F-01 Riot adapter、選手 ↔ 帳號對應表；LPL 覆蓋需實測並在 UI 標示。

- [ ] I-13 選手單排紀錄表與「各隊每日戰況」頁（UI_DESIGN §7 補充）：前置 F-01、帳號對應表。
- [x] I-09 賽程頁：賽程／結果切換、賽事膠囊、日期分組比賽列、賽事列表、戰績（依已匯入系列賽計算）；前後日期導航待賽程量變大時加入。
- [x] I-10 隊伍頁與選手頁：戰績標頭、名單卡（剪影）、可計算的隊伍數據（附樣本數）、即將開賽、近期戰績、積分榜反白；選手英雄池。物件數據待賽後統計匯入。
- [x] I-11 賽事頁（Sheep Events 參考）：總覽（依賽段列出參賽隊伍）、比賽（賽程／結果）、統計（選手／隊伍／英雄排行，可依路線篩選）、季度切換。已完成：`/competitions` 列表、`/competitions/[id]` 總覽／比賽／統計（點標題排序、路線篩選）、依年份切換；統計依 H-10 賽後數據，參團率以隊伍擊殺為分母（未知不計）。
- [x] I-12 圖形＋數字視覺：共用元件（對比條、底色長條列、勝率著色、W/L、路線與物件圖示、經濟差條與折線）；系列賽頁加大字勝率、交手紀錄、雙方近期戰績（皆只看開賽前）；隊伍頁戰績條、賽事歷程；選手頁近期對局、概覽、出賽歷程、英雄池長條。

## Epic G：作品集與公開部署（選配）

- [ ] G-01 建立無秘密、可重播的 demo route 與案例說明。
- [ ] G-02 量測效能、載入、SEO 與 accessibility；記錄前後對比。
- [ ] G-03 補商標聲明、隱私政策、資料來源與授權頁。
- [ ] G-04 公開部署設計審查：Riot key 類型、成本、rate limit、資料庫與 abuse protection。
- [ ] G-05 取得使用者明確確認後才部署。

## 每張任務卡必填

- 目標與非目標。
- 依賴與受影響檔案／模組。
- 資料來源與 `dataMode`。
- 驗收條件及實際測試指令／手動步驟。
- 失敗／降級行為。
- 文件與 `CURRENT_STATE.md` 是否需更新。

