# 雲端部署實作計畫（方案 C：OVHcloud VPS＋Cloudflare 登入）

狀態：進行中。使用者 2026-11-30 採用方案 C；同日主機先改 AWS EC2 台北，AWS 抵用金失效後改用 OVHcloud 新加坡 VPS-2（取代 EC2）。決策紀錄見 `DECISIONS.md`。

進度：
- [x] 階段 1-1：身分判斷加上 Cloudflare Access 模式（`ACCESS_MODE=cloudflare`；`src/server/access/cf-access.ts` 驗簽，`src/proxy.ts` 驗證後放入內部標頭 `x-lolas-verified-email`，外部同名標頭一律刪除）。測試涵蓋擁有者、朋友、名單外、偽造簽章、竄改內容、過期、受眾與發行者不符；本機 Tailscale 模式實測不受影響。
- [x] 階段 1-2：名單管理：`/settings/access` 可新增、改角色、移除（Server Action，每次重新確認擁有者）；寫回 `data/access.json`（原子寫入、權限 600），有 `CF_API_TOKEN`／`CF_ACCOUNT_ID`／`CF_ACCESS_POLICY_ID` 時以 PUT 整條覆寫 Cloudflare reusable Access 政策（`src/server/providers/cloudflare/access-policy.ts`），結果記在 `data/cache/access-sync.json`，頁面可重新同步。雲端模式不能移除或降級最後一位擁有者、不能移除自己。
- [x] 階段 1-3～1-6：8 個 Claude 排程改寫成 `scripts/cron/*.sh`（共用 `lib.sh`：flock 防重疊、逐步記錄結束代碼、失敗彙總），另加 `backup-daily`、`media-pull-daily`；`npm run server:systemd -- preview|install|uninstall|status` 產生 systemd 單元（大門、正式版恢復、手動部署、10 個 timer）；`backup:db`（線上備份＋quick_check＋gzip，本機留 3 份、上傳物件儲存）、`pull:db`（Mac 下載最新快照，`--apply` 才換檔且先確認沒有程序開著資料庫）、`push:media`／`pull:media`（Mac 去背照經物件儲存給主機，官網照片不覆蓋）。物件儲存改用 Cloudflare R2（`LOLAS_S3_ENDPOINT`、`LOLAS_S3_PROFILE`）。本機實測：備份 873MB→194MB 約 30 秒，解壓後 quick_check ok、資料表數一致。
- [x] 階段 0-OVH（2026-11-30）：OVH 亞洲站帳號（CA 系統、子公司 ASIA）已下單 VPS-2。**新加坡缺貨**：公開 API `/vps/order/rule/datacenter?ovhSubsidiary=ASIA` 顯示新加坡、孟買所有 VPS 方案都缺貨，亞太只有雪梨（SYD）可訂，所以先訂**雪梨** VPS-2（US$10 未稅、按月付、不加購選項），新加坡補貨後再評估搬遷（Cloudflare 前面擋著，換主機網址不變）。主機初始化腳本 `scripts/server/bootstrap.sh` 已寫好（系統更新、Asia/Taipei、2GB swap、ufw 只開 SSH、SSH 只允許金鑰、Node 22、AWS CLI v2、cloudflared）。
- [ ] 階段 0（原始規劃）：使用者開 OVHcloud 帳號並訂 VPS-2 新加坡（Ubuntu 24.04、貼上 SSH 公鑰 `~/.ssh/id_ed25519.pub`）；Cloudflare 註冊網域、開 Zero Trust 免費方案與 R2
- [x] 管理工具（2026-11-30）：OVHcloud 命令列工具 `ovhcloud`（官方 Homebrew 版只有臨時簽章、被 macOS 擋下，改從官方原始碼 `go install github.com/ovh/ovhcloud-cli/cmd/ovhcloud@latest` 編譯到 `~/.local/bin`；帳號開好後執行 `ovhcloud login`）；官方 MCP 伺服器 `ovh-vps`（`https://mcp.ca.ovhcloud.com/mcp/v1_vps`，Claude 與 Codex 都已加入，OAuth 登入）。使用者 2026-11-30 先在 OVH 法國站註冊（EU 系統），後改在亞洲站另註冊個人帳號（CA 系統，新幣計價＋9% 消費稅），主機用亞洲帳號，CLI 與 MCP 都用 CA；法國帳號未下單、不使用。OVH 沒有官方技能，第三方技能不裝。AWS 技能（22 個 `aws-*`）與 AWS MCP 在 Claude、Codex 兩邊都已安裝。
- [x] 階段 2：主機設定（2026-11-30）：VPS `vps-a061e588.vps.ovh.ca`（雪梨 os-syd2，VPS-2，IPv4 51.161.162.139，x86_64）。OVH 寄的密碼登入失敗，經使用者同意以 `ovhcloud vps reinstall --image-id <Ubuntu 24.04> --public-ssh-key ... --do-not-send-password` 重灌並預放公鑰（不經手密碼）。`scripts/server/bootstrap.sh` 執行完成：Ubuntu 24.04.4、Asia/Taipei、2GB swap、ufw 只開 22、SSH 只允許金鑰（`sshd -T` 讀回 password／kbdinteractive／root 皆 no）、自動安全更新、Node 22.23.5、AWS CLI 2.42.7、cloudflared 2026.11.2、sqlite 3.45.1。外部驗證：密碼登入回 `Permission denied (publickey)`；掃描 22／80／443／3200～3202／3210／8080 只有 22 開放。修正：Ubuntu 24.04 ssh 為 socket 啟動，`sshd -t` 前要先建 `/run/sshd`。
- [x] 程式上主機（2026-11-30）：提交 `bd4849e` 推送 `feat/cloud-deploy`；主機產生專用金鑰 `~/.ssh/github_deploy`，經使用者同意加為 repo 唯讀 Deploy key（「lol-as-host (OVH VPS, read-only)」），clone 到 `~/lol-as`；`git push --dry-run` 確認無法推送。不需要時到 GitHub repo Settings → Deploy keys 刪除。
- [x] 階段 3（2026-11-30）：Cloudflare 網域 `wardlight.dev`、Zero Trust team `powehi-c`、R2 bucket `wardlight`（APAC）。Mac→雪梨直接 scp 只有約 25～36KB/s，改經 R2 中轉（Mac 上傳 194MB 66 秒、主機下載 5 秒）。資料庫放主機 `~/.lol-as/data/app.sqlite`（`data/app.sqlite` 為連結，同 ADR-076），26 張表筆數與 Mac 快照一致、quick_check ok；`data/cache`、`imports`、`ig-share` 等打包經 R2 暫存（傳完即刪），檔案清單逐一比對一致；`access.json`、`local-secrets.json`、`.env.local` 經 SSH 傳、權限 600。R2 金鑰：Mac `aws configure --profile r2`（使用者自己輸入），程式複製到主機 `~/.aws/credentials`（600），兩邊都測過上傳下載。兩邊 `.env.local` 已加 `LOLAS_S3_*`；主機另加 `CF_ACCESS_TEAM_DOMAIN=https://powehi-c.cloudflareaccess.com`（需含 https://，程式用它比對發行者）。
- [x] 階段 4（2026-11-30）：主機 `npm ci`、`server:systemd -- install`、`systemctl start lol-as-deploy`：建置 50 秒、預熱 64 秒，大門 3200 → 正式版 3201。預熱後回應：首頁／competitions／teams／players 約 1.5 秒，rankings 0.5 秒，transfers 0.4 秒，bp 0.1 秒，champions 0.07 秒。正式版常駐約 4.3GB（8GB 機器，另有 2GB swap）。**10 個排程計時器已安裝但先停用**，等階段 5 測完資料來源、停用 Mac 排程前再 `systemctl enable --now`，避免兩邊同時寫資料。修正：`deploy:local` 在新 clone 上缺 `next-env.d.ts` 會失敗（`26527b5`）。
- [x] 階段 5（2026-11-30）：從雪梨主機探測各來源（Mac 同時對照）。正常：Leaguepedia、Liquipedia、lolesports 網站／圖片、Oracle's Elixir（Drive）、Data Dragon、CommunityDragon、Meraki、官方改版說明、Riot API（tw2、asia）、OP.GG、Bilibili、Polymarket、Kalshi、Google News（偶發一次 0 則，重試正常）、虎撲論壇（偶發連線逾時，重試正常）。虎撲行動版從雪梨連線 10～20 秒，但程式只拿它當連結。兩邊都不行（原本就如此）：X 嵌入時間軸 429、Sheep Esports 403（已改走 Google News）。**只有主機不行：PTT**（Cloudflare 對機房 IP 顯示人機驗證頁，不破解）。實跑：`sync:transfer-news` exit 0，PTT／X 失敗沿用上一份；`import:daily` exit 0（目前休賽季無待更新賽事，Leaguepedia 與 Liquipedia 查詢正常）。PTT 依使用者選 B 改由 Mac 中轉（見 `DECISIONS.md`）：Mac launchd `com.lol-as.ptt-relay` 每小時抓、上傳 R2，主機 `PTT_RELAY=1`＋排程 `ptt-pull-hourly` 拉下；主機實測轉會消息與選手搜尋都能經中轉取得 PTT。
- [ ] 階段 6～7：見下方「執行步驟」
- 未驗證（等主機與帳號）：Cloudflare API 同步、R2 上傳下載、systemd 安裝、各資料來源從機房 IP 能否存取。

