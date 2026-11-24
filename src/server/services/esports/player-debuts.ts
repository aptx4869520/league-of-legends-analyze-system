/**
 * 選手的一級賽事出道日（ADR-514）：Leaguepedia ScoreboardPlayers 裡最早一場一級賽事（Tournaments.TournamentLevel＝Primary）的日期，
 * 排除盃賽（KeSPA Cup、Demacia Cup：次級與業餘選手也會打，會把出道日提早，例如 Keria 2017 → 實際 2020）。
 * 本機比賽資料只從 2015 年開始（Faker 實際 2013-04 出道），所以年資改用這份資料；沒有資料的選手退回本機最早一場出賽。
 * 存成快取檔 data/cache/player-debuts.json（不改資料庫 schema），只收近一年半出賽過、有 Leaguepedia 對應的選手。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";

export interface PlayerDebutFile {
  meta: { source: "leaguepedia"; fetchedAt: string; basis: "personal-noncommercial" };
  /** 本站選手 ID → 出道日（YYYY-MM-DD）。 */
  debuts: Record<string, string>;
  /**
   * 2015 年前出道的選手在 2015 年前效力過的隊伍（使用者 2026-11-24：本機比賽資料從 2015 年開始，
   * Team History 缺 Faker 的 SKT T1 2013–2014）：Leaguepedia 隊名、第一場與最後一場日期、一級賽事場數，舊到新。
   */
  early?: Record<string, EarlyStint[]>;
}

export interface EarlyStint {
  /** Leaguepedia 隊名（例如「SK Telecom T1 K」）。 */
  team: string;
  first: string;
  last: string;
  games: number;
}

/** 本機比賽資料的起始年；早於這年的隊伍經歷另外向 Leaguepedia 查。 */
export const LOCAL_DATA_FROM = "2015-01-01";

/** 不算出道的盃賽（Leagues.League_Short）。 */
export const DEBUT_EXCLUDED_LEAGUES = ["KeSPA Cup", "DC"];

const defaultFile = () => path.join(process.cwd(), "data", "cache", "player-debuts.json");
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

