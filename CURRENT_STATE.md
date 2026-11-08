# CURRENT_STATE

## 目標

建立個人自用《英雄聯盟（League of Legends）觀賽分析系統》的可查證文件基線；先確認資料、授權與限制，再進入正式應用程式開發。

## 目前狀態
- 排行頁 Pro SoloQ（同分支，未提交，ADR-181，2026-11-08，已驗證）：OP.GG 職業選手帳號清單 → Riot API 牌位與最近單排；migration 13 新增 `pro_soloq_account`、`pro_soloq_game`；`npm run sync:pro-soloq`（手動，首次 68 分鐘、之後只抓新對局）；`/rankings?view=soloq`，本地／賽事當地伺服器分開。首次同步：27 隊、寫入 241 帳號、2960 場；本地 63 列、賽事當地 64 列。OP.GG TW 頁取不到且無快取（LCP 選手的 TW 帳號缺）；名單過時略過 181 個（抽查皆為離隊選手與二軍）；國服帳號抓不到。
- 禁用格學習與 Comps 退場（同分支，未提交，ADR-179，2026-11-08）：`learn:bp-refs -- <json> "blue-ban:2=59"`；Comps 留下實際陣容慢慢退場；比賽中左欄維持收起。
- Comps 版面與辨識規則（同分支，未提交，ADR-178，2026-11-08）：一方先選先出現、禁用沒滿不寫選用、時間跑完立刻定案、局數分頁細光暈。
- 賽後選手表 Score／MVP（同分支，未提交，ADR-177，2026-11-08）：DTH%、Score，VSPM／FB／GD@15 匯入後淡入；Delayed 圖示、IN GAME 中性色、LIVE 不顯示改隊名。
- GEN vs IG G1 修正（同分支，未提交，ADR-176，2026-11-08）：洛參考、燼卡片原畫、選滿後隱藏計時條、命中率固定顯示、Comps 側欄縮放。
- LIVE 中間欄順序（同分支，未提交，ADR-175，2026-11-08）：比分 → 局勢分析 → 選手對位 → 經濟／物件 → 細項 → 選角。
- 剛開局局內面板（同分支，未提交，ADR-174，2026-11-08）：開頭影格全 0 時顯示等待提示並每 5 秒重試，舊資料掛載後立刻重讀。
- LIVE 頁進出場過渡（同分支，未提交，ADR-173，2026-11-08）：`Presence`／`PresenceList`。
- 開賽倒數（同分支，未提交，ADR-172，2026-11-08）：最後 5 分鐘只留數字，結束時電視關機消失。
- LIVE 提早顯示（同分支，未提交，ADR-171，2026-11-08）：開賽前 15 分鐘內不因官方提早標進行中而跳成 LIVE。
- 隊伍與選手 Pro Stats（同分支，未提交，ADR-170，2026-11-08）：`/teams?view=stats`、`/players?view=stats`；schema v12 已補 2014–2026 的 @10、@25、首殺（備份 `data/backups/app-20261107T180327-before-oracles-enrich.sqlite`）。
- 計時條連動與 Comps 側欄（同分支，未提交，ADR-169，2026-11-08）：選用格等計時條重新裝滿或換邊才定案；LIVE 擊殺面板下方每隊五組。未用連續直播實測。已補趙信轉播參考。
- BP 修正（同分支，未提交，ADR-168，2026-11-08）：選完前已填格子要連續 5 秒才能改；預測名單濾掉已選並晚 15 秒退場；角色卡懸停降對比。
- 陣容預測（同分支，未提交，ADR-167，2026-11-08）：BP 頁 `Comps` 面板，雙方各選一隻後每隊三組陣容，抽掉不可能的再遞補。已訓練（`npm run fit:comp`），下一手落在三組內 57.1%（2026-09 起 278 局）；`sync:oracles` 每 7 天重新擬合。未用真實直播實測。
- 立體光感（同分支，未提交，ADR-166，2026-11-07）：`.icon-lit` 改成提高對比與飽和，不再模糊加濾色。
- BP 看板版面（同分支，未提交，ADR-165，2026-11-07）：Series Ban 橫排兩列，Ban 位 36→52px。
- BP 辨識（同分支，未提交，ADR-164，2026-11-07）：補卡密兒的轉播參考（灰色造型，比對距離 0.64 被當空格）。
- BP 看板中間面板（同分支，未提交，ADR-158，2026-11-07）：拆成上下兩塊，第一局沒有 Series Ban 時上面不顯示。Patch 改顯示比賽版本（直播資料或最近一場對局，`matchPatchLabel` 統一成 26.x）。讀取條回填改用動畫接起來。
- Lanes（同分支，未提交，2026-11-07）：領先方英雄有陣營色細框，Edge 較淡，Strong 實色並微微呼吸（`.lane-strong`）。
- Champion Pools（同分支，未提交，2026-11-07）：每列靠左，圖示上限 44px（`POOL_CELL_MAX`），整塊置中。
- BP 讀取條與卡片上緣線（同分支，未提交，ADR-157、159，2026-11-07）：定案做法 C（條 3px、兩列間距 24px）。回填偵測到就一次拉滿，等待選角的光改隊伍色。路線名稱全站改英文。
- 看重播的 Series Ban（同分支，未提交，ADR-159）：`findSeriesBan` 用已讀到的英雄比對資料庫認出局數，`/api/v1/draft/series-ban`；資料庫沒有的場次認不出來。
- BP 手動模式（同分支，未提交，2026-11-07）：Prediction 從輪到方欄位移到英雄池下方一排（`NextPickPanel` row），卡片標籤 BP 改 BP%。
- 英雄 Pro Stats 與 Matchups（同分支，未提交，ADR-152、153，2026-11-07）：表格置中，欄位 BP%、Ban%、Games、WR、Lane WR、CP%、KP%、KDA、GD@15、CSD@15、CSM、GPM、DPM、DMG%、DTPM、VSPM、Score（圓環）。篩選在網址（`lib/stats/pro-filters.ts`）：Stage、Patch、Role、賽季依序為選單，賽事全部包在一個圖示展開收合（選中的帶名稱；All Events 範圍是主賽區，All Tier 1 含其他一級聯賽；動態用 `ExpandPanel`），Score 圓環用黃色明暗，日期、最少場數、英雄、選手由一個圖示整排展開。國際賽階段依賽制分類（`stageLabels`，世界賽 2023 起 Main Event Round N 算 Swiss）。Matchups 是第四個檢視。承傷來自 `enrich:oracles`（欄位 `dtpm`，migration 11），OE 沒有的局為空；備份在 `data/backups/`。顏色與用語規則見 UI_DESIGN §1 第 40、41 條。
- BP 讀取條與呼吸光（同分支，未提交，ADR-150，2026-11-07）：禁用列與選用卡片之間的計時條長度直接讀自轉播（`readTimerBar`、`lib/draft/timer-bar.ts`），暫停時跟著停，大約剩 5 秒時閃爍（`TIMER_URGENT_RATIO`）；呼吸光改透明度動畫、換格淡入淡出，看不到計時條要約 3 秒才熄。已用 T1 vs KC 的 26 張存檔回放驗證，真實連續比賽待使用者確認。BP 開始前不寫入看板（`lib/draft/draft-gate.ts`，ADR-151）：計時條連續 2 張，或 3 格以上高信心結果連續 4 張不變才開始，等待時讀取列顯示 `Waiting for draft`。
- 最高對比條與局數列（同分支，未提交，2026-11-07）：`.bar-peak` 靜態較鮮豔，加同色（`background: inherit`＋screen）呼吸，同組其他條 `.bar-rest` 稍暗（ADR-149）。系列賽 BP 局數列的勝方改 Logo，沒有 Logo 的舊隊伍寫隊名（`series-drafts.tsx`）。
- BP 選用辨識（同分支，未提交，ADR-115、114，2026-11-07）：先比預設造型，選用保留實際格子，空格清除殘留，先手讀中央面板 `1ST PICK`，讀計時條與亮起格判斷鎖定與輪到誰（ADR-118），轉播畫面當參考認 Naafiri（ADR-119），即時對位 `QuickMatchups` 與完整對位表分開（完整表路線圖示放雙方最外側，交手局數欄叫 `H2H`，`G`、`H2H` 依固定局數上色），BO 勝場燈加流光、賽點呼吸與勝方細線穿梭（`lib/draft/series-lights.ts`，實際動態待使用者確認），提示分三角形／Info／副標懸停（ADR-120），轉播模式候選卡只看不能點。選手英雄標籤改 Signature／Main／Rare（ADR-122，Signature 金色微光、Main 輕微呼吸），BP 標題靠留白、字階加短細線分區，辨識加空格參考與順序防呆（ADR-123，Trundle 跳動待實際影片確認），看不到畫面時凍結（ADR-124），本賽事數據從 Ban 旁移到最近一手（ADR-127），選完判定加 8 秒確認、預測列往左右退場、看板顯示選完角預測、開賽資料逐塊進場（ADR-128，8 秒未用連續影片驗證），選用格漏抓修正（快取、中信心、Seraphine 參考與選完判定，ADR-129；全部選完時亮格規則失效造成最後一隻不採用、看板沒分數，ADR-130），即時局數分頁只有進行中的局寫 Game N、其他寫 GN，局內頁區塊加主標與副標（LiveSection）、物件時間軸撐滿置中、/live 與系列賽頁卡片和側欄切齊，下一手模型跟勝率模型一樣由 sync:oracles 每 7 天重新擬合（ADR-131），BP 區與預測列晚 3 分鐘退場、最近一手改記新出現的英雄、補 Xayah 參考（ADR-132），一小時內開賽、系列賽進行中或讀轉播時收起 LIVE 左欄，英雄卡 57→87px（ADR-134，真實比賽待確認），局數分頁改勝方 Logo 光暈，預測分數移到最近一手中間、讀取列只留圖示（ADR-135，取代 ADR-133 的位置，真實比賽待確認），頂部導覽列放不下時在清單內橫向捲動（隱藏捲軸，目前分頁自動捲進畫面），不再撐出整頁或疊到版本與時間，英雄池招牌改呼吸光、常用陣營色細框、常用又只有他用過左上金右下陣營色，常用標準加「不低於選手自己的平均勝率」，預測維持 10 隻（ADR-137），選完角中間改顯示百分比系統自評、讀轉播自動存畫面到 `data/captures/`、金鑰設定頁重新設計（ADR-138），Analysis 頁加選角自評走勢、下一手模型的擬合改為排除 Fearless 用過的英雄（ADR-139），BP 英雄卡依臉部裁切、重畫 Fighter 與裝備屬性圖示（ADR-140），裝備頁 All Items 改寶箱圖示、BP 隊名加鉛筆提示可修改，已鎖定英雄不被短暫認錯洗掉（卡片展開造成，ADR-141），Score 分類配色（ADR-142，畫面不帶 %，懸停才帶），Draft Score 權重實驗後維持現行（ADR-143），LIVE 分析新增對英雄傷害表（ADR-144，進行中只有隊內佔比，版面待真實比賽確認），區塊順序改為局勢、個人、固定資料，Draft 在 Game Score 下方、不收合（ADR-145、146、147），分析區塊可收合並記住（ADR-148），下一手模型加最強搭配與隊伍固定組合（ADR-136），局數標籤全站改 Games（空間小的英雄選單保留 G），半透明空格、舊資料與 2ND PICK 判斷（ADR-125），開賽後用官方資料校正陣容與路線（ADR-126），讀轉播時 BP 結束後最近一手與預測那一列退場，工具列新增 Swap teams（只換隊名，英雄不動），下一手預測的英雄池改算還能選的英雄裡佔幾成（ADR-121），選手次選會上升得比別人多，但幅度不大（實測 ×1.16 對 ×1.08）。注意：預覽窗格隱藏時 rAF 不觸發，頁面會停在「載入中」，要用無頭瀏覽器驗證；Turbopack 快取可能讓 `globals.css` 的修改沒進 build，樣式沒生效時先刪 `.next` 重建，BP 面板新增最近一手，預測機率用固定色階（ADR-116），讀轉播時也能 Clear。三張 BLG vs DK 畫面已比對真實陣容；連續影片待使用者實測。已知 Naafiri 認不出來，格子有未辨識英雄時下一手預測會少算一手。
- BP 先手與預測（同分支，未提交，ADR-111，2026-11-07）：讀轉播自動判斷先手（`inferFirstSide`），輪到方箭頭改實心三角形，隊名沒對到時預測標 Meta only；下一手預測加入 `synergy`、`response`，選用前 5 名 31.8%→43.4%。先手自動判斷待直播或重播實測。
- BP 勝率與對位表（同分支，未提交，ADR-109，2026-11-06）：`enrich:drafts` 補 19,113 局真實 BP 順序；`fit:draft-win` 擬合各階段勝率模型（`lib/draft/win-model.ts`、`win-model.json`）；`/api/v1/draft/analysis`（`draft-analysis.ts`）回傳勝率、評分、五路對位、猜中手數；面板 `DraftAnalysisPanel` 放在 LIVE、`/bp`（手動模式選完才顯示）與系列賽 BP 分頁；Analysis 頁新增 Draft Model。第 6 手起才顯示模型勝率。LIVE 存預測（`draft_prediction`，migration 10），`settle:draft` 賽後結算；`sync:oracles` 每日串接。實際直播尚未跑過，線上表現目前 0 局。
- Analysis 頁改版（同分支，未提交，ADR-108，2026-11-06）：`/predictions` 改為指標列 → Elo 排行＋走勢（年份、賽區篩選，`EloBoard`、`lib/predict/elo-board.ts`）→ 回測（校準、依賽事／年份，Series／Game 切換）→ 賽區評分與模型說明；移除 `LineChart`。

