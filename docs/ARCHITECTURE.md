# 系統架構草案

## 1. 架構目標

第一版採「模組化單體（modular monolith）」而非微服務：本地部署成本低、易於除錯，但以 domain 與 provider 邊界保留替換資料來源、資料庫與 UI 的能力。技術棧目前是暫定方案，不在文件階段安裝依賴。

## 2. 系統邊界

```text
Data Dragon ─┐
Riot API ────┼─> Provider adapters ─> Ingestion/normalization ─> Domain store
CSV/JSON ────┤                                                  │
Manual UI ───┤                                                  ├─> Query API ─> Web UI
Fixture feed ┘                                                  └─> Event stream ─> Live board

每筆資料：source + dataMode + fetchedAt + observedAt + version + confidence
```

外部來源只進入 adapter；UI 不直接呼叫 Riot、Sheep、LoL Esports 或任一第三方服務。這能避免憑證外洩，也讓來源失效時只替換 adapter。

## 3. 模組

| 模組 | 責任 | 不負責 |
|---|---|---|
| `catalog` | 英雄、技能、裝備、版本與資產索引 | 比賽狀態 |
| `esports` | 聯賽、賽事、系列賽、隊伍、選手、名單 | 第三方格式解析 |
| `match-center` | 單局快照、事件時間線、衍生差值 | 來源授權判定 |
| `providers` | 外部／手動／fixture 資料轉換 | UI 呈現 |
| `sync` | 排程、重試、快取、去重、stale 狀態 | 商業分析 |
| `notes` | 個人筆記、標籤與修訂 | 公開社群功能 |
| `provenance` | 來源、模式、授權狀態、稽核記錄 | 拉取資料 |
| `analytics` | 歷史統計、特徵建置（`asOf`）、勝率模型、Monte Carlo | 讓 LLM 計算數字 |
| `draft` | BP 規則引擎（讀取 `config/rulesets/`）、沙盤、候選排序 | 寫死賽制 |
| `ai-analyst` | `LLMProvider` 介面、白名單工具、回答數字檢查 | 任意 SQL、直接存取 provider |
| `api` | 對 UI 提供穩定契約 | 洩漏 provider schema |

### 3.1 程式目錄與依賴方向（A-02，由 ESLint 強制）

```text
src/app ─┐
         ├─> src/server/services ─> src/server/repositories ─> src/server/db
src/features ┘          │
                        └─> src/server/providers（外部資料 adapter）
所有層 ─> src/lib（共用純邏輯：domain 型別、設定）
```

| 目錄 | 可依賴 | 不可依賴 |
|---|---|---|
| `src/lib` | 第三方純函式庫 | `@/server`、`@/features`、`@/app` |
| `src/app`、`src/features` | `@/lib`、`@/features`、`@/server/services` | `@/server/db`、`@/server/repositories`、`@/server/providers`、`better-sqlite3` |
| `src/server`（providers 以外） | `@/lib`、其他 server 模組 | `@/features`、`@/app` |
| `src/server/providers` | `@/lib` | `@/server/db`、`@/server/repositories`、`@/server/services`、UI |

- 跨資料夾 import 一律用 `@/` 別名；`../` 會被 lint 擋下，避免繞過規則。
- 規則本身有測試（`src/architecture.test.ts`），改規則時必須同步改測試。

## 4. 資料模型

```text
Competition 1 ── * Stage 1 ── * Series 1 ── * Game
                                     │          │
Team * ── * RosterMembership * ── 1 Player     ├── * GameParticipant
                                                ├── * GameSnapshot
                                                ├── * GameEvent
                                                └── * Observation

Patch 1 ── * ChampionVersion
      └── * ItemVersion ── * ItemRecipeEdge

SourceProvider 1 ── * SyncRun 1 ── * Observation
ManualEdit ──> target entity / event（保留 before、after、reason）
```

### 4.1 核心欄位

