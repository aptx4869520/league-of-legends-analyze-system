# League of Legends Analyze System（LOL 觀賽分析系統）

個人自用、作品集導向的《英雄聯盟（League of Legends）》職業賽第二螢幕輔助工具。目前已完成文件、Gate 0 決策與專案骨架（Next.js＋SQLite）；功能尚未開放。

## 核心定位

- 看比賽前：查英雄、裝備、選手、隊伍、賽程與對戰背景。
- 看比賽中：在資料合法可得時呈現選角、比分、擊殺、物件與經濟；否則使用明確標示的手動或模擬模式。
- 看比賽後：保存比賽快照、筆記與可追溯的統計比較。
- 分析：以可回測的統計模型估計系列賽勝率、整理英雄／選手 BP 統計，並由 AI 分析師以工具查詢結果解讀（數字不由 LLM 產生）。
- 展示時：即使沒有 Riot API key 或職業賽即時 feed，也能用固定 fixture 重現完整流程。

## 現階段結論

| 能力 | 狀態 | MVP 做法 |
|---|---|---|
| 英雄／裝備靜態資料 | 可行 | Riot Data Dragon，版本化快取 |
| 一般玩家歷史／進行中對局 | 有條件可行 | Riot Developer API；需 key、區域路由及配額控制 |
| 職業賽賽程／選手／隊伍 | 未找到穩定且有正式公開契約的 Riot API | 手動維護或匯入；第三方 provider 另行審查 |
| 官方職業賽即時資料 | **blocked** | 手動事件與模擬 feed；取得書面授權或明確 API 契約後再接入 |
| 勝率／選角／BP 分析 | 有條件可行 | 需歷史職業賽資料；僅本機匯入、不入庫（ADR-007）；demo 用合成資料 |
| AI 分析師 | 可行 | LLM 只解讀 analytics 計算結果（ADR-006）；provider 可替換 |
| 公開作品集部署 | 後續階段 | 不得使用 personal key 對外服務；先以 fixture 展示 |

完整依據見 [資料來源評估](docs/DATA_SOURCES.md) 與 [研究筆記](docs/RESEARCH_SOURCES.md)。

## 文件索引

- [功能介紹](docs/INTRO.md)
- [產品需求](docs/PRD.md)
- [系統架構](docs/ARCHITECTURE.md)
- [資料來源](docs/DATA_SOURCES.md)
- [路線圖](docs/ROADMAP.md)
- [任務清單](docs/TASKS.md)
- [測試與驗收](docs/TESTING.md)
- [UI 設計規劃](docs/UI_DESIGN.md)
- [分析與 AI 設計](docs/AI_ANALYSIS.md)
- [AI 交接 SOP](docs/HANDOFF.md)
- [規格審核紀錄](docs/SPEC_REVIEW.md)
- [決策紀錄](DECISIONS.md)
- [目前狀態](CURRENT_STATE.md)

## 本機執行

需求：Node.js 22.13 以上（見 `.nvmrc`）。

```bash
npm install
npm run dev            # 開發伺服器 http://localhost:3210（改程式時用，熱更新）
npm run front          # 大門 http://localhost:3200（朋友與日常瀏覽都從這裡進）
npm run deploy:local   # 建置正式版並切換上線（不中斷）
```

3200 是大門：轉給目前上線的正式版（3201／3202 輪流）；還沒部署或正式版停了時退回 3210 的開發伺服器。正式版不用即時編譯，首頁約 0.5 秒（開發模式 1.5～2 秒、第一次開要 10 秒以上）。`npm run deploy:local -- --status` 看目前上線的版本，`-- --stop` 關掉正式版。

開機自動啟動：`npm run autostart -- install`（macOS launchd，登入後自動開大門、開發伺服器，並沿用上次的建置恢復正式版；大門當掉會自動重開）。`-- status` 看狀態，`-- uninstall` 移除。

只聽本機（`127.0.0.1`），同一個 Wi-Fi 的其他裝置連不到（ADR-267）。

### 給朋友唯讀使用（Tailscale，ADR-267）

