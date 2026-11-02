import type Database from "better-sqlite3";
import {
  backtest,
  DEFAULT_ELO,
  expectedScore,
  ratingsAsOf,
  type BacktestResult,
  type EloGame,
} from "@/lib/predict/elo";
import { seriesDistribution, seriesWinProbability, type ScoreOutcome } from "@/lib/predict/series";
import { getDatabase } from "@/server/db/client";

export const MODEL_VERSION = "elo-k32-v1";
/** 兩隊在預測時間點之前至少要有幾局紀錄，才顯示勝率估計。 */
export const MIN_TEAM_GAMES = 5;

export type SeriesPrediction =
  | {
      sufficient: true;
      modelVersion: string;
      asOf: string;
      team1GameProbability: number;
      team1SeriesProbability: number;
      distribution: ScoreOutcome[];
      ratings: { team1: number; team2: number };
      gamesBefore: { team1: number; team2: number };
    }
  | {
      sufficient: false;
      asOf: string;
      gamesBefore: { team1: number; team2: number };
      required: number;
    };

export interface ModelCard {
  modelVersion: string;
  description: string;
  config: typeof DEFAULT_ELO;
  trainedRange: { from: string | null; to: string | null };
  games: number;
  teams: number;
  backtest: BacktestResult;
  knownBias: string[];
}

/** 勝率估計（H-05、H-06）：Elo 基準，只用比賽開始前的資料（H-04）。 */
export class PredictionService {
  constructor(private readonly db: Database.Database) {}

  private games(): EloGame[] {
    return (
      this.db
        .prepare(
          `SELECT g.id, COALESCE(g.started_at, s.scheduled_at) AS at, g.blue_team_id, g.red_team_id, g.winner_team_id
           FROM game g JOIN series s ON s.id = g.series_id
           WHERE g.status = 'completed' AND g.winner_team_id IS NOT NULL
             AND g.blue_team_id IS NOT NULL AND g.red_team_id IS NOT NULL`,
        )
        .all() as Array<{
        id: string;
        at: string;
        blue_team_id: string;
        red_team_id: string;
        winner_team_id: string;
      }>
    ).map((r) => ({
      id: r.id,
      at: r.at,
      blueTeamId: r.blue_team_id,
      redTeamId: r.red_team_id,
      winnerTeamId: r.winner_team_id,
    }));
  }

  predictSeries(seriesId: string): SeriesPrediction | null {
    const s = this.db
      .prepare("SELECT team1_id, team2_id, best_of, scheduled_at FROM series WHERE id = ?")
      .get(seriesId) as
      | {
          team1_id: string | null;
          team2_id: string | null;
          best_of: 1 | 3 | 5;
          scheduled_at: string;
        }
      | undefined;
    if (!s || !s.team1_id || !s.team2_id) return null;
    return this.predict(this.games(), s.team1_id, s.team2_id, s.best_of, s.scheduled_at);
  }

  /** 多場一次計算（賽程頁勝率欄）。 */
  predictMany(
    series: Array<{
      id: string;
      team1Id: string | null;
      team2Id: string | null;
      bestOf: 1 | 3 | 5;
      scheduledAt: string;
    }>,
  ) {
    const games = this.games();
    const out = new Map<string, SeriesPrediction>();
    for (const s of series) {
      if (!s.team1Id || !s.team2Id) continue;
      out.set(s.id, this.predict(games, s.team1Id, s.team2Id, s.bestOf, s.scheduledAt));
    }
    return out;
  }

  private predict(
    games: EloGame[],
    team1: string,
    team2: string,
    bestOf: 1 | 3 | 5,
    asOf: string,
  ): SeriesPrediction {
    const state = ratingsAsOf(games, asOf);
    const gamesBefore = { team1: state.games.get(team1) ?? 0, team2: state.games.get(team2) ?? 0 };
    if (gamesBefore.team1 < MIN_TEAM_GAMES || gamesBefore.team2 < MIN_TEAM_GAMES) {
      return { sufficient: false, asOf, gamesBefore, required: MIN_TEAM_GAMES };
    }
    const r1 = state.ratings.get(team1) ?? DEFAULT_ELO.initial;
    const r2 = state.ratings.get(team2) ?? DEFAULT_ELO.initial;
    const p = expectedScore(r1, r2);
    return {
      sufficient: true,
      modelVersion: MODEL_VERSION,
      asOf,
      team1GameProbability: p,
      team1SeriesProbability: seriesWinProbability(p, bestOf),
      distribution: seriesDistribution(p, bestOf),
      ratings: { team1: r1, team2: r2 },
      gamesBefore,
    };
  }

  modelCard(): ModelCard {
    const games = this.games().sort((a, b) => a.at.localeCompare(b.at));
    const teams = new Set(games.flatMap((g) => [g.blueTeamId, g.redTeamId]));
    return {
      modelVersion: MODEL_VERSION,
      description:
        "Elo 隊伍評分（初始 1500、K=32），逐局依時間更新；單局勝率 → 系列賽以二項式精確計算。",
      config: DEFAULT_ELO,
      trainedRange: { from: games[0]?.at ?? null, to: games.at(-1)?.at ?? null },
      games: games.length,
      teams: teams.size,
      backtest: backtest(games, MIN_TEAM_GAMES),
      knownBias: [
        "不考慮藍紅方、版本、名單變動與賽區強度；跨賽區（國際賽）初期偏差大。",
        "假設各局獨立；未反映 Fearless 等跨局規則。",
        "資料量少時評分接近初始值，估計會偏向 50%。",
      ],
    };
  }
}

export function getPredictionService(): PredictionService {
  return new PredictionService(getDatabase());
}