| 實體 | 必要欄位 |
|---|---|
| `Patch` | `id`, `version`, `locale`, `publishedAt?`, `sourceRef` |
| `ChampionVersion` | `championId`, `patchId`, `name`, `title`, `tags`, `stats`, `abilities`, `assetRefs` |
| `ItemVersion` | `itemId`, `patchId`, `name`, `description`, `gold`, `stats`, `maps`, `assetRef` |
| `Competition` | `id`, `name`, `region?`, `season?`, `sourceRefs[]` |
| `Team` | `id`, `name`（英文，顯示用）, `code`（縮寫，顯示用）, `aliases[]`（含中文，僅搜尋）, `logoRef?`, `sourceRefs[]` |
| `Player` | `id`, `handle`（遊戲內 ID，主要顯示名稱）, `realName?`, `aliases[]`, `nationality?`, `sourceRefs[]` |
| `Series` | `id`, `competitionId`, `scheduledAt`, `bestOf`, `teamIds`, `score`, `status` |
| `Game` | `id`, `seriesId`, `ordinal`, `patchId?`, `status`, `startedAt?`, `endedAt?`, `dataMode` |
| `GameEvent` | `id`, `gameId`, `type`, `gameTimeMs?`, `payload`, `observedAt`, `sourceRef`, `dataMode` |
| `Observation` | `id`, `providerId`, `entityType`, `entityId`, `observedAt`, `fetchedAt`, `rawHash`, `licenseStatus`, `confidence` |

外部 ID 不作內部主鍵；用 `ExternalIdentity(providerId, entityType, externalId, internalId)` 映射，避免換來源造成資料庫重建。

### 4.2 分析相關實體

| 實體 | 必要欄位 |
|---|---|
| `DraftAction` | `gameId`, `order`, `side`, `type(pick/ban)`, `championId`, `playerId?`, `rulesetId` |
| `TeamRating` | `teamId`, `asOf`, `model`, `rating`, `uncertainty` |
| `Prediction` | `id`, `seriesId`, `modelVersion`, `asOf`, `gameWinProb`, `seriesWinProb`, `scoreDistribution`, `sampleSize` |
| `TierList` | `id`, `name`, `filters`（賽事、版本、路線）, `tiers[]`（`id`, `label`, `color`, `order`, `championIds[]`）, `updatedAt`；`dataMode=manual` |
| `SoloQAccount`（條件式） | `playerId`, `riotPuuid`, `source`, `verifiedAt`, `confidence` |
| `ModelCard` | `modelVersion`, `trainedRange`, `regions`, `metrics`, `knownBias` |

## 5. 資料模式狀態機

```text
simulated ─┐
manual ────┼─> active view ─> historical（比賽結束後封存）
delayed ───┤        │
live ──────┘        └─ provider 失效 → stale（保留最後資料與時間）
```

- `live`：已驗證為真實 feed，必須記錄量測延遲；名稱不代表零延遲。
- `delayed`：來源明示延遲，或觀測延遲超過產品門檻。
- `manual`：使用者輸入或修正。
- `simulated`：fixture 依時間軸播放。
- `historical`：已結束且不再即時更新的資料。

## 6. Provider 契約草案

```ts
type DataMode = "live" | "delayed" | "manual" | "simulated" | "historical";

interface ProviderCapabilities {
  catalog: boolean;
  schedule: boolean;
  roster: boolean;
  liveGame: boolean;
  postGame: boolean;
}

interface SourceEnvelope<T> {
  data: T;
  provider: string;
  dataMode: DataMode;
  fetchedAt: string;
  observedAt?: string;
  sourceVersion?: string;
  licenseStatus: "approved" | "review-required" | "blocked";
  confidence: "authoritative" | "reported" | "manual" | "simulated";
}

interface EsportsProvider {
  capabilities(): Promise<ProviderCapabilities>;
  listSeries(query: SeriesQuery): Promise<SourceEnvelope<SeriesInput[]>>;
  getGame(gameId: string): Promise<SourceEnvelope<GameInput>>;
  subscribeGame?(gameId: string): AsyncIterable<SourceEnvelope<GameUpdate>>;
}
```

Provider 未宣告能力時回傳 `unsupported`，不可回空陣列假裝「沒有資料」。

