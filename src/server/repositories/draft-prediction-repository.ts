import type Database from "better-sqlite3";

export interface DraftPredictionRow {
  id: string;
  eventId: string;
  gameNumber: number;
  blueTeamId: string;
  redTeamId: string;
  bluePicks: string[];
  redPicks: string[];
  predictedAt: string;
  blueWinProbability: number;
  eloProbability: number;
  modelVersion: string;
  gameId: string | null;
  blueWon: boolean | null;
}

interface Raw {
  id: string;
  event_id: string;
  game_number: number;
  blue_team_id: string;
  red_team_id: string;
  blue_picks_json: string;
  red_picks_json: string;
  predicted_at: string;
  blue_win_probability: number;
  elo_probability: number;
  model_version: string;
  game_id: string | null;
  blue_won: number | null;
}

const toRow = (r: Raw): DraftPredictionRow => ({
  id: r.id,
  eventId: r.event_id,
  gameNumber: r.game_number,
  blueTeamId: r.blue_team_id,
  redTeamId: r.red_team_id,
  bluePicks: JSON.parse(r.blue_picks_json) as string[],
  redPicks: JSON.parse(r.red_picks_json) as string[],
  predictedAt: r.predicted_at,
  blueWinProbability: r.blue_win_probability,
  eloProbability: r.elo_probability,
  modelVersion: r.model_version,
  gameId: r.game_id,
  blueWon: r.blue_won === null ? null : r.blue_won === 1,
});

/** 賽前存下的 BP 勝率（ADR-109）：賽後比對，才知道線上真正預測得準不準。 */
export class DraftPredictionRepository {
  constructor(private readonly db: Database.Database) {}

  /** 同一局只留一筆；還沒結算時，辨識更正後的陣容會覆寫（第一次讀到的可能是誤判）。 */
  save(
    p: Omit<DraftPredictionRow, "id" | "gameId" | "blueWon" | "predictedAt">,
    predictedAt: string,
  ) {
    this.db
      .prepare(
        `INSERT INTO draft_prediction (id, event_id, game_number, blue_team_id, red_team_id,
           blue_picks_json, red_picks_json, predicted_at, blue_win_probability, elo_probability, model_version)
         VALUES (@id, @eventId, @gameNumber, @blueTeamId, @redTeamId, @blue, @red, @predictedAt, @win, @elo, @model)
         ON CONFLICT (id) DO UPDATE SET
           blue_team_id = excluded.blue_team_id, red_team_id = excluded.red_team_id,
           blue_picks_json = excluded.blue_picks_json, red_picks_json = excluded.red_picks_json,
           blue_win_probability = excluded.blue_win_probability,
           elo_probability = excluded.elo_probability, model_version = excluded.model_version
         WHERE draft_prediction.game_id IS NULL`,
      )
      .run({
        id: `${p.eventId}:${p.gameNumber}`,
        eventId: p.eventId,
        gameNumber: p.gameNumber,
        blueTeamId: p.blueTeamId,
        redTeamId: p.redTeamId,
        blue: JSON.stringify(p.bluePicks),
        red: JSON.stringify(p.redPicks),
        predictedAt,
        win: p.blueWinProbability,
        elo: p.eloProbability,
        model: p.modelVersion,
      });
  }

  unsettled(): DraftPredictionRow[] {
    return (
      this.db
        .prepare("SELECT * FROM draft_prediction WHERE game_id IS NULL ORDER BY predicted_at")
        .all() as Raw[]
    ).map(toRow);
  }

  settle(id: string, gameId: string, blueWon: boolean, settledAt: string) {
    this.db
      .prepare("UPDATE draft_prediction SET game_id = ?, blue_won = ?, settled_at = ? WHERE id = ?")
      .run(gameId, blueWon ? 1 : 0, settledAt, id);
  }

  settled(): DraftPredictionRow[] {
    return (
      this.db
        .prepare("SELECT * FROM draft_prediction WHERE game_id IS NOT NULL ORDER BY predicted_at")
        .all() as Raw[]
    ).map(toRow);
  }

  pendingCount(): number {
    return (
      this.db.prepare("SELECT COUNT(*) AS n FROM draft_prediction WHERE game_id IS NULL").get() as {
        n: number;
      }
    ).n;
  }
}
