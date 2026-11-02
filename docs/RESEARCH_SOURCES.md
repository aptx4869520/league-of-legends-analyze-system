# 《英雄聯盟》觀賽分析系統：資料來源查證

> 查證日期：2026-11-02（Asia/Taipei）  
> 文件性質：研究基線，不是法律意見，也不是資料供應商合約。實作或公開部署前，仍需重查當時政策與方案。

## 1. 結論摘要

1. **Data Dragon 適合英雄、裝備、符文、召喚師技能與圖像等版本化靜態資料，不提供職業賽賽程、選手名單或比賽即時狀態。** Riot 說明其每個版本由人工更新，可能不會在遊戲版本發布後立即完成；版本號也不一定等同各區客戶端版本。
2. **一般 Riot Developer API 可取得玩家帳號、一般對局歷史與進行中的遊戲等資料，但官方文件沒有保證它能存取 Riot 職業賽事伺服器上的比賽。** `spectator-v5` 的存在不能推導出「可看官方職業賽即時 telemetry」。
3. **Riot 官方職業賽 near-real-time 資料目前由 GRID 分發。** 官方頁面列出的 live data、fixtures 與影音 feed 目前僅供商業用途；同頁表示非商用社群版 LoL Esports Data Portal（LDP）仍在規劃擴大開放。因此本專案的「官方職業賽真實即時資料」應列為 `blocked`，直到取得書面授權與可用憑證。
4. **LoL Esports 官網可供人工查看賽程與結果，但目前查不到 Riot 公開、受支援且附使用條款／SLA 的賽事排程 API。** 不應把網站的私有請求、未公開端點或頁面爬取當成穩定 MVP 依賴。
5. **MVP 應採靜態資料 + 手動賽事資料 + 模擬／重播事件流。** 每筆資料都要標示來源、擷取時間、比賽時間、延遲類型與可信度；未來若取得正式 live provider，只需替換 adapter。
6. **Sheep Esports 可公開驗證的價值主要是資訊架構與第二螢幕體驗，而不是可重用資料源。** 官方產品頁展示賽程、live 系列比分、部分賽事的擊殺／物件／經濟變化、賽後玩家傷害與經濟差、隊伍／選手比較、排名／籤表及通知，且明示不同賽事覆蓋程度不一。
7. **魚丸的自製工具只能確認到「追蹤已知職業選手公開單排帳號」的方向。** 2026-10-21 的公開報導記載其以自製網站彙整跨賽區職業選手公開帳號的積分、近 14 天場次與英雄使用；魚丸官方 YouTube 則能確認其公開內容包含職業賽觀賽與復盤。沒有足夠公開證據證明該工具具有官方職業賽即時 telemetry、資料授權或完整功能清單。

## 2. 證據等級與狀態定義

### 證據等級

- **A（官方一手）**：Riot Developer Portal、Riot Esports 官方頁、服務本身的官方產品頁。
- **B（當事方一手）**：Sheep Esports 自己的產品頁、魚丸本人頻道內容。
- **C（可靠公開二手）**：具署名與日期的媒體報導；只用來描述公開觀察，不用來斷言 API 或授權條款。
- **D（未驗證）**：搜尋片段、社群轉述、無法取得完整內容者；不納入需求依據。

### 可行性狀態

- `available`：已確認可用於目前個人本地 MVP，仍須遵守來源條款。
- `conditional`：技術上可能，但需要帳號、核准、資料對應或額外授權。
- `manual`：以人工輸入／匯入為主。
- `simulated`：用合成資料或已授權重播資料驗證流程，不代表即時。
- `blocked`：目前沒有合法、受支援且可實作的來源。

## 3. 官方 Riot 資料來源

