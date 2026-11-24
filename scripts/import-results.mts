/**
 * 匯入賽事最終名次（Leaguepedia TournamentResults）到 data/tournament-results.json。
 *   npm run import:results            # 預覽筆數
 *   npm run import:results -- --confirm
 * 選項：--from 2014（起始年份）、--no-cache（不使用本機快取）。
 */
import { parseArgs } from "node:util";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { fetchTeamRenames, fetchTournamentResults } from "@/server/providers/leaguepedia/results";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import {
  RESULT_LEAGUES,
  toStoredResults,
  writeResults,
} from "@/server/services/esports/tournament-results";

const { values } = parseArgs({
  options: {
    from: { type: "string", default: "2014" },
    confirm: { type: "boolean", default: false },
    "no-cache": { type: "boolean", default: false },
  },
});
const client = createLeaguepediaClient({ cache: !values["no-cache"], log: (m) => console.log(m) });
let raw;
let renames;
try {
  raw = await fetchTournamentResults(client, RESULT_LEAGUES, Number(values.from));
  renames = await fetchTeamRenames(client);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
const rows = toStoredResults(raw);
const pages = new Set(rows.map((r) => r.page));
console.log(
  `Leaguepedia 請求 ${client.requests} 次：名次 ${raw.length} 列，對應到支援賽事 ${rows.length} 列（${pages.size} 個賽事頁，決定名次 ${rows.filter((r) => r.decisive).length} 列）；改名紀錄 ${renames.length} 筆`,
);
if (!values.confirm) {
  console.log("以上為預覽，尚未寫入。確認後加上 --confirm。");
  process.exit(0);
}
writeResults({ source: "leaguepedia", fetchedAt: new Date().toISOString(), rows, renames });
console.log("已寫入 data/tournament-results.json");