## 目標與範圍

- 網站 24 小時在線，不依賴這台 Mac 開機。
- **完整版，不拿掉任何功能**。所有人都要先經過登入頁，只有你同意的人能進來。
- 你在網站裡管理誰能登入，並看得到誰在用、用了哪些頁面（`/settings/access`）。
- 作品集需求結束後，退回免費的朋友版（靜態快照放 Cloudflare Pages），刪除主機，停止付費。
- 不在範圍內：公開免登入的版本、申請 Riot production key。網站仍是你同意名單內的小型私人使用，符合 personal key 的規定。

## 架構

```
訪客瀏覽器
  └→ https://<你的網域>
       └→ Cloudflare Access 登入頁（email 驗證碼；名單外的人在這裡就被擋下）
            └→ Cloudflare Tunnel（主機主動連出，網站不對外開埠）
                 └→ OVHcloud VPS-2 雪梨（新加坡缺貨，補貨後再評估；4 vCore、8GB、75GB NVMe，Ubuntu 24.04）
                      ├ 3200 大門 front-proxy → 正式版 3201／3202 藍綠切換（deploy:local）
                      ├ SQLite＋data/cache 等（約 3GB，backups／captures 留在 Mac）
                      ├ systemd timer：每日／每週同步排程
                      └ 每日備份 → Cloudflare R2（10GB 內免費）

你的 Mac
  ├ 3210 開發伺服器＋本機大門 3200（照舊，本機最快）
  ├ git push → 主機拉取並部署
  ├ 只能在 Mac 跑的工作（教練去背 sync:coach-cutouts，用 macOS Vision）→ push:media 經 R2 給主機
  └ 需要時 pull:db 下載主機的資料庫快照
```