- 系列賽頁總覽（同分支，未提交，2026-11-06）：`features/match/series-overview.tsx`。交手紀錄與近期戰績拿掉卡片、改英文標題；近期戰績改兩隊各自一份鏡像清單（同一列本來就是不同比賽）；各局預設收合成 `Game N` 一列（擊殺比、時長、版本、狀態，Console／BP Board 為圖示連結），進行中的局預設展開；單局數據拿掉卡片底色、固定欄寬、同隊最高暗黃、物件 0 調暗。收合精簡列改為分頁在左、比分置中、局數 `G1 G2 G3`（`series-game-jump.tsx`）與狀態在右：總覽分頁捲到並展開該局，BP 分頁切換該局（`SeriesGameContext.picked`）。`CollapsingHero` 精簡列（系列賽、隊伍、選手頁）改滿版直角、不透明、貼齊導覽列：底色與細線用 box-shadow 延伸（不產生橫向捲軸），內容仍對齊主欄；暗角改固定在視窗上並滿版。BP 看板（`broadcast-board.tsx`）：選用與禁用懸停才淡入立體光感（`.bp-lit`）、名稱改站內浮出卡（Pick 在下、Ban 在上）；Series Ban 圖示略帶原色、放大臉部，懸停全彩加資訊卡。
- 賽事頁（同分支，未提交，2026-11-06）：`/competitions` 重做，進行中賽事放最上方（Logo 色暈染、下一場、當屆進度），其餘改清單（上屆冠軍、年份、場數、最後一場）；`CompetitionService.overview()`、`latestChampionRow`。上屆冠軍來自 `data/tournament-results.json`（`npm run import:results` 更新），世界賽要等結果匯入後才會換成 2026 冠軍。EWC 列為常看賽事（ADR-106）；排行頁 EWC 欄用本站賽果（`TeamService.eventResults`），不是官方 GPR。賽事詳情頁也改版：看板用 Logo 色暈染、年份改選單、總覽新增當年各分段冠軍（`CompetitionDetail.titles`）、隊伍改一分段一列小 Logo、統計標籤統一英文。國際賽可切換階段（`?phase=`，`lib/esports/stage-graph.ts`、`features/schedule/stage-graph.tsx`）：瑞士輪依戰績分組畫連線、入圍賽與雙敗賽由同一隊的下一場推算路徑；2025 年以前沒有 stage 資料，不顯示切換。詳情頁左欄已改成上方 Logo 導覽。回填：`npm run backfill:stages`（預設只預覽，`--confirm` 才備份並寫入），Leaguepedia 依時間＋兩隊對回本機，只補空白 stage；2026-11-06 已寫入 1,107 場（備份 `data/backups/app-20261106T130105-before-stage-backfill.sqlite`），國際賽仍有 189 場沒有階段（舊隊名對不到或分不出場次）。已知問題：OE 匯入的舊年份比分不完整，有 36 場與 Leaguepedia 不同（例如 2022 世界賽決賽本機 1-0、來源 2-3），尚未修正。全站圖示 2026-11-06 依語意整理（`features/common/icons.tsx`），一個語意一個圖示。首頁賽事篩選改 Logo、懸停展開名稱；階段名稱改 `Play-In`、`Groups / Swiss`、`Knockouts`（未查官方用語）。
- 首頁賽程卡片懸停（同分支，未提交，2026-11-06）：不再用 `hover-glow`，滑過時兩隊各自從 Logo 暈開隊伍色並呼吸（`TeamGlowLine`、`.team-line`，與排行頁共用 `--rank-glow`）。
- 隊伍列表頁背景（同分支，未提交，2026-11-06）：滑過隊伍時隊伍色＋右側合照往左淡出（`TeamBackdropProvider side`、`.team-layer-side`），1100px 以下只留隊伍色；選手頁維持滿版合照。
- BP 英雄池（同分支，未提交，2026-11-06）：不換行，名稱欄（最多 96px、最窄放得下最長的名字）、圖示（上限 36px，桌面無下限）、間距（4→2px）一起依英雄數量以容器查詢自適應；手機圖示下限 24px，改左右捲動。LIVE 的 BP 第一格等預定開賽時間到才呼吸（`startsAt`、`useStartReached`）。兩隊間距 32px。
- 排行頁（同分支，未提交，2026-11-06）：標籤改英文、賽區 Logo 導覽列、年份選單、搜尋（`TeamSearch`）；表格固定欄寬，國際賽各占一欄。國際賽名次前三用 `MedalTrophy`（`#` 排序欄維持數字），全站獎盃有對應顏色的光芒。滑過隊伍列從 Logo 位置暈開隊伍色並呼吸（`RankRow`、`.rank-row`，用 `@property --rank-glow`）。捲動有模糊暗角（`PageScrollEdges`），寬度 1280 以上表頭固定；欄位順序 Score、Series、Trend、FS、MSI、WLD。
- 選手雷達與表現列表（同分支，未提交，ADR-104，2026-11-06）：雷達 8 軸（KP 只在列表）、同位置表現 13 項（`PERFORMANCE_AXES`）；`enrich:oracles` 已補 2026 年 15 分鐘差距（選手 24,960 列，備份 `data/backups/app-20261106T101823-before-oracles-enrich.sqlite`）；重新匯入不再清掉補上的欄位。每日排程在匯入後跑 `npm run sync:oracles`，CSV 有更新才下載並補欄位（ADR-105）；Drive 配額不足時保留舊檔並回報（2026-11-06 實測整份下載就是配額不足，成功路徑只有模擬測試）。
- `<details>` 展開閃爍（同分支，未提交，2026-11-06）：`DetailsMotion` 改監聽 `open` 屬性（`MutationObserver`，繪製前執行），不用 `toggle`（可能晚於繪製，子項目會先畫出再被藏起）。實體瀏覽器的逐格畫面未看過。
- 隊伍排序（同分支，未提交，ADR-103，2026-11-06）：隊伍頁、選手頁的現役隊伍依最新 GPR 名次（`npm run sync:gpr` 更新），沒有名次的排後面；過往隊伍不變。轉會頁先排有異動的隊伍，同類再依 GPR。轉會卡片懸停時該卡依 Logo 主色發光並呼吸（`TransferCardGlow`、`.transfer-glow`）、其他卡 40% 透明（`.transfer-grid`）。
- 巢蟲口徑（同分支，未提交，ADR-102，2026-11-06）：Team Profile 的 `Grubs` 改每場平均；2024 年前的巢蟲一律未知（匯入時的 `knownVoidGrubs`、migration 9，共 3,120 筆 0 改 null），畫面顯示 `–`。備份 `data/backups/app-20261106-before-grubs-null.sqlite`。「歷年全部」仍混合每場 3 隻與 6 隻的年份。
- 局數標籤（同分支，未提交，ADR-099，2026-11-06）：畫面上的局數單位改 `G`、第幾局改 `Game N`、例行賽名次改 `Regular #N`；懸停說明與句子仍用「局」。
- 隊伍頁 Team Profile（同分支，未提交，ADR-098，2026-11-06）：左欄近期戰績下方新增 11 軸雷達（`TEAM_RADAR_AXES`，查詢 `teamGameRows` 加上首物件、巢蟲與全隊加總）；標頭 6 軸不變。頁面載入約多 0.1 秒。視窗 1500px 以下時標頭三欄都保留，改收緊內距、小圖與長隊名（ADR-101）。標頭滑過有光暈呼吸。隊伍頁往下捲時標頭收成精簡列（`CollapsingHero edges`），精簡列上的圖示可跳到中間欄各區塊與 Team Profile（共用元件 `features/common/section-jump.tsx`，選手頁也用，依分頁換區塊；英雄池分頁只有一區不顯示）。
- 開賽倒數特效（同分支，未提交，ADR-097，2026-11-06）：LIVE 頁最後 10 秒換成故障特效（`StartCountdown`），高度不變；開發環境網址加 `?cdtest=1` 可在 3 秒後重播。實際比賽尚未看過。LIVE 卡片滑過時有光暈呼吸、倒數區塊滑過時數字微光呼吸，`%` 上方不畫分隔線。
- BP 介面（同分支，未提交，2026-11-06）：手動模式選角列改為路線圖示（空格 60% 亮）＋頭像＋今年職業賽 BP／WR／G（`bpChampions` 帶 `stats`，伺服器快取 10 分鐘；少於 10 場 WR 改顯示勝敗場）；預測移到輪到方欄位下方（`NextPickPanel` 的 `side` 版型）；英雄池懸停卡延遲 0.5 秒（`ChampionHover delay`），已選英雄顯示禁止游標。步驟標示改隊名＋灰色 BAN／PICK，加 20 格進度條（`DraftProgress`，禁用方形、選用直式、灰色依位置 30→60% 漸亮）；已填格子刻意不用藍紅色：兩色等亮度交錯在小尺寸會有上下跳動錯覺。BP 兩種模式的本局禁用格改略降飽和的彩色加斜線（`.bp-banned`、`.bp-ban-slash`），Series Ban 維持灰階。轉播模式選用卡片改上緣陣營色細線＋底部暈染（`.bp-card-tone`；試過半包邊、整圈漸變與粗細漸變的金屬條，窄卡的兩側直線會變成條紋，已放棄）。讀取列改 `READ BROADCAST` 標籤＋`Play` 圖示展開；預測卡 `Market Odds` 標題用 K 線圖示並以 subgrid 對齊。分享中的讀取列未實際看過。系列賽頁虎撲卡跟著 BP 分頁的 Game 切換（`SeriesGameProvider`、`lib/live/hupu-game.ts`），選手詳情停在同一局，Analysis 的局數分頁也會連動；其他分類與 LIVE 頁顯示全場。系列賽頁分類圖示改懸停展開名稱。盤口時間軸第一階段（`lib/live/market-timeline.ts`）：由 Polymarket 價格歷史回推賽前一天、開賽前、每局開始前與結束後；右欄卡片（`SeriesMarketCard`）顯示開賽前或 BP、Analysis 所選局的開始前，Odds 分頁（`MarketTimelineView`）放走勢圖與各時間點；Kalshi、Pinnacle、B 站只有單次快照，標明 Snapshot。第二階段（比賽中定時記錄其他來源）與第三階段（BP 前後，要先驗證價格解析度與 BP 時間來源）未做。
- UI 與轉會（同分支，未提交，2026-11-06）：轉會頁接 Leaguepedia 傳言（`RosterRumors`，欄位要用別名）與合約到期（`Contracts`），整頁切換 Incoming／Outgoing（`?view=out`），切換時卡片翻轉；`npm run sync:transfers` 一併更新。隊伍列表頁、選手頁滑過隊伍時整頁換成合照（`npm run sync:team-photos`，Leaguepedia `TeamRosterPhotos`，52／60 隊；沒有時用選手去背照，再沒有只剩 Logo 光暈；合照上下置中、四邊淡出，不放大），共用 `TeamBackdropProvider`。地圖頁召喚師技能與地圖物件改左格右面板（升級版、逐級數值、物件美術圖 `npm run sync:objective-art`）。全站「載入中」改骨架畫面（`PageSkeleton`）；搜尋框範例字改英文。轉會頁切換改在瀏覽器端（`TransferViews`，兩種檢視先由伺服器產生）。`<details>` 外層彈出改用 CSS（`details-pop`，避免 toggle 晚一格造成閃爍）。懸停變色的元素停留後會呼吸（`hover-breathe`）；大面積光暈疊抖色雜訊（`--grain`）以消除色帶。英雄、物品、Tier 篩選列標籤改英文，用語依官方（Data Dragon en_US `language.json`、英文物品資料、官方 Wiki），不自行翻譯；閱讀內容（英雄頁標頭職業、懸停卡）維持中文。BP 頁讀取轉播時切換成轉播樣式版面（`BroadcastBoard`，ADR-082），中間放即時預測直欄；預測改前 10 名並標註針對誰；下方加雙方英雄池（`/api/v1/draft/pools`，金框＝雙方只有他用過，ADR-083）。轉播模式自動帶入直播中的對戰隊伍（`/api/v1/draft/live-teams`，ADR-084）；英雄池只在轉播模式顯示。轉播模式中間改為比賽資訊板（`MatchInfo`：比分、局數、藍紅方與先手、Logo、版本、Series Ban），預測移到格子下方橫排；讀取面板框好後收成縮圖，預覽每格標比對距離（診斷用）。離線以使用者截圖重跑：禁用 6/6 全中（縮到 18px 寬仍全中），實況只讀到 1 個的原因未定；選用格（世界賽 2026 版面）伊澤瑞爾距離 0.49 未過門檻 0.4，需更多實際畫面再調。LIVE 頁已內嵌 BP 區（`DraftStage`、`liveDraftFor`、`bp-data.ts`，ADR-085），開賽前到有局內資料之間顯示，之後整組退場；實際直播中的切換時機尚未實測。轉播版面中間面板用 subgrid 跨兩層：上段 Series Ban（一排 10 個、22px，變多往下長，兩側上層靠下對齊），下段比賽資訊（比分列固定留位，局數與版本在底部）。換位處理與辨識 Export（ADR-086）：卡片位置換位前依英雄推測、偵測換位後確認、LIVE 開賽後以局內資料校正存檔；辨識不準待使用者以 Export 提供實際畫面再調。LIVE 隊名跟著直播、Swap 只換隊名（ADR-087）；局內資料出現後的校正已以 DK 對 BLG 實測。BP 區移入 `LiveGamePanel`，資料一到分區塊退場、數據逐一進場（ADR-088），轉場以模擬回應驗證，實際比賽尚未看過。系列賽頁新增 BP 分頁（依局切換，唯讀）、虎撲移到右欄（ADR-089）。紅方選用取樣鏡像、紅方禁用反轉、預測只計先發（ADR-090）；藍紅方改由中央面板 Logo 自動判斷，Results 分頁、賽後比分與虎撲補齊（ADR-091）；Logo 判斷已離線驗證，實況未驗證。每日 13:00 自動匯入比賽結果（`npm run import:daily`，ADR-092）。預覽視窗隱藏時不會畫畫面（`requestAnimationFrame` 0 次，2026-11-06 實測），轉場、串流與 React 接手頁面都不會推進，截圖一次才會往前（客戶端內容看似載入很慢是這個原因，不是網站慢）；動畫要在實際瀏覽器確認。
- 賽後存檔與 BP 紀錄（同分支，未提交，ADR-072、073，2026-11-05）：即時分析頁有打完的局就在背景存 `data/archive/matches/`（各局資料、盤口、B 站、虎撲）；`npm run archive:match -- <系列賽 ID>` 補存；系列賽頁分類 總覽／分析／盤口與預測／虎撲（`?tab=`）。已存 TES 1-3 IG（無盤口）、GEN 3-0 LYON（無虎撲）。使用者口述的 BP 由 AI 寫進 `data/manual-drafts.json` 後 `npm run import:drafts`；已匯入 GEN vs LYON 第 1、2 局。虎撲比賽改從評分對象編號往上找（ADR-075，比賽編號會跳號），已自動找到 4615 GEN 3-0 LYON 並存檔。隊伍頁、選手頁新聞加「EN／中」切換（ADR-074，中文為虎撲英雄聯盟新聞，累積在 `data/cache/hupu/news.json`）。2026-11-05 dev 紀錄出現一次 `database disk image is malformed`（/tier 查禁選表，當時正在匯入 BP），之後 `PRAGMA integrity_check` 為 ok，備份 `data/backups/app-20261105T085048-before-manual-drafts.sqlite`。
- 視覺調整（同分支，未提交，2026-11-05）：全站半透明卡片與英雄頁淡原畫背景（UI_DESIGN §8）；英雄基礎數值改固定刻度＋同等級中位數三角標記、自訂等級滑桿（上限 20 級：26.1 起上路角色任務可到 20，19–20 刻點較暗；技能說明的等級範圍仍算到 18 級，缺各技能 19–20 級資料）；即時分析聽牌改撲克牌圖示；英雄、裝備列表頁版面合併為兩列（標題＋版本下拉選單／件數＋篩選＋搜尋＋檢視切換），裝備圖示改自繪胸甲（`ChestArmor`）；改版頁概要圖按鈕改英雄聯盟徽章；隊伍頁名單去背照不用卡片。
- 地圖內容頁（同分支，未提交，ADR-078，2026-11-05）：`/rift`，導覽列「地圖」在裝備右邊；分頁 符文（接近遊戲用戶端的配置介面：總覽光柱＋圓環、直線串圓格、背景影片與雕塑，ADR-079、080；配置寫入網址 `?p=`）／召喚師技能（只列峽谷 9 個、代入數值）／地圖物件（LoL Wiki 人工查證快照 `src/lib/map/objectives.ts`，改版時要對照 Wiki 更新）。
- 中文新聞補抓（同分支，未提交，ADR-074、077，2026-11-05）：虎撲新聞介面只給最新 35 則，接不上快照或第一次時在背景從論壇「最新发布」往回翻（最多 20 頁、約一天）；以帖子編號去重。已補到 11/04 14:08 起、126 則；T1 相關 6 則。每頁 12 則、前 5 則顯示其餘收合（與英文相同）。
- 圖片存本機（同分支，未提交，ADR-071，2026-11-05）：Data Dragon 英雄、道具、技能、符文圖示與原畫改走 `/ddragon/cdn/`（`public/ddragon/cdn` 連到 `data/cache/media/ddragon`，缺檔由 `src/app/ddragon/cdn/[...path]` 路由下載存本機）；`npm run sync:images` 預先下載 2,171 張。BP 頁英雄圖示冷載入 1–4 秒 → 0.15 秒。載入速度原則見 AGENTS 第 11 條（ADR-069、070）。
- BP 畫面辨識與下一手機率（同分支，未提交，ADR-064、065，2026-11-05）：`/bp` 工具列「讀取轉播畫面」→ 分享直播分頁（或拖進截圖）→ 依序框出藍禁、紅禁、藍選、紅選四列 → 每秒辨識、連續 3 次相同才填入（`lib/draft/screen-recognition.ts`、`features/draft/screen-draft-reader.tsx`）。Worlds 2026 截圖：禁用格全對；禁用格會在框選位置附近自動對位（±18% 位移、±10% 縮放，框偏 15px 仍全對），同一隻英雄只留最吻合的一格，辨識只更新結果有變的格子（手動清掉的不會被蓋回）；選用格是選手造型原畫，改比對全部造型頭像（`npm run sync:skins` 先同步到 `data/cache/media/skins/`，比對資料由 `/api/v1/draft/skin-refs` 預先算好存本機，ADR-068、070；每 0.5 秒取樣，框選後約 1.3 秒出禁用、1.8 秒出選用；實驗 20 格自動認出 7–8 格、0 格錯，其餘留空要手動補）。職業賽順序模式顯示下一手前 8 名機率＋其他（`NextPickPanel` → `POST /api/v1/draft/predict` → `DraftPredictor`＋`lib/draft/choice-model.ts` 條件邏輯斯迴歸，權重 `lib/draft/draft-model.json` 由 `npm run fit:draft` 產生）；隊名輸入代碼（GEN、LYON）才用名單與隊伍習慣。測試期 top-5：第一輪禁用 51.5%、第二輪禁用 17.3%、選用 32.9%，校準良好。工具列「1st」切換先手方（ADR-066）、「下一局」把本局選用列為 Fearless 已用（ADR-067，預測與選用格都排除）；選用順序為近似。
- 賽區調整（同分支，未提交，ADR-038，2026-11-04）：Elo 加賽區評分（跨賽區對局才更新，K=16，模型 `elo-k32-r16-v3`）；隊伍賽區由 `teamRegions` 依國內聯賽出賽判斷，無國內紀錄者為「其他」。2021 年前選參、2022–2026 驗證：跨賽區命中率 60.4% → 66.1%；全期間世界賽系列賽 62.0% → 69.3%。預測頁模型卡列出賽區評分（LCK +291、LPL +168、LEC +30…）。
- 模型分析強化（同分支，未提交，2026-11-04）：系列賽頁勝率面板加「勝率背後的因素」（Elo、近 10 局評分變化與勝負、今年藍／紅方勝率、近兩年交手；只用開賽前對局，背景參考、不納入模型；`src/lib/predict/context.ts` 的 `matchupContext`）。預測頁新增「分項回測」：系列賽層級（開賽前評分預測系列賽勝負，`seriesBacktestRecords`）與單局層級，依賽事、年份分組（每組 ≥30 筆），命中率高於整體綠、低於紅。實測：系列賽 13,889 場命中率 66.8%、Brier 0.209；LCK 72.0%、LCP 73.9%，世界賽 62.0%、CBLOL 61.6% 最低；單局 27,450 局 63.4%。
- F-05 盤口（同分支，未提交，ADR-036、037，2026-11-04）：`src/server/providers/polymarket/client.ts`、`src/server/services/predict/market-service.ts`、`scripts/sync-markets.mts`（`npm run sync:markets`）已寫好但**暫停**：Polymarket API 網域在台灣遭法院裁定 DNS 封鎖，不繞過；功能預設關閉（需 `MARKET_ODDS=on`），未接上任何頁面、未產生快取。台灣運彩已查證（ADR-039）：合法、有英雄聯盟盤口，但無公開 API、官網聲明「未經同意，嚴禁轉載」，只做手動輸入，尚未實作。
- 隊伍名次與榮譽（同分支，未提交，ADR-053，2026-11-04）：`npm run import:results -- --confirm` 從 Leaguepedia 匯入最終名次到 `data/tournament-results.json`；隊伍頁賽事歷程最右欄顯示名次（前三名金銀銅獎盃、例行賽排名標「例行」），全球排行下方加「榮譽」區塊。T1 驗證：世界賽 ×5、MSI ×2、LCK ×6 與實際相符。2026 世界賽要等結果填上後重新匯入。
- 改版頁（同分支，未提交，ADR-056，2026-11-04）：`/patches`（導覽列裝備右邊），官方台服 patch notes 近 12 版（26.11–26.22）的英雄與道具改動，依加強／削弱／調整／重製分類只列圖示，點圖示在右側固定面板看詳細（`PatchBoard`，每條改動分兩行，分類與段落名稱用圖示、懸停出現）；另列「符文與召喚師技能」（系統段落提到傳送、打野夥伴等也歸此類，用 Data Dragon 召喚師技能圖）與「地圖物件與系統」（`patch-icons.ts` 依名稱對小地圖圖示或路線圖示；沒附圖的道具用本機道具資料中被提到的那件）；公告首圖當極淡整頁背景，官方「版本概要」總覽圖從標題列圖示展開；`npm run sync:patches` 更新（舊快取需 `-- --force` 才有圖與其他段落）。裝備頁也改為超過第一屏才區塊內捲動。召喚師技能圖示改用 `SummonerSpellIcon`（懸停資訊卡：名稱、冷卻、說明，資料來自 summoner.json；即時分析與英雄頁）；即時分析對位雷達底層改成與隊伍頁 `RadarChart` 相同（四圈、50% 虛線、外圈淡底）。經濟走勢圖（client）、對位雷達、物件時間軸都加上與隊伍頁雷達相同的吸附＋緩慢跟隨資訊卡；經濟走勢圖例只留 Logo＋隊名，圖下三段摘要改為圖上標註（最新差距、≥1k 的最高領先），摘要改 sr-only；局勢分析改為一排「類型圖示＋有利方 Logo＋白色數值」（`LiveNote.kind/value/element`，龍魂：類型為龍圖示、數值位置為該元素的遊戲龍魂圖示，完整句子懸停）；賽後統計物件列尾端的龍魂改用 `DragonSoulIcon`（懸停「X龍魂」）。召喚師技能卡代入 CommunityDragon 數值並依遊戲配色（`spell-tooltip.ts`、`providers/cdragon/summoner-spell-values.ts`）；點燃 70–475 由等級斷點公式推算，未與遊戲內實測比對。重擊卡另列三階野怪傷害（600→1000→1400，即時來源沒有升級進度，不標目前階段）。選手對位表改為表頭圖示＋固定欄寬對齊的數據欄（`StatColumns`），每人兩行（名稱／數據），出裝獨立一欄兩行四格靠中線（1440 寬時數據欄剛好 218px，再加欄需改版面）；經濟欄與其他欄同色（同隊最高暗黃），表頭金幣改單色線條圖示；只有局勢分析的經濟／變化／對位數字用 `text-kw-gold`；局勢分析的龍魂元素在畫面端由隊伍小龍推算（伺服器記憶體的舊結果也能顯示）。選手頁改版（ADR-057）：三欄（下一場＋近期對局｜看板＋分頁總覽／出賽歷程／英雄池｜英雄表現＋相關新聞），合約卡、隊友卡、同位置排名、亮點；往下捲看板收合為精簡標頭（`CollapsingHero`）。看板用官網去背照（ADR-058，`npm run sync:cutouts`，216 位）、國旗＋本名＋英文位置＋年齡（`Ny`）、白色雷達；合約卡內容英文（Active／Expired、Nov 19, 2029、3y 1m remaining）；隊伍、選手頁的路線名稱改英文（`RoleBadge lang="en"`、`roleName(role, "en")`），年齡全站改 `y`。隊友卡與隊伍頁名單也用去背照（`PlayerPhoto cutout`）；隊友卡數據一行、涵義懸停。下一場卡片依參考圖改版（賽事代碼＋Bo、英文時間、隊伍全名、兩側隊伍色光暈、懸停變亮）；看板背景用隊伍 Logo 主色（`LogoGlow`，瀏覽器端 canvas 取色，黑白 Logo 取不到時維持素色）、照片縮小、名字依長度縮小字級並靠底。光暈平常較暗、懸停變亮（`LogoGlow dim/bright`）；看板整體縮小（名字最大 2.75rem），照片佔滿看板高度（288px、欄寬 16rem，頭頂接近上緣），背景為照片後方偏中的柔和隊伍色暈染；選手雷達改 8 軸（KDA、CS/m、GPM、DMG/m、KP、CSD15、XPD15、GD15，新增 `goldPerMin`、`xpDiff15`；參考圖的 FB% 無資料），看板內只顯示軸名、只畫吸附點（`RadarChart values/dots`）。表現列表與看板雷達改用整年跨賽事排名（`CompetitionService.playerYearRanking`，同位置至少 5 局為母體、數據依局數加權合併、快取 10 分鐘；Faker 2026 中路 77 人），只列有資料的軸（2026 年沒有 15 分鐘差距，需匯入 Oracle's Elixir 2026 CSV；FB% 無欄位）；列表樣式比照 Sheep（英文序數、前三分之一綠色）。選手頁上方加年份選單（`?y=`，`TeamService.playerYears`，比照隊伍頁；排名、雷達、亮點、出賽歷程、英雄池、精簡標頭都跟著年份（`TeamService.player(id, year)`），只有近期對局固定為最新 15 局；字型維持系統字型（ADR-062，試過 Paper Mono、Geist＋Fira Code 後改回）；全站不用底線設計（ADR-063，UI_DESIGN 原則 30：選中用 `glow-on`、連結懸停變色）；看板雷達格線調暗（`RadarChart gridStrength`）；亮點區改 Sheep 樣式（英文小標、大數字、說明）；出賽歷程分頁上方加寬版 Upcoming Match（`UpcomingWide`，本隊在左）；選手頁範圍選單比照隊伍頁可選賽事分段（`?t=`，`TeamService.playerTournaments`；表現排名與看板雷達仍以年份為母體）；總覽下方新增七區（`features/player/player-insights.tsx`、`lib/esports/player-insights.ts`、`TeamService.playerInsights`）：生涯榮譽（隊伍名次＋本人有上場）、隊伍生涯、年度趨勢（歷年），對位紀錄（`EsportsRepository.laneOpponents`）、對戰隊伍、比賽型態（藍紅方、時長、決勝局）、常用英雄近期改版（跟著範圍）；比賽列勝率拿掉箭頭、說明改懸停；選手頁英文小標全大寫、字距 0.14em、卡片底色調暗（`--surface` #111113）；選手頁分頁改圖示展開、隊友去背照融入面板；隊伍頁總覽面板與兩頁的即將開賽卡用暗色隊伍漸層（`LogoGlow tone="dark"`））；合約、隊友標題改英文（Current Contract、Teammates）；看板背景改暗紅漸層到黑（`LogoGlow tone="dark"`、底色 `bg-background`）。英雄頁英雄格改為第一屏內捲動（ScrollArea 漸隱＋模糊）。
- 英雄卡改版（同分支，未提交，2026-11-04）：`ChampionCard` 數據改分區塊、附改版資訊（API 一併回傳 `championChanges`，加強綠、削弱紅）；有數據時不列技能。原則 29：灰白數據文字的數字用 `HighlightNumbers` 依語境加亮（含單位秒／次／%，套用到英雄卡、英雄頁技能、道具說明）。改版比對需前一版 Data Dragon：已補同步 16.20.1（`--no-activate`），16.21 有 8 位英雄數值變更。
- 轉會頁（同分支，未提交，ADR-055，2026-11-04）：`/transfers`（導覽列選手右邊，交換圖示），賽區分頁、每隊上季→新賽季；資料 `npm run sync:transfers`（Leaguepedia RosterChanges → `data/roster-changes.json`）。目前 LCK 有 KT、HANJIN BRION 續約，其餘多為「—」。
- 隊伍新聞（同分支，未提交，ADR-054，2026-11-04）：隊伍頁戰績下方加「新聞」小清單（Sheep Esports，經 Google News RSS；標題比對隊名或現役選手；90 分鐘快取＋快照；最多 12 則，前 5 則顯示、其餘以 ＋／− 收合）。ScrollArea 邊緣加漸進模糊。
- 選手頁分組（同分支，未提交，2026-11-04）：`/players` 改為賽區 → 隊伍列（Logo、隊名、人數）→ 點開展開選手卡；`ScrollMotion` 與 `popIn` 改用 Web Animations 暫存隱藏／縮放中心，不改元素 style，避免串流內容 hydration mismatch。
- 雷達圖互動與戰績選單（同分支，未提交，2026-11-04）：`RadarChart` 改為客戶端元件，懸停吸附最近的軸、閃動、跟隨的資訊卡（`radarProfile` 新增 rank／total／median）；隊伍頁雷達改白色；隊伍頁戰績標題改賽事下拉選單（`?st=`）。原則 28。
- 隊伍頁 Logo 與動態（同分支，未提交，2026-11-04）：隊伍格只放 Logo（淡白光暈、懸停往右展開隊名）；`sync:media` 隊伍 Logo 優先用 Leaguepedia square 版（不帶隊名文字），新增 `--force-teams` 只重抓隊伍；「其他」改小一號的 ⋯ 圖示；原則 27：`ScrollMotion` 讓頁內錨點平滑捲動、區塊捲入時淡入。
- 首頁側欄（同分支，未提交，2026-11-04）：右側戰績改為當屆（`ScheduleService.standings` 取最近一場的年份＋分段，不再是歷年總和），標題加 Logo、年份與說明，國際賽可切階段（`?sp=`）；左側賽事分「進行中／已結束」（`competitionStatus`）。賽程卡清單不再用 overflow-hidden 裁圓角（會切掉懸停說明）。
- 選手列表與戰績（同分支，未提交，2026-11-04）：導覽列「隊伍」旁新增「選手」`/players`（沿用隊伍頁版面：賽區分組、過往收合、右側搜尋，`TeamService.playersByLeague`）；隊伍頁戰績標題加賽事 Logo、年份與說明，跟著範圍切換，國際賽可切入圍賽／小組・瑞士輪／淘汰賽（`?sp=`）；路線圖示改用官方 `position-*.svg` 造型；賽程卡賽段文字窄欄截斷。
- 版面與搜尋（同分支，未提交，2026-11-04）：UI_DESIGN 原則 24（收合與下拉一律用 `popIn` 彈出，`DetailsMotion` 自動套用到 `<details>`）、原則 25（三欄第一行切齊、側欄標題放卡片外，已套用到隊伍、排行、分析與各返回連結）；`/teams` 新增即時搜尋（隊名、代號、別名與 Leaguepedia 改名前舊名）；原則 26：全站搜尋改用 `SearchToggle`（圖示點擊彈出、篩選列最右側：隊伍、英雄、裝備、BP 模擬、Tier 英雄池）；Tier 系統／自訂分頁改圖示。
- 隊伍頁賽區分組（同分支，未提交，2026-11-04）：`/teams` 依各隊最近一場國內聯賽（config `kind: league`）分 LCK／LPL／LEC／LCS／LCP／CBLOL／其他；一年內有出賽的攤開，其餘收在「過往隊伍」。查詢 `EsportsRepository.teamCompetitionLastSeen`、`TeamService.teamsByLeague`。已用 `npm run merge:teams` 把 EWC 2026 的俱樂部名重複隊伍併回原隊（AG.AL→Anyone's Legend、MIBR.LOS→LØS、Team Secret→Team Secret Whales，含 2019 世界賽），備份 `data/backups/app-20261104T100355-before-team-merge.sqlite`。
- 即時分析與 BP 模擬（同分支，未提交，ADR-035，2026-11-04）：頂部「BP 看板」分頁改為「即時分析」`/live`（`/draft` 轉址）：左欄 lolesports 賽程（進行中／即將開賽／剛結束），選定比賽後顯示系列賽比分、局數切換、擊殺／經濟／物件、經濟差走勢、規則式分析、10 位選手對位；進行中每 15 秒取 `/api/v1/live/[eventId]`。服務 `live-game-service.ts`＋provider `lolesports-live/livestats.ts`（livestats，不需金鑰），走勢存記憶體、第一次查看補齊（每分鐘一點）。Tier 旁新增「BP 模擬」`/bp`：職業賽 20 步順序或自由排列、拖曳交換、位置篩選、復原、藍紅對調，存 localStorage（`src/lib/draft/simulator.ts`、`src/features/draft/bp-simulator.tsx`）。原本綁比賽的單局 BP 看板保留在系列賽頁。
- 延遲比分（同分支，未提交，ADR-034，2026-11-04）：`src/server/providers/lolesports-live/client.ts`（LoL Esports 網站 GraphQL `homeEvents` 持久化查詢，不需金鑰；查詢 ID 失效時從前端程式重新找）＋`src/server/services/esports/live-score-service.ts`（時間＋隊伍代碼／名稱對應本機系列賽，顯示時覆蓋比分與狀態、標 `delayed`，不寫資料庫；記憶體快取 60 秒、失敗退回原資料）。接上首頁賽程、隊伍頁「即將開賽／進行中」卡片（比分取代 VS、第 N 局）、系列賽頁（資料來源欄列出來源與延遲）；進行中時頁面每 60 秒自動重新整理（`src/features/common/live-refresh.tsx`）。
- Oracle's Elixir（同分支，未提交，ADR-030，2026-11-03）：`npm run enrich:oracles` 只補首物件欄位（不新增實體）。2026-11-03 已用 2026 年 CSV 寫入：對到本機 2026 年 2,630 局中的 2,576 局、補 25,052 個欄位，備份 `data/backups/app-20261103T134501-before-oracles-enrich.sqlite`；DK LCK Rounds 1-2 首殺／首塔／首龍率 52／62／55% 與 OE 頁面一致。改名造成的重複隊伍已合併（`npm run merge:teams`，BRION→HANJIN BRION、DRX→Kiwoom DRX、MGN Vikings→MVK，舊名留作別名），重跑後 2,630 局中 2,620 局有首物件。方案 B（ADR-031、TASKS F-09a–f）：F-09a、F-09b 完成（賽事分段鍵含年份；英雄列表職業賽數據、英雄頁、裝備頁預設今年，`?year=` 切換，`src/lib/stats/years.ts`、`src/features/stats/year-tabs.tsx`），F-09 全部完成（ADR-031～033）：OE 歷史資料 2014–2025 已寫入（`npm run import:oracles-history`，每年抽查一隊勝負與 OE 一致；寫入前備份 `data/backups/app-20261103T142745-before-oracles-2025.sqlite`）；隊伍頁預設今年、可切年份／分段／歷年全部；匯入改為別名只增不減；Elo 升為 `elo-k32-v2`（休賽季回歸）。即時比分已接入 LoL Esports 網站查詢（ADR-034，見上一項）。
- 隊伍頁精緻化（同分支，未提交，2026-11-03）：名單卡片照片滿版＋漸層、即將開賽改為對戰卡、賽事分段與歷程換成賽事 Logo（`npm run sync:logos`）、標頭右側加與同範圍隊伍比較的百分位雷達（勝率、擊殺、推塔、小龍、巴龍、預示者；每隊至少 5 局才列入）。
- 隊伍頁改版（同分支，未提交，2026-11-03，參考 Sheep Esports Team Profile）：`?t=` 篩選「賽事分段」（`src/lib/esports/tournament.ts`：LCK 依階段名稱前綴切成 Cup／Rounds 1-2／Road to MSI／Rounds 3-4／Season Playoffs，國際賽整個一段）；戰績、近期戰績、名單數據、隊伍數據、積分都隨分段切換；新增完整名單（含已離隊，`EsportsRepository.teamParticipants`）、首龍／首巴龍／首塔勝率（目前 Leaguepedia 匯入沒有首物件旗標，該格自動隱藏）。年齡來自 `npm run sync:birthdates`（Leaguepedia 生日快取）；沒做：相關文章（無來源）；首物件勝率需使用者下載 Oracle's Elixir CSV 後匯入。
- 全球排行（同分支，未提交，ADR-029，2026-11-03）：新增 `/rankings`（頂部分頁「全球排行」），資料為 LoL Esports 官方 GPR 頁面擷取（`npm run sync:gpr`，`src/server/providers/lolesports-gpr/client.ts`、`src/server/services/rankings/gpr-service.ts`，不改 schema）；隊伍頁 Elo 折線圖改為全球名次摘要。本機隊伍以名稱、簡稱、名稱前綴對應 GPR 隊伍（2026 年 58／58）。專案自己的 Elo 仍用於預測頁。
- A-01 專案骨架完成：Next.js 16.4＋React 19＋Tailwind 4＋better-sqlite3＋Vitest；首頁顯示服務狀態、首版賽事與功能開關；`GET /api/v1/health`（ADR-011）。
- 使用者將申請 Riot personal key（ADR-015）：解除 I-08 單排趨勢的阻擋；key 只放本機 `.env`，不得提交或貼到對話。LPL 單排覆蓋預期受限，待實測。
- A-02 模組邊界：UI 只能透過 `src/server/services` 存取伺服器；provider 不可碰資料庫；禁止 `../` 跨資料夾 import（ARCHITECTURE §3.1）。
- I-14 圖示化介面（分支 `feat/ui-icons`，未提交，ADR-019）：lucide-react 只經 `src/features/common/icons.tsx` 取用；頂部分頁、`Panel` 標題、狀態／`dataMode` 標籤、日期標頭、賽事頁分頁與統計子分頁、英雄職業標籤改為圖示＋文字；賽事列表卡片加獎盃標誌與「已完成／總場數」進度條（`CompetitionSummary.completedCount`）；賽事頁比賽分頁改置中對戰列 `MatchLine`（Sheep Event › Matches）。
- I-19 裝備頁重設計（同分支，未提交，參考 LoL Wiki Item 頁）：頂部搜尋＋14 個屬性分類圖示（彈開名稱、選中發光）；依等級分段（起始／基礎／史詩／傳說／鞋子／消耗品／飾品）的圖示網格；懸停或聚焦顯示資訊卡（portal、靠右緣自動翻左、捲動即收），含價格、綠色屬性、金色效果名、合成路徑與可合成。邏輯在 `src/lib/catalog/item-groups.ts`（有測試）：只列召喚峽谷可買、編號 ≤4 位（排除 32xxxx／66xxxx 其他模式變體）、同名去重；等級依合成關係推定。
- I-20 裝備說明上色與版本顯示（同分支，未提交）：`sync:catalog` 改為保留裝備說明原始標記（`Item.description`，舊純文字資料仍可解析，未改 schema）；`src/lib/catalog/item-text.ts` 拆成屬性、效果（被動／主動、依效果名稱或空行分段）、上色片段與背景故事；`ItemTextView` 供資訊卡與詳細頁共用；`--kw-*` 色票；各頁移除「資料版本／語系／同步時間」，版本改在頂部列右上角 `v16.21`（懸停看完整版本）。Data Dragon 繁中說明不含係數，詳見 DATA_SOURCES §8.0。
- 裝備頁 Wiki 式內容（同分支，未提交）：`src/lib/catalog/item-detail.ts` 合成樹、性價比（每點價格由峽谷商店單一屬性基礎裝備自動推算，例如長劍 35／物理攻擊；物理致命、穿透、吸血、韌性等無基準，列為未計價）、類似裝備（同等級屬性 Jaccard）；標題卡中間加遊戲時長勝率直條圖與購買位置；左欄合成樹＋可合成、右欄性價比＋類似裝備。Wiki 的 Notes、地圖差異沒有資料來源，未做。生化龐克鏈鋸之劍性價比 117.5%（3525／3000）。
- 緊湊化（同分支，未提交）：新增 UI_DESIGN 原則 15「緊湊不撐寬」與 AGENTS 第 9 條；誰在購買、選手前五名、常一起出的裝備改為自動欄數小卡片；誰在購買前 12 位、其餘以 `<details>` 展開／收合；常一起出的裝備加同時持有勝率；購買／賣出改用自繪金幣堆與紅色賣出圖示（`currency-icons.tsx`）；選手卡片「隊伍 · 場次」同一行且不截斷名字。
- 版面調整（同分支，未提交，2026-11-03）：`Tip` float 改為元素上方、左側對齊的純文字說明（不再複製內容造成疊影）；日期改為「2012 / 09 / 13」（`formatDateSlash`，窄空格）；裝備頁使用統計固定 2 列 × 3 欄、職業賽缺時間軸的格子顯示「—」，價格併入標題卡並移除右欄；英雄頁出裝區兩種來源都保留位置，新增「最常使用的選手」前五名（`StatsService.championPlayers`，只限職業賽）。
- 裝備詳細頁重新設計（同分支，未提交，參考 LoL Wiki 與 ko.lol）：標題卡（屬性標籤、合成材料、分類圖示）＋使用統計四格（單排：購買順位、完成時間、順位選擇率與勝率差；職業賽：持有率、持有勝率、勝率影響）、效果（只在有效果時顯示）、誰在購買（購買率與對英雄自身勝率差）、其他同順位裝備、常一起出的裝備；職業賽／單排切換。邏輯在 `src/lib/stats/item-usage.ts`。另：懸停元件不出現文字游標；價格改用自繪藍色精萃／RP 圖示；勝率趨勢改為版本優先、否則依時間切分（最近 40% 場次對比其餘，各 ≥10 場），修正只有少數英雄顯示的問題。
- 英雄頁進階數據（同分支，未提交，ADR-027）：migration 7 單排細節（KDA、符文、召喚師技能、時間軸購買與技能加點，`detail_version` 2）；爬取預設菁英＋宗師＋大師，每場抓對局＋時間軸；`src/lib/stats/champion-insights.ts`（藍紅方、參團、傷害／經濟佔比、時長、位置、趨勢、Tier）與 `champion-builds.ts`（核心出裝、符文、技能、第 N 件）；英雄頁加原畫背景、Tier 標籤、勝率趨勢三角形、圖示隱藏式數據列、對位勝率差（難打／好打）、單排出裝區。
- 單排爬取（同分支，未提交，ADR-026）：migration 6 `soloq_match`／`soloq_participant`（不存 puuid／名稱）；`RiotApiClient`（1.25 秒間隔、429 依 Retry-After）；`npm run crawl:soloq -- --window yesterday|3d|7d [--platform kr] [--tier challenger] [--max-matches N]`，可中斷續爬；英雄頁「職業賽／單排」切換，單排可選昨天／3 天／7 天（`?src=soloq&win=`）。爬取前備份 `data/backups/app-20261103-before-soloq.sqlite`。英雄頁標題順序改為頭像 → 五角圖 → 數字卡。
- 英雄頁職業賽摘要與出裝（同分支，未提交）：migration 5 `game_participant.items_json`；Leaguepedia 匯入出裝（英文名以 Data Dragon en_US 對應 ID，`Luden's Companion` 別名；`Shattered Armguard`、`Total Biscuit of Everlasting Will` 對不到屬預期）；禁用改為 BP 看板優先、否則用匯入禁用（原本一直是 0）；英雄頁標題旁勝率／選用／禁用／BP 率、五角能力圖，下方常用裝備（傳說＋鞋）、剋星／克制（≥3 場）／常見對手。已重新匯入 10 個賽事：2,648 局，出場紀錄全部有出裝（備份 `data/backups/app-20261103-before-adr024-import.sqlite`）。EWC 須 `--exclude Qualifier`。
- 戰隊 Logo 與選手照片（同分支，未提交，ADR-025）：`npm run sync:media` 下載 Leaguepedia 縮圖到 `data/cache/media/`（不寫資料庫），`/media/[kind]/[file]` 路由提供；`TeamMark` 與 `PlayerPhoto` 沒圖時用縮寫／剪影。選手照片用 `PlayerImages`（`Players.Image` 已多為空），以年份取最新；檔案格式依內容判斷（CDN 會改送 WebP）。
- ADR-024 賽事範圍（同分支，未提交）：`src/lib/config/competitions.ts` 新增 MSI、First Stand（常看）與 LEC、LCS、LCP、CBLOL、EWC（只匯入），`featured` 標記與 `resolveCompetitionFilter`（預設常看、`?comp=all` 全部）；首頁賽程與英雄數據預設只看常看賽事，賽事列表分「常看／其他賽區」。匯入前先停開發伺服器並備份。
- 裝備只載入峽谷商店物品（同分支，未提交）：`riftShopItems`（`src/lib/catalog/item-groups.ts`）在資料含地圖代碼 453 時要求 11＋453，排除被誤標成 11 的 ARAM 物品（保衛者系列、帽帽果汁）；同步時略過 `hideFromAll`（例如 2421 破碎的護腕，道具 859 → 850）。裝備頁在伺服器端篩選，Wiki 一致性檢查只比對這些；16.21.1 共 208 件。
- F-06 英雄頁（同分支，未提交，ADR-023）：詳細頁右欄改為等級滑桿屬性（1–18 級、Riot 成長公式、全英雄比例條，攻擊力成長取自 Wiki 並標星號）與英雄資訊（子職業、定位、資源、上市日期、價格、能力評分）；技能下方顯示通過冷卻／消耗檢查的分級數值；列表頁新增「資料表」檢視（可排序）。邏輯在 `src/lib/catalog/champion-wiki.ts`，快取讀寫在 `src/server/services/catalog/wiki-cache.ts`。
- F-06 裝備 Wiki 係數（同分支，未提交，ADR-022）：`src/server/providers/meraki/client.ts`（下載與驗證）、`src/server/services/catalog/wiki-items.ts`（快取檔 `data/cache/meraki/items.json`、一致性篩選）、`src/lib/catalog/wiki-text.ts`（Wiki 模板 → 上色片段、`wikiConsistent`、`matchWikiEffects`）；資訊卡與詳細頁在中文效果下方顯示英文原句。Meraki 資料停在 2026-02-11，16.21.1 只有 171 件通過檢查。
- F-03 Leaguepedia 匯入（同分支，未提交，ADR-020／021）：已匯入 2026 世界賽（46 系列賽）、LCK（188）、LPL（249），共 1,262 局、37 隊；Worlds 數字與 Sheep 截圖交叉比對一致。表演賽一律以 `--exclude Showmatch` 排除（LCK Classic Showmatch 為 BO3 卻 3:0，會被匯入驗證擋下）。賽段名稱為「子頁（相對匯入頁）· 輪次」，總覽依「·」前的大階段分組，對戰樹只畫淘汰賽段且標題只顯示輪次。備份：`data/backups/app-20261103-134548-before-leaguepedia.sqlite`（含舊 Tier 表）、`data/backups/app-*-before-lck-lpl.sqlite`、`data/app.old.sqlite`。
- I-18 懸停展開與分頁圖示（同分支，未提交）：`Tip` 兩種模式：按鈕用 expand（名稱向右彈開推開旁邊元素，CSS `.tip-label` 以 grid 0fr→1fr 動畫，注意子元素需 `min-width:0` 才收得起來），資料圖示用 float（原位浮出膠囊、不推擠表格）；瀏覽器分頁圖示改為 `src/app/icon.svg`（徽章中央裁切、圓角深色底），刪除 Next 預設 `favicon.ico`。
- I-17 無外框與數據配色（同分支，未提交）：按鈕與連結的鍵盤焦點改為文字微光、不畫外框（輸入框改邊框變色）；BP 看板目前欄位改內側微光 `.glow-slot`、對戰樹卡片無邊框；`rateTone` 改為 >50% 綠／<50% 紅（樣本不足仍灰色），新增 `probabilityTone` 用於模型勝率、交手勝率與賽事隊伍比率；選用率／禁用率／Presence 加 `MiniBar`；規則寫入 UI_DESIGN §1 第 12、14 條與 AGENTS 第 9 條。注意：示範資料樣本都不足 10 局，勝率會全是灰色，這是刻意的。
- I-16 圖示優先與按鈕規則（同分支，未提交）：Logo 為 `src/features/shell/logo.tsx`：使用者選定「C 極簡細線＋B 的 L」：藍色細眼皮＋眼角細線 < > 箭頭，內含金色細新月雙弧與實心襯線 L（B 版造型、C 版大小，收在新月之內；自繪、各層留白），字標仿 League of Graphs 排法（大 L 跨兩行＋「EAGUE OF／LEGENDS A.S」細襯線大寫）；主選單、分頁、切換、篩選、比賽狀態改為只有圖示＋`Tip` 懸停名稱（主選單提示向下彈出）；選中狀態改 `.glow-on` 文字微光、不用底色或底線；焦點框 1px 內縮；進行中綠色呼吸微光 `.glow-live`；比例細條改 2px；移除頁尾商標聲明（公開部署時於 G-03 補回）、頂部列與分頁列分隔線；規則寫入 UI_DESIGN §1 第 11–13 條與 AGENTS 第 9 條。
- I-15 圖表＋細線視覺（分支 `feat/ui-icons`，未提交）：雷達（選手頁）、Elo 曲線（隊伍頁、預測頁）、校準圖（預測頁）、分佈帶（賽事統計）、對戰樹（賽事總覽）；`--series-1..8` 色盤；`motion-*` 動態；全站改細線、無邊框、字級降一級；路線／物件／職業改圖示＋懸停提示 `Tip`（打野、輔助圖示依慣用造型重畫）。規則改為個人非商用免授權審查（ADR-020），候選來源實測見 DATA_SOURCES §8。
- I-01 全站框架：頂部列（依功能開關顯示分頁、資料時間、⚙ 主題／字級）、三欄式 `PageShell`／`Panel`、近黑中性 token；設定存於瀏覽器並在繪製前套用。
- H-04〜H-06：`npm run check` exit 0（151 測試）；BO5 p=0.6 → 68.256%、3:0 = 21.6%；洩漏測試；暫存測試資料下比賽列 ◂83%、系列賽頁分布總和 100%、模型頁回測優於基準、無 console error。
- H-03：`npm run check` exit 0（141 測試）；Playwright 以 demo＋合成 CSV 驗證數據表、LCK 篩選、英雄詳情職業賽數據、無資料賽事訊息、樣本不足顯示、手機無溢出、無 console error。
- H-01／H-02：`npm run check` exit 0（134 測試）；合成 CSV 預覽：84 列 → 72 列（濾掉 LEC）→ 6 局 2 系列賽，Wukong 列為無法對應，賽事併入既有 LCK／Worlds 不重複，重複匯入全為未變。
- I-05：`npm run check` exit 0（128 測試）；Playwright 驗證艾希 16.20.1 → 16.21.1 攻擊力 61 → 59、阿璃無差異、最舊版本顯示需先同步。
- I-06：`npm run check` exit 0（124 測試）；Playwright 驗證規則切換、Enter 輸入與略過、Fearless 鎖定與原因、已禁用英雄停用、復原、最近一手選手數據、英雄池矩陣、手機無溢出、無 console error。
- E：`npm run check` exit 0（114 測試）；Playwright 驗證快速鍵、復原最後一筆（依記錄順序）、龍種更正、經濟差、第二視窗 3 秒內同步、攔截 API 後顯示過期且保留比分並自動恢復、判定勝利更新系列賽 1:1、開始第 3 局、模擬重播至終局、手機無溢出、無 console error。
- I-04：`npm run check` exit 0（100 測試）；Playwright 驗證數字鍵移動、拖放到 Tier 與英雄池、新增／改名／排序 Tier、自動儲存後重新整理保留、匯出、匯入預覽（略過不存在英雄）與錯誤檔訊息、手機無溢出、無 console error。英雄間插入的拖放以標準 HTML5 事件驗證（Playwright 模擬滑鼠拖曳在元素重新掛載時會卡住）。
- I-10：`npm run check` exit 0（84 測試）；Playwright 驗證系列賽 → 隊伍 → 選手連結、戰績與藍紅方勝率附樣本數、積分榜反白、無樣本顯示「無資料」、手機無溢出、無 console error。
- D／I-09：`npm run check` exit 0（78 測試）；匯入預覽不寫入、套用後再預覽全為未變、錯誤檔被拒；Playwright 驗證台北日期分組、進行中標示、賽事與結果切換、戰績、系列賽頁英雄連結、待定隊伍、空資料庫指引、手機無溢出、無 console error。
- C：`npm run check` exit 0（63 測試）；Playwright 以暫存資料庫驗證列表搜尋／職業篩選、詳情、16.20.1 與 16.21.1 數值不同、版本 fallback 訊息、stale 警示、空資料庫指引、手機無溢出、無 console error。
- B-01／B-02：`npm run check` exit 0；schema 約束測試（每 locale 單一 active patch、單局序號唯一、事件 client id 去重、外鍵、BO 值）與 provenance 測試。
- A-03／A-04：`npm run secrets` 掃描已追蹤檔案中的 Riot／Anthropic／OpenAI／GitHub key 與 `.env`、私鑰、資料庫檔；GitHub Actions CI 跑與 `npm run check` 相同的步驟。
- B-01／B-02：migration 2 建立來源追溯、版本化英雄／道具、賽事／隊伍／選手／名單、系列賽／單局／選手／BP／事件、Tier 表；`ProvenanceRepository` 管理來源、同步紀錄、觀測、外部 ID 映射與手動修改稽核。原始 payload 只存 hash，不保存內容。
- C 英雄／道具：Data Dragon adapter（zod 驗證、版本選擇、正規化）、`npm run sync:catalog`（失敗不動 active 版本）、`/champions`、`/champions/[slug]`、`/items`、`/items/[id]`；顯示版本、同步時間、stale 與版本 fallback；頂部列資料時間改為實際同步時間。
- D／I-09：賽事 repository、JSON 匯入（預覽 → 確認寫入、外部 ID 映射、重複與公式檢查）、`npm run demo:seed`；首頁改為賽程（Sheep 版面），`/series/[id]` 顯示比分、各局、選手與英雄；示範隊伍與選手為虛構。
- I-10：`/teams`、`/teams/[id]`、`/players/[id]`；只顯示資料能支撐的數字（局數戰績、藍紅方勝率、平均時長、英雄池），無樣本顯示「無資料」而非 0%。
- I-04 Tier 表：`/tier`，Server Actions 自動儲存（輸入以 zod 重新驗證）、鍵盤與拖放皆可操作、匯入另存新份不覆蓋。
- 時間格式改由 `formatToParts` 組字串：Node 與瀏覽器 ICU 的分隔字元不同（U+2009 vs 一般空格），直接 `format()` 會造成 client component hydration 錯誤。
- E 觀賽控制台：`/series/[id]/games/[n]` 手動記錄（快速鍵 1–4／7–0、Z 復原）、龍種更正、經濟差、判定勝利自動更新系列賽比分；系列賽頁「開始第 N 局」；第二視窗輪詢同步、斷線顯示過期且保留資料；模擬重播（自製時間軸，不寫入資料庫）。
- I-06 BP 看板：`/draft` 列表、`/series/[id]/games/[n]/draft`；規則可在第一步前切換（標準／Fearless），Fearless 鎖定同系列賽先前選過的英雄；選角評分與禁用預測尚未提供（不顯示假數字）。
- I-05：英雄詳情頁「版本變更」與前一個已同步版本比較（Data Dragon 欄位）；沒有前一版時明示需先同步。
- H-01：`npm run import:oracles` 匯入 Oracle's Elixir 格式 CSV（只讀必要欄位、缺欄位明列、LCK／LPL／Worlds 代碼在設定、英雄名稱對應與無法對應清單、BO 與縮寫推定提示）；首版賽事不論來源都併入同一 id；匯入格式 schema 移至 `src/lib/esports/`。
- H-03（部分）：`StatsService` 計算英雄出場、勝率（Wilson 區間）、禁用（只來自 BP 看板）、Presence、位置；英雄詳情「職業賽數據」與英雄列表「職業賽數據」檢視可依賽事篩選。
- H-04〜H-06：Elo 基準（只用賽前資料）、系列賽精確機率與比分分布；系列賽頁「勝率估計」、賽程比賽列勝率欄（兩隊各需 5 局以上歷史，否則不顯示）、`/predictions` 模型卡與回測。
- I-12 圖形＋數字視覺（Sheep 參考）：共用元件 `src/features/common/viz.tsx`；系列賽頁大字勝率、交手紀錄與雙方近期戰績（只看開賽前）、對局卡位置圖示；隊伍頁戰績條、藍紅方勝率條、賽事歷程；選手頁近期對局、概覽格、出賽歷程、英雄池長條；單局摘要改為圖示＋數字並排、置中經濟差條與經濟差走勢折線（`goldTimeline`）。
- H-10 賽後統計：migration 4（`game_participant` 賽後欄位、`game_team_stat`）；匯入格式加 `stats`／`teamStats`；OE 讀取 K/D/A、補刀、經濟、傷害、視野、15 分差距、物件、首殺系列與禁用（缺欄位列出、未知一律 null）；系列賽頁單局數據（擊殺、禁用、物件、經濟條、選手表、傷害分布），隊伍頁物件平均與首殺率，名單／選手 KDA、分均與 15 分差距。
- I-11 賽事頁：`/competitions` 列表（進行中標示、系列賽數、期間）；`/competitions/[id]` 總覽（依賽段列出參賽隊伍）、比賽（賽程／結果，含模型勝率）、統計（選手 KDA／DPM／CSM／GD@15／CSD@15／KP%、隊伍勝率／GD@15／首殺／首塔／小龍／幼蟲／預示者／時長、英雄選用／勝率／KDA／DPM／CSM／選手數；點欄位排序、路線篩選）、年份切換、右欄戰績。
- 名單與圖表補強（同分支，未提交，2026-11-03）：隊伍頁名單分先發／替補（同位置出場最多者為先發，其餘以 `<details>`「＋ 替補 N 位／－ 收合替補」收合）／教練列；教練由 `npm run sync:staff` 從 Leaguepedia `Players`（Role 含 Coach、未退役）寫入 `roster_membership`（role=coach，不分總教練／助教），T1 有 4 位。英雄頁前五選手卡：隊名移到 Logo 懸停、Logo 旁放場次、名稱單行截斷；勝率與 KDA 左側箭頭對同範圍此英雄全部選手的整體值（`playerBaseline`），差距小於 1 百分點／0.1 KDA 改灰色。裝備頁：合成樹欄縮為 20rem、性價比加屬性價值圓環；標題卡加屬性占比六角圖（`statCategoryShare`：物理／魔法／坦度／攻速暴擊／急速跑速／續航，依金幣價值加權），使用統計寬螢幕排成一列 6 格。
- API 金鑰設定頁 `/settings/api-keys`（ADR-018）：輸入／更換／移除 Riot 與 Anthropic key，只顯示末 4 碼；Riot key 可選伺服器測試連線（平台狀態端點）並記錄最近驗證結果；存在 `data/local-secrets.json`（0600），`.env` 優先；只接受本機存取。
- 顯示名稱規則：選手用遊戲內 ID、隊伍用英文名＋縮寫（ADR-012）。
- Gate 0 決策已確認：Next.js＋SQLite、LCK＋LPL＋世界賽、live 關閉、AI 用 Claude、Riot personal key 將申請（ADR-008、ADR-009、ADR-010、ADR-015）。
- 文件階段已完成並經審核（`docs/SPEC_REVIEW.md`）。
- 已補上分析與 AI 模組（`docs/AI_ANALYSIS.md`、ADR-006）及歷史資料本機匯入原則（ADR-007）。
- 已建立產品需求、架構、資料來源、研究、路線圖、任務、測試、決策、專案規則與 AI 交接文件。
- 已確認 Data Dragon 可作版本化靜態資料；Riot Standard APIs 適合一般玩家／對局資料，但不保證職業賽 live telemetry。
- Riot 官方職業賽 near-real-time 資料目前由 GRID 供商業用途；非商用 LDP 仍在規劃，因此此能力為 blocked。
- MVP 基線是 Data Dragon＋手動賽程／名單＋手動／模擬事件；每筆狀態標示來源、時間、可信度與 `dataMode`。

