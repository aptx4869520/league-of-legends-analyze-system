/**
 * 合併改名造成的重複隊伍（ADR-031 F-09a）。
 *   npm run merge:teams -- --pair 舊ID=保留ID [--pair …]            # 預覽
 *   npm run merge:teams -- --pair 舊ID=保留ID [--pair …] --confirm  # 先備份到 data/backups/ 再合併
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { applyTeamMerge, previewTeamMerge } from "@/server/services/esports/team-merge";

const { values } = parseArgs({
  options: {
    pair: { type: "string", multiple: true, default: [] },
    confirm: { type: "boolean", default: false },
  },
});
const pairs = values.pair.map((s) => {
  const [from, into] = s.split("=");
  return { from, into };
});
if (pairs.length === 0 || pairs.some((p) => !p.from || !p.into)) {
  console.error("用法：npm run merge:teams -- --pair 舊ID=保留ID [--confirm]");
  process.exit(2);
}
const db = getDatabase();
const p = previewTeamMerge(db, pairs);
for (const x of p.pairs) {
  const c = x.counts;
  console.log(
    `${x.fromName}（${x.from}）→ ${x.intoName}（${x.into}）：系列賽 ${c.series}、對局 ${c.games}、參賽者 ${c.participants}、隊伍數據 ${c.teamStats}、名單 ${c.roster}、外部 ID ${c.externalIds}`,
  );
}
if (p.problems.length > 0) {
  console.error(`\n發現問題，未合併：\n- ${p.problems.join("\n- ")}`);
  process.exit(1);
}
if (!values.confirm) {
  console.log("\n以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
const dir = path.join(process.cwd(), "data", "backups");
mkdirSync(dir, { recursive: true });
const backup = path.join(
  dir,
  `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-team-merge.sqlite`,
);
await db.backup(backup);
console.log(`已備份：${backup}`);
applyTeamMerge(db, p);
console.log(`已合併 ${p.pairs.length} 組。`);
