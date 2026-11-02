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
}

export interface EloConfig {
  initial: number;
  k: number;
}

export const DEFAULT_ELO: EloConfig = { initial: 1500, k: 32 };

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

export interface EloState {
  ratings: Map<string, number>;
  games: Map<string, number>;
}

/** 以嚴格早於 asOf 的對局計算評分（asOf 為 null 時使用全部）。 */
export function ratingsAsOf(
  games: readonly EloGame[],
  asOf: string | null,
  config = DEFAULT_ELO,
): EloState {
  const ratings = new Map<string, number>();
  const count = new Map<string, number>();
  const r = (t: string) => ratings.get(t) ?? config.initial;
  const sorted = [...games]
    .filter((g) => asOf === null || g.at < asOf)
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  for (const g of sorted) {
    const blue = r(g.blueTeamId);
    const red = r(g.redTeamId);
    const expBlue = expectedScore(blue, red);
    const scoreBlue = g.winnerTeamId === g.blueTeamId ? 1 : 0;
    ratings.set(g.blueTeamId, blue + config.k * (scoreBlue - expBlue));
    ratings.set(g.redTeamId, red + config.k * (1 - scoreBlue - (1 - expBlue)));
    count.set(g.blueTeamId, (count.get(g.blueTeamId) ?? 0) + 1);
    count.set(g.redTeamId, (count.get(g.redTeamId) ?? 0) + 1);
  }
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

/**
 * 時間序列回測（rolling origin）：每局只用該局之前的資料預測，再計入評分。
 * minGames：兩隊至少各有幾局歷史才納入評估（避免冷啟動主導結果）。
 */
export function backtest(
  games: readonly EloGame[],
  minGames = 3,
  config = DEFAULT_ELO,
): BacktestResult {
  const sorted = [...games].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const ratings = new Map<string, number>();
  const count = new Map<string, number>();
  const r = (t: string) => ratings.get(t) ?? config.initial;
  const preds: Array<{ p: number; y: number }> = [];
  for (const g of sorted) {
    const p = expectedScore(r(g.blueTeamId), r(g.redTeamId));
    const y = g.winnerTeamId === g.blueTeamId ? 1 : 0;
    if ((count.get(g.blueTeamId) ?? 0) >= minGames && (count.get(g.redTeamId) ?? 0) >= minGames)
      preds.push({ p, y });
    ratings.set(g.blueTeamId, r(g.blueTeamId) + config.k * (y - p));
    ratings.set(g.redTeamId, r(g.redTeamId) + config.k * (1 - y - (1 - p)));
    count.set(g.blueTeamId, (count.get(g.blueTeamId) ?? 0) + 1);
    count.set(g.redTeamId, (count.get(g.redTeamId) ?? 0) + 1);
  }
  const n = preds.length;
  const eps = 1e-12;
  const logLoss = n
    ? -preds.reduce(
        (s, { p, y }) =>
          s + y * Math.log(Math.max(p, eps)) + (1 - y) * Math.log(Math.max(1 - p, eps)),
        0,
      ) / n
    : null;
  const brier = n ? preds.reduce((s, { p, y }) => s + (p - y) ** 2, 0) / n : null;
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