## 已知問題

- LIVE 頁窗寬 768 時整頁有橫向捲動（寬 835px），來源是記分板以外的清單項目，未處理。
- Series Ban 分路：Wiki 位置清單第一個不是主要路線（曾有 7/10 擠到中路），一律走 `seriesBanByRole`（五路推算或已確認順序）；模擬器的一維清單每 5 隻算一隊，手動增刪後可能錯位。試過一局一列上下對位，使用者決定要看前幾局時去看紀錄，已還原。
- 開發伺服器長時間執行後曾讀不到其他程序（`sync:staff`）新寫入的資料，重啟 `npm run dev` 後才出現；疑似某處留著 SQLite 讀取交易，原因未查明。資料同步後若頁面沒變，先重啟開發伺服器。
- 單排完整爬取（菁英＋宗師＋大師）KR 共約 11,000 位玩家，「昨天」約需 8 小時（2026-11-03 實測速度）；可用 `--tier challenger,grandmaster` 或 `--max-players` 縮小範圍。
- 名單紀錄：每個賽事匯入都曾以該賽事首次出場日新增未結束的名單（T1 每人 4 筆）。已改為讀取時去重複、寫入時不再新增；資料庫中舊的重複紀錄未刪除（刪資料需使用者同意）。
- 開發伺服器執行中跑 `npm run check`（內含 `next build`，與 dev 共用 `.next`）後，dev 曾持續提供舊的 CSS（2026-11-04）：停 dev、刪 `.next`、重啟即恢復。另外 `globals.css` 的修改在這個環境下不會熱更新，改了全域 CSS 要重啟 dev（必要時刪 `.next`）。dev 執行中要驗證時，可先跑 check 中 build 以外的步驟。
- Turbopack 開發快取可能保留舊模組圖（改匯出位置後出現「Export … doesn't exist」、頁面卡在「載入中…」並不斷重整，但原始碼正確）：停開發伺服器、刪除 `.next` 後重啟即恢復。
- 裝備詳細頁「屬性」面板用 Data Dragon 結構化 `stats`，缺物理致命、技能加速等新屬性，標籤也有未翻譯的英文（例如 Active、CooldownReduction）；資訊卡的屬性改讀說明文字，較完整。
- 開發時的 `SQLITE_CORRUPT` 已找到根因並修正（ADR-076）：資料庫實體檔在 `~/.lol-as/data/`，`data/app.sqlite` 是連結。還原備份不要用 `mv` 蓋掉連結；開發伺服器若印出 `[db] 資料庫實體檔在專案資料夾內` 警告，表示連結被換掉了。

