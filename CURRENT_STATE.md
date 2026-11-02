# CURRENT_STATE

## 目標

建立個人自用《英雄聯盟（League of Legends）觀賽分析系統》的可查證文件基線；先確認資料、授權與限制，再進入正式應用程式開發。

## 目前狀態

- A-01 專案骨架完成：Next.js 16.4＋React 19＋Tailwind 4＋better-sqlite3＋Vitest；首頁顯示服務狀態、首版賽事與功能開關；`GET /api/v1/health`（ADR-011）。
- 使用者將申請 Riot personal key（ADR-015）：解除 I-08 單排趨勢的阻擋；key 只放本機 `.env`，不得提交或貼到對話。LPL 單排覆蓋預期受限，待實測。
- A-02 模組邊界：UI 只能透過 `src/server/services` 存取伺服器；provider 不可碰資料庫；禁止 `../` 跨資料夾 import（ARCHITECTURE §3.1）。
- I-01 全站框架：頂部列（依功能開關顯示分頁、資料時間、⚙ 主題／字級）、三欄式 `PageShell`／`Panel`、近黑中性 token；設定存於瀏覽器並在繪製前套用。
- H-04〜H-06：`npm run check` exit 0（151 測試）；BO5 p=0.6 → 68.256%、3:0 = 21.6%；洩漏測試；暫存測試資料下比賽列 ◂83%、系列賽頁分布總和 100%、模型頁回測優於基準、無 console error。
- H-03：`npm run check` exit 0（141 測試）；Playwright 以 demo＋合成 CSV 驗證數據表、LCK 篩選、英雄詳情職業賽數據、無資料賽事訊息、樣本不足顯示、手機無溢出、無 console error。
- H-01／H-02：`npm run check` exit 0（134 測試）；合成 CSV 預覽：84 列 → 72 列（濾掉 LEC）→ 6 局 2 系列賽，Wukong 列為無法對應，賽事併入既有 LCK／Worlds 不重複，重複匯入全為未變。
- I-05：`npm run check` exit 0（128 測試）；Playwright 驗證艾希 16.20.1 → 16.21.1 攻擊力 61 → 59、阿璃無差異、最舊版本顯示需先同步。
- I-06：`npm run check` exit 0（124 測試）；Playwright 驗證規則切換、Enter 輸入與略過、Fearless 鎖定與原因、已禁用英雄停用、復原、最近一手選手數據、英雄池矩陣、手機無溢出、無 console error。
- E：`npm run check` exit 0（114 測試）；Playwright 驗證快速鍵、復原最後一筆（依記錄順序）、龍種更正、經濟差、第二視窗 3 秒內同步、攔截 API 後顯示過期且保留比分並自動恢復、判定勝利更新系列賽 1:1、開始第 3 局、模擬重播至終局、手機無溢出、無 console error。
- I-04：`npm run check` exit 0（100 測試）；Playwright 驗證數字鍵移動、拖放到 Tier 與英雄池、新增／改名／排序 Tier、自動儲存後重新整理保留、匯出、匯入預覽（略過不存在英雄）與錯誤檔訊息、手機無溢出、無 console error。英雄間插入的拖放以標準 HTML5 事件驗證（Playwright 模擬滑鼠拖曳在元素重新掛載時會卡住）。
- I-10：`npm run check` exit 0（84 測試）；Playwright 驗證系列賽 → 隊伍 → 選手連結、戰績與藍紅方勝率附樣本數、積分榜反白、無樣本顯示「無資料」、手機無溢出、無 console error。
- D／I-09：`npm run check` exit 0（78 測試）；匯入預覽不寫入、套用後再預覽全為未變、錯誤檔被拒；Playwright 驗證台北日期分組、進行中標示、賽事與結果切換、戰績、系列賽頁英雄連結、待定隊伍、空資料庫指引、手機無溢出、無 console error。
- C：`npm run check` exit 0（63 測試）；Playwright 以暫存資料庫驗證列表搜尋／職業篩選、詳情、16.20.1 與 16.21.1 數值不同、版本 fallback 訊息、stale 警示、空資料庫指引、手機無溢出、無 console error。
- B-01／B-02：`npm run check` exit 0；schema 約束測試（每 locale 單一 active patch、單局序號唯一、事件 client id 去重、外鍵、BO 值）與 provenance 測試。
- A-03／A-04：`npm run secrets` 掃描已追蹤檔案中的 Riot／Anthropic／OpenAI／GitHub key 與 `.env`、私鑰、資料庫檔；GitHub Actions CI 跑與 `npm run check` 相同的步驟。
- B-01／B-02：migration 2 建立來源追溯、版本化英雄／道具、賽事／隊伍／選手／名單、系列賽／單局／選手／BP／事件、Tier 表；`ProvenanceRepository` 管理來源、同步紀錄、觀測、外部 ID 映射與手動修改稽核。原始 payload 只存 hash，不保存內容。
- C 英雄／道具：Data Dragon adapter（zod 驗證、版本選擇、正規化）、`npm run sync:catalog`（失敗不動 active 版本）、`/champions`、`/champions/[slug]`、`/items`、`/items/[id]`；顯示版本、同步時間、stale 與版本 fallback；頂部列資料時間改為實際同步時間。
- D／I-09：賽事 repository、JSON 匯入（預覽 → 確認寫入、外部 ID 映射、重複與公式檢查）、`npm run demo:seed`；首頁改為賽程（Sheep 版面），`/series/[id]` 顯示比分、各局、選手與英雄；示範隊伍與選手為虛構。
- I-10：`/teams`、`/teams/[id]`、`/players/[id]`；只顯示資料能支撐的數字（局數戰績、藍紅方勝率、平均時長、英雄池），無樣本顯示「無資料」而非 0%。
- I-04 Tier 表：`/tier`，Server Actions 自動儲存（輸入以 zod 重新驗證）、鍵盤與拖放皆可操作、匯入另存新份不覆蓋。
- 時間格式改由 `formatToParts` 組字串：Node 與瀏覽器 ICU 的分隔字元不同（U+2009 vs 一般空格），直接 `format()` 會造成 client component hydration 錯誤。
- E 觀賽控制台：`/series/[id]/games/[n]` 手動記錄（快速鍵 1–4／7–0、Z 復原）、龍種更正、經濟差、判定勝利自動更新系列賽比分；系列賽頁「開始第 N 局」；第二視窗輪詢同步、斷線顯示過期且保留資料；模擬重播（自製時間軸，不寫入資料庫）。
- I-06 BP 看板：`/draft` 列表、`/series/[id]/games/[n]/draft`；規則可在第一步前切換（標準／Fearless），Fearless 鎖定同系列賽先前選過的英雄；選角評分與禁用預測尚未提供（不顯示假數字）。
- I-05：英雄詳情頁「版本變更」與前一個已同步版本比較（Data Dragon 欄位）；沒有前一版時明示需先同步。
- H-01：`npm run import:oracles` 匯入 Oracle's Elixir 格式 CSV（只讀必要欄位、缺欄位明列、LCK／LPL／Worlds 代碼在設定、英雄名稱對應與無法對應清單、BO 與縮寫推定提示）；首版賽事不論來源都併入同一 id；匯入格式 schema 移至 `src/lib/esports/`。
- H-03（部分）：`StatsService` 計算英雄出場、勝率（Wilson 區間）、禁用（只來自 BP 看板）、Presence、位置；英雄詳情「職業賽數據」與英雄列表「職業賽數據」檢視可依賽事篩選。
- H-04〜H-06：Elo 基準（只用賽前資料）、系列賽精確機率與比分分布；系列賽頁「勝率估計」、賽程比賽列勝率欄（兩隊各需 5 局以上歷史，否則不顯示）、`/predictions` 模型卡與回測。
- I-12 圖形＋數字視覺（Sheep 參考）：共用元件 `src/features/common/viz.tsx`；系列賽頁大字勝率、交手紀錄與雙方近期戰績（只看開賽前）、對局卡位置圖示；隊伍頁戰績條、藍紅方勝率條、賽事歷程；選手頁近期對局、概覽格、出賽歷程、英雄池長條；單局摘要改為圖示＋數字並排、置中經濟差條與經濟差走勢折線（`goldTimeline`）。
- H-10 賽後統計：migration 4（`game_participant` 賽後欄位、`game_team_stat`）；匯入格式加 `stats`／`teamStats`；OE 讀取 K/D/A、補刀、經濟、傷害、視野、15 分差距、物件、首殺系列與禁用（缺欄位列出、未知一律 null）；系列賽頁單局數據（擊殺、禁用、物件、經濟條、選手表、傷害分布），隊伍頁物件平均與首殺率，名單／選手 KDA、分均與 15 分差距。
- I-11 賽事頁：`/competitions` 列表（進行中標示、系列賽數、期間）；`/competitions/[id]` 總覽（依賽段列出參賽隊伍）、比賽（賽程／結果，含模型勝率）、統計（選手 KDA／DPM／CSM／GD@15／CSD@15／KP%、隊伍勝率／GD@15／首殺／首塔／小龍／幼蟲／預示者／時長、英雄選用／勝率／KDA／DPM／CSM／選手數；點欄位排序、路線篩選）、年份切換、右欄戰績。
- API 金鑰設定頁 `/settings/api-keys`（ADR-018）：輸入／更換／移除 Riot 與 Anthropic key，只顯示末 4 碼；Riot key 可選伺服器測試連線（平台狀態端點）並記錄最近驗證結果；存在 `data/local-secrets.json`（0600），`.env` 優先；只接受本機存取。
- 顯示名稱規則：選手用遊戲內 ID、隊伍用英文名＋縮寫（ADR-012）。
- Gate 0 決策已確認：Next.js＋SQLite、LCK＋LPL＋世界賽、live 關閉、AI 用 Claude、Riot personal key 將申請（ADR-008、ADR-009、ADR-010、ADR-015）。
- 文件階段已完成並經審核（`docs/SPEC_REVIEW.md`）。
- 已補上分析與 AI 模組（`docs/AI_ANALYSIS.md`、ADR-006）及歷史資料本機匯入原則（ADR-007）。
- 已建立產品需求、架構、資料來源、研究、路線圖、任務、測試、決策、專案規則與 AI 交接文件。
- 已確認 Data Dragon 可作版本化靜態資料；Riot Standard APIs 適合一般玩家／對局資料，但不保證職業賽 live telemetry。
- Riot 官方職業賽 near-real-time 資料目前由 GRID 供商業用途；非商用 LDP 仍在規劃，因此此能力為 blocked。
- MVP 基線是 Data Dragon＋手動賽程／名單＋手動／模擬事件；每筆狀態標示來源、時間、可信度與 `dataMode`。

