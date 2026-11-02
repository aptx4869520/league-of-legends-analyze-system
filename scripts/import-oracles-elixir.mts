/**
 * 匯入 Oracle's Elixir 格式的職業賽 CSV（H-01，ADR-007）。資料只寫入本機資料庫，不入庫。
 *   npm run import:oracles -- path/to/2026_LoL_esports_match_data.csv
 *   npm run import:oracles -- path/to/file.csv --confirm
 * 隊伍縮寫可在 data/team-codes.json 指定：{ "Bilibili Gaming": "BLG" }
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { applyOraclePreview, previewOracleCsv } from "@/server/services/esports/oracles-import";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { confirm: { type: "boolean", default: false } },
});
const file = positionals[0];
if (!file) {
  console.error("用法：npm run import:oracles -- <檔案.csv> [--confirm]");
  process.exit(2);
}

const codesFile = path.join(process.cwd(), "data", "team-codes.json");
const teamCodes = existsSync(codesFile)
  ? (JSON.parse(readFileSync(codesFile, "utf8")) as Record<string, string>)
  : undefined;

const db = getDatabase();
const { convert, preview } = previewOracleCsv(db, readFileSync(file, "utf8"), { teamCodes });
if (convert.missingColumns.length > 0) {
  console.error(`缺少必要欄位：${convert.missingColumns.join(", ")}（檔案格式可能已變更）`);
  process.exit(1);
}
const s = convert.stats;
console.log(
  `讀取 ${s.rowsRead} 列，符合 LCK／LPL／Worlds 的 ${s.rowsKept} 列 → ${s.games} 局、${s.series} 個系列賽`,
);
for (const w of convert.warnings) console.log(`注意：${w}`);
if (!preview) process.exit(1);
console.log("類型          新增  更新  未變");
for (const [type, c] of Object.entries(preview.counts)) {
  console.log(
    `${type.padEnd(12)}${String(c.create).padStart(6)}${String(c.update).padStart(6)}${String(c.unchanged).padStart(6)}`,
  );
}
if (!preview.ok) {
  console.error(`\n發現 ${preview.errors.length} 個問題，未寫入：`);
  for (const e of preview.errors.slice(0, 30)) console.error(`  - ${e.path}: ${e.message}`);
  process.exit(1);
}
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。請確認來源條款允許本機使用（ADR-007），再加上 --confirm。");
  process.exit(0);
}
applyOraclePreview(db, preview);
console.log("\n已寫入本機資料庫。");