- Oracle's Elixir 欄位對應依公開 CSV 常見欄位撰寫，尚未用真實檔案驗證；格式不符時會列出缺少的欄位。

- 不存在的英雄／道具頁顯示 404 內容但 HTTP 狀態為 200（串流已開始，Next 限制；頁面含 noindex）。
- 雲端開發環境無法連線 Data Dragon，真實同步只在本機或放行網域後驗證。

- 未確認 GRID 對個人／非商用作品集的資格、費用、合約、區域與開放時程。
- 未用合法 Riot key 實測 Match-v5／Spectator-v5；文件只記錄官方契約，不宣稱特定帳號或職業賽覆蓋。
- 魚丸工具只可確認公開單排帳號追蹤方向；缺少公開 URL、完整功能、資料源與授權規格。
- Gate 0 尚餘 G0-04（demo fixture 自製資料與授權聲明），可與 Epic A 並行。
- 雲端開發環境的網路政策目前封鎖 `ddragon.leagueoflegends.com`；C-01／C-02 實測需放行該網域或改在本機執行。

## 試過但放棄的做法與原因

- 未採 LoL Esports 未文件化端點／爬蟲作核心資料（賽程、賽果仍以 Leaguepedia 為準）：缺少受支援契約與 SLA。例外是延遲比分的顯示覆蓋（ADR-034）。舊的 `esports-api.lolesports.com/persisted/gw` 沒有金鑰回 403，未使用。
- 未把 Riot Spectator-v5 當職業賽 live feed：官方未承諾該覆蓋。
- 未以微服務或桌面 App 作預設：尚無足以抵銷維運與打包成本的需求證據。

