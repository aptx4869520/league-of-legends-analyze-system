# 資料來源、授權與限制

查證日期：2026-11-02（Asia/Taipei）。完整研究軌跡與公開參考見 [RESEARCH_SOURCES.md](RESEARCH_SOURCES.md)。本文件是產品採用判斷，不是法律意見；開發或公開部署前須重新查證政策。

## 1. 結論矩陣

| 來源 | 可提供 | 更新／延遲 | 授權與限制 | MVP 判定 |
|---|---|---|---|---|
| Riot Data Dragon | 英雄、裝備、符文、召喚師技能、圖像等靜態資料 | 隨版本提供，但官方明示為人工更新，可能不會在版本發布後立即完成 | Riot 供第三方開發者使用；仍須遵守 API Terms、政策及商標規範 | **採用**；圖片存本機（`npm run sync:images`，缺檔時自動下載，經 `/ddragon/cdn/` 提供，ADR-071）；含全部造型原畫（英雄頁背景輪替，造型清單來自 `npm run sync:skins`，排程 `lol-as-skin-splashes-monthly` 每月 1 日 14:00 補新造型，ADR-425）；英雄與裝備資料、圖片、Wiki、官方改版說明由排程 `lol-as-catalog-weekly` 每週四 14:30 同步（ADR-441） |
| CommunityDragon（raw.communitydragon.org） | 遊戲用戶端解出的介面圖示；目前只用記分板的小龍元素圖示（`game/assets/ux/scoreboard/_<種類>drake.png`，固定 16.21 路徑） | 社群維護，非 Riot 官方服務；版本路徑固定不變 | 遊戲素材屬 Riot，個人非商用依 Riot 粉絲創作政策（Legal Jibber Jabber）使用；圖片直接引用網址、不重新散布 | **採用（圖示＋召喚師技能數值）**：2026-11-04 起另取 `{版本}/game/shared.cdtb.bin.json`（約 9MB）中 `Shared/Spells/Summoner*` 的 DataValues 與等級計算式，代入 Data Dragon 召喚師技能說明的 `{{ 變數 }}`；只存抽出的數值（`data/cache/ddragon/<版本>/summoner-values.json`，約 3KB），取不到時卡片退回不含數字的說明；2026-11-05 起地圖頁召喚師技能另引用 `data/spells/icons2d/` 的升級版圖示（能量釋放重擊、原始本能重擊三種寵物、解放型傳送、海克斯閃現），升級版名稱與說明取自台服字串表 `zh_tw/data/menu/en_us/lol.stringtable.json`（約 32MB，只查一次、名稱寫在 `src/lib/map/spell-upgrades.ts`，數字仍由遊戲數值代入） |
| 使用者分享的轉播畫面（瀏覽器 `getDisplayMedia`） | BP 階段的禁用與選用（ADR-064） | 每秒一張，只在使用者的瀏覽器處理，不上傳、不存檔 | 使用者自己正在觀看的畫面；不擷取直播平台資料、不繞過任何保護 | **採用（手動資料，`manual`）**：比對 Data Dragon 方形頭像（禁用格）與 CommunityDragon 全部造型的頭像裁切圖（選用格，`npm run sync:skins` 下載 2,178 張、縮成 48×48 存 `data/cache/media/skins/`，ADR-068；沒有同步時退回 Data Dragon 預設造型原畫）；轉播版面改了要重新框選 |
| 虎撲英雄聯盟新聞（`games.mobileapi.hupu.com/basketballapi/news/m/newsList?tagCode=lol`） | 中文新聞標題、縮圖、論壇帖連結、發布時間（ADR-074） | 一次最新 35 則，無翻頁；全站共用 10 分鐘更新一次，累積保留 1,000 則 | 公開網頁介面、不需登入；個人非商用閱讀（ADR-020），只顯示標題與縮圖、連回原帖 | **採用**：快照 `data/cache/hupu/news.json`；縮圖需不帶 Referer |
| 虎撲英雄聯盟論壇「最新发布」（`bbs.hupu.com/lol-postdate[-頁數]`） | 官方帳號發的新聞帖標題、帖子編號、發文時間（ADR-077），沒有縮圖 | 每頁 50 帖、最多 20 頁（比賽日約一天）；只在新聞介面接不上快照或第一次補歷史時翻頁，每頁間隔 0.5 秒 | 公開頁面、不需登入；個人非商用閱讀（ADR-020），只顯示標題、連回原帖 | **採用**：補進同一份快照，以帖子編號與新聞介面去重 |
| LoL Wiki（`wiki.leagueoflegends.com`，MediaWiki API） | 地圖物件出現／重生時間、Buff 持續時間與效果、元素龍 Buff 與龍魂數值（ADR-078） | 人工查證後寫成靜態資料 `src/lib/map/objectives.ts`，不在執行時請求；改版時對照更新 | 公開 Wiki（CC BY-SA）；個人非商用閱讀（ADR-020），畫面標示來源、查證日期並連回原頁 | **採用**：2026-11-05 查證；阿塔坎 26.01 已移除不列 |
| CommunityDragon 用戶端符文資料與符文頁素材（`perkstyles.json`／`perks.json` 台服文字、`rcp-fe-lol-collections/.../perks` 影片與雕塑） | 符文配置：每層名稱、屬性碎片、可搭配副系、定位說明、說明文字；背景循環影片、雕塑、基石光芒、副系裝飾（ADR-079） | 依主版本快取 JSON；素材第一次請求時下載並存 `data/cache/media/cdragon-perks/`，之後讀本機 | 從遊戲用戶端解出的公開素材；個人非商用（ADR-020），只在本站顯示 | **採用**：固定 16.21 路徑；白名單路由 `/cdragon/perks/`。符文系標語（「成為傳奇」等）perkstyles.json 沒有，取自同一外掛的 `global/zh_tw/trans-perks.json`（`perks_<系>_short_desc_1`，2026-11-05 確認），以常數 `STYLE_SLOGANS` 寫在 `src/lib/map/perks.ts` |
| LoL Wiki 地圖物件渲染圖（wiki.leagueoflegends.com `*_Render.png`） | 地圖頁「地圖物件」選中時的整頁半透明背景：藍／紅 Buff、小龍、虛空幼蟲、預示者、巴龍、遠古龍與六種元素龍（2026-11-05） | 美術圖幾乎不變；`npm run sync:objective-art` 一次下載 13 張（約 6MB）到 `data/cache/media/objectives/`，已存在的略過，每張間隔 500ms | 遊戲素材屬 Riot，個人非商用依 Riot 粉絲創作政策使用；只在本站當背景顯示、不重新散布 | **採用**：經白名單路由 `/media/objectives/` 提供；檔名對照在 `src/lib/map/objective-art.ts`；沒同步時背景圖隱藏、只留光暈 |
| Leaguepedia 隊伍合照（Cargo `TeamRosterPhotos`：FileName、Team、Tournament、Hide） | 隊伍頁整頁半透明背景（2026-11-06） | 每隊挑最新一張（賽事名稱的年份最大、同年世界賽 > EWC > MSI > 聯賽；SortDate 多為空不可用）；`npm run sync:team-photos` 以 imageinfo 取得 Fandom CDN 寬 1600 縮圖下載到 `data/cache/media/team-photos/`（52／60 隊，約 11MB），來源沒變的略過 | Leaguepedia 為 CC BY-SA 社群資料，照片版權屬隊伍或 Riot；個人非商用（ADR-020），只在本站當背景顯示 | **採用**：經白名單路由 `/media/team-photos/` 提供；`Special:FilePath` 轉址會回 403，必須走 imageinfo；沒有合照的隊伍只顯示標頭的 Logo 色背景 |
| Riot Developer API | 帳號、一般對局歷史、進行中遊戲 spectator 等文件化端點 | API 本身不保證職業賽 feed；受 app/method/service rate limits | Development key 24 小時失效；personal key 適合個人用途但不可公開服務，且 20 req/s、100 req/2 min（每區域） | **選配**，非 MVP 核心 |
| Riot Match-v5 | 文件化的一般比賽清單、詳情與 timeline | 比賽資料可取得時間依端點與平台，官方頁面未在本次查證提供職業賽保證 | 需 API key、區域 routing、配額；能查到某筆資料不等於有職業賽授權／完整覆蓋 | **歷史／一般對局用途** |
| Riot Spectator-v5 | 指定召喚師進行中對局、featured games 等文件化能力 | 進行中資料；未找到官方文件承諾職業賽覆蓋、完整性或延遲 | 受 API key、routing、rate limit 與 game integrity 政策約束 | **不得當職業賽 live feed** |
| Riot Tournament-v5 | 自辦 tournament code、賽後 callback、結果查詢 | 官方說明 callback 在用 tournament code 的比賽結束後發送 | personal key 不可申請 Tournaments API；這不是 Riot 職業聯賽資料 API | **不適用本產品核心** |
| LoL Esports 公開網站 | 公開頁面可查看賽程／內容 | 未找到對第三方承諾的公開、版本化 API 契約與 SLA | 網站內部端點、硬編 API key、爬取與重播皆需另行確認條款；頁面可看不代表可再利用 | **blocked 作核心來源** |
| Riot Esports Data／GRID | 官方職業賽 near-real-time live data、fixtures 與部分影音 feed | 依產品／區域；實際延遲與 SLA 需合約確認 | Riot 官方頁明示現行 live／fixture／A/V 只透過 GRID 供商業用途；非商用社群版 LDP 仍在規劃 | **blocked，不列 MVP** |
| Sheep Esports | 產品參考：賽程、live score、依賽事提供擊殺／物件／經濟、賽後選手數據、提醒與比較 | Sheep 自稱 live；也明示資料細節依賽事與比賽而異 | 僅作 UX／功能研究；不可複製其資料、品牌或假設我們可用相同來源 | **參考，不作資料源** |
| 魚丸公開內容／報導 | 本人頻道可驗證職業賽分析情境；具名媒體報導其自製網站追蹤已知職業選手公開單排帳號、近 14 天場次與英雄分布 | 影片／報導觀察，非 API 或完整規格 | 帳號對應不完整；未知網站 URL、資料源授權、schema、SLA 與完整功能 | **只參考問題定義；不得推定有職業賽 live feed** |
| Oracle's Elixir 格式 CSV（使用者本機下載） | 職業賽每局選手、英雄、勝負、時長 | 由使用者下載的檔案決定 | 已實作本機匯入 adapter（H-01）；provider 標為 `review-required`，條款由使用者確認；資料不入庫、不用於公開 demo（ADR-007） | **本機選配** |
| Kalshi（`api.elections.kalshi.com/trade-api/v2`，系列 `KXLOLGAME`） | 英雄聯盟單場勝負盤價格與成交量 | 開放中市場；本專案快取 60 秒並依場次累積快照 | 公開市場資料 API，不需登入或金鑰；CFTC 監管；個人非商用（ADR-020、ADR-050） | **已接即時分析（`MARKET_ODDS=on` 才連線）** |
| OddsPapi（Pinnacle 賠率，`api.oddspapi.io/v4`） | 博彩公司系列賽勝負賠率（目前只取 Pinnacle） | 本專案約每小時更新一次，每月最多 200 次請求 | 需使用者自行申請免費 API key（`ODDSPAPI_KEY`），每月 250 次；個人非商用（ADR-020、ADR-051） | **已接即時分析（`MARKET_ODDS=on` 且有 key 才連線）** |
| 嗶哩嗶哩賽事預測（`api.bilibili.com/x/esports/guess/collection/question`） | 尚未開賽場次的勝負預測賠率（硬幣玩法，含平台抽成） | 開賽後從清單消失；本專案快取 60 秒並依場次累積快照 | 網站自用的公開查詢，非文件化 API、不需登入；個人非商用（ADR-020、ADR-045） | **已接即時分析（`MARKET_ODDS=on` 才連線）** |
| 虎撲評分（`games.mobileapi.hupu.com/.../score_tree/groupAndSubNodesAggr`） | 評分節點的平均分、評分人數、分數分布、熱門評論 | 賽後社群評分 | 網站自用的公開查詢，不需登入；比賽節點 ID 依序遞增、開賽時建立，以探測找新比賽（ADR-046） | **已接即時分析（`MARKET_ODDS=on` 才連線）** |
| 手動輸入 | 選角、比分、物件、經濟、筆記 | 操作當下；準確度取決於操作者 | 個人輸入；不可抄錄受限制 feed 或大量重製他方資料庫 | **MVP 採用** |
| Fixture／模擬 feed | 完整 demo 時間線 | 可控 | 使用自製或獲准資料；不可夾帶私人／受限資料 | **MVP 採用** |