| 資料來源 | 可取得內容 | 更新／延遲 | 存取與授權 | 本專案狀態 | 主要限制 |
|---|---|---|---|---|---|
| Data Dragon | 英雄、裝備、符文、召喚師技能、頭像及圖像等版本化靜態資料 | 通常跟隨 patch，但 Riot 明示為人工更新，可能延後；同一 patch 可能有修正版 | 公開檔案；Riot 政策允許使用 Data Dragon 資產，但產品仍須遵守註冊、標示與 IP 政策 | `available` | 不是賽事、選手或即時資料；需鎖定版本與 locale，不可永遠取 `latest` 後覆蓋舊資料 |
| Riot Developer API（Standard APIs） | 帳號／PUUID、召喚師、排名、一般對局 Match-v5、Spectator-v5 等 | 各服務不同；官方未承諾本專案所需的固定更新 SLA | 需 API key。開發 key 24 小時失效；personal key 適合個人／小型私用；公開產品需 production key | `available`（一般玩家資料）；職業賽為 `conditional/blocked` | personal key 20 req/s、100 req/2min（每區）；另有 method/service limit；429 必須遵守 `Retry-After` |
| Match-v5 | 依 match ID 取得賽後資料與 timeline；依 PUUID 列出可見對局 | 賽後；官方文件未保證職業賽上架時間或涵蓋 | Standard API + key | 一般玩家 `available`；職業賽 `conditional` | 已知職業選手單排帳號不等於職業賽資料；職業 tournament realm 的 match ID／可見性不可假設 |
| Spectator-v5 | 進行中遊戲與 featured games 的公開 API 介面 | 進行中，但官方頁未給職業賽延遲／涵蓋保證 | Standard API + key | 一般玩家 `conditional`；職業賽 `blocked` | 不能因服務名為 spectator 就假定涵蓋官方職業賽伺服器 |
| Live Client Data API | 本機正在執行的遊戲：玩家、事件、遊戲時間等；`127.0.0.1:2999` | 本機 active game 期間 | 僅 native app、本機 HTTPS；Game Client API | 對「看遠端職業轉播」為 `not applicable` | 必須由使用者自己的 LoL 遊戲程序提供；不是遠端觀賽 API |
| League Client API（LCU） | 本機 League Client 內部服務 | 未承諾 | Riot 明示第三方使用不受官方支援，無文件完整性、uptime 或變更通知保證；仍要登記產品 | MVP 不採用 | 高變動、非必要，且不能解決遠端職業賽即時資料 |
| Replay API | 本機 replay 播放、鏡頭、錄製控制 | 已下載／可播放 replay | 本機啟用後使用 | `conditional`（未來分析／展示） | 不是 live feed；需合法取得 replay 檔，且覆蓋範圍另行確認 |
| Tournament-v5 | 自辦賽事 provider、tournament code、完賽 callback 與對局結果 | 自己建立的 tournament code 對局，完賽後 callback | personal key 不可申請；production key 才可請求 Tournaments API | 對本專案職業賽需求為 `not applicable` | 是管理自辦 custom tournament，不是讀取 Riot 職業聯賽 |
| LoL Esports 官網 | 公開賽程、比分、聯賽與部分 standings 的可視頁面 | 頁面持續更新；未找到公開 SLA | 人工瀏覽可用 | `manual` | 未找到公開、受支援的開發者 API；不得把私有端點或爬蟲當穩定依賴 |
| Riot + GRID 官方 Esports Data | 職業賽 near-real-time live data（血量、經濟、物件等）、fixtures、影音 feed | 官方稱 near-real time／不延遲影音（部分區域、特定用途） | 現行官方頁明示目前 live、fixture、A/V 只透過 GRID 供商業用途 | `blocked` | 需與 GRID 洽談且可能付費／受區域與媒體用途限制；非商用 LDP 尚未廣泛開放 |

### 3.1 Data Dragon 的實作含義

- 啟動同步時先讀 `versions.json`，再依目標賽事 patch 選擇明確版本；不要把「陣列第一個版本」直接視為所有地區與賽事的正確版本。
- 儲存 `source_version`、`locale`、`fetched_at` 與內容 hash；舊比賽必須可回看舊 patch 的英雄／裝備內容。
- 建議 MVP 以 `zh_TW` 為主要 locale、`en_US` 作 schema／缺字 fallback；實際是否每版都有 `zh_TW` 要在同步測試中驗證。
- 官方文件說同 patch 可能因原始包錯誤而出現額外 build；同步器要允許 supersede，而不是以 patch 作唯一不可變鍵。