## 關鍵檔案

- `README.md`：入口與現階段結論。
- `docs/PRD.md`：目標、情境、範圍與待決事項。
- `docs/ARCHITECTURE.md`：模組、資料模型、API、同步與暫定技術方案。
- `docs/DATA_SOURCES.md`／`docs/RESEARCH_SOURCES.md`：採用判斷與來源證據。
- `docs/TASKS.md`／`docs/TESTING.md`：實作順序與驗收。
- `DECISIONS.md`：append-only 決策；ADR-008（Next.js＋SQLite）、ADR-009（live 關閉、Claude）、ADR-010（LCK＋LPL＋世界賽）已接受。
- `docs/AI_ANALYSIS.md`：勝率、BP、AI 分析師設計。
- `docs/SPEC_REVIEW.md`：規格審核與修正紀錄。
- `docs/UI_DESIGN.md`：UI 規劃 v0.3——外框與一般頁面參考 Sheep 截圖、分析頁參考魚丸工具截圖，簡潔為主（ADR-013、ADR-014）；Epic I 為觀賽 UI 任務。

## 注意事項

- 不得以換 DNS、VPN、改連未封鎖子網域等方式繞過司法封鎖的網域（ADR-037）。
- 不得把 Riot 玩家 API、網站內部端點或第三方頁面描述成官方職業賽即時 API；GPR 排行是公開網頁擷取，不是官方 API（ADR-029）。
- UI 必須區分 `live`、`delayed`、`manual`、`simulated`、`historical`；未知延遲不可填 0。
- 延遲比分只在顯示時覆蓋（`SeriesView.live`），資料庫裡同一場仍是「未開始」直到 Leaguepedia 同步；看到兩邊不同是刻意的。lolesports 查詢失效時頁面照常顯示原資料，伺服器 log 會出現「LoL Esports 延遲比分取得失敗」。
- personal key 不可支撐公開服務；公開部署是需重新查政策與授權的獨立階段。

