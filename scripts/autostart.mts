/**
 * 開機自動啟動（macOS launchd，使用者 2026-11-30「設定自動啟動」）。
 *
 *   npm run autostart -- install     # 寫入 ~/Library/LaunchAgents 並載入（會先停掉手動啟動的 3200／3210）
 *   npm run autostart -- install ptt-relay   # 只安裝某一個（不動大門與開發伺服器）
 *   npm run autostart -- uninstall   # 卸載並刪除
 *   npm run autostart -- status      # 看各服務的狀態
 *
 * 三個使用者層級的 LaunchAgent（登入後執行，不需要管理員權限）：
 * - com.lol-as.front：大門 3200（scripts/front-proxy.mjs），當掉自動重開（KeepAlive）。
 * - com.lol-as.dev：開發伺服器 3210（npm run dev），不自動重開，手動重啟流程見 AGENTS.md 第 12 條。
 * - com.lol-as.prod：開機時執行 `deploy:local --resume`，沿用上次上線的建置啟動正式版（不重建）；
 *   AbandonProcessGroup 讓啟動的 next start 在這個工作結束後繼續執行。
 * - com.lol-as.ptt-relay：每小時 5 分執行 `ptt:relay`，抓 PTT 經 R2 交給雲端主機（PTT 擋機房 IP；沒設 R2 時直接結束）。
 * - com.lol-as.soloq：每天 01:00 執行 `update:soloq -- 3d`，補抓單排並送上雲端（ADR-520；已有更新在跑時略過）。
 * 記錄檔在 data/cache/deploy/launchd-*.log。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const AGENTS_DIR = path.join(os.homedir(), "Library", "LaunchAgents");
const LOG_DIR = path.join(ROOT, "data", "cache", "deploy");
const UID = process.getuid?.() ?? 501;
const BIN = "/opt/homebrew/bin";

interface Job {
  label: string;
  args: string[];
  keepAlive: boolean;
  abandonGroup?: boolean;
  /** 安裝前要先停掉的手動行程所在的埠。 */
  port?: number;
  /** 定時執行（launchd StartCalendarInterval）；有設就不在載入時立刻執行。 */
  calendar?: { Minute: number; Hour?: number };
}

