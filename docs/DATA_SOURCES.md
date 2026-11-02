# 資料來源、授權與限制

查證日期：2026-11-02（Asia/Taipei）。完整研究軌跡與公開參考見 [RESEARCH_SOURCES.md](RESEARCH_SOURCES.md)。本文件是產品採用判斷，不是法律意見；開發或公開部署前須重新查證政策。

## 1. 結論矩陣

| 來源 | 可提供 | 更新／延遲 | 授權與限制 | MVP 判定 |
|---|---|---|---|---|
| Riot Data Dragon | 英雄、裝備、符文、召喚師技能、圖像等靜態資料 | 隨版本提供，但官方明示為人工更新，可能不會在版本發布後立即完成 | Riot 供第三方開發者使用；仍須遵守 API Terms、政策及商標規範 | **採用** |
| Riot Developer API | 帳號、一般對局歷史、進行中遊戲 spectator 等文件化端點 | API 本身不保證職業賽 feed；受 app/method/service rate limits | Development key 24 小時失效；personal key 適合個人用途但不可公開服務，且 20 req/s、100 req/2 min（每區域） | **選配**，非 MVP 核心 |
| Riot Match-v5 | 文件化的一般比賽清單、詳情與 timeline | 比賽資料可取得時間依端點與平台，官方頁面未在本次查證提供職業賽保證 | 需 API key、區域 routing、配額；能查到某筆資料不等於有職業賽授權／完整覆蓋 | **歷史／一般對局用途** |
| Riot Spectator-v5 | 指定召喚師進行中對局、featured games 等文件化能力 | 進行中資料；未找到官方文件承諾職業賽覆蓋、完整性或延遲 | 受 API key、routing、rate limit 與 game integrity 政策約束 | **不得當職業賽 live feed** |
| Riot Tournament-v5 | 自辦 tournament code、賽後 callback、結果查詢 | 官方說明 callback 在用 tournament code 的比賽結束後發送 | personal key 不可申請 Tournaments API；這不是 Riot 職業聯賽資料 API | **不適用本產品核心** |
| LoL Esports 公開網站 | 公開頁面可查看賽程／內容 | 未找到對第三方承諾的公開、版本化 API 契約與 SLA | 網站內部端點、硬編 API key、爬取與重播皆需另行確認條款；頁面可看不代表可再利用 | **blocked 作核心來源** |
| Riot Esports Data／GRID | 官方職業賽 near-real-time live data、fixtures 與部分影音 feed | 依產品／區域；實際延遲與 SLA 需合約確認 | Riot 官方頁明示現行 live／fixture／A/V 只透過 GRID 供商業用途；非商用社群版 LDP 仍在規劃 | **blocked，不列 MVP** |
| Sheep Esports | 產品參考：賽程、live score、依賽事提供擊殺／物件／經濟、賽後選手數據、提醒與比較 | Sheep 自稱 live；也明示資料細節依賽事與比賽而異 | 僅作 UX／功能研究；不可複製其資料、品牌或假設我們可用相同來源 | **參考，不作資料源** |
| 魚丸公開內容／報導 | 本人頻道可驗證職業賽分析情境；具名媒體報導其自製網站追蹤已知職業選手公開單排帳號、近 14 天場次與英雄分布 | 影片／報導觀察，非 API 或完整規格 | 帳號對應不完整；未知網站 URL、資料源授權、schema、SLA 與完整功能 | **只參考問題定義；不得推定有職業賽 live feed** |
| Oracle's Elixir 格式 CSV（使用者本機下載） | 職業賽每局選手、英雄、勝負、時長 | 由使用者下載的檔案決定 | 已實作本機匯入 adapter（H-01）；provider 標為 `review-required`，條款由使用者確認；資料不入庫、不用於公開 demo（ADR-007） | **本機選配** |
| 手動輸入 | 選角、比分、物件、經濟、筆記 | 操作當下；準確度取決於操作者 | 個人輸入；不可抄錄受限制 feed 或大量重製他方資料庫 | **MVP 採用** |
| Fixture／模擬 feed | 完整 demo 時間線 | 可控 | 使用自製或獲准資料；不可夾帶私人／受限資料 | **MVP 採用** |

## 2. 官方來源已確認事項

### 2.1 Data Dragon

