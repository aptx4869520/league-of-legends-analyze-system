# AI／代理交接 SOP

本檔定義操作流程；專案最新狀態只寫在根目錄 [`CURRENT_STATE.md`](../CURRENT_STATE.md)，決策只寫在 [`DECISIONS.md`](../DECISIONS.md)。

## 1. 接手順序

```text
AGENTS.md
   ↓
CURRENT_STATE.md + DECISIONS.md
   ↓
PRD.md + DATA_SOURCES.md
   ↓
ARCHITECTURE.md + TASKS.md + TESTING.md
   ↓
git status / package scripts / related source / actual runtime
```

文件與實際程式、Git 或測試衝突時，以可重現的實際證據校正文件；不可因文件寫「完成」就跳過驗證。

## 2. 開始任務

1. 用自己的話重述任務、範圍與非目標。
2. 讀適用規則、目前狀態與既有決策。
3. 檢查 Git 狀態，辨識使用者尚未提交的變更；不得覆蓋。
4. 找出任務在 `TASKS.md` 的 ID；沒有時先補一張小而可驗證的任務卡。
5. 確認資料來源、授權狀態、`dataMode` 與 fallback。
6. 查看實際 package scripts、schema、相關程式與呼叫者，再規劃最小變更。

## 3. 執行與驗證

- 只修改任務必要範圍，不順手換框架、資料庫或重構無關程式。
- 外部 payload 先保存 fixture（去識別且授權允許），再寫 adapter contract test。
- 來源不穩／未授權時停在 adapter 邊界，改用 manual/simulated，不反向工程繞過。
- 每個可交付段落完成後執行與風險相符的 lint、typecheck、unit、contract、build 或瀏覽器驗證。
- 同一問題兩到三次修正仍失敗時，先加入可移除診斷，查根因，不在相同猜測上打轉。

## 4. 決策與權限邊界

下列項目先比較方案、在 `DECISIONS.md` 新增 Proposed ADR，並請使用者確認：

- 主要框架／資料庫／部署平台更換。
- schema 大改、真實資料 migration、主要 UX 流程改變。
- 新增大型依賴、付費資料源、長期雲端費用。
- 將 blocked 的職業賽 live feed 改為正式能力。

發布、公開部署、付款、刪除資料、正式環境變更與擴大工作範圍，必須在操作前取得明確授權。

## 5. PR 與 Git 規範

- 分支：`feat/<task-id>-<slug>`、`fix/<task-id>-<slug>`、`docs/<slug>`、`chore/<slug>`。
- Commit：一個可理解變更一個 commit；建議 `type(scope): summary`。
- PR 必填：問題、範圍／非範圍、主要決策、資料來源與模式、驗證證據、風險／rollback、截圖（UI）。
- PR 不得混入格式化全專案、無關 lockfile 或使用者未提交內容。
- 強制推送只用 `--force-with-lease`。合併前重跑檢查；無 conflict 不代表可建置。

### PR 描述模板

```md
## 問題與範圍
- Task：
- 解決：
- 不包含：

## 資料與授權
- Provider／dataMode：
- 來源與查證日期：
- 降級方式：

## 變更
-

## 驗證
- [ ] 指令／結果：
- [ ] 瀏覽器／手動案例：

## 風險與回復
- 風險：
- 回復：
```

## 6. 結束／暫停任務

1. 重新讀回修改檔並檢查 `git diff`。
2. 執行驗證；未執行或被阻擋的項目明確標記「未驗證」。
3. 只有做出新決策時才 append `DECISIONS.md`。
4. 以最新事實覆寫 `CURRENT_STATE.md`，約 60 行內，保留仍有效資訊。
5. 回報已完成、變更檔案、技術決策、實際驗證、已知問題與單一下一步。

## 7. 新資料來源交接包

新 provider PR 至少包含：

- 官方 terms／license URL 與查證日期。
- 允許用途、保存、改作、公開展示、署名與刪除條件。
- coverage、時間語意、量測延遲與未知事項。
- redacted fixture、schema、adapter contract test、rate limit 與 error cases。
- feature flag、停用方式、資料清除與 manual/simulated fallback。

