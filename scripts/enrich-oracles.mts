/**
 * 用 Oracle's Elixir CSV 補本機已有對局的 15 分鐘差距與首殺／首龍／首先鋒／首巴龍／首塔欄位（只補空欄，不新增資料）。
 *   npm run enrich:oracles -- data/imports/oracles/2026_LoL_esports_match_data_from_OraclesElixir.csv
 *   npm run enrich:oracles -- <檔案…> --confirm   # 寫入前自動備份到 data/backups/
 * 與 import:oracles 不同：那支會建立另一套隊伍與對局，和 Leaguepedia 匯入的資料重複。
 */
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { applyOracleEnrich, previewOracleEnrich } from "@/server/services/esports/oracles-enrich";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    confirm: { type: "boolean", default: false },
    // 每日排程用：備份固定一個檔名，每次取代自己上一份，不會每天多 200 MB。
    "rolling-backup": { type: "boolean", default: false },
  },
});
if (positionals.length === 0) {
  console.error("用法：npm run enrich:oracles -- <檔案.csv…> [--confirm]");
  process.exit(2);
}

const db = getDatabase();
const p = previewOracleEnrich(
  db,
  positionals.map((f) => readFileSync(f, "utf8")),
);
console.log(
  `CSV 共 ${p.oeGames} 局；對到本機對局 ${p.matchedGames} 局，兩隊認得但本機沒有 ${p.unmatchedGames} 局`,
);
console.log(
  `將補 ${p.updates.length} 列、${p.fieldsFilled} 個欄位；本機沒有隊伍數據列 ${p.missingStatRows} 列`,
);
console.log(
  `選手列將補 ${p.playerUpdates.length} 列、${p.playerFieldsFilled} 個欄位；改用位置對應 ${p.playersMatchedByRole} 列、無法對應而略過 ${p.playersSkipped} 列`,
);
if (p.unknownTeams.length > 0)
  console.log(
    `對不到本機隊伍（前 15 名）：${p.unknownTeams
      .slice(0, 15)
      .map((t) => `${t.name}（${t.games}）`)
      .join("、")}`,
  );
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
if (p.updates.length === 0 && p.playerUpdates.length === 0) {
  console.log("沒有空欄可補，不寫入。");
  process.exit(0);
}
const dir = path.join(process.cwd(), "data", "backups");
mkdirSync(dir, { recursive: true });
const backup = path.join(
  dir,
  values["rolling-backup"]
    ? "app-before-oracles-enrich-latest.sqlite"
    : `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-oracles-enrich.sqlite`,
);
if (values["rolling-backup"]) rmSync(backup, { force: true });
await db.backup(backup);
console.log(`已備份：${backup}`);
console.log(`已更新 ${applyOracleEnrich(db, p)} 列。`);
