/**
 * 匯入賽事資料（D-01、D-02）。預設只預覽，加上 --confirm 才寫入。
 *   npm run import:esports -- path/to/file.json
 *   npm run import:esports -- path/to/file.json --confirm
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import {
  applyImport,
  parseImportFile,
  previewImport,
} from "@/server/services/esports/import-service";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    confirm: { type: "boolean", default: false },
    provider: { type: "string", default: "manual-import" },
  },
});

const file = positionals[0];
if (!file) {
  console.error("用法：npm run import:esports -- <檔案.json> [--confirm] [--provider <id>]");
  process.exit(2);
}

const { bundle, errors: parseErrors } = parseImportFile(readFileSync(file, "utf8"));
if (!bundle) {
  console.error("檔案格式錯誤：");
  for (const e of parseErrors) console.error(`  - ${e.path}: ${e.message}`);
  process.exit(1);
}

const db = getDatabase();
const preview = previewImport(db, bundle, values.provider);
console.log(`來源：${preview.providerId}　資料模式：${bundle.dataMode}`);
console.log("類型          新增  更新  未變");
for (const [type, c] of Object.entries(preview.counts)) {
  console.log(
    `${type.padEnd(12)}${String(c.create).padStart(6)}${String(c.update).padStart(6)}${String(c.unchanged).padStart(6)}`,
  );
}
if (!preview.ok) {
  console.error(`\n發現 ${preview.errors.length} 個問題，未寫入任何資料：`);
  for (const e of preview.errors) console.error(`  - ${e.path}: ${e.message}`);
  process.exit(1);
}
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。確認無誤後加上 --confirm 執行。");
  process.exit(0);
}
applyImport(db, preview);
console.log("\n已寫入。");