### 3.2 API key、流量與公開展示

- 開發 key 登入後自動取得，但每 24 小時失效，只適合原型。
- personal key 適合個人使用與研究；官方列出的限制為每區 20 requests／1 秒及 100 requests／2 分鐘，不能用於公開消費（含公開 alpha/beta）。
- 未來公開作品集若只展示預先產生、無 API key 的靜態 demo，可與「公開提供 live 查詢服務」分開評估；一旦公開產品直接使用 Riot API，應申請 production key 並完成產品註冊／審核。
- API key 必須只存在 server-side／本機安全設定，不得寫進 repository、前端 bundle、網址或截圖。429 以 `Retry-After` 為準，並以集中式 rate limiter、cache 與退避重試處理。
- Riot 一般政策要求產品在 Developer Portal 註冊、使用受支援的 ingestion 服務，並在明顯位置加入「非 Riot 官方背書」聲明。政策會變動，公開前必須重新查證。

## 4. 職業賽與「即時」資料的真實邊界

### 已確認

- Riot 官方資料產品頁說明：職業賽在 tournament servers 上產生資料，GRID 可向合作方提供 near-real-time live data、fixture data 與部分影音 feed。
- 同頁 FAQ 明示：live、fixture、A/V **目前只供商業用途**；Riot 正在規劃把 LDP 擴大至非商用社群用途。
- 可供商業分發的區域並非全覆蓋；官方頁列出國際賽、LEC、LCS、EMEA Masters、NA Challengers、LLA、CBLOL 與 ERLs，LCK 僅媒體用途。名單可能變動，不能寫死成永久保證。
- 2022 年 Riot Dev Diary 曾說 LDP 支援職業隊、合作夥伴與部分社群案例（Leaguepedia、Oracle's Elixir），並提供 match history、replay 與 esports telemetry；這是歷史背景，不等同 2026 年任何個人開發者皆有權申請或取得 live feed。

### 未確認／blocked

- 沒有證據證明 personal／development Riot API key 能讀 Riot 官方職業賽 tournament server 的 live telemetry。
- 沒有證據證明 LoL Esports 網站背後的私有資料請求可供第三方合法、穩定重用。
- 沒有公開價目、非商用核准流程、完整 SLA 或本專案可用區域保證；在取得 GRID／Riot 書面方案前，不列入 MVP 依賴。
- 比賽轉播畫面本身有 broadcast delay；即使未來取得資料，也必須將 `observed_at`、`source_emitted_at`、`match_clock` 與 `display_delay` 分開，避免畫面與資料錯位。

### MVP 的替代資料流程

```text
Data Dragon（版本化靜態資料） ─┐
人工匯入賽程／名單 ───────────┼─> Canonical Data Model ─> 本地 API ─> 第二螢幕 UI
人工按鍵記錄 BP／擊殺／物件 ───┤          ↑
合成／錄製事件 fixture ─────────┘      Source metadata
                                       （live/delayed/manual/simulated）
```

MVP 不應把 `manual` 或 `simulated` 顯示成 `LIVE`。建議 UI 固定展示：

- `資料模式`：真實即時／延遲／手動／模擬／賽後。
- `來源` 與 `最後更新時間`。
- `估計延遲`（未知時顯示「未知」，不可填 0）。
- `資料完整度`：完整、部分、待補、來源中斷。

## 5. 第三方／社群資料候選

第三方資料可加速原型，但必須各自通過「授權、更新、穩定性、可追溯性」四項 gate。沒有通過前，只能作人工研究參考。

