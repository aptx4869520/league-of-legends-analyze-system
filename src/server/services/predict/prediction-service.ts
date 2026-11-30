import type Database from "better-sqlite3";
import {
  backtest,
  backtestRecords,
  byTime,
  DEFAULT_ELO,
  eloRunner,
  expectedScore,
  ratingHistory,
  ratingsAsOf,
  type BacktestResult,
  type EloGame,
  type Score,
  scoreRecords,
  type PredictionRecord,
} from "@/lib/predict/elo";
import { buildEloBoard, eloYears, type EloBoardRow } from "@/lib/predict/elo-board";
import { matchupContext, seriesBacktestRecords, type MatchupContext } from "@/lib/predict/context";
import { seriesDistribution, seriesWinProbability, type ScoreOutcome } from "@/lib/predict/series";
import { NO_STATS_COMPETITION_IDS, SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { getDatabase } from "@/server/db/client";

/** v2：休賽季回歸（ADR-031）；v3：賽區評分，跨賽區對局才更新（ADR-038）。 */
export const MODEL_VERSION = "elo-k32-r16-v3";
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
  /** 目前各賽區評分（相對值，跨賽區對局才更新），由高到低。 */
  regions: Array<{ region: string; rating: number }>;
  knownBias: string[];
}

export interface Segment extends Score {
  key: string;
  label: string;
}

/** 分項回測：單局與系列賽兩個層級，各依賽事與年份分組（只列樣本數夠的組）。 */
export interface SegmentReport {
  game: { overall: Score; byCompetition: Segment[]; byYear: Segment[] };
  series: { overall: Score; byCompetition: Segment[]; byYear: Segment[] };
}

/** 國內聯賽 → 賽區（設定檔）；國際賽沒有賽區。 */
const LEAGUE_REGION = new Map(
  SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league" && c.region).map((c) => [
    c.id,
    c.region!,
  ]),
);
/** 沒有國內聯賽紀錄的隊伍（本機未匯入的小賽區）合併為一個賽區。 */
export const OTHER_REGION = "OTHER";

/**
 * 隊伍在某時間點所屬賽區：之前最近一次國內聯賽的賽區；之前沒有則取之後第一次；
 * 完全沒有國內聯賽紀錄則為 OTHER。
 */
export function teamRegions(domestic: Array<{ team: string; at: string; region: string }>) {
  const byTeam = new Map<string, Array<{ at: string; region: string }>>();
  for (const d of domestic) byTeam.set(d.team, [...(byTeam.get(d.team) ?? []), d]);
  for (const list of byTeam.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  return (team: string, at: string): string => {
    const list = byTeam.get(team);
    if (!list?.length) return OTHER_REGION;
    let lo = 0;
    let hi = list.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].at <= at) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return (found >= 0 ? list[found] : list[0]).region;
  };
}

/** 分組至少要有的筆數，太少的組數字不穩定、不列出。 */
export const MIN_SEGMENT = 30;

function group(
  records: PredictionRecord[],
  keyOf: (r: PredictionRecord) => string | null,
  labelOf: (key: string) => string,
): Segment[] {
  const groups = new Map<string, PredictionRecord[]>();
  for (const r of records) {
    const k = keyOf(r);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups]
    .filter(([, list]) => list.length >= MIN_SEGMENT)
    .map(([key, list]) => ({ key, label: labelOf(key), ...scoreRecords(list) }));
}

/** 勝率估計（H-05、H-06）：Elo 基準，只用比賽開始前的資料（H-04）。 */
export class PredictionService {
  constructor(private readonly db: Database.Database) {}

  /** 所有打完的對局（Elo 輸入）；BP 勝率模型也用同一份，基準才會一致。 */
  eloGames(): EloGame[] {
    return this.games();
  }