## 7. 內部 API 契約草案

所有回應包含 `meta`，讓 UI 不需猜測 freshness。

### `GET /api/v1/catalog/champions?patch={version}&locale=zh_TW`

```json
{
  "data": [{"id":"1","key":"Annie","name":"安妮","tags":["Mage"]}],
  "meta":{"source":"riot-data-dragon","version":"16.21.1","fetchedAt":"...","stale":false}
}
```

### `GET /api/v1/series/{seriesId}`

回傳系列賽、隊伍、單局與各欄位來源摘要；未知值使用 `null`，不可用 `0` 或空字串冒充。

### `GET /api/v1/games/{gameId}/state`

```json
{
  "data":{"status":"in_progress","gameTimeMs":720000,"score":{"blue":3,"red":2}},
  "meta":{"dataMode":"manual","source":"local-operator","observedAt":"...","stale":false}
}
```

### `POST /api/v1/games/{gameId}/events`

> 實作說明（E-01）：目前由 Server Action（`recordEventAction`）提供相同語意（`clientEventId` 去重、輸入驗證）；需要給外部程式呼叫時再補 HTTP route。

只接受本地受信任使用者。請求需有 `type`、`payload`、`clientEventId`；以 `clientEventId` 保證重送不重複。錯誤回應採 RFC 9457 problem details 形式。

### `GET /api/v1/games/{gameId}/events?after={cursor}`

第一版可用 Server-Sent Events（SSE）或輪詢；只有需要雙向高頻互動時才升級 WebSocket。

## 8. 同步與快取

- Data Dragon：先查 `versions.json`，以 `version + locale` 做 immutable cache key；新版本同步完成並驗證後再原子切換 active version。
- Riot API：讀取 rate-limit headers、遇 `429` 尊重 `Retry-After`，使用帶 jitter 的 exponential backoff；錯誤不可吞掉。
- 賽程／名單：依 provider 契約設定 TTL；文件未明示更新頻率時，由產品設定 poll interval，但不得稱為來源更新頻率。
- 延遲比分（ADR-034）：`LiveScoreService` 在頁面讀取時覆蓋 `SeriesView` 的比分與狀態（`live` 欄位、`dataMode: delayed`），不寫入資料庫；只在開賽前 30 分鐘到開賽後 8 小時查詢，伺服器記憶體快取 60 秒，失敗退回原資料。
- Live：事件需有 provider sequence 或本地去重鍵；亂序事件先寫入 staging，再依 `gameTimeMs + observedAt` 合併。
- 所有來源保留最後成功同步、最後嘗試、錯誤與 raw payload hash；原始 payload 設保存期限，不永久囤積。

## 9. 暫定技術選型

| 層 | 建議起點 | 可替換邊界 | 理由 |
|---|---|---|---|
| 語言 | TypeScript | JSON Schema/OpenAPI | 前後端共享型別，作品集易展示 |
| UI/本地服務 | Next.js 或同類全端框架 | HTTP API | 一個 process 即可本地啟動；正式選擇需 Gate 0 spike |
| 資料庫 | SQLite | repository ports | 零維運、適合單人本地；公開部署可換 PostgreSQL |
| 驗證 | Zod/JSON Schema 類工具 | schema interface | 外部資料必須在邊界驗證 |
| 即時傳輸 | SSE/輪詢 | event service | 單向更新較簡單；不先引入 WebSocket 複雜度 |
| 排程 | process 內 job runner | `SyncScheduler` port | MVP 足夠；公開部署再換 durable queue |

反方選項是 Electron/Tauri 桌面 App，可得到更原生的本地能力，但增加打包、更新與跨平台成本；在尚無本地遊戲客戶端整合需求前，不列為 MVP 預設。

## 10. 部署演進

```text
Phase 0/1：單機 Web + SQLite + fixture/manual
          ↓ 只有需要遠端展示時
Phase 2：公開 Web + PostgreSQL + server-side secrets + production policy gate
          ↓ 只有同步工作量證明需要時
Phase 3：獨立 worker/queue；仍沿用相同 domain 與 provider 契約
```

