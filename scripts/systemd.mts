/**
 * 雲端主機（Ubuntu）的常駐服務與排程（雲端部署 1-4，使用者 2026-11-30）。macOS 用 scripts/autostart.mts。
 *
 *   npm run server:systemd -- preview              # 印出所有單元檔內容（任何系統都能跑，不改任何東西）
 *   npm run server:systemd -- install [--user u]   # 寫入 /etc/systemd/system 並啟用（會呼叫 sudo）
 *   npm run server:systemd -- uninstall            # 停用並刪除
 *   npm run server:systemd -- status               # 服務狀態與下次排程時間
 *
 * 部署新版：sudo systemctl start lol-as-deploy；看排程記錄：journalctl -u 'lol-as-cron@*' --since today。
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { renderUnits, unitsToEnable } from "./lib/systemd-units";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { user: { type: "string" }, "bin-dir": { type: "string" } },
});
const cmd = positionals[0];
const ROOT = process.cwd();
const UNIT_DIR = "/etc/systemd/system";
const opts = {
  root: ROOT,
  user: values.user ?? os.userInfo().username,
  binDir: values["bin-dir"] ?? path.dirname(process.execPath),
};

function run(args: string[]) {
  const r = spawnSync("sudo", args, { stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`失敗：sudo ${args.join(" ")}（結束代碼 ${r.status}）`);
    process.exit(1);
  }
}

function requireLinux() {
  if (process.platform !== "linux") {
    console.error("只能在 Linux 主機上執行；macOS 用 npm run autostart。要先看內容可用 preview。");
    process.exit(1);
  }
}

const units = renderUnits(opts);

if (cmd === "preview") {
  for (const [name, body] of Object.entries(units)) console.log(`# ── ${name}\n${body}`);
} else if (cmd === "install") {
  requireLinux();
  const stage = mkdtempSync(path.join(os.tmpdir(), "lolas-units-"));
  for (const [name, body] of Object.entries(units)) writeFileSync(path.join(stage, name), body);
  run([
    "install",
    "-m",
    "644",
    ...readdirSync(stage).map((f) => path.join(stage, f)),
    `${UNIT_DIR}/`,
  ]);
  rmSync(stage, { recursive: true, force: true });
  run(["systemctl", "daemon-reload"]);
  run(["systemctl", "enable", "--now", ...unitsToEnable()]);
  console.log(
    `已安裝 ${Object.keys(units).length} 個單元（使用者 ${opts.user}）。部署新版：sudo systemctl start lol-as-deploy`,
  );
} else if (cmd === "uninstall") {
  requireLinux();
  spawnSync("sudo", ["systemctl", "disable", "--now", ...unitsToEnable()], { stdio: "inherit" });
  run(["rm", "-f", ...Object.keys(units).map((n) => `${UNIT_DIR}/${n}`)]);
  run(["systemctl", "daemon-reload"]);
  console.log("已移除（正式版行程若仍在執行，用 npm run deploy:local -- --stop 關掉）");
} else if (cmd === "status") {
  requireLinux();
  spawnSync("systemctl", ["--no-pager", "status", "lol-as-front", "lol-as-prod"], {
    stdio: "inherit",
  });
  spawnSync("systemctl", ["--no-pager", "list-timers", "lol-as-cron-*"], { stdio: "inherit" });
} else {
  console.error(
    "用法：npm run server:systemd -- preview | install [--user 使用者] | uninstall | status",
  );
  process.exit(1);
}
