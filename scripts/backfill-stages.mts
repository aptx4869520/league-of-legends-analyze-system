/**
 * 回填舊年份國際賽的階段：Leaguepedia MatchSchedule 依時間＋兩隊對回本機系列賽，只補空白的 stage。
 *   npm run backfill:stages                # 預覽，不寫資料庫（Leaguepedia 回應會快取，重跑不再請求）
 *   npm run backfill:stages -- --confirm   # 先備份到 data/backups/ 再寫入
 *   npm run backfill:stages -- --report data/cache/stage-backfill.json   # 另存完整清單
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { stagePhase } from "@/lib/esports/tournament";
import { getDatabase } from "@/server/db/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import {
  matchStages,
  type LocalSeries,
  type StageUpdate,
} from "@/server/services/esports/stage-backfill";
import { readResults } from "@/server/services/esports/tournament-results";

const { values } = parseArgs({
  options: {
    confirm: { type: "boolean", default: false },
    report: { type: "string" },
  },
});

/** Leaguepedia 的賽事頁名；子頁（Play-In、Main Event）用 LIKE 一起查。 */
const PAGE_OF: Record<string, (year: string) => string> = {
  worlds: (y) => `${y} Season World Championship`,
  msi: (y) => `${y} Mid-Season Invitational`,
  "first-stand": (y) => `${y} First Stand`,
};

const db = getDatabase();
const client = createLeaguepediaClient({ cache: true, log: (m) => console.log(`  ${m}`) });
const { renames } = readResults();

const teamNames = new Map<string, string[]>();
for (const t of db.prepare("SELECT id, name, aliases_json AS aliases FROM team").all() as Array<{
  id: string;
  name: string;
  aliases: string | null;
}>) {
  let aliases: string[] = [];
  try {
    aliases = JSON.parse(t.aliases ?? "[]") as string[];
  } catch {
    // 別名格式壞掉就只用隊名。
  }
  teamNames.set(t.id, [t.name, ...aliases]);
}

const targets = db
  .prepare(
    `SELECT competition_id AS competition, substr(scheduled_at, 1, 4) AS year, count(*) AS n
     FROM series
     WHERE competition_id IN (${Object.keys(PAGE_OF)
       .map(() => "?")
       .join(",")}) AND (stage IS NULL OR stage = '')
     GROUP BY 1, 2 ORDER BY 1 DESC, 2 DESC`,
  )
  .all(...Object.keys(PAGE_OF)) as Array<{ competition: string; year: string; n: number }>;

const updates: StageUpdate[] = [];
const report: unknown[] = [];
const phaseTotal = new Map<string, number>();
const unknownTotal = new Map<string, number>();
let localTotal = 0;
let conflictTotal = 0;
let scoreDiffTotal = 0;
let remoteMissTotal = 0;
console.log("賽事               本機  來源  可補  衝突  本機對不到  來源對不到  無法判斷階段");
for (const { competition, year, n } of targets) {
  const page = PAGE_OF[competition](year);
  const rows = await client.query({
    tables: "MatchSchedule=MS",
    fields:
      "MS.OverviewPage=OverviewPage,MS.Tab=Tab,MS.Round=Round,MS.Team1=Team1,MS.Team2=Team2,MS.DateTime_UTC=At,MS.Team1Score=S1,MS.Team2Score=S2",
    where: `MS.OverviewPage LIKE '${page}%'`,
    orderBy: "MS.DateTime_UTC",
  });
  const local = db
    .prepare(
      `SELECT id, team1_id AS team1Id, team2_id AS team2Id, scheduled_at AS scheduledAt,
              team1_score AS team1Score, team2_score AS team2Score
       FROM series
       WHERE competition_id = ? AND substr(scheduled_at, 1, 4) = ? AND (stage IS NULL OR stage = '')`,
    )
    .all(competition, year) as LocalSeries[];
  const r = matchStages(rows, page, local, teamNames, renames);
  updates.push(...r.updates);
  localTotal += n;
  conflictTotal += r.conflicts.length;
  scoreDiffTotal += r.scoreDiffs.length;
  remoteMissTotal += r.unmatchedRemote.length;
  let noPhase = 0;
  for (const u of r.updates) {
    const phase = stagePhase(u.stage) ?? "（無法判斷）";
    if (phase === "（無法判斷）") noPhase++;
    phaseTotal.set(phase, (phaseTotal.get(phase) ?? 0) + 1);
  }
  for (const t of r.unknownTeams) unknownTotal.set(t, (unknownTotal.get(t) ?? 0) + 1);
  console.log(
    `${`${competition} ${year}`.padEnd(18)} ${String(n).padStart(4)}  ${String(rows.length).padStart(4)}  ${String(r.updates.length).padStart(4)}  ${String(r.conflicts.length).padStart(4)}  ${String(r.unmatchedLocal.length).padStart(10)}  ${String(r.unmatchedRemote.length).padStart(10)}  ${String(noPhase).padStart(12)}`,
  );
  report.push({
    competition,
    year,
    page,
    local: n,
    remote: rows.length,
    ...r,
    stages: [...new Set(r.updates.map((u) => u.stage))],
  });
}

const pct = localTotal > 0 ? ((updates.length / localTotal) * 100).toFixed(1) : "0";
console.log(
  `\n合計：本機 ${localTotal} 場沒有階段，可補 ${updates.length} 場（${pct}%）；比分與來源不同但照補 ${scoreDiffTotal} 場；分不出場次 ${conflictTotal} 場不寫入；來源對不到 ${remoteMissTotal} 場。`,
);
console.log("階段分布：", Object.fromEntries(phaseTotal));
if (unknownTotal.size > 0)
  console.log(
    `隊名對不到（${unknownTotal.size} 個）：${[...unknownTotal.keys()].slice(0, 40).join("、")}`,
  );
if (values.report) {
  writeFileSync(values.report, JSON.stringify(report, null, 2));
  console.log(`完整清單：${values.report}`);
}
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
if (updates.length === 0) {
  console.log("沒有可補的階段，不寫入。");
  process.exit(0);
}
const dir = path.join(process.cwd(), "data", "backups");
mkdirSync(dir, { recursive: true });
const backup = path.join(
  dir,
  `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-stage-backfill.sqlite`,
);
await db.backup(backup);
console.log(`已備份：${backup}`);
const update = db.prepare(
  "UPDATE series SET stage = ? WHERE id = ? AND (stage IS NULL OR stage = '')",
);
const changed = db.transaction((list: StageUpdate[]) =>
  list.reduce((sum, u) => sum + update.run(u.stage, u.seriesId).changes, 0),
)(updates);
console.log(`已更新 ${changed} 場。`);
