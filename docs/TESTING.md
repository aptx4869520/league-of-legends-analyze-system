# 測試與驗收策略

## 1. 原則

- 測試資料能力，不只測 UI：來源、模式、時間、完整度與錯誤都必須可驗證。
- CI 不依賴真實 Riot key、即時賽事或第三方在線服務；使用錄製後去識別、已授權或自製 fixtures。
- 真實來源測試是本地 opt-in smoke test，不能替代契約測試。
- 判定通過時保留原指令 exit code 與完整成功訊息，不把輸出接到會遮蔽失敗狀態的管線。

## 2. 測試金字塔

| 層級 | 內容 | 主要失敗 |
|---|---|---|
| Unit | domain 規則、衍生指標、時間與 `dataMode` | 公式錯、未知值被當 0、模式錯標 |
| Schema/contract | Data Dragon、provider input、內部 API、import 檔 | schema drift、欄位缺漏、型別錯 |
| Adapter integration | fixture → adapter → canonical model → DB | ID 映射、重複、交易、回滾 |
| API integration | route、cache、idempotency、授權、problem details | 重送重複、stale 遺失、錯誤吞掉 |
| UI component | 狀態顯示、表格、控制台、鍵盤操作 | dataMode 不可見、空狀態誤導 |
| E2E | 賽前 → 賽中 → 賽後、offline demo | 模組整合失敗、刷新後狀態丟失 |
| Manual/browser | 第二螢幕、RWD、效能、可讀性 | 實際畫面溢出、閃動、操作延遲 |

## 3. P0 驗收案例

### AC-01 Data Dragon 同步

**Given** 有兩個同 patch build 與一個損壞回應的 fixtures  
**When** 執行版本同步  
**Then** 選擇最新有效 build、寫入 `version/locale/hash/fetchedAt`；損壞資料不切換 active version，既有版本仍可查。

### AC-02 資料來源透明

**Given** 同一單局分別由 manual 與 simulated provider 提供  
**When** 查看單局頁  
**Then** 頁首與更新區域明示不同 `dataMode`、來源及最後時間；未知延遲顯示「未知」而非 `0 ms`。

### AC-03 手動事件重送

**Given** 相同 `clientEventId` 的擊殺事件  
**When** 因網路重試提交兩次  
**Then** 只產生一筆事件與一個比分變化，API 回傳相同結果或明確 idempotent 狀態。

### AC-04 更正與稽核

**Given** 已輸入錯誤龍種  
**When** 使用者更正  
**Then** 當前畫面顯示新值，audit trail 保留 before、after、time、reason，不直接破壞歷史。

### AC-05 Provider 中斷

**Given** delayed provider 曾成功同步，後續回 429／500／invalid schema  
**When** UI 重新整理  
**Then** 保留最後成功快照、標示 stale 與錯誤類型；不清空為零、不自稱 live，並可切 manual。

### AC-06 無秘密作品集 demo

**Given** 新環境沒有 `.env`、網路或 API key  
**When** 啟動 demo 並播放 fixture  
**Then** 可完成選擇系列賽、查英雄／裝備、播放／暫停／重設比賽及查看賽後資料。

### AC-07 版本一致性

**Given** 歷史比賽指定 patch A，而 active catalog 已是 patch B  
**When** 開啟該比賽  
**Then** 顯示 patch A 的英雄／裝備文字與資產；若缺漏，明示 fallback，不靜默換成 B。

### AC-08 Import 安全

**Given** CSV/JSON 有未知欄位、重複外部 ID、公式型 CSV 值與錯誤日期  
**When** 預覽匯入  
**Then** 不直接寫入；顯示逐列錯誤與將變更筆數，輸出 CSV 時避免公式注入。

## 4. Riot adapter 特定案例（Phase 2）

- routing：platform 與 regional host 不混用。
- rate limit：解析 app/method/service headers；429 遵守 `Retry-After`，退避有 jitter。
- auth：401/403 不自動無限重試；日誌、錯誤頁、追蹤資料沒有 key。
- not found：404 區分「資料不存在」與 identity mapping 不完整。
- partial data：Match 詳情與 timeline 其中一項失敗時標示 coverage，不捏造完整。
- policy feature flag：來源被停用時不需重新 build UI。

## 5. 非功能驗收

### 可用性與無障礙

- 核心控制可全鍵盤操作，focus 可見；顏色不是唯一狀態訊號。
- 文字在第二螢幕常見解析度與窄版不截斷關鍵數據。
- 不預設因 `prefers-reduced-motion` 停用或簡化核心重播；若未來需要，採明確 Pause/Play 並由需求決定替代行為。

### 效能

- Catalog 搜尋在本地資料量下維持即時感；在 prototype 量測後設定具體預算。
- 事件更新只重繪必要區塊；長時間 fixture 不造成 listener／timer 累積。
- 圖像具尺寸、lazy loading 與快取策略；不把整個 Data Dragon 包塞進前端初始載入。

### 安全與隱私

- secret scan、dependency audit 與輸入 schema validation 通過。
- API mutation 僅限本地受信任使用者；公開部署前補 CSRF／auth／rate limiting。
- 日誌與 fixtures 不含 key、Cookie、私人 Riot ID 清單或個人筆記。

## 6. 每期完成定義（Definition of Done）

1. 驗收案例與測試通過，且不是 cache／skip 冒充執行。
2. 實際重新讀回修改檔；UI 變更有瀏覽器實測與結果記錄。
3. `DATA_SOURCES.md`、API 契約、任務和程式行為一致。
4. `CURRENT_STATE.md` 已更新，未驗證項目明列。
5. PR 只包含相關變更，沒有秘密與無關重構。

