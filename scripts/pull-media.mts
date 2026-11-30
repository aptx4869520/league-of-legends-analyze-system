/**
 * 主機端：從 S3 拉下 Mac 上傳的教練去背照，合併進 data/cache/media/cutouts.json（雲端部署 1-6，使用者 2026-11-30）。
 * 由每日排程執行（scripts/cron/media-pull-daily.sh）。官網版本（不是本機產生的）不會被覆蓋。
 *
 *   npm run pull:media
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import {
  aws,
  bucketFromEnv,
  MANIFEST,
  MEDIA_PREFIX,
  mergeCutouts,
  type CutoutIndex,
} from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const bucket = bucketFromEnv();
if (!bucket) {
  console.error("沒有設定 LOLAS_S3_BUCKET（.env.local）");
  process.exit(1);
}
const mediaDir = path.join(process.cwd(), "data", "cache", "media");
const incomingDir = path.join(mediaDir, "incoming-coach-cutouts");
mkdirSync(incomingDir, { recursive: true });
const r = aws(["s3", "sync", `s3://${bucket}/${MEDIA_PREFIX}`, incomingDir, "--only-show-errors"]);
if (!r.ok) {
  console.error(`下載失敗：${r.stderr}`);
  process.exit(1);
}
const manifestFile = path.join(incomingDir, MANIFEST);
if (!existsSync(manifestFile)) {
  console.log("S3 上還沒有教練去背照（Mac 尚未執行 push:media）");
  process.exit(0);
}
const incoming = (
  JSON.parse(readFileSync(manifestFile, "utf8")) as { players: Record<string, string> }
).players;

const indexFile = path.join(mediaDir, "cutouts.json");
const host: CutoutIndex = existsSync(indexFile)
  ? (JSON.parse(readFileSync(indexFile, "utf8")) as CutoutIndex)
  : { players: {}, generated: [], meta: {} };
const { index, added, skipped } = mergeCutouts(host, incoming, new Date());
mkdirSync(path.join(mediaDir, "cutouts"), { recursive: true });
for (const id of added) {
  const file = incoming[id];
  copyFileSync(path.join(incomingDir, file), path.join(mediaDir, "cutouts", file));
}
if (added.length) {
  writeFileSync(`${indexFile}.tmp`, JSON.stringify(index));
  renameSync(`${indexFile}.tmp`, indexFile);
}
console.log(
  `完成：新增或更新 ${added.length} 張，已有官網照片略過 ${skipped.length} 張，清單共 ${Object.keys(incoming).length} 張`,
);