1. 安裝 Tailscale 並登入，在管理後台把這台電腦分享給朋友（朋友也要裝 Tailscale）。
2. `tailscale serve --bg 3200`：朋友用 `https://<這台電腦>.<tailnet>.ts.net` 開網站，Tailscale 會附上他的身分。不要開 Funnel。
3. 在 `data/access.json`（不進 git）列出名單：`{ "owners": ["你的 Tailscale 帳號"], "friends": [{ "login": "朋友的帳號", "name": "顯示名稱" }] }`。改檔立即生效，不在名單內的人一律 403。
4. 朋友可以瀏覽所有分析分頁，不能修改任何資料、不能存畫面、不能進 `/settings` 與 `/admin`。API 金鑰只能在這台電腦上直接開 `localhost` 設定。
5. 誰在用：右上角齒輪 → Access（`/settings/access`，只有你能進）列出每個人最後使用時間與頁面。停用某人：從名單移除，或在 Tailscale 取消分享。

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發伺服器（3210） |
| `npm run front` | 大門（3200，轉給上線中的正式版） |
| `npm run deploy:local` | 建置正式版、預熱後切換上線 |
| `npm run autostart -- install` | 設定開機自動啟動（launchd） |
| `npm run lint` | ESLint |
| `npm run typecheck` | 產生路由型別並執行 TypeScript 檢查 |
| `npm test` | Vitest 單元測試 |
| `npm run build` | 正式建置 |
| `npm run secrets` | 秘密掃描（擋下 API key、`.env`、資料庫檔） |
| `npm run format:check` | Prettier 格式檢查 |
| `npm run check` | 依序執行秘密掃描、格式、lint、typecheck、test、build（與 CI 相同） |
| `npm run format` | Prettier 格式化 |

### 設定 API 金鑰

啟動後在瀏覽器開 `http://localhost:3200/settings/api-keys`（右上角 ⚙ →「API 金鑰設定」），貼上 Riot API key 並按「測試連線」。

- 金鑰存在本機 `data/local-secrets.json`（已排除於 git，權限 0600），頁面只顯示末 4 碼。
- 也可以改在 `.env` 設定 `RIOT_API_KEY`；兩者都有時以 `.env` 為準。
- 此頁只接受 `localhost` 存取。請勿把金鑰貼到聊天、截圖或 issue（ADR-015、ADR-018）。

示範資料（離線、自製，ADR-016）：

```bash
npm run demo:seed     # 英雄／道具示範資料＋虛構隊伍的模擬賽程
```

匯入賽事資料（先預覽，加 `--confirm` 才寫入）：

```bash
npm run import:esports -- path/to/file.json
npm run import:esports -- path/to/file.json --confirm
```

格式見 `src/lib/esports/import-schema.ts`，範例見 `data/fixtures/esports/demo.json`。

歷史職業賽資料（Oracle's Elixir 格式 CSV，使用者自行下載並確認條款，只存本機，ADR-007）：

```bash
npm run import:oracles -- path/to/match_data.csv            # 預覽
npm run import:oracles -- path/to/match_data.csv --confirm  # 寫入
```

隊伍英文縮寫可在 `data/team-codes.json` 指定（例如 `{ "Bilibili Gaming": "BLG" }`）。

英雄與道具資料：

```bash
npm run sync:catalog                       # 從 Data Dragon 取得最新版本
npm run sync:catalog -- --version 16.21    # 指定 patch
npm run sync:catalog -- --source fixture   # 離線示範資料（自製，ADR-016）
```

資料庫預設在 `data/app.sqlite`（不入庫），啟動時自動套用 migration；可用環境變數 `DATABASE_PATH` 改位置。開發時實體檔要放在專案資料夾外，`data/app.sqlite` 只放連結，否則開發伺服器執行中其他程序寫入會造成 `SQLITE_CORRUPT`（ADR-076）：`mkdir -p ~/.lol-as/data && ln -s ~/.lol-as/data/app.sqlite data/app.sqlite`（已有資料庫時先把 `app.sqlite*` 搬過去）。健康檢查：`GET /api/v1/health`。

## 開發啟動門檻

正式選框架與寫應用程式前，必須先完成：

1. 確認 MVP 的展示模式以 fixture／手動資料為基線。
2. 決定第一版是否申請 Riot personal key；不把 key 放前端或 repository。
3. 對選定的賽事資料 provider 完成授權、可靠性與退出成本審查。
4. ~~使用者確認 `DECISIONS.md` 中的暫定技術方案~~ → 已確認 Next.js＋SQLite（ADR-008）。

## 商標聲明草案

本專案為非商用個人作品，未獲 Riot Games 背書。公開展示前須依 Riot 當時的政策補齊正式聲明、隱私政策與產品註冊要求；此段不是最終法律文字。