| 候選 | 可公開確認 | 不可假設 | 建議狀態 |
|---|---|---|---|
| Leaguepedia | 公開 esports wiki；其著作權頁稱可合法授權的文字與圖像採 CC BY-SA 3.0 | 不代表所有圖片、商標、第三方素材皆同一授權；API 穩定性與速率仍要另查 | `conditional`；先做 attribution／share-alike 與欄位級 provenance 設計 |
| Oracle's Elixir | Riot 2022 Dev Diary 提到其為 LDP 支援的社群案例 | 不代表其所有下載檔、API、live feed 或再散布都可無條件使用；本次未取得一份足以覆蓋全部資料的現行授權聲明 | `conditional`；取得明確 license／terms 後才接 adapter |
| Sheep Esports | 官方產品頁公開描述 UI 與功能 | 不能抓取或重用其資料；沒有公開證據顯示它提供第三方 API | 僅作 UX／資訊架構參考，不作 data source |
| 魚丸自製網站 | 媒體公開報導其追蹤職業選手已知公開單排帳號 | 不知道資料來源、帳號清單授權、程式碼、完整功能、更新 SLA 或是否公開 | 僅作問題定義參考，不複製設計或資料 |

## 6. 公開功能參考（不直接複製）

### 6.1 Sheep Esports

**證據：B（Sheep 官方產品頁）**

可公開驗證的功能：

- 賽前：賽程與近期結果。
- 賽中：系列比分；視資料覆蓋追蹤擊殺、物件與經濟變化。
- 賽後：每位選手傷害、經濟差與各場統計。
- 檢索／比較：隊伍、選手頁，賽季表現與 head-to-head 比較。
- 賽事層：standings、brackets、賽程。
- 個人化：追蹤隊伍／聯賽／選手、比賽提醒與事件通知。
- 官方頁明示不同 competition／match 的資料可用程度不同。

可轉化的產品原則（不是介面複製）：

1. 依「賽前 → 賽中 → 賽後」切換資訊密度。
2. 把資料覆蓋／缺漏視為正常狀態，而不是錯誤畫面。
3. 第二螢幕優先顯示少量可掃讀指標，細節再逐層展開。
4. 比較功能要保留時間窗、patch、賽事層級與樣本數，避免把不同條件的數字直接並列。

#### 6.1.1 網站截圖觀察（使用者提供，2026-11-02；截圖未存入 repo）

**證據：B（Sheep 網站畫面）**

- **外框**：最左側窄欄為遊戲切換圖示（LoL、Valorant、CS 等）與社群連結；頂部列含目前賽事膠囊（Worlds）、分頁（News、Matches、Events、Transfers、Tierlists）、「Search anything…」搜尋框與語言切換。
- **三欄版面**：左欄（情境模組：Upcoming Match、Recent Results、Matches 迷你列表或 Events 列表）、中欄（主內容）、右欄（Standings 積分榜、Related Articles／Articles）。每區塊上方有小灰字標籤。
- **Matches 頁**：大寫窄體大標題、日期前後導航與「All dates」選單、Schedule／Results 切換；賽事膠囊列（All events、LEC、LCK、LPL、LCS、LCP、Worlds、MSI、First Stand…，可捲動）；日期分組標頭（日曆圖示＋星期與日期）；比賽列含時間、賽事 logo＋BO、兩隊 logo＋英文全名、比分、勝率百分比（看好方附圖示）。
- **Team Profile 頁**：大 logo＋隊名、戰績（W-L、勝率綠色、場數）、年份選單；Active Roster 5 張選手卡（路線圖示、照片、ID、年齡、KDA、場數）；Team Stats 格（平均時長、小龍、巴龍、塔、先鋒；首龍／首巴龍／首塔勝率）。
- **Events 頁**：Tier 1／Tier 2、Scheduled／Finished 切換；月份分組；賽事列含狀態（Now）、logo、名稱、日期、地點。
- **視覺**：近黑中性底、細邊框、灰色次要文字；綠色表示勝／正向、紅色表示敗；隊伍在列表顯示全名、在積分榜顯示縮寫。

不可據此推定：勝率百分比的計算方法、資料來源與授權。

### 6.2 魚丸公開內容與自製網站

**證據：B（本人 YouTube 頻道）+ C（Yahoo 遊戲編輯報導）**

可公開驗證：

