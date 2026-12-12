# AGENTS.md

本檔是此專案給 AI 代理的共同規則來源。若與使用者當次明確要求衝突，以使用者當次要求為準；若與更高層級安全規則衝突，以更高層級規則為準。

## 工作原則

1. 使用繁體中文撰寫文件與回報；程式識別字可用英文。
2. 先讀 `CURRENT_STATE.md`、`DECISIONS.md`、`docs/PRD.md`、`docs/DATA_SOURCES.md`，再提出或執行變更。
3. 不得把 Riot 玩家／一般對局 API、未公開 LoL Esports 網站端點或第三方頁面，描述成已獲授權的官方職業賽即時 API。
4. 資料層的比賽狀態仍要帶 `dataMode`：`live`、`delayed`、`manual`、`simulated`、`historical`（保留來源類型，供程式判斷與除錯）；UI 不必顯示此標示（使用者 2026-11-25，取代原本「UI 不得隱藏」）。
5. 新資料來源必須透過 provider adapter 接入，保留來源、取得時間、更新時間、使用依據（`personal-noncommercial` 等）與可信度，不把來源格式洩漏到 UI。本專案為個人非商用（ADR-020），公開資料來源不需事先做授權審查；但須控制請求頻率並快取，且日後若公開部署須重新評估。來源、取得方式、使用依據、決策編號與指令不寫在畫面上（不分語言，含懸停說明與頁面描述），一律收進 `docs/MANUAL.md`（說明書）與 `docs/DATA_SOURCES.md`，換來源時同一次修改就更新；只有授權要求的署名例外（ADR-517，取代原本「在 UI 標示來源」）。
6. 來源無法取得或被拒（403、限流、人機驗證）時，改用 fixture、手動輸入、匯入檔、官方 API（含登入後的較高額度）或其他來源。專案規則不再禁止繞過反爬蟲（ADR-021）；AI 代理也可以依使用者指示調整請求方式來處理限流與封鎖，例如改用瀏覽器 User-Agent、拉長請求間隔、改用同一份資料的其他公開端點（使用者 2026-11-25，取代原本「由使用者自行執行、AI 代理不代為繞過」）。AI 代理仍不代為完成或破解人機驗證（CAPTCHA、Cloudflare 挑戰頁等）。不得擷取需登入的他人私人資料、提交 API key，或聲稱未做過的實測。
7. 正式開發前先完成 `docs/TASKS.md` 的 Gate 0；大型框架、資料庫、部署平台、schema 變更與長期費用須先更新 `DECISIONS.md` 並取得使用者確認。
8. 修改採最小範圍；變更後執行與風險相符的測試，重新讀回文件並更新 `CURRENT_STATE.md`。
9. UI 一律遵守 `docs/UI_DESIGN.md` §1 第 10–41 條：細線、無邊框、圖示優先（文字懸停才出現，除非沒有合適圖示或不適合）、按鈕不畫任何邊框（含焦點，改用文字微光）且內容不得超出邊界、與數據有關的數字附紅綠色；比例圖形要先評估區塊大小與實質幫助，美觀、不破壞空間又真的有幫助才採用（第 14 條）、緊湊不撐寬（不為填滿版面而浪費空間）、只讓關鍵處有顏色（隊名、比例條領先段；領先數字白色加粗、同隊最高暗黃色）、雙方數據左右鏡像呈現（右側反向排列、比例條由外往中線長）、優先用遊戲內與官方的 Logo／圖示取代文字與自繪圖示（賽區標示一律用賽區 Logo）、提示分兩種、說明都懸停才出現（可能有誤或資料不足用三角驚嘆號 `NoteTip`，單純說明用 Info 圖示 `InfoTip`，有副標時收進副標懸停卡 `SubTip`，第 19 條）、路線圖示依官方造型且只讓路線本身暗黃色、其他部分為灰色外框、篩選列精簡（次要篩選用展開收合選單，樣本數等不另起一行，次要按鈕只放圖示、說明用 tooltip 懸停浮出）、英雄與道具的圖示懸停顯示資訊卡並可點擊進入個人頁、隊伍與選手只保留點擊進入個人頁（不做懸停卡片）、站內捲動區用 `ScrollArea`（一格一格對齊、有內容的一側上下漸隱）、所有收合與下拉展開時用共用的彈出動畫（`popIn`；`<details>` 由 `DetailsMotion` 自動套用）、有左右欄的頁面三欄第一行切齊（側欄標題放卡片外）、搜尋一律用 `SearchToggle`（圖示點擊彈出、放在篩選列最右側）、切換要有動態（頁內錨點平滑捲動、區塊捲入時淡入，`ScrollMotion` 自動套用）、雷達圖懸停吸附最近的軸並以跟隨的資訊卡顯示數值、名次、中位數（共用 `RadarChart`）、灰白數據文字裡的數字依語境加亮（勝率綠／紅、其他亮黃，`HighlightNumbers`；浮出說明的中性數字白色、Score 用區間色階，`metric-tone.ts`，ADR-142）、不用任何底線設計（選中用文字微光、連結懸停改變色）、浮出說明點擊後不得殘留（只在懸停或鍵盤聚焦 `:focus-visible` 時出現，不用 `focus-within`）、導覽頁不顯示頁面主標題（`h1` 用 `sr-only`，旁邊的資訊移到篩選列，第 33 條）、懸停不畫底色框改用 `hover-glow`、浮出說明美化分段且按下即隱藏（第 34 條）、減少卡片包裹（新區塊優先靠留白與細線分隔，既有頁面逐頁調整、不批次拿掉，第 35 條）、中英分界（標籤與通用術語用英文、要讀的內容用中文，沒有通用英文說法就用中文；區塊小標為英文主標＋淡色中文副標，第 36 條）、顏色固定跟著欄位的數字不上紅綠（第 37 條；「勝–敗」數字例外，用白灰微染 `WIN_TINT`／`LOSS_TINT`，2026-11-28）、圖表長條與折線一律漸層（第 38 條）、多個候選的機率用固定門檻的色階（第 39 條）、表格顏色分級以對閱讀有幫助為主，多數格子白色，只讓該注意的數字跳出來，手法依欄位性質選色階、中間值、同類比較或明暗，比例圖形有幫助才放（第 40 條）、用語優先用職業與圈子用語而不照字面翻（BP%、KP%、GD@15 等，白話放懸停，第 41 條）；符文配置頁的圓環與細線是例外（第 32 條）。新增或修改 UI 時要實際檢查這幾點。
10. 依賴外部連線的面板與資訊（即時比分、局內數據、盤口等），連不上、逾時或被封鎖時不得清空或消失：保留上一筆成功資料（伺服器記憶體＋`data/cache/` 快照，重啟後仍可沿用）繼續顯示，直到下次成功取得才更新；沿用舊資料時必須在 UI 標示取得時間或「目前連不上」。能自己取得資料的優先自製顯示（例如 Polymarket 走勢圖，ADR-044）；真的無法快取的第三方內容載入不到時整塊隱藏，不留空框或錯誤頁（ADR-043）。
11. 載入速度（ADR-069）：本機儲存空間充足，速度優先於節省空間。即時分析頁與 BP 頁（含畫面辨識、下一手預測）一律採用速度最快的做法：能預先下載、預先計算、存本機（`data/cache/`）、縮短取樣間隔的都做，即使只省一兩秒也值得（ADR-070）。其他頁面在加速明顯時才增加本機同步步驟。其他靜態常駐資料（圖示、Logo、圖片、對照表等），如果檔案不大、但每次從外部取得會拖慢頁面切換或載入，也下載到本機提供。本機快取仍要能更新（同步腳本）、標示取得時間，並在缺檔時退回線上來源或明確提示（第 10 條）。評估時要實測前後的載入時間，不憑感覺。
12. 本機執行架構（2026-11-30 起，部署規劃第二步）：3200 是大門（`npm run front`，`scripts/front-proxy.mjs`），把請求轉給目前上線的正式版（`npm run deploy:local` 輪流建在 3201／3202）；正式版不在時退回 3210 的開發伺服器（`npm run dev`，只給擁有者改程式時看）。只動這幾個埠；3100 是另一個專案（`~/.price-runtime`），2200 是 video-link-manager，3301 是公開轉會站匯出用。
    - 改完程式：用 3210 開發伺服器驗證（一般元件靠熱更新）。改到 `src/app/globals.css`、`next.config`、`src/proxy.ts`、環境變數或熱更新沒生效時，重啟的是 3210（由 launchd 的 `com.lol-as.dev` 管理）：`launchctl kill TERM gui/$UID/com.lol-as.dev` → 等到 3210 沒人監聽、沒有行程開著 `.next` → `rm -rf .next` 並確認資料夾真的不見 → `launchctl kickstart gui/$UID/com.lol-as.dev` → 打開頁面確認可載入。重啟 3210 不影響朋友。
    - 要讓朋友看到新版：使用者同意後執行 `npm run deploy:local`（建置到 `.next-deploy/a|b` → 備用埠啟動 → 健康檢查 → 預熱主要頁面 → 大門切換 → 15 秒後關舊版）。建置或健康檢查失敗時上線中的版本不受影響。`--status` 看目前版本，`--stop` 關掉正式版（大門退回 3210）。
    - 開機自動啟動（`npm run autostart -- install|uninstall|status`，~/Library/LaunchAgents 的 `com.lol-as.front／dev／prod`）：大門當掉會自動重開；正式版開機時沿用上次的建置恢復（`deploy:local --resume`，不重建）；開發伺服器開機啟動但不自動重開。不要再用 nohup 另外啟動 3200／3210，會和 launchd 搶埠。
    - 大門本身（3200）只在改了 `scripts/front-proxy.mjs` 時才重啟（`launchctl kickstart -k gui/$UID/com.lol-as.front`）；重啟會讓 3200 中斷幾秒，重啟前讀 `data/cache/access-seen.json`：有 role=friend 且 `lastSeen` 在 2 分鐘內就先問使用者。要刪其中項目必須在伺服器停止時改，否則 Proxy 記憶體會寫回。
    - 內建瀏覽器窗格隱藏時頁面不會水合，互動與動畫改用無頭瀏覽器驗證（`~/.npm/_npx/*/node_modules/playwright-core` 配 `~/Library/Caches/ms-playwright` 的 chromium）。
