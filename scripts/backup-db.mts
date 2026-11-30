/**
 * 資料庫每日備份（雲端部署 1-5，使用者 2026-11-30）。
 *
 *   npm run backup:db                # 產生一致的快照、壓縮、上傳 S3（有設定 LOLAS_S3_BUCKET 時）
 *   npm run backup:db -- --local-only  # 只留在本機，不上傳
 *
 * - 用 SQLite 線上備份（better-sqlite3 的 backup），網站與排程照常讀寫，也能得到一致的快照（不是直接複製檔案）。
 * - 備份後先做 quick_check，壞掉的不上傳。
 * - 本機保留最新 3 份（data/backups/cloud/）；S3 上保留 14 天由桶的生命週期規則負責。
 * - 名單 data/access.json（含朋友 email）一併上傳到 `access/access.json`，S3 桶不公開。
 */
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { createGzip } from "node:zlib";
import Database from "better-sqlite3";
import nextEnv from "@next/env";
import { resolveDatabasePath } from "@/server/db/client";
import { aws, backupKey, backupsToPrune, bucketFromEnv } from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const { values } = parseArgs({ options: { "local-only": { type: "boolean", default: false } } });

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "data", "backups", "cloud");
const KEEP_LOCAL = 3;

const source = resolveDatabasePath();
if (!existsSync(source)) {
  console.error(`找不到資料庫：${source}`);
  process.exit(1);
}
mkdirSync(OUT_DIR, { recursive: true });

const key = backupKey(new Date());
const gzName = path.basename(key);
const rawPath = path.join(OUT_DIR, gzName.replace(/\.gz$/, ""));
const gzPath = path.join(OUT_DIR, gzName);

const started = Date.now();
const db = new Database(source, { readonly: true, fileMustExist: true });
try {
  await db.backup(rawPath);
} finally {
  db.close();
}
const copy = new Database(rawPath, { readonly: true });
const check = copy.pragma("quick_check", { simple: true });
copy.close();
// 開檔檢查會留下 -wal／-shm 附屬檔，一併清掉（不然會越積越多）。
for (const s of ["-wal", "-shm"]) rmSync(`${rawPath}${s}`, { force: true });
if (check !== "ok") {
  console.error(`快照檢查失敗（quick_check：${String(check)}），不上傳`);
  rmSync(rawPath, { force: true });
  process.exit(1);
}
await pipeline(createReadStream(rawPath), createGzip({ level: 6 }), createWriteStream(gzPath));
rmSync(rawPath, { force: true });
const mb = (statSync(gzPath).size / 1024 / 1024).toFixed(1);
console.log(
  `快照完成：${path.relative(ROOT, gzPath)}（${mb} MB，${((Date.now() - started) / 1000).toFixed(1)} 秒）`,
);

for (const f of backupsToPrune(readdirSync(OUT_DIR), KEEP_LOCAL)) {
  rmSync(path.join(OUT_DIR, f), { force: true });
  console.log(`刪除本機舊備份：${f}`);
}

const bucket = bucketFromEnv();
if (values["local-only"] || !bucket) {
  console.log(bucket ? "只保留本機（--local-only）" : "沒有設定 LOLAS_S3_BUCKET，只保留本機");
  process.exit(0);
}
const up = aws(["s3", "cp", gzPath, `s3://${bucket}/${key}`, "--only-show-errors"]);
if (!up.ok) {
  console.error(`上傳 S3 失敗：${up.stderr}`);
  process.exit(1);
}
console.log(`已上傳 s3://${bucket}/${key}`);
const accessFile = path.join(ROOT, "data", "access.json");
if (existsSync(accessFile)) {
  const acc = aws([
    "s3",
    "cp",
    accessFile,
    `s3://${bucket}/access/access.json`,
    "--only-show-errors",
  ]);
  console.log(acc.ok ? "名單已上傳" : `名單上傳失敗：${acc.stderr}`);
  if (!acc.ok) process.exit(1);
}