- Tier 頁分成「系統／自訂」兩個分頁（ADR-052）：系統依職業賽 BP 率與調整後勝率自動分級，可篩賽事、年份、版本，可「以此為起點」建立自訂表。

## 下一步

0. **自動存畫面與自評實測**：下一場比賽開 `/live` 分享轉播 → 預期 `data/captures/<賽事>-g<局>/` 陸續出現 PNG＋JSON，選完後有 `summary.json`，中間顯示百分比自評 → 沒有檔案先看控制列存檔圖示的懸停訊息（ADR-138）。Analysis 頁 `Prediction Hit` 的 Live 會多一筆；學辨識仍要用 `npm run learn:bp-refs` 指定答案。
0. **選手單排一排（未開始，待使用者決定）**：金鑰已恢復，帳號可解析，但世界賽期間近 7 天全部 0 場（見 `docs/DATA_SOURCES.md` §單排帳號對應）。存 Riot ID 要先修訂 ADR-026 第 2 點。
0. **即時分析實測**：TES vs iG（台北 11/04 06:00）開打後開 `/live` → 預期約 1 分鐘內出現局內數據、每 15 秒更新 → 沒出現時先看開發伺服器 log 與 `/api/v1/live/<賽事 ID>` 的回應。
0. **延遲比分實測**：世界賽八強 TES vs iG（台北 11/04 06:00）開打後開首頁或 `/teams/lp-team-top-esports` → 預期比分約 2 分鐘內出現並標「延遲」→ 沒出現時先看開發伺服器 log 是否有「LoL Esports 延遲比分取得失敗」，再用 `discoverQueryHash` 確認查詢 ID。
0. **下一步**：(1) 使用者確認畫面 → 提交 UI（I-14〜I-18）與 Leaguepedia 匯入（F-03）兩個 PR（`api-key-service`、`competitions/[id]/page.tsx`、`competition-service` 兩邊都有改，拆分時注意）→ (2) 重新匯入指令：`npm run import:leaguepedia -- --competition <lck|lpl|worlds> --page "<頁名>" --exclude Showmatch --confirm`（頁名：`LCK/2026 Season`、`LPL/2026 Season`、`2026 Season World Championship`）；匯入有變更的資料前先停開發伺服器 → (3) 若要保留舊 Tier 表，可從備份資料庫匯出後在 `/tier` 匯入。
0. **I-14 收尾**：使用者確認畫面後提交 `feat/ui-icons` 並開 PR。後續 Sheep 參考項目（皆需先確認範圍）：選手頁雷達圖（KDA、CS/m、GPM、DMG/m、KP、GD15 等，需定義百分位基準）、賽事總覽對戰樹狀圖（需 bracket 資料結構）、首頁左欄依「進行中／即將開始」分組並顯示目前賽段、隊伍頁大數字統計格。
0. **使用者**：在本機開 `http://localhost:3200/settings/api-keys` 輸入 Riot key 並按「測試連線」；回報結果（成功或錯誤訊息即可，**不要貼金鑰**）。
1. **H-08／H-09 AI 分析師**：`LLMProvider` 介面（Claude 預設，ADR-009）、白名單工具、回答數字檢查、問答頁；實測需使用者在本機 `.env` 設定 `ANTHROPIC_API_KEY`。
2. **種子序（ADR-042）**：已接上，/live 頁首隊名下方顯示「LPL #3」；資料在 `data/team-seeds.json`，每次 `import:leaguepedia -- --confirm` 更新。
2b. **F-05 盤口**：台灣運彩手動輸入（ADR-039）待使用者決定是否實作；Polymarket 已串接（`MARKET_ODDS=on`，使用者已於本機開啟）：/live 頁首市場列、右欄嵌入框與市場勝率卡都只在 API 找到開放中的市場時顯示，比賽結束即隱藏；自動比對允許隊名前綴相符（Gen.G ↔ Gen.G Esports）。2026-11-04 實測 GEN vs LYON 正常（ADR-037）。外部來源連不上時保留上一筆成功資料（ADR-043、AGENTS.md 規則 10）：Polymarket 與 lolesports 賽程寫快照到 `data/cache/polymarket/active.json`、`data/cache/lolesports/events-*.json`，沿用時懸停標示取得時間；局內數據失敗時沿用上次畫面；官方嵌入已移除，改為自製走勢圖（ADR-044，價格歷史有快照）。嗶哩嗶哩預測（ADR-045，快照依場次累積、開賽後標已截止）；Polymarket 盤口與走勢、Kalshi（ADR-050）、Pinnacle 賠率（OddsPapi，需使用者的 `ODDSPAPI_KEY`，每月最多 200 次請求，ADR-051）、B 站預測已合成右欄最上方的 `prediction-card.tsx`，頁首只留 Elo（ADR-049）；虎撲評分卡（ADR-046、047，`hupu-score-card.tsx`，比賽 ID 依序探測、全場分數依人數加權為近似值、紅藍分數、點選手看 Leaguepedia 定裝照、這局英雄、星等分布、各局與 20 則最亮回覆；ADR-048）放在最下方；虎撲 App 沒有預測勝率（賽前只有「前瞻」：近期交鋒與近 5 場戰績，2026-11-04 使用者確認），不串接；虎牙不串接。

