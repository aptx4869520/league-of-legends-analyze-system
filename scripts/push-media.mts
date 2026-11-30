/**
 * 把 Mac 產生的教練去背照上傳到 S3，給主機合併（雲端部署 1-6，使用者 2026-11-30）。
 * 去背要用 macOS Vision（sync:coach-cutouts），主機做不到，所以在 Mac 產生後執行這支：
 *
 *   npm run sync:coach-cutouts && npm run push:media
 *
 * 只上傳索引裡標記為本機產生（generated）的照片＋一份清單（manifest.json：id → 檔名）；主機的 pull:media 每天拉下來合併。
 */
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import nextEnv from "@next/env";
import { aws, bucketFromEnv, MANIFEST, MEDIA_PREFIX, type CutoutIndex } from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const bucket = bucketFromEnv();
if (!bucket) {
  console.error("沒有設定 LOLAS_S3_BUCKET（.env.local）");
  process.exit(1);
}
const mediaDir = path.join(process.cwd(), "data", "cache", "media");
const index = JSON.parse(readFileSync(path.join(mediaDir, "cutouts.json"), "utf8")) as CutoutIndex;
const ids = index.generated ?? [];
const stage = mkdtempSync(path.join(tmpdir(), "lolas-cutouts-"));
const manifest: Record<string, string> = {};
let missing = 0;
for (const id of ids) {
  const file = index.players[id];
  const src = file && path.join(mediaDir, "cutouts", file);
  if (!src || !existsSync(src)) {
    missing++;
    continue;
  }
  copyFileSync(src, path.join(stage, file));
  manifest[id] = file;
}
writeFileSync(
  path.join(stage, MANIFEST),
  JSON.stringify({ at: new Date().toISOString(), players: manifest }),
);
const r = aws(["s3", "sync", stage, `s3://${bucket}/${MEDIA_PREFIX}`, "--only-show-errors"]);
rmSync(stage, { recursive: true, force: true });
if (!r.ok) {
  console.error(
    `上傳失敗：${r.stderr}\n（確認 .env.local 的 LOLAS_S3_ENDPOINT、LOLAS_S3_PROFILE 與 ~/.aws/credentials 的 R2 金鑰）`,
  );
  process.exit(1);
}
console.log(
  `已上傳 ${Object.keys(manifest).length} 張教練去背照到 s3://${bucket}/${MEDIA_PREFIX}${missing ? `（索引有、檔案不見的略過 ${missing} 張）` : ""}`,
);