**資料以主機為準**。所有同步排程都在主機上跑，Mac 不再寫正式資料庫，避免兩邊各寫一份、互相衝突。排程搬上主機並觀察無誤後，才停用 Mac 上的 Claude 排程。

**管理主機**：SSH 只允許金鑰登入、關掉密碼與 root 登入；防火牆（ufw）只開 22 埠，網站不對外開埠（全部經 Tunnel）。穩定後可改成 SSH 也只經 Cloudflare（Access for SSH），連 22 埠都關掉。

## 主機規格與理由

- **VPS-2（4 vCore、8GB、75GB NVMe）**：本機正式版平常約 0.4GB，但峰值曾到 4.4GB（macOS 計算方式偏高），4GB 的 VPS-1 在建置（`next build`）＋正式版＋排程同時跑時可能不夠；8GB 另加 2GB swap 有足夠餘裕。
- **新加坡**：OVH 亞太只有新加坡、孟買、雪梨，新加坡離台灣最近。
- **流量**：亞太機房每月有上限（VPS-2 為 1TB，超過降速到 10Mbps；官網兩頁說法不一，以合約為準），幾位朋友使用遠低於此。
- 價格與規格以下單頁為準（2026-11-30 查官網：S$10.88／月起，未稅；無設定費、不綁約）。

## 登入與名單管理

