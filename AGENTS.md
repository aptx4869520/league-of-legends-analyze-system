# AGENTS.md

本檔是此專案給 AI 代理的共同規則來源。若與使用者當次明確要求衝突，以使用者當次要求為準；若與更高層級安全規則衝突，以更高層級規則為準。

## 工作原則

1. 使用繁體中文撰寫文件與回報；程式識別字可用英文。
2. 先讀 `CURRENT_STATE.md`、`DECISIONS.md`、`docs/PRD.md`、`docs/DATA_SOURCES.md`，再提出或執行變更。
3. 不得把 Riot 玩家／一般對局 API、未公開 LoL Esports 網站端點或第三方頁面，描述成已獲授權的官方職業賽即時 API。
4. 所有比賽狀態都要帶 `dataMode`：`live`、`delayed`、`manual`、`simulated`、`historical`；UI 不得隱藏此標示。
5. 新資料來源必須透過 provider adapter 接入，保留來源、取得時間、更新時間、授權狀態與可信度，不把來源格式洩漏到 UI。
6. 來源無法取得時，使用 fixture、手動輸入或匯入檔；不得繞過驗證、擷取私人資料、提交 API key，或聲稱未做過的實測。
7. 正式開發前先完成 `docs/TASKS.md` 的 Gate 0；大型框架、資料庫、部署平台、schema 變更與長期費用須先更新 `DECISIONS.md` 並取得使用者確認。
8. 修改採最小範圍；變更後執行與風險相符的測試，重新讀回文件並更新 `CURRENT_STATE.md`。

## 文件權責

- `README.md`：入口、安裝與狀態摘要。
- `docs/PRD.md`：產品需求與驗收邊界。
- `docs/ARCHITECTURE.md`：模組、資料模型、資料流與內部 API 契約。
- `docs/DATA_SOURCES.md`：資料來源、授權、頻率、限制與 fallback。
- `DECISIONS.md`：只新增的決策紀錄，不改寫歷史決策。
- `CURRENT_STATE.md`：約 60 行內的最新交接狀態，不寫流水帳。
- `docs/HANDOFF.md`：跨代理操作 SOP，不重複專案現況。
- `docs/UI_DESIGN.md`：資訊架構、版面、元件與視覺語言；UI 變更須符合其原則（簡潔優先、`dataMode` 可見）。

## Git 與安全

- 分支使用 `feat/`、`fix/`、`docs/`、`chore/` 前綴；一個 PR 解決一個可驗證問題。
- 禁止提交 `.env*`、API key、Cookie、token、私人匯入資料或含個資的 fixture。
- 強制推送只能用 `--force-with-lease`；發布、正式部署、刪除資料、變更雲端資源前必須由使用者確認。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
