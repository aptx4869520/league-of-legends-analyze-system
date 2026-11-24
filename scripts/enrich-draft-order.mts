/**
 * 用 Oracle's Elixir CSV 補本機對局的 20 手 BP 順序（ADR-109，只補還沒有紀錄的對局）。
 *   npm run enrich:drafts                     # 預覽，讀 data/imports/oracles/ 全部年份
 *   npm run enrich:drafts -- --confirm        # 先備份再寫入
 *   npm run enrich:drafts -- <檔案.csv…> --confirm --rolling-backup   # 每日排程用
 */
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { DEFAULT_LOCALE, getCatalogService } from "@/server/services/catalog/catalog-service";
import { applyDraftOrder, previewDraftOrder } from "@/server/services/esports/oracles-draft-order";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    confirm: { type: "boolean", default: false },
    "rolling-backup": { type: "boolean", default: false },
  },
});
const dir = path.join(process.cwd(), "data", "imports", "oracles");
const files = positionals.length
  ? positionals
  : readdirSync(dir)
      .filter((f) => f.endsWith(".csv"))
      .sort()
      .map((f) => path.join(dir, f));
const db = getDatabase();
const version = getCatalogService().resolveVersion().version;
if (!version) {
  console.error("尚未同步英雄資料，請先執行 npm run sync:catalog");
  process.exit(1);
}
const champions = new CatalogRepository(db)
  .champions(version, DEFAULT_LOCALE)
  .map((c) => ({ id: c.id, slug: c.slug }));
const p = previewDraftOrder(
  db,
  files.map((f) => readFileSync(f, "utf8")),
  champions,
);
console.log(`CSV ${files.length} 個檔、${p.oeGames} 局；對到本機 ${p.matchedGames} 局`);
console.log(
  `已有紀錄略過 ${p.alreadyRecorded}；缺選用 ${p.rejected.missingPicks}、英雄名稱對不上 ${p.rejected.unknownChampion}、與本機出場不同 ${p.rejected.lineupMismatch}`,
);
console.log(`可寫入 ${p.inserts.length} 局（紅方先手 ${p.redFirst} 局）`);
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
if (p.inserts.length === 0) {
  console.log("沒有對局要補，不寫入。");
  process.exit(0);
}
const backupDir = path.join(process.cwd(), "data", "backups");
mkdirSync(backupDir, { recursive: true });
const backup = path.join(
  backupDir,
  values["rolling-backup"]
    ? "app-before-draft-order-latest.sqlite"
    : `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-draft-order.sqlite`,
);
if (values["rolling-backup"]) rmSync(backup, { force: true });
await db.backup(backup);
console.log(`已備份：${backup}`);
const r = applyDraftOrder(db, p);
console.log(`已寫入 ${r.inserted} 手；判定 Fearless 系列賽 ${r.fearlessSeries} 個。`);
