/**
 * 匯入使用者提供的 BP 順序（ADR-073）：data/manual-drafts.json → 資料庫 draft_action。
 *   npm run import:drafts
 * 每局驗證 20 手順序（依先手方）與英雄代稱；對局還沒匯入時先建立手動對局。可重複執行（整局覆寫）。
 */
import { getDatabase } from "@/server/db/client";
import { getCatalogService, DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { importManualDrafts, readManualDrafts } from "@/server/services/draft/manual-drafts";

const version = getCatalogService().resolveVersion().version;
if (!version) {
  console.error("尚未同步英雄資料，請先執行 npm run sync:catalog");
  process.exit(1);
}
const drafts = readManualDrafts();
const results = importManualDrafts(getDatabase(), drafts, {
  catalogVersion: version,
  locale: DEFAULT_LOCALE,
});
for (const r of results)
  console.log(
    r.ok
      ? `✓ ${r.key}${r.createdGame ? "（新建手動對局）" : ""}`
      : `✗ ${r.key}：${r.errors.join("；")}`,
  );
console.log(`完成：${results.filter((r) => r.ok).length}／${results.length} 局`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