## 驗證方式

- 模型分析強化：新增測試（對戰背景只用開賽前資料、無歷史的中性值、系列賽回測跳過冷啟動、服務的 context／segments）；瀏覽器確認 TES vs iG 因素（Elo 1677／1681、走勢 +105／+88、今年藍方 60%／49%、近兩年交手 22:16）與預測頁分項回測表。
- 即時分析／BP 模擬：新增測試（模擬器順序、放入、交換、讀回資料清理；分析規則；單局服務的藍紅方判斷、走勢補齊、快取、未開始局、未知賽事）；用 10/31 BLG 對 HLE 實測：第 2 局 32:48、擊殺 14:3、經濟差 +14.3k、龍魂與巴龍、10 位選手出裝與參團率，第 1 局切換 41:56、19:18；第一次查看補齊走勢約 36 次請求、6 秒。瀏覽器檢查 `/bp` 職業賽順序、拖曳後下一步回到空格、重新整理後保留排列。2026-11-04 以 IG 對 TES 第 1 局實測：頁面不再等補齊走勢（最多等 1.5 秒，逾時改由面板載入）、開賽前 1 小時起自動重新整理、未手動選局時跟著進行中的局，15 秒更新一次（12:33 → 12:53）。新增「本局選角」區塊（依位置排雙方選用；來源沒有禁用與順序）與「帶進 BP」：寫入 BP 頁的選用格、已有排列時先確認，實測 IG 對 TES 10 個選用正確帶入。再加三個面板（`src/features/live/live-detail-panels.tsx`）：物件時間軸（由兩隊累計數字前後相減推算，補齊段精度約 1 分鐘）、隊伍對比（擊殺／經濟／補刀／平均等級／插眼／排眼）、選手細節（符文、技能主升、隊內傷害佔比、插排眼，懸停看攻防屬性）；實測 IG 對 TES 27 分鐘 9 件物件。來源沒有禁用、擊殺事件與傷害總量。小龍改用遊戲記分板的元素圖示（`src/features/common/dragon-icon.tsx`，CommunityDragon 固定 16.21 路徑），即時分析與比賽記分板共用；推塔、兵營、巴龍、預示者、虛空幼蟲、遠古龍也改用遊戲圖示（ADR-040，`game-icons.ts`），即時分析另列遠古龍；即時來源沒有預示者與虛空幼蟲。局結束後最上方顯示「賽後統計」（`PostGamePanel`：KDA、經濟、推塔、兵營、小龍、遠古龍、巴龍、預示者、虛空幼蟲、禁用、傷害、KP／DMG／終局對位經濟差），預示者、虛空幼蟲、禁用與傷害總量取本機已匯入的 Leaguepedia 賽後資料（依系列賽對應），沒有時顯示「—」；IG 對 TES 第 1 局數字與轉播畫面一致。比分區也加了預示者、虛空幼蟲兩列（同樣只在匯入後有數字）。全站「先鋒」統一改回「預示者」。小龍列改為共用 `DragonStrip`（固定列高對齊；滿四條接遊戲內龍魂圖示 `dragonsoulicon<元素>.png`，元素取第 4 條元素龍；原圖四角為不透明深色，以 clip-path 裁成菱形）。物件數字放在與圖示同寬的格子置中，數字與小龍圖示中心對齊。禁用：即時來源沒有，「本局選角」與賽後統計都先顯示 5 個空位，匯入 Leaguepedia 後補上。即時分析上色收斂（UI_DESIGN 原則 16）：雙方數字只有領先方白色加粗、落後轉灰，比例條滿寬、只有領先段用半透明隊伍色（`leadTone`／`LeadBar`；試過置中延伸的短條與緊湊版面，使用者認為不如原版面，問題在配色），局勢分析只有隊名上色（`TeamText`）。系列賽比分改白色；選手對位左右鏡像對稱（右側整段反向排列）、隔列淡底色、數字亮單位暗（`Stat`）。livestats details 某次請求失敗時沿用上一次成功的資料（`lastDetails`），避免出裝、符文整欄閃空（有測試）。ADR-041：`game_participant.spells_json`（遷移 v8，已套用到本機資料庫，套用前備份 `data/backups/app-before-adr041.sqlite`）；Leaguepedia 匯入多取 `SummonerSpells` 轉 Data Dragon key（試跑確認欄位可取、名稱全對上），尚未正式匯入，下次 `--confirm` 匯入會重寫所有對局選手資料而補上；即時分析「選手細節」每人兩格召喚師技能，未匯入時為空位。選手對位：補刀、經濟、參團、傷害在同隊五人中最高者標暗黃色（`text-warn`，兩隊分別計算，`teamBest`）。即時來源沒有魔力與經驗值（只有等級與血量）。選手細節的傷害佔比、插眼、排眼與賽後傷害也標同隊最高暗黃色；賽後傷害條改鏡像（`ShareBar`）。UI_DESIGN 新增原則 17「雙方數據鏡像呈現」。經濟差只顯示數字（說明懸停）；局勢分析的重點數字與選手名以 `LiveNote.emphasis` 標暗黃色；賽後「選手關鍵數據」KDA（(擊殺＋助攻)／死亡）、參團、傷害、對位經濟差（只標正值）同隊最高暗黃色。傷轉：選手對位與選手細節顯示隊內傷轉比（`teamConversion`＝隊內傷害佔比 ÷ 隊內經濟佔比，只適合同隊比較）；賽後「選手關鍵數據」新增傷轉欄，匯入 Leaguepedia 後改為傷害 ÷ 經濟（`damagePerGold`）；同隊最高暗黃色。選手細節一列在 800px 寬下剛好放得下（圖示不縮、間距 4px），再加欄位需改版面。移除局勢分析下方「依目前數據的規則判讀」與選手細節標題；經濟走勢摘要改為三段鏡像（藍方最高領先｜最新差距（暗黃）｜紅方最高領先，`gold-diff-chart.tsx`，比賽頁同步）；物件時間軸每條軌道左側標隊名（隊伍色，不另寫藍方／紅方）。進行中局數改為 `.live-dot`（6px 綠點＋外擴光環）。新增五路對位雷達（`lane-radar.tsx`、`laneRadars`：傷轉、參團、經濟、死亡、補刀、傷害，各軸以全場十人最大值為外圈；即時來源沒有承傷，以經濟代替）。即時分析標頭改版：賽事 Logo＋名稱、紅色 LIVE 標章（`live-badge.tsx`，賽程「進行中」也改用）、兩隊大 Logo、賽前 Elo 勝率條（右側重複的賽前勝率面板已移除）；局數分頁改「Game N」，已打完的局下方小字標勝方（`LiveGameService.gameWinners`／`inferWinner`：只有一方摧毀 ≥5 座塔且 ≥1 座兵營才判定，否則不標）。Polymarket 官方嵌入（使用者決定放置；ADR-017 已刪除「不放下注或市場連結」）：`src/features/live/market-embed.tsx`，放在右欄（寬螢幕約 288px，比小工具的 400px 窄），iframe 以 `clip-path` 裁圓角去白角；資料來源面板改為標題旁「延遲」圖示＋懸停說明（dataMode 仍可見）；市場代稱以 `data/market-links.json`（不提交）手動對照，鍵為 lolesports 賽事 ID 或本機系列賽 ID（`marketSlugFor`），沒有對照就不顯示；本機伺服器不向 Polymarket 連線。進行中標示全站改紅色（比賽列左線、狀態圖示、`.glow-live`、賽事清單）；首頁與賽事頁的賽事清單改用賽事 Logo；對位雷達移到選手對位上方，選手名縮小並排在左下角；UI_DESIGN 新增原則 18（優先用遊戲內與官方 Logo／圖示）。賽程頁「結果」分頁改名「已結束」；首頁賽事篩選列加賽事 Logo（全部用格狀圖示）；比賽列的賽事名稱改為 Logo（懸停顯示全名）。即時分析各面板隊名前加隊伍 Logo（`LiveTeamState.image`、`team-logo.tsx`）；雷達圖路線圖示調亮，各軸較佳一方頂點暗黃（死亡以少為佳）。賽後統計改版：物件改為每隊一行「圖示＋數字」（`ObjectiveLine`，紅方鏡像），選手數據改為藍紅兩張分隊表（`TeamTable`：英雄＋選手、KDA、經濟、參團、傷害＋長條、傷轉、GD、出裝，同隊最高暗黃），取代原本的傷害佔比與選手關鍵數據兩塊。右欄嵌入框下方新增「各局擊殺」（`series-kills.tsx`，`LiveGameService.gameSummaries`：已打完的局取最後一筆的兩隊擊殺並記住，進行中取單局資料）；對位雷達、選手對位、選手細節上方加隊伍列（`TeamHeader`），經濟走勢圖例加隊伍 Logo。隊名改白色（只有經濟走勢圖例、隊伍對比、雷達圖保留藍紅當圖例）；賽後分隊表頭在藍方／紅方左邊標「勝者」，勝方優先用匯入資料、否則用即時推斷。即時分析標頭賽前勝率下方新增 Polymarket 市場勝率（使用者決定開放；`MarketService.forLiveEvent`，有 market-links.json 代稱就直接用，否則依開賽 3 小時內＋兩隊名稱對應，勝率依 lolesports 隊伍順序；需使用者自行設 `MARKET_ODDS=on`，代理未開啟、未實際連線驗證）。
- 延遲比分：`npm run check` exit 0（316 測試，新增 11 項：解析、不送金鑰、查詢 ID 失效重新找、時間＋隊伍對應含 TL／TLAW 與順序相反、本機已結束不覆蓋、快取 60 秒、失敗退回並暫停 5 分鐘）；實際查詢 lolesports，10/30–10/31 世界賽 5 場全部對上且比分與本機一致；暫時用假回應（TES 1:0 iG、第 2 局）在瀏覽器確認隊伍頁卡片、系列賽頁、首頁賽程列，檢查後已移除假回應。尚未在真實比賽進行中驗證。
- 版面調整：`npm run check` exit 0（271 測試）；瀏覽器確認阿卡莉頁懸停說明在上方且不被切掉、上市日期「2010 / 05 / 11」、選手前五名（Karis／Knight／Tang／Faker／Creme）；法師之靴職業賽與單排的 6 格位置一致、價格在標題卡。
- 裝備頁／趨勢：`npm run check` exit 0（269 測試）；菁英昨天 299 場升級為細節版本 2（899 次請求、18.7 分鐘）；盧登回音單排：通常第 2 件（46.9%／51.9%）、約 12 分鐘、順位選擇率 1.5%、勝率差 −1.7、23 隻英雄購買；阿璃、凱莎、阿祈爾等職業賽頁皆顯示趨勢（依時間切分），奧莉安娜、藍寶用版本比較。完整（菁英＋宗師＋大師）爬取在背景進行，紀錄在 scratchpad `soloq-full.log`。
- ADR-027：`npm run check` exit 0（264 測試）；瀏覽器確認阿卡莉職業賽 Tier B · 67、#7 中路、勝率 49.7% ▼15.0（版本比較）、藍 52.5%／紅 46.2%、參團 59.6%、傷害 22.7%、經濟 21.3%、時長三段勝率；單排出裝區待爬取完成後驗證。
- 英雄頁職業賽／出裝／圖片：`npm run check` exit 0（251 測試）；瀏覽器確認阿卡莉（常看 1,378 局）勝率 49.7%（72／145，紅）、禁用 26.7%、BP 37.2%、中路 142、五角圖、8 件常用裝備、剋星／克制／常見對手附場次；`sync:media` 下載隊伍 Logo 61 張、選手照片 409／420 張（3.1 MB，WebP），T1 頁 Logo 與名單照片、Faker 頁照片正常；路由以 `../` 讀檔回 404。
- 峽谷商店篩選：`npm run check` exit 0（241 測試）；同步前備份 `data/backups/app-20261103-before-shop-filter.sqlite`；裝備頁 214 → 208 件（起始 14 → 10、史詩 45 → 44、消耗品少帽帽果汁），搜尋保衛者、帽帽果汁、破碎的護腕皆無結果。
- F-06 英雄頁：`npm run check` exit 0（237 測試）；瀏覽器確認阿璃 Q 顯示 40/65/90/115/140 (+50% AP)、W（冷卻已改）顯示未顯示提示；等級 1→18 生命 590→2358、攻擊力 53→104（Wiki 20 級值 2635.16／112 可由同公式算出）；資料表依上市日期排序、新英雄排最後；375px 兩頁無水平溢出。
- F-06：`npm run check` exit 0（231 測試）；`npm run sync:wiki` 下載裝備 320 件；瀏覽器確認瀆神九頭蛇被動顯示 40% AD (melee) / 20% AD (ranged)、主動 80% AD；保衛者號角效果數不符時另列 Undaunted；槍銅護脛（價格不一致）不顯示係數；詳細頁同樣顯示。
- I-20：`npm run check` exit 0（223 測試）；同步前備份 `data/backups/app-20261103-before-item-markup.sqlite`，同步後 integrity_check ok；瀏覽器確認瀆神九頭蛇分出被動「劈砍」與主動「異端劈砍」、物理傷害橘色；多蘭之盾治療綠、物理橘；詳細頁無原始標記；英雄頁無「資料版本」；右上角 `v16.21`；各頁 HTTP 200。
- I-19：`npm run check` exit 0（220 測試）；瀏覽器確認 214 件分 7 段、懸停資訊卡（月之石再生裝置在右、帝王命令靠右緣翻左）、暴擊篩選剩 17 件、375px 無溢出、無 console error。注意：開發伺服器 HMR 斷線後舊分頁會卡在舊版本（按鈕無反應），重新開分頁即可。
- F-03：`npm run check` exit 0（214 測試）；實際匯入 Worlds／LCK／LPL 後瀏覽器確認賽事列表（188/188、249/249、39/46 進行中）、LCK 總覽 6 個大階段分組、Worlds 對戰樹（八強→四強→決賽）、統計紅綠配色、選手雷達（Canyon P98）、Elo 多線圖；各頁 HTTP 200、伺服器無 SQLITE_CORRUPT。
- I-16：`npm run check` exit 0（194 測試）；瀏覽器確認 Logo、主選單圖示發光與向下提示「BP 看板」、焦點框 1px 內縮（outline-offset -1px）、賽事統計與英雄頁圖示切換；375px 頂部列與頁面皆無溢出。
- I-15：`npm run check` exit 0（194 測試；新增百分位、雷達、Elo 走勢、對戰樹、選手雷達服務測試）；瀏覽器確認雷達、曲線（含持平虛線）、對戰樹、分佈帶、懸停提示「打野」；6 個圖表頁在 375px 無水平溢出；修正 SVG `<title>` 多段文字造成的 hydration 錯誤。
- I-14：`npm run check` exit 0（186 測試，新增 `completedCount` 斷言）；瀏覽器檢查首頁、賽事列表、賽事比賽分頁、英雄頁、BP 列表；375px 寬無水平溢出、對戰列隊伍縮寫可讀；重新載入後無 console error。