const JOBS: Job[] = [
  {
    label: "com.lol-as.front",
    args: [`${BIN}/node`, "scripts/front-proxy.mjs"],
    keepAlive: true,
    port: 3200,
  },
  { label: "com.lol-as.dev", args: [`${BIN}/npm`, "run", "dev"], keepAlive: false, port: 3210 },
  {
    label: "com.lol-as.prod",
    args: [`${BIN}/npm`, "run", "deploy:local", "--", "--resume"],
    keepAlive: false,
    abandonGroup: true,
  },
  {
    label: "com.lol-as.ptt-relay",
    args: [`${BIN}/npm`, "run", "ptt:relay"],
    keepAlive: false,
    calendar: { Minute: 5 },
  },
  {
    label: "com.lol-as.soloq",
    // caffeinate：執行的數小時內不讓 Mac 閒置睡眠。
    args: ["/usr/bin/caffeinate", "-i", "/bin/bash", "scripts/update-soloq.sh", "3d"],
    keepAlive: false,
    calendar: { Hour: 1, Minute: 0 },
  },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function plist(job: Job): string {
  const name = job.label.replace("com.lol-as.", "");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${job.label}</string>
  <key>ProgramArguments</key>
  <array>
${job.args.map((a) => `    <string>${esc(a)}</string>`).join("\n")}
  </array>
  <key>WorkingDirectory</key><string>${esc(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${BIN}:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>${esc(os.homedir())}</string>
  </dict>
  <key>RunAtLoad</key>${job.calendar ? "<false/>" : "<true/>"}
  ${
    job.calendar
      ? `<key>StartCalendarInterval</key><dict>${Object.entries(job.calendar)
          .map(([k, v]) => `<key>${k}</key><integer>${v}</integer>`)
          .join("")}</dict>`
      : ""
  }
  <key>KeepAlive</key>${job.keepAlive ? "<true/>" : "<false/>"}
  ${job.keepAlive ? "<key>ThrottleInterval</key><integer>10</integer>" : ""}
  ${job.abandonGroup ? "<key>AbandonProcessGroup</key><true/>" : ""}
  <key>StandardOutPath</key><string>${esc(path.join(LOG_DIR, `launchd-${name}.log`))}</string>
  <key>StandardErrorPath</key><string>${esc(path.join(LOG_DIR, `launchd-${name}.log`))}</string>
</dict>
</plist>
`;
}

const plistPath = (job: Job) => path.join(AGENTS_DIR, `${job.label}.plist`);
const launchctl = (...args: string[]) => spawnSync("launchctl", args, { encoding: "utf8" });

function loaded(job: Job): boolean {
  return launchctl("print", `gui/${UID}/${job.label}`).status === 0;
}

/** 停掉某個埠上手動啟動的行程（含父行程 npm），等到埠空出來。 */
function freePort(port: number) {
  const pids = spawnSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" })
    .stdout.split("\n")
    .filter(Boolean);
  for (const pid of pids) {
    const ppid = spawnSync("ps", ["-o", "ppid=", "-p", pid], { encoding: "utf8" }).stdout.trim();
    for (const p of [pid, ppid]) if (p && p !== "1") spawnSync("kill", [p]);
  }
  for (let i = 0; i < 40; i++) {
    if (spawnSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"]).status !== 0) return;
    spawnSync("sleep", ["0.5"]);
  }
}

/** 指定名稱（例如 ptt-relay）時只處理那一個。 */
function selected(name?: string): Job[] {
  if (!name) return JOBS;
  const jobs = JOBS.filter((j) => j.label === `com.lol-as.${name}`);
  if (jobs.length === 0) {
    console.error(
      `沒有 ${name}；可用：${JOBS.map((j) => j.label.replace("com.lol-as.", "")).join("、")}`,
    );
    process.exit(1);
  }
  return jobs;
}

function install(name?: string) {
  fs.mkdirSync(AGENTS_DIR, { recursive: true });
  fs.mkdirSync(LOG_DIR, { recursive: true });
  for (const job of selected(name)) {
    if (loaded(job)) launchctl("bootout", `gui/${UID}/${job.label}`);
    if (job.port) freePort(job.port);
    fs.writeFileSync(plistPath(job), plist(job));
    const r = launchctl("bootstrap", `gui/${UID}`, plistPath(job));
    console.log(`${job.label}：${r.status === 0 ? "已載入" : `載入失敗 ${r.stderr.trim()}`}`);
  }
}

function uninstall(name?: string) {
  for (const job of selected(name)) {
    if (loaded(job)) launchctl("bootout", `gui/${UID}/${job.label}`);
    fs.rmSync(plistPath(job), { force: true });
    console.log(`${job.label}：已移除`);
  }
}

function status() {
  for (const job of JOBS) {
    const r = launchctl("print", `gui/${UID}/${job.label}`);
    if (r.status !== 0) {
      console.log(`${job.label}：未載入`);
      continue;
    }
    const state = /state = (\S+)/.exec(r.stdout)?.[1] ?? "?";
    const pid = /pid = (\d+)/.exec(r.stdout)?.[1];
    const exit = /last exit code = (\S+)/.exec(r.stdout)?.[1];
    console.log(
      `${job.label}：${state}${pid ? `，pid ${pid}` : ""}${exit ? `，上次結束碼 ${exit}` : ""}`,
    );
  }
}

const cmd = process.argv[2];
const name = process.argv[3];
if (cmd === "install") install(name);
else if (cmd === "uninstall") uninstall(name);
else if (cmd === "status") status();
else {
  console.error("用法：npm run autostart -- install [名稱] | uninstall [名稱] | status");
  process.exit(1);
}
