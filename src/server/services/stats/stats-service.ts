import type Database from "better-sqlite3";
import { rateWithInterval, type RateWithInterval } from "@/lib/stats/rates";
import { getDatabase } from "@/server/db/client";

export interface ChampionStat {
  championId: string;
  picks: number;
  wins: number;
  bans: number;
  /** 篩選範圍內有選角資料的總局數。 */
  games: number;
  pickRate: number;
  banRate: number;
  presence: number;
  winRate: RateWithInterval;
  roles: Array<{ role: string; picks: number }>;
}

export interface StatsFilter {
  competitionIds?: string[];
  /** 版本前綴，例如 "16.21"（符合 "16.21" 與 "16.21.1"）。 */
  patch?: string | null;
}

export interface StatsResult {
  games: number;
  /** 有 BP 看板禁用紀錄的局數（禁用率的分母）。 */
  gamesWithBans: number;
  champions: ChampionStat[];
}

/**
 * 英雄職業賽統計（H-03）：只計已結束且有勝方的對局。
 * 選角來自每局選手英雄；禁用只來自 BP 看板紀錄（匯入 CSV 無法還原禁選順序）。
 */
export class StatsService {
  constructor(private readonly db: Database.Database) {}

  championStats(filter: StatsFilter = {}): StatsResult {
    const where: string[] = ["g.status = 'completed'", "g.winner_team_id IS NOT NULL"];
    const args: Record<string, unknown> = {};
    if (filter.competitionIds?.length) {
      where.push(
        `s.competition_id IN (${filter.competitionIds.map((_, i) => `@c${i}`).join(",")})`,
      );
      filter.competitionIds.forEach((c, i) => (args[`c${i}`] = c));
    }
    if (filter.patch) {
      where.push("(g.patch_version = @patch OR g.patch_version LIKE @patchPrefix)");
      args.patch = filter.patch;
      args.patchPrefix = `${filter.patch}.%`;
    }
    const gameFilter = `FROM game g JOIN series s ON s.id = g.series_id WHERE ${where.join(" AND ")}`;

    const games = (
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT g.id) AS n ${gameFilter} AND EXISTS (SELECT 1 FROM game_participant gp WHERE gp.game_id = g.id AND gp.champion_id IS NOT NULL)`,
        )
        .get(args) as { n: number }
    ).n;
    const gamesWithBans = (
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT g.id) AS n ${gameFilter} AND EXISTS (SELECT 1 FROM draft_action da WHERE da.game_id = g.id AND da.type = 'ban')`,
        )
        .get(args) as { n: number }
    ).n;

    const picks = this.db
      .prepare(
        `SELECT gp.champion_id AS c, gp.role AS role, COUNT(*) AS picks,
           SUM(CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END) AS wins
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id IS NOT NULL
         GROUP BY gp.champion_id, gp.role`,
      )
      .all(args) as Array<{ c: string; role: string; picks: number; wins: number }>;
    const bans = this.db
      .prepare(
        `SELECT da.champion_id AS c, COUNT(*) AS bans
         FROM draft_action da JOIN game g ON g.id = da.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND da.type = 'ban' AND da.champion_id IS NOT NULL
         GROUP BY da.champion_id`,
      )
      .all(args) as Array<{ c: string; bans: number }>;

    const map = new Map<
      string,
      { picks: number; wins: number; bans: number; roles: Map<string, number> }
    >();
    const entry = (c: string) => {
      if (!map.has(c)) map.set(c, { picks: 0, wins: 0, bans: 0, roles: new Map() });
      return map.get(c)!;
    };
    for (const p of picks) {
      const e = entry(p.c);
      e.picks += p.picks;
      e.wins += p.wins;
      e.roles.set(p.role, (e.roles.get(p.role) ?? 0) + p.picks);
    }
    for (const b of bans) entry(b.c).bans += b.bans;

    const champions = [...map.entries()].map(([championId, e]) => ({
      championId,
      picks: e.picks,
      wins: e.wins,
      bans: e.bans,
      games,
      pickRate: games > 0 ? e.picks / games : 0,
      banRate: gamesWithBans > 0 ? e.bans / gamesWithBans : 0,
      presence: games > 0 ? Math.min(1, (e.picks + e.bans) / games) : 0,
      winRate: rateWithInterval(e.wins, e.picks),
      roles: [...e.roles.entries()]
        .map(([role, n]) => ({ role, picks: n }))
        .sort((a, b) => b.picks - a.picks),
    }));
    champions.sort(
      (a, b) =>
        b.presence - a.presence || b.picks - a.picks || a.championId.localeCompare(b.championId),
    );
    return { games, gamesWithBans, champions };
  }
}

export function getStatsService(): StatsService {
  return new StatsService(getDatabase());
}
