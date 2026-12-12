# Wardlight 說明書

網站畫面不寫資料來源、取得方式、使用依據、決策編號與指令，這些內容一律收在這裡（2026-12-11，使用者要求）。依頁面查「這個數字從哪裡來、怎麼算、怎麼更新、有什麼限制」。

- 各來源的網址、授權、頻率與 fallback：[DATA_SOURCES.md](DATA_SOURCES.md)。
- 決策原因：[../DECISIONS.md](../DECISIONS.md)。
- 新增或更換來源、改計算方式時，同一次修改就更新本檔。
- 所有來源的使用依據都是個人非商用（ADR-020）。

## 1. 畫面上還會看到什麼

| 留在畫面 | 理由 |
|---|---|
| 更新時間、「目前連不上，顯示較早的資料」、「樣本少」 | 影響判斷的狀態，只寫狀態、不寫來源 |
| 計算定義、顏色門檻、操作方式（懸停說明） | 不說明就會誤讀數字 |
| 新聞的 PTT／X 分頁、傳言的報導媒體、原文連結 | 本身就是內容的出處 |
| Polymarket／Kalshi／Pinnacle／嗶哩嗶哩、虎撲評分的名稱 | 並列比較的是不同市場與社群，名稱就是內容 |
| 公開轉會頁頁尾的 Leaguepedia（CC BY-SA 3.0）署名與 Riot 聲明 | 授權與 Riot「Legal Jibber Jabber」要求 |
| API 金鑰設定頁的服務名稱 | 擁有者設定時必須知道是哪個服務的金鑰 |

## 2. 資料更新指令

| 內容 | 來源 | 指令 |
|---|---|---|
| 英雄、裝備、技能 | Riot Data Dragon；係數、定位、價格用 LoL Wiki（Meraki） | `npm run sync:catalog`（前一版加 `-- --version <版本>`；離線示範加 `-- --source fixture`） |
| 英雄造型頭像／置中原畫 | CommunityDragon、Data Dragon | `npm run sync:skins`／`npm run sync:images` |
| 賽事、比賽、賽後數據 | Leaguepedia | `npm run import:leaguepedia` |
| 賽事最終名次 | Leaguepedia | `npm run import:results` |
| 首物件、承受傷害、15 分鐘差距 | Oracle's Elixir CSV | `npm run sync:oracles`（每日排程）、`npm run import:oracles`、`npm run enrich:oracles` |
| 選手生日與合約 | Leaguepedia | `npm run sync:birthdates` |
| 轉會異動、傳言 | Leaguepedia | `npm run sync:transfers` |
| 轉會消息 | PTT LoL 板、Sheep Esports（文章與 X）、Leaguepedia 異動 | `npm run sync:transfer-news` |
| 改版說明 | 英雄聯盟台服官網 | `npm run sync:patches`（近 12 個版本，約半年） |
| 全球排行 | LoL Esports Global Power Rankings | `npm run sync:gpr`（可加 `-- --year 2025`） |
| 戰隊評分 | 本站計算 | `npm run sync:team-ratings` |
| 職業選手單排 | 帳號對應 OP.GG；牌位與對局 Riot API | `npm run sync:pro-soloq`（需要 Riot 金鑰） |
| 單排菁英對局統計 | Riot API（韓服） | `npm run crawl:soloq` |
| 冷門流派探索圖 | 本站計算（單排菁英對局） | `npm run build:off-meta`（`crawl:soloq` 完成後自動執行；可加 `-- --until <日期>`） |
| 單排對局補抓與上傳雲端 | 韓服菁英對局 | 每天 01:00 自動；手動 `npm run update:soloq`（補抓、重算 Off-meta、把缺的對局送上雲端，ADR-519） |
| 段位分布 | OP.GG 段位統計 | `npm run sync:rank-distribution` |
| 頂尖段位門檻 | Riot API league-v4 | `npm run sync:apex-cutoffs`（需要 `RIOT_API_KEY`） |
| 賽後存檔補存 | 即時頁的快照 | `npm run archive:match` |
| BP 預測回測 | 本站計算 | `npm run backtest:draft-hits` |
| 示範資料 | 自製 | `npm run demo:seed` |