- 本人 YouTube 影片標題與章節顯示其進行職業賽觀賽、逐局復盤與 BP／營運判讀；頻道自述為前職業隊教練與分析師。
- 2026-10-21 的 Yahoo 遊戲報導記載：魚丸在實況展示以 Vibe coding 製作的網站，追蹤各大賽區職業選手「公開帳號」的積分資料；報導示例包含近 14 天總場次、英雄使用次數、分數與跨隊伍瀏覽。
- 報導也出現「帳號不可考所以沒有統計」的例子，這直接證明職業選手身分 ↔ Riot 帳號映射並不完整。

可以借鏡的問題定義：

- 賽前情蒐：最近 7／14／30 天單排場次、英雄池、位置／英雄異常嘗試、patch 篩選。
- 明確的 identity provenance：每個職業選手帳號連結需記錄來源、確認日期與可信度；帳號不可考時留空，不推測。
- 將「單排趨勢」標為觀察線索，不把它當作團練、職業賽 BP 或即將上場英雄的事實。

不可據此宣稱：

- 魚丸網站已接官方職業賽 live data。
- 網站有完整的英雄、裝備、賽程、即時事件或通知功能。
- 其 UI、資料庫結構、程式碼或資料可被複製／抓取。

若要進一步精準參考，需由使用者提供公開 VOD URL + 時間碼或畫面截圖，再逐項建立 evidence log。

### 6.3 魚丸實況中的自製工具（使用者提供截圖）

**證據：B（本人實況畫面，由使用者於 2026-11-02 提供 3 張截圖；截圖未存入 repo）**

截圖可直接觀察到：

- **頂部分頁**：總覽、摘要、英雄、選手、戰隊、陣容、比賽BP、模擬BP、英雄Tier、積分、圖表、預測；右上常駐「資料時間」、字型與縮放設定。
- **篩選列**：賽事、賽段、版本、時間範圍、場數下限、戰隊；資料來源切換（積分數據／比賽數據／自訂）；路線（五路）。
- **英雄 Tier 頁**：可自訂的 Tier 列（S、A、B、C、奇招、E、F、T8–T10），每列可拖曳、刪除、設色；上方路線篩選；英雄 hover 卡顯示該路出場數、全路線出場／被禁／合計、該路 BP%、勝率、KDA、評分，以及版本變更（例：基礎攻擊力 3.5→3）；右側「角色池」依路線分組，另有「禁用過但沒選過」「尚未登場」。
- **BP 看板**：上方三區塊——「選角評分」（雙方總分＋比例條＋子分數，例如禁用、陣容、對位、選手／熟練、戰隊，各為「得分／滿分」形式）、「最近一手」（選手在該英雄的場數、被禁次數、勝率、評分）、「接下來〔隊伍〕可能禁」（前 5 名英雄＋機率＋被針對選手）；下方為雙方 10 名選手的英雄池矩陣，每個英雄附「比賽選用數」與「一週積分（單排）選用數」，金框代表「只有他會用」；頁尾顯示局數與時間窗（本賽段／不限時間）。

不可據此推定：

- 選角評分、可能禁機率、評分的計算公式與權重。
- 資料來源與授權（比賽數據與單排帳號如何取得）。
- 未出現在截圖中的分頁（總覽、摘要、陣容、圖表、預測）的內容。

本專案的對應設計見 `UI_DESIGN.md` 與 `AI_ANALYSIS.md` §6；只借鏡功能與資訊架構，公式自行定義並公開。

## 7. 資料來源驗收 gate

任何新 adapter 進入正式資料流前，至少回答：

1. **來源權利**：官方條款／license 是否允許本地保存、改作、公開展示與再散布？
2. **資料身分**：主鍵是否穩定？player、team、event、game、series 如何跨來源對應？
3. **時間語意**：資料是 source time、ingest time、match clock 還是 broadcast time？
4. **新鮮度**：有無 SLA？若無，只能把量測到的 delay 當觀察值，不能承諾即時。
5. **完整度**：哪些聯賽、年份、patch、game type 不涵蓋？
6. **錯誤復原**：429、5xx、schema drift、重複事件、晚到事件、修正資料如何處理？
7. **退出策略**：若來源停用，能否切換到 manual／simulated adapter 而不改 UI 與 domain model？

## 8. 建議給主規格文件的決策

