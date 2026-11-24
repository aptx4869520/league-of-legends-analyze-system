import type Database from "better-sqlite3";
import { getDatabase } from "@/server/db/client";
import { ROLES, type Role } from "@/lib/domain/esports";

export interface ChampionRoleUsage {
  championId: string;
  games: number;
  wins: number;
}

/**
 * 賽事（與年份）各位置的英雄選用次數與勝場（使用者 2026-11-23，ADR-506：Champions 可切換成樹狀圖）。
 * 依位置分組、選用多到少；只算有勝方的已結束對局。
 */
export function championRoleUsage(
  filter: { competitionId: string; year: number | null },
  db: Database.Database = getDatabase(),
): Record<Role, ChampionRoleUsage[]> {
  const rows = db
    .prepare(
      `SELECT gp.role, gp.champion_id AS championId, COUNT(*) AS games,
              SUM(CASE WHEN gp.team_id = g.winner_team_id THEN 1 ELSE 0 END) AS wins
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
        WHERE s.competition_id = ? AND (? IS NULL OR substr(s.scheduled_at, 1, 4) = ?)
          AND gp.champion_id IS NOT NULL AND g.winner_team_id IS NOT NULL
        GROUP BY gp.role, gp.champion_id
        ORDER BY games DESC, gp.champion_id`,
    )
    .all(
      filter.competitionId,
      filter.year,
      filter.year === null ? null : String(filter.year),
    ) as Array<ChampionRoleUsage & { role: Role }>;
  const out = Object.fromEntries(ROLES.map((r) => [r, [] as ChampionRoleUsage[]])) as Record<
    Role,
    ChampionRoleUsage[]
  >;
  for (const { role, ...r } of rows) out[role]?.push(r);
  return out;
}
