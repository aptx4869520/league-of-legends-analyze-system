/**
 * Oracle's Elixir 歷史匯入（ADR-031 方案 B）：匯入本機沒有的舊年份對局，隊伍與選手先對到本機既有實體。
 *   npm run import:oracles-history -- --year 2024             # 預覽
 *   npm run import:oracles-history -- --year 2024 --confirm   # 先備份到 data/backups/ 再寫入
 *   … --confirm --skip-backup   # 連續匯入多年時，第一年之後可略過備份
 * 檔案預設讀 data/imports/oracles/{年}_LoL_esports_match_data_from_OraclesElixir.csv；
 * 錨點用同資料夾的 2025、2026 年檔（與本機重疊的年份）。人工對照：data/oe-team-aliases.json
 * （{ "OE 隊名或 teamid": "本機隊伍 ID" }）。
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { applyOraclePreview } from "@/server/services/esports/oracles-import";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import {
  buildOracleAnchors,
  previewOracleHistory,
  resolveRenames,
} from "@/server/services/esports/oracles-history";

const { values } = parseArgs({
  options: {
    year: { type: "string" },
    dir: { type: "string", default: path.join(process.cwd(), "data", "imports", "oracles") },
    anchors: { type: "string", default: "2025,2026" },
    confirm: { type: "boolean", default: false },
    all: { type: "boolean", default: false },
    "skip-backup": { type: "boolean", default: false },
  },
});
const year = Number(values.year);
if (!Number.isInteger(year)) {
  console.error("用法：npm run import:oracles-history -- --year <年份> [--confirm] [--all]");
  process.exit(2);
}
const fileOf = (y: number) =>
  path.join(values.dir, `${y}_LoL_esports_match_data_from_OraclesElixir.csv`);
if (!existsSync(fileOf(year))) {
  console.error(`找不到檔案：${fileOf(year)}`);
  process.exit(1);
}

const db = getDatabase();
const anchorYears = values.anchors.split(",").map(Number).filter(Number.isInteger);
const anchorTexts = anchorYears
  .filter((y) => existsSync(fileOf(y)))
  .map((y) => readFileSync(fileOf(y), "utf8"));
const anchors = buildOracleAnchors(db, anchorTexts);
console.log(
  `錨點（${anchorYears.join("、")} 年）：對到本機 ${anchors.matchedGames} 局 → 隊伍 ${anchors.teams.size}、選手 ${anchors.players.size}`,
);

const aliasFile = path.join(process.cwd(), "data", "oe-team-aliases.json");
const manualAliases = existsSync(aliasFile)
  ? (JSON.parse(readFileSync(aliasFile, "utf8")) as Record<string, string>)
  : {};
const text = readFileSync(fileOf(year), "utf8");
const first = previewOracleHistory(db, { text, year, anchors, manualAliases });
// 對不到的隊伍查 Leaguepedia 改名紀錄（MAD Lions KOI → Movistar KOI 等）；一年一次批次查詢。
const client = createLeaguepediaClient({ log: () => {} });
/** Leaguepedia 偶爾回 5xx：重試 3 次（間隔 5、10、20 秒），仍失敗就中止、不寫入。 */
async function withRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (attempt >= 3) throw e;
      const wait = 5000 * 2 ** attempt;
      console.log(`Leaguepedia 查詢失敗（${(e as Error).message}），${wait / 1000} 秒後重試`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
const renames = await resolveRenames(
  db,
  first.newTeams.map((t) => t.name),
  async (names) => {
    const out = new Map<string, { to: string; date: string }>();
    for (let i = 0; i < names.length; i += 40) {
      const rows = await withRetry(() =>
        client.query({
          tables: "TeamRenames",
          fields: "OriginalName,NewName,Date",
          where: `OriginalName IN (${names
            .slice(i, i + 40)
            .map((n) => `'${n.replace(/'/g, "''")}'`)
            .join(",")})`,
        }),
      );
      // 同一個舊名有多筆時取最新的一筆。
      for (const row of rows) {
        if (!row.OriginalName || !row.NewName) continue;
        const prev = out.get(row.OriginalName);
        if (!prev || (row.Date ?? "") > prev.date)
          out.set(row.OriginalName, { to: row.NewName, date: row.Date ?? "" });
      }
    }
    return new Map([...out].map(([k, v]) => [k, v.to]));
  },
);
const r =
  Object.keys(renames).length === 0
    ? first
    : previewOracleHistory(db, { text, year, anchors, manualAliases, renames });
if (r.convert.missingColumns.length > 0) {
  console.error(`缺少必要欄位：${r.convert.missingColumns.join(", ")}`);
  process.exit(1);
}
const s = r.convert.stats;
console.log(
  `\n${year} 年：收錄賽事 ${s.games} 局、${s.series} 個系列賽；本機已有該時段而略過 ${s.excludedGames} 局`,
);
console.log(
  `各賽事：${Object.entries(r.gamesByCompetition)
    .map(([c, n]) => `${c} ${n}`)
    .join("、")}`,
);
for (const w of r.convert.warnings) console.log(`注意：${w}`);

const limit = values.all ? Infinity : 15;
const renamed = r.mappedTeams.filter((m) => m.method === "fuzzy" || m.oeName !== m.localName);
console.log(
  `\n隊伍：對到本機 ${r.mappedTeams.length} 支（名稱不同或規則推定 ${renamed.length} 支）、新增 ${r.newTeams.length} 支`,
);
for (const m of renamed.slice(0, limit))
  console.log(`  ${m.oeName} → ${m.localName}（${m.method}，${m.games} 局）`);
if (r.newTeams.length > 0) {
  console.log(`新增隊伍${values.all ? "" : "（前 15 支，--all 看全部）"}：`);
  for (const t of r.newTeams.slice(0, limit))
    console.log(`  ${t.name}（${t.competitions.join("/")}，${t.games} 局）`);
}
console.log(`選手：對到本機 ${r.players.mapped} 位、新增 ${r.players.created} 位`);
for (const c of r.conflicts) console.log(`衝突（已改為新增）：${c}`);

const preview = r.preview;
if (!preview) process.exit(1);
console.log("\n類型          新增  更新  未變");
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
  console.log("\n以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
if (!values["skip-backup"]) {
  const dir = path.join(process.cwd(), "data", "backups");
  mkdirSync(dir, { recursive: true });
  const backup = path.join(
    dir,
    `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-oracles-${year}.sqlite`,
  );
  await db.backup(backup);
  console.log(`已備份：${backup}`);
}
applyOraclePreview(db, preview);
console.log(`已寫入 ${year} 年。`);