- MVP 定義為「可離線／本地運作的觀賽工作台」，而不是「職業賽官方 live data 平台」。
- 第一階段採 Data Dragon + 手動賽程／名單 + 手動／模擬 live events；職業賽真實即時功能標記為 `blocked-external-access`。
- 專業選手單排追蹤可列為獨立模組，先用少量人工驗證帳號與可重播的 Match-v5 fixture；不要與職業賽 game telemetry 混成同一資料表或同一可信度。
- 資料層使用 provider adapter + canonical model；UI 僅依 `data_mode`、`freshness`、`coverage` 顯示，不綁定 GRID、Leaguepedia 或任何私有端點。
- 作品集展示預設使用合成／已授權 fixture 與版本化靜態資產；公開部署前另做 Riot product registration、production key、第三方 attribution 與隱私檢查。

## 9. 來源

### Riot／官方一手來源（A）

- [Riot Developer Portal — League of Legends（Data Dragon、Game Client、Tournament API）](https://developer.riotgames.com/docs/lol)
- [Riot Developer Portal — Web APIs、API keys、rate limits、deprecation](https://developer.riotgames.com/docs/portal)
- [Riot Developer Portal — API Reference](https://developer.riotgames.com/apis)
- [Riot Developer Portal — General Policies](https://developer.riotgames.com/policies/general)
- [Riot Developer Portal — API Terms](https://developer.riotgames.com/terms)
- [Riot Esports Data — Official League of Legends Esports Data / GRID](https://riotesportsdata.com/en-us/league-of-legends/)
- [LoL Esports — DEV DIARY: Introducing the New LoL Esports Data Portal（2022-06-10）](https://lolesports.com/en-US/news/dev-diary-introducing-the-new-lol-esports-data-portal)
- [LoL Esports — Schedule（人工可見頁面）](https://lolesports.com/)

### 參考產品與公開觀察（B／C）

- [Sheep Esports — Esports app: LoL matches and news](https://www.sheepesports.com/us/mobile-app)（B）
- [魚丸 Yuwan — YouTube 公開觀賽影片範例](https://www.youtube.com/watch?v=6BVRhMHGEOI)（B；用於確認內容型態，不用於推定網站功能）
- [Yahoo 遊戲編輯 —《英雄聯盟》世界賽選手都在偷練什麼？Doran 狂打 85 場，CFO Rest 竟玩艾克上路（2026-10-21）](https://tw.news.yahoo.com/%E3%80%8A%E8%8B%B1%E9%9B%84%E8%81%AF%E7%9B%9F%E3%80%8B%E4%B8%96%E7%95%8C%E8%B3%BD%E9%81%B8%E6%89%8B%E9%83%BD%E5%9C%A8%E5%81%B7%E7%B7%B4%E4%BB%80%E9%BA%BC%EF%BC%9Fdoran%E7%8B%82%E6%89%9385%E5%A0%B4-cfo-rest%E7%AB%9F%E7%8E%A9%E8%89%BE%E5%85%8B%E4%B8%8A%E8%B7%AF-055122495.html)（C）
- [Leaguepedia — Copyrights（CC BY-SA 3.0 聲明）](https://lol.fandom.com/wiki/Leaguepedia:Copyrights)（第三方一手條款；實作前需重新確認現行 host 與內容例外）

## 10. 查證缺口

- GRID 對個人、非商用或作品集的現行申請資格、費用、合約與可用區域：官方公開頁未提供，需直接詢問。
- 非商用 LDP 的實際開放日期與申請入口：官方只稱正在規劃，未找到可用入口。
- Riot 一般 API 對特定職業選手單排帳號、賽區轉移與 tournament realm match 的實際涵蓋：需以合法 key 小規模驗證，不能從文件推定。
- Oracle's Elixir 現行資料下載、API、快取、衍生資料與公開展示授權：本輪未找到足以覆蓋全部用途的單一現行 license；接入前須獨立完成條款審查。
- 魚丸網站的公開 URL、完整畫面、資料來源與功能清單：未取得；需 VOD 時間碼／截圖或本人公開說明。

