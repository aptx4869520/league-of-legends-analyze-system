/**
 * 從 S3 下載主機最新的資料庫快照到 Mac（雲端部署 1-6，使用者 2026-11-30：資料以主機為準）。
 *
 *   npm run pull:db             # 下載、解壓、檢查，放在 data/backups/pulled/，不動目前的資料庫
 *   npm run pull:db -- --apply  # 再換掉本機資料庫（舊的先移到 data/backups/before-pull-<時間>/）
 *
 * 換資料庫前必須先停掉所有開著它的程序（開發伺服器、正式版、排程）：SQLite 的 WAL 檔還開著時直接換檔，
 * 舊的 WAL 可能被套到新檔上造成損壞。腳本會用 lsof 檢查，有程序開著就拒絕並列出要停的指令。
 */
import { spawnSync } from "node:child_process";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { createGunzip } from "node:zlib";
import Database from "better-sqlite3";
import nextEnv from "@next/env";
import { resolveDatabasePath } from "@/server/db/client";
import { aws, bucketFromEnv, DB_PREFIX, latestBackupKey, listKeys } from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const { values } = parseArgs({ options: { apply: { type: "boolean", default: false } } });
const ROOT = process.cwd();

const bucket = bucketFromEnv();
if (!bucket) {
  console.error("沒有設定 LOLAS_S3_BUCKET（.env.local）");
  process.exit(1);
}
const listed = listKeys(bucket, DB_PREFIX);
if (!listed.ok) {
  console.error(
    `列出 S3 備份失敗：${listed.error}\n（確認 .env.local 的 LOLAS_S3_ENDPOINT、LOLAS_S3_PROFILE 與 ~/.aws/credentials 的 R2 金鑰）`,
  );
  process.exit(1);
}
const key = latestBackupKey(listed.keys);
if (!key) {
  console.error(`s3://${bucket}/${DB_PREFIX} 沒有備份`);
  process.exit(1);
}

const dir = path.join(ROOT, "data", "backups", "pulled");
mkdirSync(dir, { recursive: true });
const gzPath = path.join(dir, path.basename(key));
const dbPath = gzPath.replace(/\.gz$/, "");
const got = aws(["s3", "cp", `s3://${bucket}/${key}`, gzPath, "--only-show-errors"]);
if (!got.ok) {
  console.error(`下載失敗：${got.stderr}`);
  process.exit(1);
}
await pipeline(createReadStream(gzPath), createGunzip(), createWriteStream(dbPath));
rmSync(gzPath, { force: true });
const check = new Database(dbPath, { readonly: true });
const ok = check.pragma("quick_check", { simple: true });
check.close();
for (const s of ["-wal", "-shm"]) rmSync(`${dbPath}${s}`, { force: true });
if (ok !== "ok") {
  console.error(`下載的快照檢查失敗（quick_check：${String(ok)}）`);
  process.exit(1);
}
console.log(`已下載並檢查：${path.relative(ROOT, dbPath)}（來源 ${key}）`);

if (!values.apply) {
  console.log(
    "目前的資料庫沒有更動。要換成這一份，停掉開發伺服器與正式版後執行：npm run pull:db -- --apply",
  );
  process.exit(0);
}

const target = realpathSync(resolveDatabasePath());
const holders = spawnSync("lsof", ["-t", target, `${target}-wal`], { encoding: "utf8" })
  .stdout.split("\n")
  .filter(Boolean);
if (holders.length) {
  console.error(
    [
      `資料庫還有程序開著（PID ${[...new Set(holders)].join(", ")}），不能換檔。先停掉：`,
      "  launchctl kill TERM gui/$UID/com.lol-as.dev   # 開發伺服器 3210",
      "  npm run deploy:local -- --stop                # 正式版 3201／3202",
      "再重新執行 npm run pull:db -- --apply；換完再啟動：launchctl kickstart gui/$UID/com.lol-as.dev、npm run deploy:local -- --resume",
    ].join("\n"),
  );
  process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const keepDir = path.join(ROOT, "data", "backups", `before-pull-${stamp}`);
mkdirSync(keepDir, { recursive: true });
for (const suffix of ["", "-wal", "-shm"]) {
  if (existsSync(`${target}${suffix}`))
    renameSync(`${target}${suffix}`, path.join(keepDir, `${path.basename(target)}${suffix}`));
}
renameSync(dbPath, target);
console.log(`已換成主機的資料庫：${target}\n舊的資料庫在 ${path.relative(ROOT, keepDir)}/`);
