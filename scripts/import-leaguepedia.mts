/**
 * 從 Leaguepedia 匯入賽事（F-03，ADR-020）。資料只寫入本機資料庫。
 *   npm run import:leaguepedia -- --competition worlds --page "2026 Season World Championship"
 *   npm run import:leaguepedia -- --competition worlds --page "2026 Season World Championship" --confirm
 * 同時讀取賽事主頁的參賽名單種子序，--confirm 時寫入 data/team-seeds.json。
 * 選項：--season 2026（預設取 page 中的年份）、--exclude Showmatch（排除頁名含此字的子頁，可重複）、
 *       --no-cache（不使用本機快取）。
 * 匿名查詢常被限流；建議在設定頁或 .env 設定 LEAGUEPEDIA_BOT_USER／LEAGUEPEDIA_BOT_PASSWORD。
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import {
  applyLeaguepediaPreview,
  createLeaguepediaClient,
  fetchItemResolver,
  fetchLeaguepediaTables,
  fetchTeamSeeds,
  previewLeaguepedia,
} from "@/server/services/esports/leaguepedia-import";
import { writeTeamSeeds } from "@/server/services/esports/team-seeds";
import type { TeamSeed } from "@/server/providers/leaguepedia/seeds";

const { values } = parseArgs({
  options: {
    competition: { type: "string" },
    page: { type: "string" },
    season: { type: "string" },
    confirm: { type: "boolean", default: false },
    "no-cache": { type: "boolean", default: false },
    exclude: { type: "string", multiple: true, default: [] },
  },
});
if (!values.competition || !values.page) {
  console.error(
    '用法：npm run import:leaguepedia -- --competition worlds --page "2026 Season World Championship" [--confirm]',
  );
  process.exit(2);
}
const season = values.season ?? values.page.match(/\b(\d{4})\b/)?.[1] ?? "";

const client = createLeaguepediaClient({
  cache: !values["no-cache"],
  log: (m) => console.log(m),
});
let tables;
try {
  tables = await fetchLeaguepediaTables(client, values.page, values.exclude);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
console.log(
  `Leaguepedia 請求 ${client.requests} 次：賽程 ${tables.schedule.length} 列、單局 ${tables.games.length} 列、選手 ${tables.players.length} 列`,
);

// 種子序（賽事主頁的參賽名單）；讀不到不影響對局匯入。
let seeds: TeamSeed[] = [];
try {
  seeds = await fetchTeamSeeds(client, values.page);
  console.log(
    `種子序 ${seeds.length} 隊${seeds.length ? "：" + seeds.map((s) => `${s.short ?? s.name} ${s.league}#${s.seed}`).join("、") : ""}`,
  );
} catch (e) {
  console.log(`注意：讀不到種子序（${(e as Error).message}），本次不更新`);
}

const db = getDatabase();
// 出裝是英文名稱，以目前版本的 Data Dragon 英文裝備清單對應 ID；取不到時不匯入出裝（不影響其他資料）。
const version = new CatalogRepository(db).activePatch(DEFAULT_LOCALE)?.version;
let resolveItem: ((name: string) => string | null) | undefined;
if (version) {
  try {
    resolveItem = await fetchItemResolver(version);
  } catch (e) {
    console.log(
      `注意：無法取得 ${version} 英文裝備清單，本次不匯入出裝（${(e as Error).message}）`,
    );
  }
}
const { convert, preview } = previewLeaguepedia(db, tables, {
  competitionId: values.competition,
  season,
  page: values.page,
  resolveItem,
});
const s = convert.stats;
console.log(`→ ${s.series} 個系列賽、${s.games} 局、${s.teams} 隊、${s.players} 位選手`);
for (const w of convert.warnings) console.log(`注意：${w}`);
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
  console.log("\n以上為預覽，尚未寫入。確認無誤後加上 --confirm。");
  process.exit(0);
}
applyLeaguepediaPreview(db, preview);
// 記下這個賽事用的頁面，每日匯入（import:daily）才知道要讀哪一頁。
{
  const file = "data/import-pages.json";
  const pages = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  pages[`${values.competition}:${season}`] = { page: values.page };
  writeFileSync(file, JSON.stringify(pages, null, 2));
}
if (seeds.length > 0)
  writeTeamSeeds(values.competition, season, {
    source: "leaguepedia",
    page: values.page,
    fetchedAt: new Date().toISOString(),
    teams: seeds,
  });
console.log(`\n已寫入本機資料庫${seeds.length > 0 ? "與 data/team-seeds.json" : ""}。`);