13. 技能主升字鍵（Build 表、選手細節的 `LoadoutIcons`）之間一律顯示 `>`（右隊鏡像用 `<`），箭頭與字鍵之間要留明顯間隔。調整這一區版面時不能用隱藏箭頭省空間（曾被 `@min-[784px]:inline` 藏起來），空間不夠就縮別處或讓字鍵變小；改完要在窄畫面確認箭頭還在。

## 文件權責

- `README.md`：入口、安裝與狀態摘要。
- `docs/PRD.md`：產品需求與驗收邊界。
- `docs/ARCHITECTURE.md`：模組、資料模型、資料流與內部 API 契約。
- `docs/DATA_SOURCES.md`：資料來源、授權、頻率、限制與 fallback。
- `docs/MANUAL.md`：網站說明書，依頁面記錄數字的來源、算法、更新指令與限制；畫面上不寫的說明都放這裡。
- `DECISIONS.md`：只新增的決策紀錄，不改寫歷史決策。
- `CURRENT_STATE.md`：約 60 行內的最新交接狀態，不寫流水帳。
- `docs/HANDOFF.md`：跨代理操作 SOP，不重複專案現況。
- `docs/UI_DESIGN.md`：資訊架構、版面、元件與視覺語言；UI 變更須符合其原則（簡潔優先）。

## Git 與安全

- 分支使用 `feat/`、`fix/`、`docs/`、`chore/` 前綴；一個 PR 解決一個可驗證問題。
- 禁止提交 `.env*`、API key、Cookie、token、私人匯入資料或含個資的 fixture。
- 強制推送只能用 `--force-with-lease`；發布、正式部署、刪除資料、變更雲端資源前必須由使用者確認。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