export async function syncPlayerDebuts(options: {
  db: Database.Database;
  client: Pick<LeaguepediaClient, "query">;
  /** 只查這天之後出賽過的選手（ISO）。 */
  activeSince: string;
  file?: string;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ players: number; found: number }> {
  const log = options.log ?? (() => {});
  const file = options.file ?? defaultFile();
  const players = (
    options.db
      .prepare(
        `SELECT DISTINCT e.external_id AS ext, e.internal_id AS id
           FROM external_identity e
           JOIN game_participant gp ON gp.player_id = e.internal_id
           JOIN game g ON g.id = gp.game_id
          WHERE e.provider_id = ? AND e.entity_type = 'player' AND e.external_id LIKE 'lp:player:%'
            AND g.started_at >= ?`,
      )
      .all(LEAGUEPEDIA_PROVIDER_ID, options.activeSince) as Array<{ ext: string; id: string }>
  ).map((p) => ({ page: p.ext.slice("lp:player:".length), id: p.id }));
  // Leaguepedia 的連結大小寫不一致（Knight／knight），用小寫比對、取較早的日期。
  const idByPage = new Map(players.map((p) => [p.page.toLowerCase(), p.id]));
  const debuts: Record<string, string> = {};
  const excluded = DEBUT_EXCLUDED_LEAGUES.map(quote).join(",");
  for (let i = 0; i < players.length; i += 40) {
    const batch = players.slice(i, i + 40);
    const rows = await options.client.query({
      tables: "ScoreboardPlayers=SP,Tournaments=T,Leagues=L",
      joinOn: "SP.OverviewPage=T.OverviewPage,T.League=L.League",
      fields: "SP.Link=Link,MIN(SP.DateTime_UTC)=First",
      where: `SP.Link IN (${batch.map((p) => quote(p.page)).join(",")}) AND T.TournamentLevel='Primary' AND (L.League_Short IS NULL OR L.League_Short NOT IN (${excluded}))`,
      groupBy: "SP.Link",
    });
    for (const r of rows) {
      const id = idByPage.get((r.Link ?? "").toLowerCase());
      const date = (r.First ?? "").slice(0, 10);
      if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (!debuts[id] || date < debuts[id]) debuts[id] = date;
    }
    log(`出道日：${Math.min(i + 40, players.length)}/${players.length}`);
  }
  // 一筆都沒查到多半是來源出問題，保留上一份（AGENTS 第 10 條）。
  if (Object.keys(debuts).length === 0) return { players: players.length, found: 0 };
  // 2015 年前出道的人：再查 2015 年前每支隊伍的第一場、最後一場與場數（同一組一級賽事條件）。
  const veterans = players.filter((p) => debuts[p.id] && debuts[p.id] < LOCAL_DATA_FROM);
  const early: Record<string, EarlyStint[]> = {};
  for (let i = 0; i < veterans.length; i += 40) {
    const batch = veterans.slice(i, i + 40);
    const rows = await options.client.query({
      tables: "ScoreboardPlayers=SP,Tournaments=T,Leagues=L",
      joinOn: "SP.OverviewPage=T.OverviewPage,T.League=L.League",
      fields:
        "SP.Link=Link,SP.Team=Team,MIN(SP.DateTime_UTC)=First,MAX(SP.DateTime_UTC)=Last,COUNT(*)=Games",
      where: `SP.Link IN (${batch.map((p) => quote(p.page)).join(",")}) AND SP.DateTime_UTC < ${quote(LOCAL_DATA_FROM)} AND T.TournamentLevel='Primary' AND (L.League_Short IS NULL OR L.League_Short NOT IN (${excluded}))`,
      groupBy: "SP.Link,SP.Team",
    });
    for (const r of rows) {
      const id = idByPage.get((r.Link ?? "").toLowerCase());
      const first = (r.First ?? "").slice(0, 10);
      const last = (r.Last ?? "").slice(0, 10);
      if (!id || !r.Team || !/^\d{4}-\d{2}-\d{2}$/.test(first)) continue;
      (early[id] ??= []).push({ team: r.Team.trim(), first, last, games: Number(r.Games) || 0 });
    }
  }
  for (const list of Object.values(early)) list.sort((a, b) => a.first.localeCompare(b.first));
  log(`2015 年前出道：${veterans.length} 位，查到早期隊伍 ${Object.keys(early).length} 位`);
  const data: PlayerDebutFile = {
    meta: {
      source: "leaguepedia",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
    },
    debuts,
    early,
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(data)}\n`);
  renameSync(`${file}.tmp`, file);
  cache = null;
  return { players: players.length, found: Object.keys(debuts).length };
}

let cache: { mtime: number; data: PlayerDebutFile } | null = null;

/** 選手 ID → 出道日；尚未同步回傳空物件。 */
export function playerDebuts(file = defaultFile()): Record<string, string> {
  if (!existsSync(file)) return {};
  try {
    const { mtimeMs } = statSync(file);
    if (cache && cache.mtime === mtimeMs) return cache.data.debuts;
    const data = JSON.parse(readFileSync(file, "utf8")) as PlayerDebutFile;
    cache = { mtime: mtimeMs, data };
    return data.debuts ?? {};
  } catch {
    return {};
  }
}

/** 選手 ID → 2015 年前的隊伍經歷（舊到新）；沒有資料回傳空陣列。 */
export function playerEarlyStints(playerId: string, file = defaultFile()): EarlyStint[] {
  playerDebuts(file);
  return cache?.data.early?.[playerId] ?? [];
}

/** 兩個日期（YYYY-MM-DD）之間的整月數。 */
export function monthsBetween(from: string, to: string): number {
  const m =
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    (Number(to.slice(5, 7)) - Number(from.slice(5, 7))) -
    (to.slice(8, 10) < from.slice(8, 10) ? 1 : 0);
  return Math.max(0, m);
}
