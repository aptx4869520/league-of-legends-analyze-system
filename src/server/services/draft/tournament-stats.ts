import type Database from "better-sqlite3";
import { getDatabase } from "@/server/db/client";
import {
  fearlessChampionStats,
  type ChampionTournamentStat,
  type TournamentGame,
} from "@/lib/draft/tournament-stats";

/** 同一賽事相隔超過這麼久就算另一段（例如聯賽的不同賽季）；Worlds 的 Play-In 到決賽算同一段。 */
const SEGMENT_GAP_DAYS = 30;
const CACHE_MS = 5 * 60_000;
const DAY = 86_400_000;

export interface TournamentStats {
  competition: { id: string; name: string; from: string; to: string };
  games: number;
  champions: Record<string, ChampionTournamentStat>;
}

const cache = new Map<string, { at: number; value: TournamentStats | null }>();

/** 兩隊最近所在賽事的這一段，所有已結束對局的英雄數據（本機賽後資料，不含還沒匯入的局）。 */
export function tournamentStats(
  teamIds: readonly string[],
  now = Date.now(),
  db: Database.Database = getDatabase(),
): TournamentStats | null {
  const key = [...teamIds].sort().join("|");
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const value = compute(teamIds, now, db);
  cache.set(key, { at: now, value });
  return value;
}

function compute(
  teamIds: readonly string[],
  now: number,
  db: Database.Database,
): TournamentStats | null {
  if (teamIds.length === 0) return null;
  const marks = teamIds.map(() => "?").join(",");
  const latest = db
    .prepare(
      `SELECT s.competition_id AS id, c.name AS name FROM series s JOIN competition c ON c.id = s.competition_id
       WHERE (s.team1_id IN (${marks}) OR s.team2_id IN (${marks})) AND s.status = 'completed'
       ORDER BY s.scheduled_at DESC LIMIT 1`,
    )
    .get(...teamIds, ...teamIds) as { id: string; name: string } | undefined;
  if (!latest) return null;
  const series = db
    .prepare(
      `SELECT id, scheduled_at AS at FROM series
       WHERE competition_id = ? AND status = 'completed' AND scheduled_at <= ?
       ORDER BY scheduled_at DESC`,
    )
    .all(latest.id, new Date(now).toISOString()) as Array<{ id: string; at: string }>;
  const segment: typeof series = [];
  for (const s of series) {
    const prev = segment.at(-1);
    if (prev && Date.parse(prev.at) - Date.parse(s.at) > SEGMENT_GAP_DAYS * DAY) break;
    segment.push(s);
  }
  if (segment.length === 0) return null;
  segment.reverse();
  const gamesOf = db.prepare(
    `SELECT id, winner_team_id AS winner FROM game
     WHERE series_id = ? AND status = 'completed' AND winner_team_id IS NOT NULL ORDER BY ordinal`,
  );
  const picksOf = db.prepare(
    `SELECT champion_id AS championId, team_id AS teamId FROM game_participant
     WHERE game_id = ? AND champion_id IS NOT NULL`,
  );
  const bansOf = db.prepare("SELECT bans_json AS bans FROM game_team_stat WHERE game_id = ?");
  const games: TournamentGame[] = segment.flatMap((s) =>
    (gamesOf.all(s.id) as Array<{ id: string; winner: string }>).map((g) => ({
      seriesId: s.id,
      winnerTeamId: g.winner,
      picks: picksOf.all(g.id) as Array<{ championId: string; teamId: string }>,
      bans: (bansOf.all(g.id) as Array<{ bans: string }>).flatMap(
        (b) => JSON.parse(b.bans) as string[],
      ),
    })),
  );
  return {
    competition: {
      id: latest.id,
      name: latest.name,
      from: segment[0].at,
      to: segment[segment.length - 1].at,
    },
    ...fearlessChampionStats(games),
  };
}