## 2. 官方來源已確認事項

### 2.1 Data Dragon

- Riot 將 Data Dragon 描述為集中提供英雄、裝備、符文、召喚師技能、頭像等遊戲資料與資產的方式。
- 可從 [`versions.json`](https://ddragon.leagueoflegends.com/api/versions.json) 取得有效版本；同一 patch 可能有修正版，應選該 patch 最新 build。
- 官方明示 Data Dragon 在每次版本後由人工更新，因此不一定立即可用；region client 版本也不必然等同 Data Dragon 版本。
- 工程決策：同步時固定 `version + locale`，不要用無版本 URL；顯示資料版本，不宣稱與當下賽事 patch 自動一致。
- 英文英雄名稱（2026-11-05）：選手、賽事、系列賽／單局等統計頁的英雄名稱用英文，另外同步一份 `en_US` 型錄（`npm run sync:catalog -- --locale en_US --version <版本>`），與 `zh_TW` 各自有啟用版本、互不影響。英文缺漏時沿用中文名稱；英雄頁、BP、即時頁仍用 `zh_TW`。換版本時兩個語系都要同步。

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
- 任何 LoL Esports 非文件化端點：只可做隔離研究，不得寫入 production adapter 或提交第三方 key。例外：即時比分改接網站的 `lolesports.com/api/gql`（ADR-034，見下方表格第一列）。
- **2026-11-04 更新（ADR-039）**：台灣運彩合法且有英雄聯盟盤口，但沒有公開 API，官網聲明資料由 Sportradar 授權、「未經同意，嚴禁轉載」；**不自動擷取**，盤口改由使用者手動輸入（`manual`）。取得書面同意後再評估自動匯入。
- **2026-11-04 更新（使用者決定）**：使用者決定開放即時分析顯示 Polymarket 市場勝率（標頭賽前勝率下方），由使用者自行在 `.env.local` 設 `MARKET_ODDS=on` 才會連線（Gamma API，進行中市場快取 60 秒；上一筆成功資料存到 `data/cache/polymarket/active.json`；取得失敗時沿用上一筆成功資料直到下次成功（ADR-043），並在懸停說明標示取得時間，30 秒後重試，頁面不等待逾時；即時分析走勢圖取 CLOB `prices-history`（每 10 分鐘一點、快取 2 分鐘，快照 `data/cache/polymarket/history/`））；未開啟時不連線。台灣 ISP 的 DNS 仍對 Polymarket 網域回傳法院封鎖頁，能否連上取決於使用者的網路設定。
- **2026-11-04 更新（ADR-036、037）**：Polymarket 條款允許受限地區使用資訊功能，但 `gamma-api.polymarket.com` 在台灣已遭法院裁定封鎖（TWNIC，選罷法），**不使用、不繞過**；程式保留但預設關閉。
- Polymarket 預測市場盤口（使用者 2026-11-02 提出）：Polymarket 對外有公開的市場資料 API，可不登入讀取市場與價格；本專案只考慮**唯讀顯示盤口價格作為參考**，與模型估計並列，不串接錢包或交易。接入前需確認：資料使用條款與署名要求、使用者所在地區的法規與平台限制、比賽 ↔ 市場的對應方式（手動對照表優先）、價格的時間戳與流動性（交易量過低時標示）。在完成審查前維持 `review-required`。
- Leaguepedia、Games of Legends 等社群資料：若未來評估，需分別查 API／授權、更新頻率、署名與再散布限制。
- **即時比分候選（2026-11-03 查證；2026-11-04 實測並接入第一列，ADR-034）**：
  | 來源 | 即時性 | 取得條件 | 判斷 |
  | --- | --- | --- | --- |
  | LoL Esports 網站的 GraphQL（`lolesports.com/api/gql`，持久化查詢 `homeEvents`） | 2026-11-04 實測：系列賽狀態、各隊勝局數、各局狀態；CDN 快取 120 秒 | 非公開文件化；**不需金鑰**，需帶網站已登記的查詢 ID、`content-type: application/json` 與 `apollographql-client-name`／`-version` 標頭（不帶會回 CSRF／「No client headers set」錯誤）；查詢 ID 可能隨改版失效。舊的 `esports-api.lolesports.com/persisted/gw` 沒有金鑰回 403；`feed.lolesports.com/livestats/v1/window/{gameId}` 不需金鑰，可取得單局經濟、擊殺、物件、選手數據與出裝（`window`／`details`，約 1 分鐘延遲；已接入即時分析頁，ADR-035） | **採用（ADR-034）**：只在比賽前後低頻查詢、記憶體快取 60 秒，標 `delayed`、只覆蓋顯示不寫入資料庫 |
  | Leaguepedia（`MatchSchedule` 的 Team1Score／Team2Score） | 志工手動更新，通常數分鐘內，不保證 | 已在用的 Cargo API，需控制頻率 | 最低成本：比賽進行中提高同步頻率即可顯示比分，標 `delayed` |
  | PandaScore | 免費方案只有賽程與賽果，即時資料需付費 | 註冊 API key，免費 1,000 次／小時 | 不符合「免費即時」 |
  | Liquipedia（LiquipediaDB API） | 非即時，60 次／小時 | 需申請核准；免費僅限教育與非商業公開網站 | 不適合即時 |
  | Riot／GRID（LoL Esports Data Portal） | 官方 near-real-time | 現行僅商業合作；非商用版仍在規劃 | 維持 blocked |
  來源：[PandaScore 方案](https://pandascore.co/pricing)、[Liquipedia API 條款](https://liquipedia.net/api-terms-of-use)、[Riot Esports Data](https://riotesportsdata.com/en-us/league-of-legends/)、[lolesports 非官方 OpenAPI 規格](https://github.com/xadamxk/lolesports-js-sdk/blob/master/specification.yaml)。

## 8. 使用者提供的候選來源（2026-11-03 實測，ADR-020）

每站只發一次請求確認可用性，未做大量擷取。

| 來源 | 取用方式 | 實測結果 | 可提供 | 判定 |
|---|---|---|---|---|
| Leaguepedia（lol.fandom.com） | MediaWiki Cargo API（`api.php?action=cargoquery`） | API 存在，但匿名請求立即回 `ratelimited` | 賽事、賽程、比分、名單、職業賽單局數據（含 2026 世界賽） | **優先接入**：需低頻＋本機快取，失敗時回退匯入檔 |
| LoL Wiki（wiki.leagueoflegends.com） | MediaWiki API | `siteinfo` 正常回應（MediaWiki 1.45.3） | 英雄技能、版本變更說明、物件資料 | **可接入**：補 Data Dragon 沒有的版本說明 |
| 騰訊英雄聯盟資料站（lol.qq.com） | 公開 JSON 檔（`game.gtimg.cn/.../hero_list.js`） | 正常回應 | 英雄中文名、定位、攻擊／防禦／魔法／難度評分 | **可接入**：可做英雄雷達圖 |
| op.gg | 網頁；無公開文件化 API | 首頁 200 | 單排英雄統計、選手帳號戰績 | 候選：需解析網頁或內部端點，格式不穩定；供 I-08 單排趨勢評估 |
| ko.lol | 網頁；無公開文件化 API | 200 | 職業選手單排帳號追蹤 | 候選：同上，供 I-13 評估 |
| League of Graphs | 網頁 | **403**（反爬蟲） | 統計資訊圖表 | AI 代理不接入（ADR-021：代理不代為繞過反爬蟲）；使用者自行取得的資料可用匯入檔進入；圖表呈現可參考 |
| LoL Esports Global Power Rankings（`lolesports.com/zh-TW/gpr/{年}/current`） | 公開網頁內嵌的 Apollo SSR 資料（`ApolloSSRDataTransport` 的 `teamGPR`、`leagueELO`）；**非公開文件化的官方 API** | 2026-11-03：2026 年 58 隊、2025 年 60 隊，各 6 個賽區，每頁約 2.5 MB | 全球名次、前次名次、GPR 分數、系列賽／單局勝負、對手平均分、近期分數歷史、國際賽戰績與名次、賽區分數 | **採用（ADR-029）**：`npm run sync:gpr [-- --year 2025]` 手動同步，每年一頁，存 `data/cache/gpr/{年}.json`；頁面改版時解析器丟錯、保留舊快取；GPR 公式未公開。另參考過 lolproelo.com（社群 Elo，公開方法、資料來自 Leaguepedia），未接入 |

### 8.0 裝備說明的詳細程度（2026-11-03 實測 16.21.1）

- Data Dragon 與 CommunityDragon 的 zh_TW 裝備說明相同，都是 Riot 官方在地化的「簡化版」：只寫「造成物理傷害」，不含 40% AD、350 範圍等係數；部分未代入的計算值會顯示成 0（UI 以 `dropUnresolvedZeros` 移除）。
- LoL Wiki 的數字來自遊戲資料檔，最詳細；Meraki（`cdn.merakianalytics.com/riot/lol/resources/latest/en-US/items.json`）有相同細節，但只有英文、內容為 Wiki 模板語法，更新可能落後。已採用（ADR-022，F-06）：`npm run sync:wiki` 下載到 `data/cache/meraki/items.json`；只顯示總價與屬性都和目前 Data Dragon 版本一致的裝備（16.21.1 實測 171／209 件），以英文原句放在中文效果下方並標示資料日期。來源停更時可改直接讀 Wiki。

- 英雄（ADR-023）：Meraki `champions.json` 停在 2025-08-01（缺 Locke、Zaahen）；技能數值逐技能比對冷卻與消耗，16.21.1 實測 531／684 個通過。Data Dragon 16.x 起 `attackdamageperlevel` 全為 0（16.1.1 正常），等級屬性的攻擊力成長改用 Wiki。

- 裝備地圖（2026-11-03 實測）：16.x 起出現未列在 `map.json` 的地圖代碼 453，峽谷商店物品都有（16.21.1 共 418 件）；ARAM 專屬的保衛者系列與帽帽果汁被誤標成 11 但沒有 453（15.1.1 時保衛者號角只標 12）。因此峽谷商店的判斷為「有 453 的資料要求 11＋453，否則只要求 11」；`hideFromAll` 物品在同步時略過。

- 出裝（2026-11-03）：`ScoreboardPlayers.Items` 為英文名稱、以「;」分隔、空格位為空字串；匯入時以 Data Dragon en_US 對應 ID。舊名 `Luden's Companion` → `Luden's Echo`；`Shattered Armguard`（商店不可買）與符文消耗品對不到屬預期。
- 圖片（ADR-025）：隊伍用 `Teams.Image`；選手的 `Players.Image` 在 2026 多為空，改用 `PlayerImages`（`SortDate` 也是空的，以 `Tournament` 年份取最新）。縮圖經 MediaWiki `imageinfo`（128px）取得；Fandom CDN 會依請求標頭改送 WebP，存檔格式依檔案內容判斷。
- Oracle's Elixir BP 順序（`npm run enrich:drafts`，ADR-109，2026-11-06）：`ban1–5`、`pick1–5` 是各隊順序，`firstPick` 是先手方，依職業賽 20 步交錯後寫入 `draft_action`，只補空的對局。抽樣 459 局與 Leaguepedia `PicksAndBansS7` 完全相同。CSV 比賽程慢幾天。
- Oracle's Elixir 補欄位（`npm run enrich:oracles`，ADR-030、ADR-104，2026-11-03）：CSV 放 `data/imports/oracles/`（被 Git 忽略）；只補本機已有對局的首殺／首龍／首先鋒／首巴龍／首塔。官方 Google Drive 資料夾 `1gLSw0RLjBbtaNy0dgnGQDAZOHIgCe-HH` 有 2014–2026 年各一檔，2026-11-03 匿名下載全部回「Quota exceeded」，需使用者以自己帳號建立副本再下載。
- 賽事 Logo（`npm run sync:logos`，2026-11-03）：lolesports 首頁內嵌的 `leagues` 查詢（公開網頁擷取，非官方 API）含所有賽事名稱、代稱與 Logo；本機 10 個賽事全部對應（`first_stand`→`first-stand`、`ewc_lol`→`ewc`、`cblol-brazil`→`cblol`），存 `data/cache/media/competitions/`。Leaguepedia `Leagues` 表沒有圖片欄位。
- 選手生日（`npm run sync:birthdates`，2026-11-03）：Leaguepedia `Players` 以 `OverviewPage IN (…)` 每 50 位查 `Birthdate`，存 `data/cache/leaguepedia-birthdates.json`（不改 schema）；575 位已匯入選手中 498 位有公開生日，隊伍頁名單與選手頁顯示足歲。2026-11-04 起同一查詢多取 `Contract`（合約到期日）與 `Team`，存同一檔的 `contracts` 欄位，336 位有到期日（ADR-057）。也多取 `Name`（本名）與 `Country`（國家），存 `profiles` 欄位，537 位。選手去背照另取自 LoL Esports 官網隊伍頁（非公開文件化網頁，`npm run sync:cutouts`，ADR-058）。`ScoreboardGames` 沒有首龍／首塔／首巴龍／首殺欄位，這些只能從 Oracle's Elixir CSV（`firstdragon` 等，使用者手動下載後 `npm run import:oracles`）取得。
- 賽事種子序（ADR-042，2026-11-04）：`npm run import:leaguepedia` 同時解析賽事主頁「Participants」表格（wikitext，不在 Cargo），以 `expandtemplates` 把隊伍模板展開成頁名、`Teams` 查簡稱，`--confirm` 時存 `data/team-seeds.json`。2026 世界賽 19 隊全部解析成功。
- 官方改版說明（`npm run sync:patches`，ADR-056，2026-11-04）：英雄聯盟台服官網 `leagueoflegends.com/zh-tw/news/tags/patch-notes/` 取版本清單（12 個，約半年），每版頁面為伺服器輸出 HTML，解析「英雄」「道具」段落（h3／blockquote／h4／li「欄位：舊 ⇒ 新」），以及「符文」「召喚師技能」（同 h3 結構）與「系統」（野怪、傳送、角色任務等，每項一個 h4）；首圖取 `og:image` 去掉裁切參數的原圖，概要圖取「版本概要」段落第一張圖（皆為 cmsassets.rgpub.io 圖片網址，頁面直接引用、不下載）；發布時間取 `datePublished`。robots.txt 允許；存 `data/cache/patch-notes/`。
- 名單異動（`npm run sync:transfers`，ADR-055，2026-11-04）：Leaguepedia `RosterChanges`（`Date_Sort`、`Player`、`Team`、`Direction`、`Role`），以 `Team IN (…)` 每 40 隊一批，只查支援聯賽的現役隊伍；同一天離隊又加入代表續約。只有官方確認的異動，`RosterRumors` 查詢回 MWException。存 `data/roster-changes.json`。Sheep Esports Transfers Hub 有 Cloudflare 人機驗證，未採用。
- 選手出道日（`npm run sync:debuts`，ADR-514，2026-11-24）：Leaguepedia ScoreboardPlayers 最早一場一級賽事的日期（排除 KeSPA Cup、Demacia Cup），存 `data/cache/player-debuts.json`，不改 schema；只查近一年半出賽過的選手，每 40 位一次查詢（約 11 次）；每天由排程 `lol-as-poms-debuts-daily` 執行。
- POM（`npm run sync:poms`，ADR-514，2026-11-24）：Leaguepedia `MatchSchedule.MVP`（每場系列賽一位），存 `data/cache/match-mvps.json`，不改 schema；每 500 筆一次查詢（約 5 次）；每天由排程 `lol-as-poms-debuts-daily` 執行。2025 年起各賽區才填得完整。
- 轉會消息（`npm run sync:transfer-news`，ADR-512，2026-11-24）：存 `data/cache/transfer-news.json`（PTT 內文快取 `data/cache/ptt-articles.json`），不改 schema。頻率：轉會期（11～1 月、6～7 月）每小時由排程 `lol-as-transfer-news-hourly` 執行 `--fetch-days 3`（只往回抓 3 天、保留 30 天，PTT 約 10 個請求）。來源：
  - PTT LoL 板（`www.ptt.cc/bbs/LoL`，帶 `over18=1` cookie，公開頁面、不需登入）：由最新一頁往回翻到起始日，標題有轉會字眼或同時提到選手與隊伍的文章才抓內文；每次請求間隔 0.8 秒，內文抓過不重抓。狀態依標題與內文關鍵字：官宣→官方、證實／敲定→證實、闢謠／否認→謠言、其餘→傳聞。
  - Sheep Esports（Google News RSS `site:sheepesports.com sources when:30d` 等，沿用 ADR-054；Sheep 本站有 Cloudflare 人機驗證不直接抓）：標題「Sources:」→傳聞、Official／announces→官方。
  - X @Sheep_Esports（嵌入用公開端點 `syndication.twitter.com/srv/timeline-profile/screen-name/…`，不需登入、非繞過人機驗證，但為非官方端點）：只回熱門與近期約 100 則、不保證完整（2026-11-24 實測 11 月後只有 1 則），當補充。
  - Leaguepedia 官方異動（讀 `data/roster-changes.json`）：同隊同一天合成一則；傳聞提到的選手之後被官方確認加入提到的隊伍時，該傳聞改為「證實」。
  - 雲端主機（2026-11-30）：PTT 對機房 IP 顯示 Cloudflare 人機驗證頁，主機設 `PTT_RELAY=1` 改讀 Mac 每小時抓好、經 R2 交換的頁面（`npm run ptt:relay`／`ptt:pull`，`src/server/providers/ptt/relay.ts`）；選手頁、隊伍頁的 PTT 站內搜尋也走同一個中轉。
  - 任一來源失敗：保留上一份消息並在檔案 `sources` 記錄錯誤與上次成功時間（AGENTS.md 第 10 條）。個人非商用（ADR-020），日後公開部署須重新評估 PTT 與 X 的使用。
- 公開轉會頁快照（`npm run export:transfers`，ADR-485，2026-11-20）：本站唯一對外公開的內容，上傳 Cloudflare Pages。只含名單異動、合約、傳言（Leaguepedia）與隊伍 Logo。頁尾標示：Leaguepedia 來源與 CC BY-SA 3.0（Fandom 預設的文字授權；Leaguepedia 本身的授權頁未找到，以 Fandom 預設為準）、取得時間、傳言未經證實、隊伍 Logo 屬各隊所有，以及 Riot「Legal Jibber Jabber」政策要求的英文聲明（Riot 未背書或贊助）。依該政策不使用 Riot 的 Logo 與商標，賽區分頁改用文字代碼。預設 `X-Robots-Tag: noindex`。
- 隊伍新聞（ADR-054，2026-11-04）：Sheep Esports 本站（文章頁、RSS、sitemap-news）對程式請求回 Cloudflare 人機驗證，不繞過；改用 Google News RSS 搜尋 `site:sheepesports.com "隊名" -VCT`（條款限個人非商用閱讀）。不可加 `-VALORANT`（Sheep 每頁選單含此字，結果會變 0）。只取標題、連結（Google 轉址）、日期、來源；每隊快取 90 分鐘，快照存 `data/cache/news/`。選手頁同一管線以選手 ID 搜尋（快照 `player-<ID>.json`，標題需提到選手 ID，ADR-057）。
- 賽事最終名次（`npm run import:results`，ADR-053，2026-11-04）：Leaguepedia `TournamentResults` 合併 `Tournaments`、`Leagues`、`TeamRedirects`，另抓 `TeamRenames` 對應改名；世界賽名次記在沒有填 TournamentLevel／Year 的主頁，條件改用開始日；Cargo 欄位別名不可用 From／To／Date（回 MWException）。存 `data/tournament-results.json`（436 個賽事頁、3,629 列、改名 1,258 筆），不改 schema。gol.gg 的賽事排行頁依勝率排序、不是最終名次，未採用。
- 教練（`npm run sync:staff`，2026-11-03）：Leaguepedia `Players` 以 `Team IN (…) AND Role LIKE '%Coach%'` 查詢、略過 `IsRetired=1`；`Role` 不穩定區分總教練與助教，因此一律存為 `coach`，起始日為同步當天。替補不另抓，由「同位置出場數較少者」推定。
- 賽事頁名（ADR-024）：`Esports World Cup 2026` 的前綴會包含線上資格賽（2026-11-03 實測 122 場中多數為資格賽），匯入須 `--exclude Qualifier`（正賽 28 個系列賽、16 隊）。

- 單排（ADR-026，2026-11-03 實測）：個人金鑰在 KR、TW2 皆有效；`league-v4` 菁英榜 300 人且直接附 puuid；配額 `20:1,100:120`。match-v5 走區域路由（KR→asia、TW2→sea）。只存對局統計欄位（版本、時長、禁用、位置、英雄、勝負、出裝），不存 puuid 與召喚師名稱。

- 單排細節（ADR-027）：符文來自 `participants[].perks`（主系、基石、副系、屬性碎片），召喚師技能 `summoner1Id／summoner2Id`，時間軸 `/timeline` 的 `ITEM_PURCHASED`、`ITEM_UNDO`、`SKILL_LEVEL_UP`。職業賽版本以 Leaguepedia 命名（例如 26.20），單排以 Data Dragon 命名（16.21），兩者不互相比較。

### 8.1 Leaguepedia 匯入（F-03，2026-11-03 實作）

- 指令：`npm run import:leaguepedia -- --competition worlds --page "2026 Season World Championship"`（預覽），確認後加 `--confirm`。
- 每日自動：`npm run import:daily` 重新匯入最近 7 天已開賽、資料庫還沒結束的賽事（ADR-092）；頁面記錄在 `data/import-pages.json`。`--page` 會包含其子頁（Play-In、Main Event 等）。
- 讀取資料表：`MatchSchedule`、`ScoreboardGames`、`ScoreboardPlayers`、`Teams`（欄位以 `action=cargofields` 實測確認）。
- 實測：一般 API（`siteinfo`、登入 token、`cargofields`）可用；**匿名 `cargoquery` 隔天、等待 90 秒後仍回 `ratelimited`**。解法是登入：在 lol.fandom.com 的 `Special:BotPasswords` 建立 Bot Password，於 `/settings/api-keys` 或 `.env` 設定 `LEAGUEPEDIA_BOT_USER`（`帳號@名稱`）與 `LEAGUEPEDIA_BOT_PASSWORD`。
- 客戶端：請求間隔 2 秒；`ratelimited` 依 30／60／120 秒退避，用完即停止並提示設定 Bot Password；回應快取於 `data/cache/leaguepedia/`（`--no-cache` 可略過）。
- 對應：Team1＝藍方、Team2＝紅方；dataMode＝`historical`；15 分鐘差距與首殺系列 Leaguepedia 沒有，一律留空；名單以選手在該賽事首次出賽日為起始日。
- 實測（2026-11-03，登入後）：7 次請求取得 2026 世界賽賽程 46 列、單局 73 列、選手 730 列，無限流；Cargo 回傳欄位名稱會把底線換成空格（客戶端已統一換回）；`MatchSchedule.Round` 為空、輪次在 `Tab`。
- 2026 已匯入頁名：`2026 Season World Championship`、`LCK/2026 Season`、`LPL/2026 Season`（頁名用 `Tournaments` 表以 Year／League 查得）。一律加 `--exclude Showmatch`：表演賽不計戰績與 Elo，LCK 的 Classic Showmatch 還會違反 BO3 比分規則。
- 登入後仍偶有限流，30 秒退避一次即恢復；LCK 22 次、LPL 27 次請求。
- 已知限制：資料庫授權狀態欄位只接受 approved／review-required／blocked，暫標 `review-required`（新增值需 migration，待討論）。

### 8.x 嗶哩嗶哩預測與虎撲評分（2026-11-04 實測，ADR-045）

- 嗶哩嗶哩：`guess/collection/question?pn=&ps=50` 不需登入或特殊標頭，回傳仍可預測的場次（含王者榮耀等，以賽季 `game_type=1` 篩英雄聯盟）。GEN vs LYON：GEN 1.31、LYON 3.9。開賽後場次會從清單消失，所以快照（`data/cache/bilibili/guesses.json`）依場次累積，保留 30 天，顯示時標「已截止」與最後看到的時間。
- 虎撲：評分樹端點不需登入或簽名；每個節點有 `scoreAvg`、`scorePersonCount`、`scoreDistribution`、`hotCommentModels`（評論內容、按讚數、評論者打的分）。單場評分入口只在 App 內；由分享圖 QR Code 取得選手節點後往上找到 `lol_match`（例如 4522 TES 1-3 IG），比賽 ID 依序遞增，改以探測取得（ADR-046）。快照 `data/cache/hupu/`。
- 虎撲沒有預測勝率：賽前頁只有「前瞻」（近期交鋒、近 5 場戰績），這些可由本機賽果自行計算，不需串接（2026-11-04 使用者以 App 確認）。
- 虎牙：直播間競猜找不到公開來源，看起來需要登入，不串接。

### 8.y 賽事主辦國與獎金（2026-11-10 實測並接入，ADR-305）

- **Liquipedia MediaWiki API**（`liquipedia.net/leagueoflegends/api.php`，`action=query&prop=revisions`）：國際賽年度頁（`World_Championship/2026`、`Mid-Season_Invitational/2026`、`First_Stand_Tournament/2026`、`Esports_World_Cup/2026`）的 infobox 有 `country`／`city`（多地為 `country2`…）與 `prizepoolusd`。聯賽沒有單一年度頁，不抓。條款：每 2 秒最多 1 次、`action=parse` 每 30 秒 1 次、要支援 gzip、User-Agent 要辨識專案並附聯絡方式（`.env.local` 的 `LIQUIPEDIA_CONTACT`，不進版控）、禁止自動抓 HTML 頁、內容 CC-BY-SA 3.0 須標示來源（懸停說明寫「來源：Liquipedia」與取得日期）。一次批次查 50 頁，68 頁只需 2 次請求。Node 走 IPv6 連不上，腳本設 IPv4 優先。LiquipediaDB API（需申請）不使用。
- **Leaguepedia Cargo `Tournaments.Country`**：聯賽與國際賽都有填，取每個賽事每年一級賽事最常見的國家；`Prizepool` 欄 2026 只有 EWC 有填、`TournamentResults.Prize` 只有 2025 世界賽且加總不正確，獎金不採用。
- 同步：`npm run sync:event-info` → `data/event-info.json`（不進版控）；資料很少變，賽事公布地點或獎金後再跑一次。缺檔時畫面不顯示這一列。

### 8.z 排位段位規則、分布與頂尖段位門檻（2026-11-11 接入，ADR-390）

- **規則**：Riot 官方支援頁（Placements／Apex Tiers／Ranked Years，2026-05 版）人工整理到 `src/lib/ranked/ranked-rules.ts`，查證日 2026-11-11；LoL Wiki 與媒體說法沒有官方原文的不採用。
- **段位分布**：Riot 沒有公開。League of Graphs（`/rankings/rank-distribution`）回 403 擋自動讀取，不使用。主要來源改為 OP.GG 段位統計頁（ADR-394）：`op.gg/lol/statistics/tiers?region=tw|kr|jp|na|euw|vn|br`，頁面 RSC 字串內嵌 `groupByTierData`（逐級人數）；不帶 region 時為北美、沒有全部伺服器的參數，本站自行加總。`npm run sync:rank-distribution` → `data/cache/rank-distribution.json`，每伺服器一個請求、間隔 2 秒，併入每日排程 `lol-as-pro-soloq-daily`（門檻同步之後）。缺檔時退回 ExpCarry 整理的 LoLValue 快照（2026-10-27，15 個伺服器 16,886,712 名，大師以上為推估）。
- **官方段位影片**（ADR-399）：CommunityDragon `rcp-fe-lol-static-assets/videos/ranked/tier-promotion-to-{tier}.webm`、`emblem-wings-magic-{tier}.webm`（Iron 沒有），`npm run sync:rank-videos` 用 ffmpeg 壓縮後存 `data/cache/ranked-video/`（不進版控），`/ranked-video/` 路由提供，缺檔導向原檔。很少變動，不排程。
- **小段位徽記**：CommunityDragon `ranked-mini-crests/{tier}.svg`，`npm run sync:rank-emblems` 一併下載到 `public/ranked-mini-crests/`。
- **頂尖段位門檻**：Riot league-v4 `{challenger,grandmaster,master}leagues/by-queue/RANKED_SOLO_5x5`，每個伺服器 3 個請求；`npm run sync:apex-cutoffs` → `data/cache/apex-cutoffs.json`（不進版控）。名單每天當地午夜重算，一天一次即可（併入每日排程 `lol-as-pro-soloq-daily`，單排同步之後執行）；大師榜每區最多回 1 萬筆。

## 單排帳號對應（2026-11-07 調查，尚未接入）

- 來源：Leaguepedia 選手頁的 `Soloqueue IDs`（Cargo `Players.SoloqueueIds`），依地區列出、同地區可多個帳號。匿名查 Cargo 當天被限流（`ratelimited`），欄位內容改由選手頁確認。
- 實測世界賽四強 GEN、IG 共 10 位：全部有列帳號。有帶 `#tag`、列在 NA 或 BR 的有 Kiin、Canyon、Chovy、Ruler、Duro、Wei（只有 NA）；TheShy、Rookie、JiaQi、Meiko 沒有列 NA 或 BR 的帳號。部分舊資料沒有 `#tag`（例如 Meiko 的 EUW、NA，JiaQi 的 KR），無法直接查。
- 限制：Riot API 查不到國服（`CN` 帳號，見 ADR-026）；Wiki 由社群維護，不保證最新或完整；帳號是否仍在使用未驗證。
- 查詢方式：`account-v1` 由 Riot ID 取 puuid，再用該帳號地區的 `match-v5`（KR→asia、EUW→europe、NA／BR→americas）取 queue 420。
- 實測（2026-11-07，換新金鑰後）：測了 29 個帶 `#tag` 的帳號，20 個解析成功、9 個回 404（8 個在 NA、BR）。近 7 天單排全部 0 場。查最後一場：韓服帳號多停在 2026-10-15～10-17（Kiin、Canyon、Chovy、Duro、Wei、Rookie、Meiko），TheShy 最近是 09-11，Ruler 的韓服帳號沒有單排紀錄；列出的 BR、NA 帳號（Chovy、Ruler、Wei）都沒有任何對局。
- 結論：國內聯賽期間查得到，選手到國際賽場地後 Wiki 列的帳號幾乎沒有新資料，當地實際使用的帳號目前找不到。

### 改用 OP.GG 職業選手清單（2026-11-08 實測，ADR-181，已接入）

- 來源：`op.gg/lol/spectate/list/pro-gamer?region={kr|na|euw|vn|tw|jp|br}`，公開網頁內嵌的 Next.js RSC 資料（`"teamId":N,"team":{…"members":[{nickname, position, authority, summoners:[{game_name, tagline}]}]}`）；**不是官方或授權 API**。每頁約 1–2 MB，2026-11-08 KR 906 個帳號（673 位）、EUW 656、NA 361。
- 解決上一節的缺口：各伺服器分開列，國際賽期間在當地用的帳號也有（例如 Chovy 的 NA 帳號，OP.GG 前一天剛更新），KR 清單也含 LPL 選手的韓服帳號。
- 用法：只取隊伍、暱稱、位置與 Riot ID；puuid、牌位、對局一律用本機 Riot 金鑰重新取得。名單用本機今年的出賽紀錄核對，OP.GG 上但今年沒替該隊出賽的人略過（OP.GG 會留舊成員，例如 100 Thieves 的 Ssumday）。帳號名以 `del` 結尾的多為已刪除帳號，account-v1 查不到就略過。
- 頻率與降級：`npm run sync:pro-soloq`，排程 `lol-as-pro-soloq-daily` 每天 12:00（ADR-182）；海外帳號只在國際賽期間（本機賽程前 10 天到結束後 2 天）打 Riot API，其他時間只更新清單時間、沿用舊資料（ADR-184）。頁面間隔 2 秒，Riot 請求間隔 1.25 秒；OP.GG 回 403、限流或沒有選手資料（人機驗證頁）時用 `data/cache/opgg/pro-{區}.json` 上一份快取，不繞過。名次升降用的前一天牌位分數存 `data/cache/opgg/pro-soloq-previous.json`（每天第一次同步前寫入，ADR-202）。每日戰況（ADR-218）：範圍擴大到各一級聯賽全部隊伍，每帳號每次最多 60 場，每局另抓 Riot 時間軸算 GD@15（每局多一次請求；回補用 `--no-timeline` 跳過）；每日 LP 快照存 `data/cache/opgg/pro-soloq-lp-history.json`（保留 15 天）。
- 限制：只涵蓋 OP.GG 有登記的帳號；頁面格式改變時解析會失效（保留快取）；國服仍查不到。
- 段位徽章：CommunityDragon 轉存的客戶端 `ranked-emblem/emblem-{tier}.png`，`npm run sync:rank-emblems` 存成 `public/ranked-emblems/*.webp`（ADR-182）。
- 國際賽對應（ADR-184）：期間取自本機賽程；主辦伺服器不另外取資料，由參賽選手的海外對局推定。