- Riot 將 Data Dragon 描述為集中提供英雄、裝備、符文、召喚師技能、頭像等遊戲資料與資產的方式。
- 可從 [`versions.json`](https://ddragon.leagueoflegends.com/api/versions.json) 取得有效版本；同一 patch 可能有修正版，應選該 patch 最新 build。
- 官方明示 Data Dragon 在每次版本後由人工更新，因此不一定立即可用；region client 版本也不必然等同 Data Dragon 版本。
- 工程決策：同步時固定 `version + locale`，不要用無版本 URL；顯示資料版本，不宣稱與當下賽事 patch 自動一致。

來源：[Riot League of Legends developer documentation](https://developer.riotgames.com/docs/lol)。

### 2.2 API key 與配額

- Development key 登入 Developer Portal 後取得，會每 24 小時失效。
- Personal key 適用個人／小型私人用途，可用 Standard APIs、不可用 Tournaments API；官方列出的設計配額是每區域 20 requests/1 second、100 requests/2 minutes。
- Personal key 不可用於 public consumption，包括公開 alpha/beta；公開作品集若實際為訪客呼叫 Riot API，需重新確認產品註冊與 production key。
- Key 必須只存 server-side／本機秘密儲存，不進前端 bundle、日誌或 repository。

來源：[Riot Developer Portal](https://developer.riotgames.com/docs/portal)、[Riot API Terms](https://developer.riotgames.com/terms)、[General Policies](https://developer.riotgames.com/policies/general)。

### 2.3 公開 API 不等於職業賽即時 API

Riot 的公開 API reference 列有 `match-v5`、`spectator-v5` 與 `tournament-v5`，但本次沒有找到官方文件承諾：

- spectator 能列出指定職業賽；
- Match-v5 能完整、即時覆蓋所有職業賽；
- LoL Esports 網站內部資料介面可供第三方穩定、授權使用；
- 個人專案可無條件取得官方職業賽 real-time telemetry。

因此「官方職業賽即時」維持 blocked。任何候選 feed 必須通過下列 gate 才可改判：

1. 有目前有效的官方／供應商文件與申請路徑。
2. 條款明確允許本產品的儲存、轉換與展示方式。
3. 用合法憑證取得樣本，驗證覆蓋、schema、延遲、錯誤與 rate limit。
4. 能停用 provider，且 fixture/manual 模式仍完整運作。

### 2.4 League Client／Game Client API

Riot 說明 League Client API 並非正式支援的第三方服務，不保證完整文件、uptime 或變更通知；Game Client API 是本機遊戲中的介面。它們處理本機玩家客戶端／遊戲，不是觀看遠端職業轉播的通用資料源，因此 MVP 不採用。

來源：[Riot League of Legends developer documentation](https://developer.riotgames.com/docs/lol)。

## 3. Sheep Esports 可公開驗證的產品參考

Sheep 官方產品頁公開描述：

- 比賽前：賽程、結果、追蹤隊伍與聯賽。
- 比賽中：系列比分；依 coverage 顯示擊殺、物件及經濟變化。
- 比賽後：玩家傷害、經濟差與各局統計。
- 個人化：比賽開始／結果／單殺／多殺／物件通知、隊伍與選手比較、排名與淘汰表。
- 重要限制：官方頁也明示資料可用程度依 competition 與 match 而不同。

可借鑑的是「before/during/after」資訊架構、coverage-aware UI 與 notification taxonomy；不應複製視覺、內容或推斷其資料來源。來源：[Sheep Esports mobile app](https://www.sheepesports.com/us/mobile-app)。

## 4. 魚丸可公開驗證的參考邊界

公開 YouTube 頻道介紹可確認魚丸自述為 LoL 台服菁英上路、前職業隊教練與分析師，並持續發布職業賽分析內容；可作為「專業觀賽會關注隊伍打法、角色池、選手對位與版本」的情境參考。

具名媒體報導可支持一項較窄的觀察：魚丸曾在實況展示自製網站，整理各賽區職業選手已知公開帳號的積分、近 14 天場次與英雄使用；報導也出現「帳號不可考所以沒有統計」，顯示選手與 Riot 帳號映射不完整。這可轉化為未來的「職業選手公開單排趨勢」選配模組，但每個帳號連結都需來源、確認日期與可信度，且單排趨勢不能被描述成團練或職業賽資料。

本次仍未找到該網站的公開規格、資料來源授權、更新方式或可操作產品頁。因此不得據此宣稱魚丸工具有官方職業賽即時 telemetry、完整英雄／裝備／賽程功能或可複製的資料庫。後續若使用者提供特定 VOD 與時間碼，可另做畫面級功能盤點，標為觀察而非內部實作事實。

來源：[魚丸 Yuwan YouTube 公開影片](https://www.youtube.com/watch?v=6BVRhMHGEOI)（本人一手，僅確認內容型態）、[Yahoo 遊戲編輯報導，2026-10-21](https://tw.news.yahoo.com/%E3%80%8A%E8%8B%B1%E9%9B%84%E8%81%AF%E7%9B%9F%E3%80%8B%E4%B8%96%E7%95%8C%E8%B3%BD%E9%81%B8%E6%89%8B%E9%83%BD%E5%9C%A8%E5%81%B7%E7%B7%B4%E4%BB%80%E9%BA%BC%EF%BC%9Fdoran%E7%8B%82%E6%89%9385%E5%A0%B4-cfo-rest%E7%AB%9F%E7%8E%A9%E8%89%BE%E5%85%8B%E4%B8%8A%E8%B7%AF-055122495.html)（二手公開觀察）。

## 5. 更新與快取政策

| 類型 | 觸發 | 快取策略 | 失敗行為 |
|---|---|---|---|
| Data Dragon 版本清單 | 手動或每日檢查；不代表每日有新版 | 短 TTL；版本包 immutable | 保留 active version，標示檢查失敗 |
| Data Dragon 版本資料 | 發現新版本後 | `version/locale/resource` 永久內容位址 | 驗證完成前不切 active |
| 賽程／名單 | provider 定義或手動刷新 | 依賽事時間動態 TTL | 顯示最後成功時間與 stale |
| Live／delayed | 只有通過 gate 的 provider 才輪詢／訂閱 | 短期 event log＋快照 | 自動降級 manual；不把 stale 當 live |
| 手動輸入 | 使用者操作 | 立即持久化＋audit trail | 可重試、撤銷、修正 |
| Fixture | 隨版本控制 | immutable fixtures | schema 不符時測試失敗 |

## 6. 資安、隱私與授權檢查表

- [ ] API key 僅在 server-side／本機環境變數，日誌需遮罩。
- [ ] 公開部署前完成 Riot 產品註冊、key 類型、商標聲明、ToS 與 Privacy Policy 檢查。
- [ ] 不收集不必要的 Riot ID、PUUID、真名或私人筆記；有個資時定義刪除與保存期限。
- [ ] 每個 provider 記錄條款 URL、查證日期、允許用途、再散布限制與撤除程序。
- [ ] 不繞過登入、反機器人、存取控制或付費牆；不在 fixture 保存受限制 raw payload。
- [ ] 衍生統計標示公式與來源，不把推論偽裝成官方數據。
- [ ] 來源政策變更時能停用 provider 並刪除必須刪除的資料。

## 7. 待驗證候選

- GRID／League of Legends Data Portal：Riot 官方頁已確認現行 live／fixture／A/V 為商業用途；個人非商用資格、費用、合約、區域與非商用 LDP 開放日期仍需直接取得現行條款／回覆。來源：[Riot Esports Data](https://riotesportsdata.com/en-us/league-of-legends/)。
- 任何 LoL Esports 非文件化端點：只可做隔離研究，不得寫入 production adapter 或提交第三方 key。
- Polymarket 預測市場盤口（使用者 2026-11-02 提出）：Polymarket 對外有公開的市場資料 API，可不登入讀取市場與價格；本專案只考慮**唯讀顯示盤口價格作為參考**，與模型估計並列，不提供下注入口、不串接錢包或交易。接入前需確認：資料使用條款與署名要求、使用者所在地區的法規與平台限制、比賽 ↔ 市場的對應方式（手動對照表優先）、價格的時間戳與流動性（交易量過低時標示）。在完成審查前維持 `review-required`。
- Leaguepedia、Games of Legends 等社群資料：若未來評估，需分別查 API／授權、更新頻率、署名與再散布限制。
