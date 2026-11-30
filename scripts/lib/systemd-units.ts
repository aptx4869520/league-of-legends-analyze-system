/**
 * 雲端主機（Ubuntu）的 systemd 單元（雲端部署 1-4，使用者 2026-11-30）：Linux 版的 scripts/autostart.mts。
 *
 * - lol-as-front：大門 3200（scripts/front-proxy.mjs），當掉自動重開。
 * - lol-as-prod：開機時 `deploy:local --resume` 沿用上次的建置啟動正式版（不重建）。
 * - lol-as-deploy：手動部署新版 `sudo systemctl start lol-as-deploy`（完整建置＋藍綠切換）。
 *   兩者都是 oneshot＋KillMode=process：next start 在工作結束後繼續執行，下次部署也不會先被砍掉（藍綠切換才不中斷）。
 * - lol-as-cron@<工作>：執行 scripts/cron/<工作>.sh；每個工作一個 timer（時間沿用原本 Claude 排程，主機時區 Asia/Taipei）。
 *   排程降低優先權（Nice、IO idle），避免同步時拖慢網頁。
 * cloudflared 用它自己的 `cloudflared service install` 安裝，不在這裡。
 */

export interface CronJob {
  name: string;
  /** systemd OnCalendar（主機時區）。 */
  calendar: string;
  description: string;
}

export const CRON_JOBS: CronJob[] = [
  { name: "transfers-daily", calendar: "*-*-* 11:30:00", description: "轉會資料與教練、照片" },
  { name: "pro-soloq-daily", calendar: "*-*-* 12:00:00", description: "職業選手單排與段位" },
  {
    name: "import-daily",
    calendar: "*-*-* 13:00:00",
    description: "比賽結果匯入與 Oracle's Elixir",
  },
  { name: "poms-debuts-daily", calendar: "*-*-* 13:40:00", description: "POM 與出道日" },
  { name: "cups-weekly", calendar: "Mon *-*-* 14:15:00", description: "盃賽賽程與名次" },
  { name: "catalog-weekly", calendar: "Thu *-*-* 14:30:00", description: "英雄與裝備資料" },
  { name: "skins-monthly", calendar: "*-*-01 14:00:00", description: "新造型頭像與原畫" },
  {
    name: "transfer-news-hourly",
    calendar: "*-01,06,07,11,12-* *:20:00",
    description: "轉會期每小時轉會消息",
  },
  {
    name: "ptt-pull-hourly",
    calendar: "*-*-* *:10:00",
    description: "PTT 中轉（Mac 抓、經 R2 給主機）",
  },
  { name: "backup-daily", calendar: "*-*-* 04:30:00", description: "資料庫備份到 S3" },
  {
    name: "media-pull-daily",
    calendar: "*-*-* 05:00:00",
    description: "合併 Mac 上傳的教練去背照",
  },
];

export interface UnitOptions {
  root: string;
  user: string;
  /** node 與 npm 所在目錄（NodeSource 安裝在 /usr/bin）。 */
  binDir: string;
}

const PATH = (o: UnitOptions) => `${o.binDir}:/usr/local/bin:/usr/bin:/bin`;

function common(o: UnitOptions): string {
  return [
    `User=${o.user}`,
    `WorkingDirectory=${o.root}`,
    `Environment=PATH=${PATH(o)}`,
    `Environment=NODE_ENV=production`,
    // .env.local 由 Next 與腳本自己讀；這裡再讀一次給 shell 判斷用（例如 TRANSFERS_PUBLIC_DEPLOY）。
    `EnvironmentFile=-${o.root}/.env.local`,
  ].join("\n");
}

/** 產生所有單元檔：檔名 → 內容。 */
export function renderUnits(o: UnitOptions): Record<string, string> {
  const units: Record<string, string> = {};
  units["lol-as-front.service"] = `[Unit]
Description=LoL A.S 大門 3200（front-proxy）
After=network-online.target
Wants=network-online.target

[Service]
${common(o)}
ExecStart=${o.binDir}/node scripts/front-proxy.mjs
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
`;
  const oneshot = (desc: string, args: string, wanted: boolean) => `[Unit]
Description=${desc}
After=network-online.target lol-as-front.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=no
${common(o)}
ExecStart=${o.binDir}/npm run deploy:local -- ${args}
KillMode=process
TimeoutStartSec=30min
${wanted ? "\n[Install]\nWantedBy=multi-user.target\n" : ""}`;
  units["lol-as-prod.service"] = oneshot(
    "LoL A.S 正式版開機恢復（沿用上次建置）",
    "--resume",
    true,
  );
  units["lol-as-deploy.service"] = oneshot("LoL A.S 部署新版（建置＋藍綠切換）", "", false).replace(
    "deploy:local -- \n",
    "deploy:local\n",
  );
  units["lol-as-cron@.service"] = `[Unit]
Description=LoL A.S 排程 %i
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
${common(o)}
ExecStart=/bin/bash ${o.root}/scripts/cron/%i.sh
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=3h
`;
  for (const job of CRON_JOBS) {
    units[`lol-as-cron-${job.name}.timer`] = `[Unit]
Description=LoL A.S 排程：${job.description}

[Timer]
OnCalendar=${job.calendar}
Unit=lol-as-cron@${job.name}.service
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
`;
  }
  return units;
}

/** 安裝後要啟用（並立即啟動）的單元。lol-as-deploy 只手動觸發，不啟用。 */
export function unitsToEnable(): string[] {
  return [
    "lol-as-front.service",
    "lol-as-prod.service",
    ...CRON_JOBS.map((j) => `lol-as-cron-${j.name}.timer`),
  ];
}
