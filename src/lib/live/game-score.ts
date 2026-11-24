/**
 * 單局選手 Score（使用者 2026-11-08）：這一局的各項數據，和同路線選手過去一年的單局分布比較，取平均百分位（0–100）。
 * 分布只傳分位數（每項約 50 個點）到瀏覽器，不傳整批資料。是本專案自訂的評分，不是官方數據。
 */

export const SCORE_METRICS = [
  "kda",
  "kp",
  "damageShare",
  "conv",
  "gd",
  "deathShare",
  "vspm",
] as const;
export type ScoreMetric = (typeof SCORE_METRICS)[number];

/** 越高越好；死亡佔比越低越好。 */
const HIGHER: Record<ScoreMetric, boolean> = {
  kda: true,
  kp: true,
  damageShare: true,
  conv: true,
  gd: true,
  deathShare: false,
  vspm: true,
};

export const SCORE_LABELS: Record<ScoreMetric, string> = {
  kda: "KDA",
  kp: "KP",
  damageShare: "DMG%",
  conv: "DMG/Gold",
  gd: "GD",
  deathShare: "DTH%（低較好）",
  vspm: "VSPM",
};

/** 少於這麼多項可比就不給分。 */
const MIN_METRICS = 4;

export interface GameScoreScale {
  /** 路線（top／jungle／mid／bot／support）→ 指標 → 由小到大的分位數。 */
  roles: Record<string, Partial<Record<ScoreMetric, number[]>>>;
  games: number;
  from: string;
}

/** 由小到大的 n+1 個分位點。 */
export function quantiles(values: readonly number[], n = 50): number[] {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const pos = (i / n) * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  });
}

/** v 在分位數裡的位置（0–1），點與點之間線性內插。 */
export function percentileOf(v: number, q: readonly number[]): number {
  if (q.length < 2) return 0.5;
  if (v <= q[0]) return 0;
  if (v >= q[q.length - 1]) return 1;
  let lo = 0;
  let hi = q.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (q[mid] <= v) lo = mid;
    else hi = mid;
  }
  const span = q[hi] - q[lo];
  const frac = span > 0 ? (v - q[lo]) / span : 0.5;
  return (lo + frac) / (q.length - 1);
}

/** 各指標的百分位與總分；可比的指標太少回 null。 */
export function gameScore(
  metrics: Partial<Record<ScoreMetric, number | null>>,
  role: string,
  scale: GameScoreScale,
): { score: number; parts: Array<{ metric: ScoreMetric; percentile: number }> } | null {
  const table = scale.roles[role];
  if (!table) return null;
  const parts = SCORE_METRICS.flatMap((metric) => {
    const v = metrics[metric];
    const q = table[metric];
    if (v === null || v === undefined || !q || q.length < 2) return [];
    const p = percentileOf(v, q);
    return [{ metric, percentile: HIGHER[metric] ? p : 1 - p }];
  });
  if (parts.length < MIN_METRICS) return null;
  return {
    score: (parts.reduce((a, b) => a + b.percentile, 0) / parts.length) * 100,
    parts,
  };
}