- **登入頁**：Cloudflare Access 的 email 一次性驗證碼（One-time PIN），訪客輸入 email、收信拿驗證碼即可登入，不需要帳號或安裝軟體。免費方案上限 50 人。
- **名單只在網站內管理**：`/settings/access` 新增和移除名單、設定擁有者或朋友。存檔時用 Cloudflare API 同步更新 Access 政策（API token 只放在主機的 `.env.local`）。
- **網站端再確認一次**：每個請求都驗證 Access 附上的 JWT（`Cf-Access-Jwt-Assertion`），再依 `data/access.json` 判斷是擁有者、朋友或拒絕。沒有有效 JWT 的請求一律拒絕。
- **誰在用**：`data/cache/access-seen.json` 和 `/settings/access`，身分是 email。
- **權限**：維持 ADR-267。朋友唯讀；寫入、設定、API 金鑰只有擁有者能用。主機上擁有者一律要登入。
- **訪客模式**（2026-12-01，給面試官不用等人轉驗證碼）：Cloudflare 另加一條允許任何 email 的政策 `wardlight guests`（登入有效期 24 小時，排在名單政策之後），主機 `.env.local` 設 `ACCESS_GUESTS=1`。名單外但通過 email 驗證的人以訪客進入，權限同朋友（唯讀、不能進 /settings、/admin、不能寫入），在 `/settings/access` 標示為 Guest。關閉：在 Wardlight 應用程式拿掉 `wardlight guests` 政策（立即生效），再拿掉環境變數。名單同步只覆寫 `wardlight allowlist`，不動訪客政策。
- **登入方式**：One-time PIN＋Google；名單政策登入有效期 1 週。
- **邀請連結**（2026-12-01，私下寄給特定面試官，點開就能看）：`/settings/access` 的 Invites 區塊產生 24 小時有效的連結 `https://demo.wardlight.dev/i/<token>`，可複製、撤銷（立即生效）。`demo.wardlight.dev` 是同一個 Tunnel 的另一條路由，**不掛 Access**；網站在 Proxy 驗證連結、發簽章 cookie（到期＝連結到期），之後以訪客唯讀。主機 `.env.local` 設 `INVITE_BASE_URL=https://demo.wardlight.dev`；連結存在 `data/cache/invites.json`、簽章金鑰 `data/cache/invite-secret`（皆 600）。關閉：拿掉 Tunnel 的 demo 路由或環境變數。連結本身就是憑證，不放履歷或公開處。

## 執行步驟

| 階段 | 內容 | 誰做 | 驗證 |
|---|---|---|---|
| 0 | OVHcloud 開帳號、訂 VPS-2 新加坡（Ubuntu 24.04、SSH 公鑰）；Cloudflare 註冊網域、開 Zero Trust 免費方案與 R2 | 你（建立帳號與付款） | 我能用 SSH 金鑰登入主機 |
| 1 | 程式改動，在 Mac 上測試 | 我 | ✅ 已完成：tsc、lint、全部測試 |
| 2 | 主機設定：建立一般使用者、SSH 只允許金鑰、關 root 與密碼登入、ufw 只開 22、自動安全更新、2GB swap、時區 Asia/Taipei、Node 22、lsof、sqlite3、awscli、cloudflared | 我 | 外部掃描只看得到 22 埠；密碼登入被拒 |
| 3 | 搬資料：資料庫快照、`data/cache`、`imports`、`ig-share`、`data/access.json`、`.env.local`（經 SSH 加密傳輸，不進 git）；R2 金鑰放 `~/.aws/credentials`（權限 600） | 我 | 主機上資料筆數和 Mac 一致；`backup:db` 上傳 R2 成功 |
| 4 | 部署：git clone → `npm ci` → `npm run server:systemd -- install` → `sudo systemctl start lol-as-deploy` | 我 | 主機上各頁 200、量測載入時間 |
| 5 | 逐一測試資料來源能不能從機房 IP 存取（Leaguepedia、lolesports、Oracle's Elixir、Riot API、OP.GG、PTT、Google News、Polymarket、虎撲等） | 我 | 每個來源記錄結果；不行的留在 Mac 跑 |
| 6 | 開 Tunnel 與 Access、設定登入頁與名單 | 我設定，你用自己的 email 測登入 | 擁有者、朋友、名單外三種帳號實測 |
| 7 | 排程上線並觀察 3 天，確認每日同步與備份都成功，再停用 Mac 上的 Claude 排程 | 我 | 排程記錄、R2 上的備份檔 |

## 費用

