/**
 * 主機端 PTT 中轉（說明見 src/server/providers/ptt/relay.ts）：從 R2 拉下 Mac 抓好的 PTT 頁面，
 * 把已經補上的頁面移出待抓清單，再把清單上傳給 Mac。由每小時排程執行（scripts/cron/ptt-pull-hourly.sh）。
 *
 *   npm run ptt:pull
 */
import { existsSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import { listPages, pagesDir, relayDir, settleWanted } from "@/server/providers/ptt/relay";
import { aws, bucketFromEnv, PTT_PREFIX } from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const bucket = bucketFromEnv();
if (!bucket) {
  console.error("沒有設定 LOLAS_S3_BUCKET（.env.local）");
  process.exit(1);
}
const dir = relayDir();
const down = aws([
  "s3",
  "sync",
  `s3://${bucket}/${PTT_PREFIX}pages/`,
  pagesDir(dir),
  "--delete",
  "--only-show-errors",
]);
if (!down.ok) {
  console.error(`下載失敗：${down.stderr}`);
  process.exit(1);
}
const pages = listPages(dir);
const newest = pages.reduce((m, p) => (p.fetchedAt > m ? p.fetchedAt : m), "");
const left = settleWanted(dir);
const wantedFile = path.join(dir, "wanted.json");
if (existsSync(wantedFile)) {
  const up = aws([
    "s3",
    "cp",
    wantedFile,
    `s3://${bucket}/${PTT_PREFIX}wanted.json`,
    "--only-show-errors",
  ]);
  if (!up.ok) {
    console.error(`待抓清單上傳失敗：${up.stderr}`);
    process.exit(1);
  }
}
console.log(`完成：共 ${pages.length} 頁，最新抓取 ${newest || "（無）"}，待抓 ${left} 頁`);