- API 金鑰頁：`npm run check` exit 0；新增測試 10 項（遮罩、0600、`.env` 優先、格式驗證、不可覆寫 `.env`、測試連線帶 header 且結果不含金鑰、網路錯誤不丟例外、移除、本機判斷、狀態碼說明）＋邊界規則 3 項；Playwright 實測格式錯誤提示、儲存後頁面不含完整金鑰、測試連線（此雲端環境封鎖 Riot 網域，顯示「無法連線」）、移除；伺服器 log 不含金鑰；非本機 Host 只顯示提示；檔案權限 `-rw-------`。

- I-11：`npm run check` exit 0（173 測試，新增賽事服務 6 項：列表順序與年份、未知賽事與年份回退、賽段分組與賽程／結果、選手參團率與分均、隊伍物件、英雄選用與選手數）；Playwright 1440／390px 檢查列表、總覽、比賽、三種統計（含路線篩選）無水平溢出、無 console error。

- H-10：`npm run check` exit 0；新增測試涵蓋 OE 賽後欄位讀取、缺欄位為 null 並提示、端到端寫入與讀回、KDA（含 Perfect）、平均排除未知值、傷害佔比拒絕部分資料、隊伍物件平均與首殺率、選手分均；Playwright 1440／390px 系列賽、隊伍、選手頁無水平溢出。

- I-12：`npm run check` exit 0（157 測試）；Playwright 1440／390px 檢查系列賽、隊伍、選手、單局控制台頁無水平溢出、無 console error；模擬重播播放至結束後經濟差折線、物件圖示、小龍色點正確。

- A-03／A-04：`npm run check` exit 0（35 測試）；反向測試：被追蹤檔案含假 Riot key → exit 1 並指出檔案行號；gitignored `.env` 不誤報。
- I-01：`npm run check` exit 0（31 測試）；Playwright 驗證 1440／1100／375px 版面欄位位置正確、無水平溢出、淺色＋125% 重新整理後保留、Esc 關閉設定、第一個 Tab 為跳到主要內容、無 console error／warning。
- A-02：`npm run check` exit 0（4 檔 26 測試，含 15 條邊界規則測試）。
- A-01：`npm run lint`、`npm run typecheck`（自乾淨狀態）、`npm test`（3 檔 11 測試）、`npm run build` 皆 exit 0。
- `npm start` 實測 `/api/v1/health` 回 200、schema 1/1。
- Playwright 實測首頁：桌面 1280px（深色）與手機 375px（淺色）無水平溢出、無 console error、`lang=zh-Hant-TW`。
- 尚未驗證：Data Dragon 實際連線（雲端環境網路政策封鎖該網域）。