  private games(): EloGame[] {
    const rows = this.db
      .prepare(
        `SELECT g.id, COALESCE(g.started_at, s.scheduled_at) AS at, g.blue_team_id, g.red_team_id,
                g.winner_team_id, s.competition_id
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
      competition_id: string;
    }>;
    const regionOf = teamRegions(
      rows.flatMap((r) => {
        const region = LEAGUE_REGION.get(r.competition_id);
        return region
          ? [
              { team: r.blue_team_id, at: r.at, region },
              { team: r.red_team_id, at: r.at, region },
            ]
          : [];
      }),
    );
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      blueTeamId: r.blue_team_id,
      redTeamId: r.red_team_id,
      winnerTeamId: r.winner_team_id,
      blueRegion: regionOf(r.blue_team_id, r.at),
      redRegion: regionOf(r.red_team_id, r.at),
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

  /** 系列賽的對戰背景（開賽前資料；不納入模型）。 */
  context(seriesId: string): MatchupContext | null {
    const s = this.db
      .prepare("SELECT team1_id, team2_id, scheduled_at FROM series WHERE id = ?")
      .get(seriesId) as
      { team1_id: string | null; team2_id: string | null; scheduled_at: string } | undefined;
    if (!s?.team1_id || !s.team2_id) return null;
    return matchupContext(this.games(), s.team1_id, s.team2_id, s.scheduled_at);
  }

  /** 分項回測：單局與系列賽，依賽事（設定檔名稱）與年份分組。 */
  segments(): SegmentReport {
    const games = this.games();
    const meta = new Map(
      (
        this.db
          .prepare(
            `SELECT g.id, s.competition_id AS c FROM game g JOIN series s ON s.id = g.series_id`,
          )
          .all() as Array<{ id: string; c: string }>
      ).map((r) => [r.id, r.c]),
    );
    const series = this.db
      .prepare(
        `SELECT s.id, s.competition_id AS c, s.team1_id, s.team2_id, s.best_of, s.team1_score, s.team2_score,
                COALESCE(MIN(g.started_at), s.scheduled_at) AS at
         FROM series s LEFT JOIN game g ON g.series_id = s.id
         WHERE s.status = 'completed' AND s.team1_id IS NOT NULL AND s.team2_id IS NOT NULL
           AND s.team1_score IS NOT NULL AND s.team2_score IS NOT NULL AND s.team1_score <> s.team2_score
           -- 盃賽、表演賽不算進 Elo（使用者 2026-11-25：只列賽程、不算統計）。
           AND s.competition_id NOT IN (${NO_STATS_COMPETITION_IDS.map(() => "?").join(",") || "''"})
         GROUP BY s.id`,
      )
      .all(...NO_STATS_COMPETITION_IDS) as Array<{
      id: string;
      c: string;
      team1_id: string;
      team2_id: string;
      best_of: 1 | 3 | 5;
      team1_score: number;
      team2_score: number;
      at: string;
    }>;
    const seriesComp = new Map(series.map((r) => [r.id, r.c]));
    const names = new Map(
      (
        this.db.prepare("SELECT id, code FROM competition").all() as Array<{
          id: string;
          code: string;
        }>
      ).map((r) => [r.id, r.code]),
    );
    const label = (id: string) => names.get(id) ?? id;
    const year = (r: PredictionRecord) => r.at.slice(0, 4);
    const gameRecs = backtestRecords(games, MIN_TEAM_GAMES);
    const seriesRecs = seriesBacktestRecords(
      games,
      series.map((r) => ({
        id: r.id,
        at: r.at,
        team1Id: r.team1_id,
        team2Id: r.team2_id,
        bestOf: r.best_of,
        team1Won: r.team1_score > r.team2_score,
      })),
      MIN_TEAM_GAMES,
    );
    const byN = (a: Segment, b: Segment) => b.n - a.n;
    const byKeyDesc = (a: Segment, b: Segment) => b.key.localeCompare(a.key);
    return {
      game: {
        overall: scoreRecords(gameRecs),
        byCompetition: group(gameRecs, (r) => meta.get(r.id) ?? null, label).sort(byN),
        byYear: group(gameRecs, year, (k) => k).sort(byKeyDesc),
      },
      series: {
        overall: scoreRecords(seriesRecs),
        byCompetition: group(seriesRecs, (r) => seriesComp.get(r.id) ?? null, label).sort(byN),
        byYear: group(seriesRecs, year, (k) => k).sort(byKeyDesc),
      },
    };
  }

  /**
   * Analysis 頁的 Elo 排行與走勢。year 不在資料內時用最新一年，"all" 為全部年份。
   * league 依隊伍在這段期間最後一次打的國內聯賽判定（改賽區的隊伍只算最新的）。
   */
  eloBoard(options: { year?: string; league?: string | null } = {}): {
    years: string[];
    year: string | null;
    rows: EloBoardRow[];
  } {
    const games = this.games();
    const history = ratingHistory(games);
    const years = eloYears(history);
    const year =
      options.year === "all" ? null : years.includes(options.year ?? "") ? options.year! : years[0];
    const winners = new Map(games.map((g) => [g.id, g.winnerTeamId]));
    const rows = buildEloBoard(history, winners, {
      year: year ?? null,
      teamIds: options.league ? this.teamsOfLeague(options.league, year ?? years[0]) : undefined,
    });
    return { years, year: year ?? null, rows };
  }

  private teamsOfLeague(league: string, year: string): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT team, competition_id AS c FROM (
           SELECT g.blue_team_id AS team, s.competition_id, COALESCE(g.started_at, s.scheduled_at) AS at
           FROM game g JOIN series s ON s.id = g.series_id
           UNION ALL
           SELECT g.red_team_id, s.competition_id, COALESCE(g.started_at, s.scheduled_at)
           FROM game g JOIN series s ON s.id = g.series_id
         ) WHERE substr(at, 1, 4) = ? AND team IS NOT NULL ORDER BY at`,
      )
      .all(year) as Array<{ team: string; c: string }>;
    const last = new Map<string, string>();
    for (const r of rows) if (LEAGUE_REGION.has(r.c)) last.set(r.team, r.c);
    return new Set([...last].filter(([, c]) => c === league).map(([team]) => team));
  }

  modelCard(): ModelCard {
    const games = this.games().sort((a, b) => a.at.localeCompare(b.at));
    const teams = new Set(games.flatMap((g) => [g.blueTeamId, g.redTeamId]));
    return {
      modelVersion: MODEL_VERSION,
      description:
        "Elo 隊伍評分（初始 1500、K=32）＋賽區評分（只在跨賽區對局更新，K=16），逐局依時間更新；單局勝率 → 系列賽以二項式精確計算。",
      config: DEFAULT_ELO,
      trainedRange: { from: games[0]?.at ?? null, to: games.at(-1)?.at ?? null },
      games: games.length,
      teams: teams.size,
      backtest: backtest(games, MIN_TEAM_GAMES),
      regions: (() => {
        const elo = eloRunner(DEFAULT_ELO);
        for (const g of byTime(games)) elo.play(g);
        return [...elo.regions]
          .map(([region, rating]) => ({ region, rating }))
          .sort((a, b) => b.rating - a.rating);
      })(),
      knownBias: [
        "不考慮藍紅方、版本與名單變動；賽區強度只靠跨賽區對局學習，國際賽少的年份或小賽區（合併為「其他」）仍偏差較大。",
        "假設各局獨立；未反映 Fearless 等跨局規則。",
        "資料量少時評分接近初始值，估計會偏向 50%。",
      ],
    };
  }
}

export function getPredictionService(): PredictionService {
  return new PredictionService(getDatabase());
}
