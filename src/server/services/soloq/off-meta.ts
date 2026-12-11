/**
 * 全英雄冷門流派（ADR-518）：掃一次 14 天的單排出場要數秒（同步查詢會卡住整個網站），
 * 所以由腳本先算好存成快照，頁面只讀檔。新資料太少時不覆寫，頁面沿用上一份。
 */
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { itemTier } from "@/lib/catalog/item-groups";
import type { Item } from "@/lib/domain/catalog";
import {
  buildPath,
  itemPath,
  OFF_META_MAX_SHARE,
  OFF_META_MIN_GAMES,
  pathCore,
  type BuildPath,
  type OffMetaEntry,
  type OffMetaSnapshot,
} from "@/lib/stats/build-paths";

const DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 區間內至少要有幾場對局才產生快照。 */
export const OFF_META_MIN_MATCHES = 5000;
const SNAPSHOT = path.join(process.cwd(), "data", "cache", "off-meta.json");

/** 計算快照；區間內對局不足時回傳 null。until 預設為資料庫最新一場。 */
export function computeOffMeta(
  db: Database.Database,
  items: Map<string, Item>,
  { until, minMatches = OFF_META_MIN_MATCHES }: { until?: Date; minMatches?: number } = {},
): { matches: number; snapshot: OffMetaSnapshot | null } {
  const latest = db.prepare("SELECT MAX(game_start) AS at FROM soloq_match").get() as {
    at: string | null;
  };
  const endMs = until?.getTime() ?? (latest.at ? Date.parse(latest.at) + 1 : 0);
  const range = {
    start: new Date(endMs - DAYS * DAY_MS).toISOString(),
    end: new Date(endMs).toISOString(),
  };
  const span = db
    .prepare(
      `SELECT COUNT(*) AS n, MIN(game_start) AS lo, MAX(game_start) AS hi FROM soloq_match
       WHERE game_start >= @start AND game_start < @end`,
    )
    .get(range) as { n: number; lo: string | null; hi: string | null };
  if (span.n < minMatches || !span.lo || !span.hi) return { matches: span.n, snapshot: null };

  const paths = new Map([...items].map(([id, i]) => [id, itemPath(i)]));
  const pathOf = (id: string) => paths.get(id) ?? null;
  const isCompleted = (id: string) => {
    const i = items.get(id);
    return !!i && itemTier(i) === "legendary";
  };
  type Group = { wins: number; rows: Array<{ win: boolean; purchases: string | null }> };
  const champions = new Map<string, Map<BuildPath, Group>>();
  const rows = db
    .prepare(
      `SELECT p.champion_id AS c, p.win AS win, p.items_json AS items, p.purchases_json AS purchases
       FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
       WHERE m.game_start >= @start AND m.game_start < @end`,
    )
    .iterate(range) as IterableIterator<{
    c: string;
    win: number;
    items: string;
    purchases: string | null;
  }>;
  for (const r of rows) {
    const p = buildPath(JSON.parse(r.items) as string[], pathOf);
    if (!p) continue;
    let groups = champions.get(r.c);
    if (!groups) champions.set(r.c, (groups = new Map()));
    let g = groups.get(p);
    if (!g) groups.set(p, (g = { wins: 0, rows: [] }));
    g.wins += r.win;
    g.rows.push({ win: r.win === 1, purchases: r.purchases });
  }

  const entries: OffMetaEntry[] = [];
  for (const [championId, groups] of champions) {
    const sorted = [...groups].sort((a, b) => b[1].rows.length - a[1].rows.length);
    const total = sorted.reduce((s, [, g]) => s + g.rows.length, 0);
    for (const [p, g] of sorted.slice(1)) {
      const games = g.rows.length;
      const share = games / total;
      // Hybrid 是各種出法的混合、Utility 多半是換到輔助路線，都不是明確的冷門玩法，不列入探索圖。
      if (p === "Hybrid" || p === "Utility") continue;
      if (games < OFF_META_MIN_GAMES || share > OFF_META_MAX_SHARE) continue;
      const core = pathCore(
        g.rows.map((r) => ({
          win: r.win,
          purchases: r.purchases ? (JSON.parse(r.purchases) as Array<[string, number]>) : null,
        })),
        isCompleted,
      ).items[0];
      entries.push({ championId, path: p, games, wins: g.wins, share, core: core?.value ?? [] });
    }
  }
  entries.sort((a, b) => b.games - a.games);
  return {
    matches: span.n,
    snapshot: { from: span.lo, to: span.hi, matches: span.n, entries },
  };
}

export function writeOffMeta(snapshot: OffMetaSnapshot, file = SNAPSHOT) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot));
  fs.renameSync(tmp, file);
}

/** 讀快照；還沒產生過或檔案壞掉時為 null。 */
export function readOffMeta(file = SNAPSHOT): OffMetaSnapshot | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as OffMetaSnapshot;
  } catch {
    return null;
  }
}