## 已知問題

- Oracle's Elixir 欄位對應依公開 CSV 常見欄位撰寫，尚未用真實檔案驗證；格式不符時會列出缺少的欄位。

- 不存在的英雄／道具頁顯示 404 內容但 HTTP 狀態為 200（串流已開始，Next 限制；頁面含 noindex）。
- 雲端開發環境無法連線 Data Dragon，真實同步只在本機或放行網域後驗證。

- 未確認 GRID 對個人／非商用作品集的資格、費用、合約、區域與開放時程。
- 未用合法 Riot key 實測 Match-v5／Spectator-v5；文件只記錄官方契約，不宣稱特定帳號或職業賽覆蓋。
- 魚丸工具只可確認公開單排帳號追蹤方向；缺少公開 URL、完整功能、資料源與授權規格。
- Gate 0 尚餘 G0-04（demo fixture 自製資料與授權聲明），可與 Epic A 並行。
- 雲端開發環境的網路政策目前封鎖 `ddragon.leagueoflegends.com`；C-01／C-02 實測需放行該網域或改在本機執行。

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
- `DECISIONS.md`：append-only 決策；ADR-008（Next.js＋SQLite）、ADR-009（live 關閉、Claude）、ADR-010（LCK＋LPL＋世界賽）已接受。
- `docs/AI_ANALYSIS.md`：勝率、BP、AI 分析師設計。
- `docs/SPEC_REVIEW.md`：規格審核與修正紀錄。
- `docs/UI_DESIGN.md`：UI 規劃 v0.3——外框與一般頁面參考 Sheep 截圖、分析頁參考魚丸工具截圖，簡潔為主（ADR-013、ADR-014）；Epic I 為觀賽 UI 任務。