## 3. 各頁說明

### 賽程與賽事

- 戰績表依已匯入的系列賽勝敗計算，不是官方積分榜。
- 賽事階段：部分屆別的來源沒有階段名稱，無法分成入圍賽、小組賽與淘汰賽。
- 主辦城市與獎金：Liquipedia，沒有時用 Leaguepedia。
- 賽區種子序：Leaguepedia 參賽名單。
- 賽程列的勝率：Polymarket 盤口；交易量低時參考價值有限。

### 即時分析

- 賽程與局內數據：LoL Esports 網站，賽程約慢 2 分鐘、局內約慢 1 分鐘。局內數據通常在開局 1～2 分鐘後出現。
- 即時來源沒有禁用、召喚師技能、虛空幼蟲、預示者與傷害總量，只有隊內傷害佔比；匯入 Leaguepedia 賽後資料後補上。
- 承受傷害：Oracle's Elixir 的每分鐘承傷 × 局內時間（推算值），通常賽後隔天更新。
- 市場賠率：Polymarket 每 60 秒更新、價格歷史每 10 分鐘一點；Kalshi 為買賣中價；Pinnacle 經 OddsPapi，每月請求額度有限，約每小時更新一次；嗶哩嗶哩為硬幣玩法賠率（含平台抽成），勝率＝1 ÷ 賠率。都不納入模型。
- 每局開始與結束時間由局內資料推算：最後畫面時間 − 已進行時間，暫停不計，是近似值。
- 虎撲評分：社群評分，滿分 10，全場分數依各局評分人數加權，不納入模型。

### 系列賽與賽後存檔

- 看比賽時自動存檔，也可用指令補存（ADR-072）；盤口、嗶哩嗶哩、虎撲為存檔當下的快照。
- 資料模式（`dataMode`）仍存在資料層：進行中的比分是 `delayed`，賽後是 `historical`（ADR-001）。
- 先手、選邊：來源沒有「誰決定選邊或選序」，只列實際結果。

### BP

- 下一手機率（ADR-065）：版本熱門、近期勝率、隊伍習慣、選手英雄池、位置需求、對線克制、搭配與回應對手，權重由歷史禁選擬合。
- 畫面辨識：禁用格比對英雄頭像、選用格比對全部造型頭像；沒有先同步造型時只認得預設造型。同一格連續 3 次（約 1.5 秒）相同才採用。畫面只在瀏覽器處理，不上傳。
- 藍紅方取自即時資料；還沒有即時資料時依賽程順序，可能相反。

### 英雄與裝備

- 基礎數值：Data Dragon。16.x 的攻擊力成長欄位為 0，改用 LoL Wiki 的成長值。
- 職業、路線、定位、傷害類型、上市日期、價格、技能係數：LoL Wiki（Meraki），可能落後目前版本。技能只顯示冷卻與消耗和目前版本相同的數值；只調整傷害的改動無法偵測。
- 改版差異：比對 Data Dragon 相鄰兩版，官方改版文字不在比對範圍。
- 職業賽統計只計已匯入且已結束的對局；單排為 Riot API 爬取的韓服菁英對局。
- 出裝流派（ADR-518，英雄頁單排與 Off-meta 檢視）：依終局大件裝備（總價 2200 以上、不含鞋）分成 AD、AP、Tank、Utility、Hybrid，同類占三分之二以上才算該流派，少於 2 件的場次不計。使用率是在可判斷流派的場次中的比例；勝率只計出到兩件大裝的場次，會比英雄整體勝率高，適合在流派之間比較。長條是 95% 區間：整條就是最低到最高，50% 以下紅、以上綠；整段都在 50% 同一側時勝率才上色，少於 100 場加提醒。
- 單排期間（ADR-519）：近期沒有整天的資料（一天至少 1,000 場）時，改看最近一段完整的期間並標出日期；補抓中的對局要整批抓完才會算進去。
- Off-meta 檢視：使用率 15% 以下、至少 30 場，不列 Hybrid 與 Utility。讀事先算好的快照（`data/cache/off-meta.json`），左上角是快照涵蓋的日期；單排資料不足 5000 場時沿用上一份。
- Tier（ADR-052）：同一路線內 BP% 佔 60%、調整後勝率佔 40% 的百分位。

