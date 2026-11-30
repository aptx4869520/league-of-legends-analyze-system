/**
 * 合併重複的選手紀錄（使用者 2026-11-28，`player-merge.ts`）。
 *   npm run merge:players              # 找出同名組合、查 Leaguepedia 效力期間比對，只列預覽
 *   npm run merge:players -- --confirm # 先備份到 data/backups/ 再合併「效力期間吻合」的組合
 * Leaguepedia 查詢有本機快取（data/cache/leaguepedia/），預覽後再加 --confirm 不會重新請求。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import {
  applyPlayerMerge,
  buildTenures,
  duplicateGroups,
  judgeDuplicates,
  previewPlayerMerge,
  type Tenure,
} from "@/server/services/esports/player-merge";

const { values } = parseArgs({
  options: {
    confirm: { type: "boolean", default: false },
    verbose: { type: "boolean", default: false },
  },
});
const db = getDatabase();
const groups = duplicateGroups(db);
const client = createLeaguepediaClient();
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const events = new Map<string, Array<{ team: string; date: string; direction: string }>>();
const pages = [...new Set(groups.map((g) => g.page))];
try {
  for (let i = 0; i < pages.length; i += 40) {
    const batch = pages.slice(i, i + 40);
    const res = await client.query({
      tables: "RosterChanges=RC",
      fields: "RC.Player=Player,RC.Team=Team,RC.Date_Sort=Date,RC.Direction=Direction",
      where: `RC.Player IN (${batch.map(quote).join(",")})`,
    });
    for (const r of res) {
      if (!r.Player || !r.Team || !r.Date || !r.Direction) continue;
      const k = r.Player.toLowerCase();
      events.set(k, [
        ...(events.get(k) ?? []),
        { team: r.Team, date: r.Date.slice(0, 10), direction: r.Direction },
      ]);
    }
    console.log(`已查 ${Math.min(i + 40, pages.length)}／${pages.length} 位`);
  }
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
const tenures = new Map<string, Tenure[]>([...events].map(([k, list]) => [k, buildTenures(list)]));
const verdicts = judgeDuplicates(db, groups, tenures);
const ok = verdicts.filter((v) => v.ok);
for (const v of verdicts)
  if (v.ok || values.verbose)
    console.log(
      `${v.ok ? "合併" : "略過"}  ${v.handle.padEnd(14)} ${v.from} → ${v.into}  ${v.games} 局（${v.teams}）  ${v.reason}`,
    );
console.log(
  `\n同名組合 ${groups.length} 組、候選 ${verdicts.length} 筆：吻合 ${ok.length} 筆，略過 ${verdicts.length - ok.length} 筆（--verbose 列出略過原因）。`,
);
const preview = previewPlayerMerge(
  db,
  ok.map((v) => ({ from: v.from, into: v.into })),
);
if (preview.problems.length > 0) {
  console.error(`\n發現問題，未合併：\n- ${preview.problems.join("\n- ")}`);
  process.exit(1);
}
if (!values.confirm) {
  console.log("以上為預覽，尚未寫入。確認後加上 --confirm（會先備份資料庫）。");
  process.exit(0);
}
const dir = path.join(process.cwd(), "data", "backups");
mkdirSync(dir, { recursive: true });
const backup = path.join(
  dir,
  `app-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-before-player-merge.sqlite`,
);
await db.backup(backup);
console.log(`已備份：${backup}`);
applyPlayerMerge(db, preview);
console.log(`已合併 ${preview.pairs.length} 筆。`);

// 以選手 ID 為索引的本機快取：照片索引搬到保留的那筆（已有照片時不覆蓋）、轉會消息裡的選手 ID 改寫。
const into = new Map(preview.pairs.map((p) => [p.from, p.into]));
const writeJson = (file: string, data: unknown) => {
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
};
const mediaIndex = path.join(process.cwd(), "data", "cache", "media", "index.json");
if (existsSync(mediaIndex)) {
  const idx = JSON.parse(readFileSync(mediaIndex, "utf8")) as { players?: Record<string, string> };
  let moved = 0;
  for (const [from, to] of into) {
    const f = idx.players?.[from];
    if (!f) continue;
    if (!idx.players![to]) {
      idx.players![to] = f;
      moved++;
    }
    delete idx.players![from];
  }
  writeJson(mediaIndex, idx);
  console.log(`照片索引：搬過去 ${moved} 張`);
}
const news = path.join(process.cwd(), "data", "cache", "transfer-news.json");
if (existsSync(news)) {
  let text = readFileSync(news, "utf8");
  let n = 0;
  for (const [from, to] of into)
    text = text.replaceAll(`"${from}"`, () => {
      n++;
      return `"${to}"`;
    });
  writeFileSync(`${news}.tmp`, text);
  renameSync(`${news}.tmp`, news);
  console.log(`轉會消息：改寫 ${n} 處選手 ID`);
}
