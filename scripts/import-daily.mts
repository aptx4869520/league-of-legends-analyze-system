/**
 * 每日匯入比賽結果（使用者 2026-11-06）：找出最近 7 天已開賽、資料庫還沒結束或還沒有局資料的賽事，用該賽事上次匯入的
 * Leaguepedia 頁面重新匯入（不用快取）。頁面來自 data/import-pages.json 與 data/team-seeds.json；
 * 都沒有的賽事略過並提示，手動 import:leaguepedia --confirm 一次之後就會自動。
 *   npm run import:daily              實際寫入本機資料庫
 *   npm run import:daily -- --dry-run 只列出會匯入哪些賽事
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { getDatabase } from "@/server/db/client";
import { eventInfoRefreshReasons, readEventInfo } from "@/server/services/esports/event-info";

const dryRun = process.argv.includes("--dry-run");
const read = (file: string): Record<string, { page?: string }> =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const pages = read("data/import-pages.json");
const seeds = read("data/team-seeds.json");

const rows = getDatabase()
  .prepare(
    `SELECT DISTINCT competition_id AS id, substr(scheduled_at, 1, 4) AS season FROM series
     WHERE scheduled_at < @now AND scheduled_at >= @from
       AND (status != 'completed'
            -- 賽程來源常比賽後表早更新：已結束但還沒有局資料（含禁用）的，也要繼續回頭補。
            OR NOT EXISTS (SELECT 1 FROM game WHERE game.series_id = series.id))`,
  )
  .all({
    now: new Date().toISOString(),
    from: new Date(Date.now() - 7 * 86_400_000).toISOString(),
  }) as Array<{ id: string; season: string }>;

if (rows.length === 0) console.log("沒有待更新的賽事。");
let failed = 0;
for (const { id, season } of rows) {
  const key = `${id}:${season}`;
  const page = pages[key]?.page ?? seeds[key]?.page;
  if (!page) {
    console.log(`略過 ${key}：不知道 Leaguepedia 頁面，請手動 import:leaguepedia --confirm 一次。`);
    continue;
  }
  console.log(`匯入 ${key}：${page}`);
  if (dryRun) continue;
  const run = spawnSync(
    "npx",
    [
      "tsx",
      "scripts/import-leaguepedia.mts",
      "--competition",
      id,
      "--page",
      page,
      "--no-cache",
      "--confirm",
    ],
    { stdio: "inherit" },
  );
  if (run.status !== 0) failed++;
}
// 偵測到新的賽事年度（或國際賽獎金還沒公布）時，順便更新主辦國與獎金（ADR-306）；失敗不影響比賽匯入。
const eventKeys = (
  getDatabase()
    .prepare(
      `SELECT DISTINCT competition_id || '|' || substr(scheduled_at, 1, 4) AS key FROM series
       WHERE scheduled_at >= @from`,
    )
    .all({ from: new Date(Date.now() - 30 * 86_400_000).toISOString() }) as Array<{ key: string }>
).map((r) => r.key);
const reasons = eventInfoRefreshReasons(eventKeys, readEventInfo(), new Date());
if (reasons.length > 0) {
  console.log(`更新主辦國與獎金：${reasons.join("；")}`);
  if (!dryRun) {
    const run = spawnSync("npx", ["tsx", "scripts/sync-event-info.mts"], { stdio: "inherit" });
    if (run.status !== 0) console.error("主辦國與獎金更新失敗（沿用舊資料）。");
  }
}

if (failed > 0) {
  console.error(`${failed} 個賽事匯入失敗。`);
  process.exit(1);
}
