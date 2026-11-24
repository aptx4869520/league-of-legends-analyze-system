/**
 * 看重播時補 Series Ban（使用者 2026-11-07）：直播才有比賽資料，重播只有畫面。
 * 用畫面已讀到的禁選與選用，比對資料庫裡這兩隊的對局，認出正在看哪一局，再帶入同系列前幾局的選用。
 * 不辨識轉播上那塊 Series Ban 小圖：圖太小容易認錯，資料庫的紀錄才準。
 */
import type Database from "better-sqlite3";
import { getDatabase } from "@/server/db/client";
import { seriesBanOf } from "@/lib/draft/simulator";
import { ROLES } from "@/lib/domain/esports";

/** 至少讀到這麼多隻才比對：太少時常用英雄會同時符合很多局。 */
const MIN_SEEN = 3;
/** 讀到的英雄要有這個比例出現在那一局；不要求全中，畫面辨識偶爾會認錯一隻。 */
const MIN_MATCH_RATIO = 0.8;

export interface SeriesBanMatch {
  seriesId: string;
  /** 正在看的是第幾局。 */
  game: number;
  /** 前幾局的選用，每局依藍方上到輔、紅方上到輔；不是 Fearless 時為空陣列。 */
  fearless: string[];
}

interface GameRow {
  id: string;
  series: string;
  ordinal: number;
  blue: string | null;
}

export function findSeriesBan(
  db: Database.Database,
  teams: readonly [string, string],
  seen: readonly string[],
): SeriesBanMatch | null {
  const unique = [...new Set(seen)];
  if (unique.length < MIN_SEEN) return null;
  const games = db
    .prepare(
      `SELECT g.id, g.series_id AS series, g.ordinal, g.blue_team_id AS blue
       FROM game g JOIN series s ON s.id = g.series_id
       WHERE g.status = 'completed'
         AND ((s.team1_id = @a AND s.team2_id = @b) OR (s.team1_id = @b AND s.team2_id = @a))`,
    )
    .all({ a: teams[0], b: teams[1] }) as GameRow[];
  if (games.length === 0) return null;

  const drafted = db.prepare(
    "SELECT champion_id AS c FROM draft_action WHERE game_id = ? AND champion_id IS NOT NULL",
  );
  const picked = db.prepare(
    "SELECT champion_id AS c, team_id AS team, role FROM game_participant WHERE game_id = ? AND champion_id IS NOT NULL",
  );
  const banned = db.prepare("SELECT bans_json AS bans FROM game_team_stat WHERE game_id = ?");
  const picksOf = (id: string) =>
    picked.all(id) as Array<{ c: string; team: string; role: (typeof ROLES)[number] }>;

  let best: { game: GameRow; hits: number } | null = null;
  let tied = false;
  for (const game of games) {
    const set = new Set<string>([
      ...(drafted.all(game.id) as Array<{ c: string }>).map((r) => r.c),
      ...picksOf(game.id).map((r) => r.c),
      ...(banned.all(game.id) as Array<{ bans: string }>).flatMap(
        (r) => JSON.parse(r.bans) as string[],
      ),
    ]);
    const hits = unique.filter((c) => set.has(c)).length;
    if (hits / unique.length < MIN_MATCH_RATIO) continue;
    if (!best || hits > best.hits) {
      best = { game, hits };
      tied = false;
    } else if (hits === best.hits) {
      tied = true;
    }
  }
  // 同時符合好幾局就先不猜，等讀到更多英雄。
  if (!best || tied) return null;

  const { game } = best;
  const inSeries = games
    .filter((g) => g.series === game.series)
    .sort((a, b) => a.ordinal - b.ordinal);
  const picksByGame = inSeries.map((g) => {
    const rows = picksOf(g.id);
    const ordered = (blue: boolean) =>
      ROLES.flatMap((role) =>
        rows.filter((r) => r.role === role && (r.team === g.blue) === blue).map((r) => r.c),
      );
    return [...ordered(true), ...ordered(false)];
  });
  const index = inSeries.findIndex((g) => g.id === game.id);
  return { seriesId: game.series, game: game.ordinal, fearless: seriesBanOf(picksByGame, index) };
}

/** API 用：連到正式資料庫。 */
export const lookupSeriesBan = (teams: readonly [string, string], seen: readonly string[]) =>
  findSeriesBan(getDatabase(), teams, seen);