## 注意事項

- 不得把 Riot 玩家 API、網站內部端點或第三方頁面描述成官方職業賽即時 API。
- UI 必須區分 `live`、`delayed`、`manual`、`simulated`、`historical`；未知延遲不可填 0。
- personal key 不可支撐公開服務；公開部署是需重新查政策與授權的獨立階段。

## 下一步

0. **使用者**：在本機開 `http://localhost:3000/settings/api-keys` 輸入 Riot key 並按「測試連線」；回報結果（成功或錯誤訊息即可，**不要貼金鑰**）。
1. **H-08／H-09 AI 分析師**：`LLMProvider` 介面（Claude 預設，ADR-009）、白名單工具、回答數字檢查、問答頁；實測需使用者在本機 `.env` 設定 `ANTHROPIC_API_KEY`。
2. **F-05 Polymarket 盤口（唯讀參考）**：方式已確認（ADR-017：只讀價格、與模型並列、不放下注連結、預設關閉）；實作前完成條款與地區限制審查（DATA_SOURCES §7）。

## 驗證方式

- API 金鑰頁：`npm run check` exit 0；新增測試 10 項（遮罩、0600、`.env` 優先、格式驗證、不可覆寫 `.env`、測試連線帶 header 且結果不含金鑰、網路錯誤不丟例外、移除、本機判斷、狀態碼說明）＋邊界規則 3 項；Playwright 實測格式錯誤提示、儲存後頁面不含完整金鑰、測試連線（此雲端環境封鎖 Riot 網域，顯示「無法連線」）、移除；伺服器 log 不含金鑰；非本機 Host 只顯示提示；檔案權限 `-rw-------`。