| 項目 | 每月 |
|---|---|
| OVHcloud VPS-2 新加坡 | S$10.88＋新加坡消費稅，約 9 美元（依匯率） |
| Cloudflare Tunnel、Access（50 人內）、R2（10GB 內） | 免費 |
| 網域 | 每年約 10 美元 |

## 主機上的操作速查（階段 4 之後適用）

| 要做的事 | 指令 |
|---|---|
| 部署新版 | `git pull && sudo systemctl start lol-as-deploy` |
| 看服務與下次排程 | `npm run server:systemd -- status` |
| 看今天的排程記錄 | `journalctl -u 'lol-as-cron@*' --since today` |
| 手動跑某個排程 | `sudo systemctl start lol-as-cron@import-daily` |
| 公開轉會頁要跟著更新 | `.env.local` 加 `TRANSFERS_PUBLIC_DEPLOY=1` 與 `CLOUDFLARE_API_TOKEN` |
| 補抓單排並送上主機 | Mac 每天 01:00 自動執行（`npm run autostart -- install soloq`，ADR-520）；手動：`npm run update:soloq`（只重送：`npm run push:soloq`；`.env.local` 要有 `LOLAS_HOST`，ADR-519） |
| Mac 拿主機最新資料 | `npm run pull:db`（確認後停掉 3210 與正式版，再 `npm run pull:db -- --apply`） |
| Mac 產生教練去背照給主機 | `npm run sync:coach-cutouts && npm run push:media` |
| PTT 中轉（Mac 每小時自動） | Mac：`npm run ptt:relay`；主機：`npm run ptt:pull`；主機看待抓：`data/cache/ptt-relay/wanted.json` |

主機的 `.env.local` 需要：`ACCESS_MODE=cloudflare`、`CF_ACCESS_TEAM_DOMAIN`、`CF_ACCESS_AUD`、`CF_API_TOKEN`、`CF_ACCOUNT_ID`、`CF_ACCESS_POLICY_ID`、`LOLAS_S3_BUCKET`、`LOLAS_S3_ENDPOINT`、`LOLAS_S3_PROFILE`、Riot 等 API 金鑰。安裝依賴要用 `npm ci`（含開發依賴，排程用 tsx）。R2 桶要設 `db/` 前綴 14 天到期的生命週期規則。Mac 要用 `pull:db`／`push:media` 時，`.env.local` 與 `~/.aws/credentials` 也要有同樣的 R2 設定。

## 回退與退場

- **任何階段失敗**：Mac 上的本機架構完全不受影響，照常可用。網域只是指向 Tunnel，關掉 Tunnel 網站就下線，沒有其他副作用。
- **作品集需求結束**：用 `export:transfers` 同一套方式匯出唯讀頁面到 Cloudflare Pages（免費），資料庫最後一份快照下載回 Mac，再退訂 VPS、清空 R2（刪除前列出清單給你確認）。

## AWS 帳號現況（不再用於主機）

- cielo-admin（IAM Identity Center＋MFA，本機 `aws sso login`）與預算警示 `monthly-usage-before-credits` 保留，不收費。
- 帳號因啟用 Identity Center 時建立 Organizations 而升級為付費方案，免費方案抵用金已歸零（見 `DECISIONS.md`）。
- 為 EC2 建的 S3 桶 `lol-as-data-417731044367`、IAM 角色 `lol-as-host`、安全群組 `sg-0dd599fd09e353bc2` 已用不到，經使用者確認後刪除。

## 已決定

1. **主機**：OVHcloud VPS-2 新加坡（使用者 2026-11-30「採用 OVH VPS-2」；取代 AWS EC2 台北）。
2. **網域名稱**：`wardlight.dev`（使用者 2026-11-30 在 Cloudflare Registrar 購買；守衛照亮視野＝數據提供視野，避開 Riot 商標字）。Zero Trust team name 為 `powehi-c`（登入頁 `powehi-c.cloudflareaccess.com`；整個 Cloudflare 帳號共用，刻意不綁專案名，電子衣櫥等其他專案也走同一入口）。R2 bucket `wardlight`（APAC）。
3. **主機管理**：SSH 只允許金鑰登入，ufw 只開 22；穩定後再改成只經 Cloudflare。
4. **備份與資料互通**：Cloudflare R2（S3 相容，`aws` 指令加端點），取代 AWS S3。
