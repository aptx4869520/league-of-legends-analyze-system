/**
 * 主機端：匯入 Mac 送來的單排對局並重算 Off-meta 快照（ADR-519）。平常由 Mac 的 push:soloq 經 SSH 呼叫。
 *   npm run import:soloq -- --ids           # 列出已有的完整對局 ID（給 Mac 比對缺哪些）
 *   npm run import:soloq -- <檔案.sqlite.gz> # 匯入後刪除該檔
 */
import { createReadStream, createWriteStream, rmSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { createGunzip } from "node:zlib";
import { getDatabase } from "@/server/db/client";
import { refreshOffMeta } from "./lib/off-meta";
import { completeMatchIds, importMatches } from "./lib/soloq-sync";

const { values, positionals } = parseArgs({
  options: { ids: { type: "boolean", default: false } },
  allowPositionals: true,
});
const db = getDatabase();
if (values.ids) {
  process.stdout.write(completeMatchIds(db).join("\n") + "\n");
} else {
  const gz = positionals[0];
  if (!gz?.endsWith(".sqlite.gz")) {
    console.error("用法：npm run import:soloq -- <檔案.sqlite.gz>");
    process.exit(2);
  }
  const file = gz.replace(/\.gz$/, "");
  try {
    await pipeline(createReadStream(gz), createGunzip(), createWriteStream(file));
    console.log(`已匯入 ${importMatches(db, file)} 場單排對局`);
    rmSync(gz, { force: true });
  } finally {
    rmSync(file, { force: true });
  }
  // 對局不足時沿用上一份快照，不算失敗。
  refreshOffMeta(db);
}
db.close();
