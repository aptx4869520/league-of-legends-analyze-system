/**
 * Elo 基準模型（H-05）。依時間順序逐局更新；預測只使用預測時間點之前的對局（H-04）。
 */
export interface EloGame {
  id: string;
  /** 對局開始時間（ISO）；用於排序與 asOf 截斷。 */
  at: string;
  blueTeamId: string;
  redTeamId: string;
  winnerTeamId: string;
  /** 兩隊當時所屬賽區（賽區調整用）；未提供時不做賽區調整。 */
  blueRegion?: string | null;
  redRegion?: string | null;
}

export interface EloConfig {
  initial: number;
  k: number;
  /**
   * 休賽季回歸（ADR-031）：每隊在新一年（UTC 年份）的第一局之前，評分往 initial 拉回此比例。
   * 陣容與版本每年大幅變動，避免多年前的戰績主導目前評分。0 表示不回歸。
   */
  seasonRegression: number;
  /**
   * 賽區調整（ADR-038）：每隊實力＝隊伍評分＋所屬賽區評分。只有不同賽區交手的對局才更新賽區評分
   * （同賽區對局兩隊的賽區評分相互抵銷）。0 表示不做賽區調整。
   */
  regionK: number;
}

export const DEFAULT_ELO: EloConfig = {
  initial: 1500,
  k: 32,
  seasonRegression: 0.4,
  regionK: 16,
};

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

export interface EloState {
  ratings: Map<string, number>;
  games: Map<string, number>;
}

/**
 * 逐局更新器：ratingsAsOf、backtest、ratingHistory 共用同一套規則。
 * rating(team, at) 回傳 at 時間點開賽前的實力（含跨年回歸與所屬賽區評分）；
 * play(game) 回傳賽前藍方勝率並更新。
 */
export function eloRunner(config: EloConfig = DEFAULT_ELO) {
  const ratings = new Map<string, number>();
  const count = new Map<string, number>();
  const lastYear = new Map<string, string>();
  const regions = new Map<string, number>();
  const teamRegion = new Map<string, string>();
  const teamRating = (team: string, at: string) => {
    const r = ratings.get(team) ?? config.initial;
    const prev = lastYear.get(team);
    return prev !== undefined && prev !== at.slice(0, 4)
      ? config.initial + (r - config.initial) * (1 - config.seasonRegression)
      : r;
  };
  const regionRating = (region: string | null | undefined) =>
    config.regionK > 0 && region ? (regions.get(region) ?? 0) : 0;
  const rating = (team: string, at: string, region?: string | null) =>
    teamRating(team, at) + regionRating(region ?? teamRegion.get(team));
  const play = (g: EloGame) => {
    const blueTeam = teamRating(g.blueTeamId, g.at);
    const redTeam = teamRating(g.redTeamId, g.at);
    const p = expectedScore(
      blueTeam + regionRating(g.blueRegion),
      redTeam + regionRating(g.redRegion),
    );
    const y = g.winnerTeamId === g.blueTeamId ? 1 : 0;
    ratings.set(g.blueTeamId, blueTeam + config.k * (y - p));
    ratings.set(g.redTeamId, redTeam + config.k * (1 - y - (1 - p)));
    if (config.regionK > 0 && g.blueRegion && g.redRegion && g.blueRegion !== g.redRegion) {
      regions.set(g.blueRegion, regionRating(g.blueRegion) + config.regionK * (y - p));
      regions.set(g.redRegion, regionRating(g.redRegion) - config.regionK * (y - p));
    }
    for (const [t, region] of [
      [g.blueTeamId, g.blueRegion],
      [g.redTeamId, g.redRegion],
    ] as const) {
      count.set(t, (count.get(t) ?? 0) + 1);
      lastYear.set(t, g.at.slice(0, 4));
      if (region) teamRegion.set(t, region);
    }
    return { p, y };
  };
  /** 目前實力（不套跨年回歸）：隊伍評分＋最近所屬賽區評分。 */
  const current = (team: string) =>
    (ratings.get(team) ?? config.initial) + regionRating(teamRegion.get(team));
  return { ratings, count, rating, current, play, regions };
}

export const byTime = (games: readonly EloGame[]) =>
  [...games].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));

/** 以嚴格早於 asOf 的對局計算評分（asOf 為 null 時使用全部）。 */
export function ratingsAsOf(
  games: readonly EloGame[],
  asOf: string | null,
  config = DEFAULT_ELO,
): EloState {
  const elo = eloRunner(config);
  for (const g of byTime(games.filter((g) => asOf === null || g.at < asOf))) elo.play(g);
  // 回傳的評分已套用「到 asOf 為止」的跨年回歸（預測時間在新一年時）。
  const ratings = new Map(
    [...elo.ratings.keys()].map((t) => [t, asOf === null ? elo.current(t) : elo.rating(t, asOf)]),
  );
  const count = elo.count;
  return { ratings, games: count };
}

