import type Database from "better-sqlite3";
import {
  DraftPredictionRepository,
  type DraftPredictionRow,
} from "@/server/repositories/draft-prediction-repository";

const WINDOW_MS = 24 * 3_600_000;

export interface DraftPredictionSummary {
  n: number;
  accuracy: number;
  logLoss: number;
  eloAccuracy: number;
  eloLogLoss: number;
}

/** 已結算預測的線上表現：模型對 Elo，用的是賽前存下的數字，不是回測。 */
export function summarizeDraftPredictions(
  rows: readonly DraftPredictionRow[],
): DraftPredictionSummary {
  const done = rows.filter((r) => r.blueWon !== null);
  const n = done.length;
  if (n === 0) return { n: 0, accuracy: 0, logLoss: 0, eloAccuracy: 0, eloLogLoss: 0 };
  const score = (pick: (r: DraftPredictionRow) => number) => {
    let hit = 0;
    let loss = 0;
    for (const r of done) {
      const p = pick(r);
      if (p > 0.5 === r.blueWon) hit++;
      loss -= Math.log(r.blueWon ? p : 1 - p);
    }
    return { accuracy: hit / n, logLoss: loss / n };
  };
  const m = score((r) => r.blueWinProbability);
  const e = score((r) => r.eloProbability);
  return { n, ...m, eloAccuracy: e.accuracy, eloLogLoss: e.logLoss };
}

/** 把預測對到打完的對局。兩邊的藍紅方可能和直播標示相反，所以只比隊伍與陣容，勝負依預測時的藍方計算。 */
export function settleDraftPredictions(db: Database.Database, now = new Date()) {
  const repo = new DraftPredictionRepository(db);
  const candidates = db.prepare(
    `SELECT g.id, g.winner_team_id AS winner, COALESCE(g.started_at, s.scheduled_at) AS at
     FROM game g JOIN series s ON s.id = g.series_id
     WHERE g.status = 'completed' AND g.winner_team_id IS NOT NULL
       AND ((g.blue_team_id = @a AND g.red_team_id = @b) OR (g.blue_team_id = @b AND g.red_team_id = @a))`,
  );
  const lineup = db.prepare(
    "SELECT champion_id AS c FROM game_participant WHERE game_id = ? AND team_id = ? AND champion_id IS NOT NULL",
  );
  const same = (gameId: string, teamId: string, picks: readonly string[]) => {
    const local = (lineup.all(gameId, teamId) as Array<{ c: string }>).map((r) => r.c).sort();
    return local.length === 5 && local.join() === [...picks].sort().join();
  };
  let settled = 0;
  for (const p of repo.unsettled()) {
    const at = Date.parse(p.predictedAt);
    const hit = (
      candidates.all({ a: p.blueTeamId, b: p.redTeamId }) as Array<{
        id: string;
        winner: string;
        at: string;
      }>
    ).find(
      (g) =>
        Math.abs(Date.parse(g.at) - at) <= WINDOW_MS &&
        same(g.id, p.blueTeamId, p.bluePicks) &&
        same(g.id, p.redTeamId, p.redPicks),
    );
    if (!hit) continue;
    repo.settle(p.id, hit.id, hit.winner === p.blueTeamId, now.toISOString());
    settled++;
  }
  return {
    settled,
    pending: repo.pendingCount(),
    summary: summarizeDraftPredictions(repo.settled()),
  };
}