### 改版

- 整理自台服官網的版本更新說明（ADR-056），只收英雄、道具、符文、召喚師技能、系統；其他模式與造型看官方原文。
- 顏色依數值前後平均判斷：冷卻、消耗、價格變大算削弱。

### 隊伍

- 物件數據來自有賽後統計的對局；首龍、首巴龍、首塔來自 Oracle's Elixir。
- 最終名次：Leaguepedia。
- 新賽季陣容：官方確認的異動，不含傳言；新賽季第一場匯入後改為實際上場名單。

### 選手與教練

- 合約到期日：Leaguepedia 選手頁。沒有簽約日，所以在隊時間軸從連續效力的開始畫到合約到期日（2015 年前以出道日補正）。
- POM：Leaguepedia，整年合計。
- 生涯：本站比賽資料從 2015 年開始；2015 年前的隊伍與場數來自 Leaguepedia，沒有勝負紀錄，不算進勝率。
- 教練職稱與任期：Leaguepedia 名單異動；同隊同職稱、間隔不到四個月的任期合併。

### 排行

- GPR：LoL Esports 網站公開頁面擷取，不是官方 API；公式未公開。
- 單排：帳號對應取自 OP.GG 職業選手清單（公開網頁，ADR-181）。國服不在 Riot API 範圍，LPL 選手以韓服為本地。國際賽帳號只在賽事期間同步。
- 每日戰況的 GD@15、對位與基石只有 2026-11-08 之後同步的對局才有。
- 國際賽獎牌：Leaguepedia 最終名次。

### 召喚峽谷資料

- 符文：遊戲用戶端資料（CommunityDragon `perkstyles`／`perks`，台服文字），背景影片與雕塑為用戶端符文頁素材。
- 召喚師技能：Data Dragon `summoner.json` 與 CommunityDragon；升級條件依 LoL Wiki（2026-11-05 查證）。上路角色任務的 19–20 級未列。
- 地圖物件：LoL Wiki（2026-11-05 查證），靜態資料在 `src/lib/map/objectives.ts`。
- 段位規則：Riot 官方支援頁（2026-11-11 查證）；段位卡說明依 boostroyal.cn 的介紹改寫，實力描述是該頁的經驗說法。
- 段位分布：OP.GG，各伺服器每日抓取。沒有快取時改用 `DISTRIBUTION_SOURCE` 的快照。
- 菁英門檻：Riot API，門檻為榜上最低 LP；菁英占比的分母為 OP.GG 的有段位人數。

### 轉會

- 右欄官方異動、合約年份、傳言：Leaguepedia。同一天離隊又加入算續約；合約 60 天後才到期且沒有異動算留隊。
- 合約內離隊（Released）：資料分不出解約、合意解約或被買斷。
- 消息狀態的判定：
  - 官方：Leaguepedia 異動、Sheep 的官方消息、PTT 標題寫官宣。
  - 證實：先有傳聞，之後官方記錄加入該隊；或 PTT 標題寫證實、敲定。
  - 傳聞：Sheep 的 Sources、PTT 乳摸與外電。
- BP 教練對應 Leaguepedia 職稱 Strategic Coach。
- 更新頻率：休賽季每天、年中每週、其他時間每 30 天；消息在轉會期每小時更新。

### 新聞

- 英文：Sheep Esports（經 Google News 搜尋）。
- 中文：虎撲英雄聯盟新聞，一次只給最新 35 則，本站持續累積。
- PTT：LoL 板站內搜尋最近約 40 篇，分類限賽後、情報、外絮、新聞、討論、閒聊，不含回文；搜尋沒有結果時退回轉會消息。
- X：Sheep Esports 的貼文。

### 設定

- 使用者名單（ADR-267）：雲端主機存檔時同步到 Cloudflare Access；本機模式只寫入 `data/access.json`（不進 git）。
- API 金鑰：只存在本機 `data/local-secrets.json`（不進 git）；`.env` 有同名變數時以 `.env` 為準。Leaguepedia Bot Password 用來取得較高的查詢額度（F-03、ADR-020）。