export interface BacktestResult {
  n: number;
  logLoss: number | null;
  brier: number | null;
  /** 一律預測 0.5 的基準。 */
  baseline: { logLoss: number; brier: number };
  /** 校準：依預測機率分箱（以藍方視角）。 */
  calibration: Array<{ bin: string; predicted: number; actual: number; n: number }>;
}

export interface PredictionRecord {
  id: string;
  at: string;
  /** 預測藍方（或 team1）獲勝的機率。 */
  p: number;
  /** 實際結果：1 為藍方（或 team1）勝。 */
  y: number;
}

/** 回測的逐局紀錄：每局只用該局之前的資料預測（rolling origin）。 */
export function backtestRecords(
  games: readonly EloGame[],
  minGames = 3,
  config = DEFAULT_ELO,
): PredictionRecord[] {
  const elo = eloRunner(config);
  const out: PredictionRecord[] = [];
  for (const g of byTime(games)) {
    const ready =
      (elo.count.get(g.blueTeamId) ?? 0) >= minGames &&
      (elo.count.get(g.redTeamId) ?? 0) >= minGames;
    const pred = elo.play(g);
    if (ready) out.push({ id: g.id, at: g.at, ...pred });
  }
  return out;
}

export interface Score {
  n: number;
  logLoss: number | null;
  brier: number | null;
  /** 預測機率較高的一方確實獲勝的比例（50% 不計）。 */
  accuracy: number | null;
}

export function scoreRecords(preds: ReadonlyArray<{ p: number; y: number }>): Score {
  const n = preds.length;
  const eps = 1e-12;
  if (!n) return { n, logLoss: null, brier: null, accuracy: null };
  const logLoss =
    -preds.reduce(
      (s, { p, y }) =>
        s + y * Math.log(Math.max(p, eps)) + (1 - y) * Math.log(Math.max(1 - p, eps)),
      0,
    ) / n;
  const brier = preds.reduce((s, { p, y }) => s + (p - y) ** 2, 0) / n;
  const decided = preds.filter(({ p }) => p !== 0.5);
  const accuracy = decided.length
    ? decided.filter(({ p, y }) => (p > 0.5 ? y === 1 : y === 0)).length / decided.length
    : null;
  return { n, logLoss, brier, accuracy };
}

/**
 * 時間序列回測（rolling origin）：每局只用該局之前的資料預測，再計入評分。
 * minGames：兩隊至少各有幾局歷史才納入評估（避免冷啟動主導結果）。
 */
export function backtest(
  games: readonly EloGame[],
  minGames = 3,
  config = DEFAULT_ELO,
): BacktestResult {
  const preds = backtestRecords(games, minGames, config);
  const { n, logLoss, brier } = scoreRecords(preds);
  const bins = [0, 0.2, 0.4, 0.6, 0.8, 1.0001];
  const calibration = bins.slice(0, -1).flatMap((lo, i) => {
    const hi = bins[i + 1];
    const inBin = preds.filter(({ p }) => p >= lo && p < hi);
    if (inBin.length === 0) return [];
    return [
      {
        bin: `${Math.round(lo * 100)}–${Math.min(100, Math.round(hi * 100))}%`,
        predicted: inBin.reduce((s, x) => s + x.p, 0) / inBin.length,
        actual: inBin.reduce((s, x) => s + x.y, 0) / inBin.length,
        n: inBin.length,
      },
    ];
  });
  return { n, logLoss, brier, baseline: { logLoss: Math.log(2), brier: 0.25 }, calibration };
}

export interface RatingPoint {
  gameId: string;
  at: string;
  rating: number;
}

/** 每隊的評分走勢：每局結束後的評分（依時間排序，與 ratingsAsOf 同一套更新）。 */
export function ratingHistory(
  games: readonly EloGame[],
  config = DEFAULT_ELO,
): Map<string, RatingPoint[]> {
  const elo = eloRunner(config);
  const history = new Map<string, RatingPoint[]>();
  for (const g of byTime(games)) {
    elo.play(g);
    for (const t of [g.blueTeamId, g.redTeamId]) {
      const list = history.get(t) ?? [];
      list.push({ gameId: g.id, at: g.at, rating: elo.current(t) });
      history.set(t, list);
    }
  }
  return history;
}