- I-11：`npm run check` exit 0（173 測試，新增賽事服務 6 項：列表順序與年份、未知賽事與年份回退、賽段分組與賽程／結果、選手參團率與分均、隊伍物件、英雄選用與選手數）；Playwright 1440／390px 檢查列表、總覽、比賽、三種統計（含路線篩選）無水平溢出、無 console error。

- H-10：`npm run check` exit 0；新增測試涵蓋 OE 賽後欄位讀取、缺欄位為 null 並提示、端到端寫入與讀回、KDA（含 Perfect）、平均排除未知值、傷害佔比拒絕部分資料、隊伍物件平均與首殺率、選手分均；Playwright 1440／390px 系列賽、隊伍、選手頁無水平溢出。

- I-12：`npm run check` exit 0（157 測試）；Playwright 1440／390px 檢查系列賽、隊伍、選手、單局控制台頁無水平溢出、無 console error；模擬重播播放至結束後經濟差折線、物件圖示、小龍色點正確。

- A-03／A-04：`npm run check` exit 0（35 測試）；反向測試：被追蹤檔案含假 Riot key → exit 1 並指出檔案行號；gitignored `.env` 不誤報。
- I-01：`npm run check` exit 0（31 測試）；Playwright 驗證 1440／1100／375px 版面欄位位置正確、無水平溢出、淺色＋125% 重新整理後保留、Esc 關閉設定、第一個 Tab 為跳到主要內容、無 console error／warning。
- A-02：`npm run check` exit 0（4 檔 26 測試，含 15 條邊界規則測試）。
- A-01：`npm run lint`、`npm run typecheck`（自乾淨狀態）、`npm test`（3 檔 11 測試）、`npm run build` 皆 exit 0。
- `npm start` 實測 `/api/v1/health` 回 200、schema 1/1。
- Playwright 實測首頁：桌面 1280px（深色）與手機 375px（淺色）無水平溢出、無 console error、`lang=zh-Hant-TW`。
- 尚未驗證：Data Dragon 實際連線（雲端環境網路政策封鎖該網域）。
