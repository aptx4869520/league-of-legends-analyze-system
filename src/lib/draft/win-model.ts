/**
 * BP 勝率模型（ADR-109）：邏輯斯迴歸，每個 BP 階段（已選幾手，0–10）各一組權重。
 * 勝率以 Elo 為基準，選角因素再加減，每個因素的貢獻可以拆開顯示。
 * 評分（0–100）是另一回事：把同一批因素換算成歷史百分位，用來比較陣容，不是勝率。純函式，方便測試。
 */

export const WIN_FEATURES = [
  "elo",
  "side",
  "first",
  "champWR",
  "champGD",
  "prof",
  "profGames",
  "lane",
  "synergy",
  "bans",
] as const;
export type WinFeature = (typeof WIN_FEATURES)[number];

/** Elo 基準模型只用這幾個因素；勝率必須贏過它才算選角有用。 */
export const BASELINE_FEATURES: readonly WinFeature[] = ["elo", "side", "first"];

/** 每隊各有一個值、可以單獨評分的因素。 */
export const SIDE_FEATURES = [
  "champWR",
  "champGD",
  "prof",
  "profGames",
  "lane",
  "synergy",
  "bans",
] as const;
export type SideFeature = (typeof SIDE_FEATURES)[number];
export type SideValues = Record<SideFeature, number>;

export const SCORE_DIMENSIONS = {
  comp: ["champWR", "champGD", "synergy"],
  matchup: ["lane"],
  mastery: ["prof", "profGames"],
  bans: ["bans"],
} as const satisfies Record<string, readonly SideFeature[]>;
export type ScoreDimension = keyof typeof SCORE_DIMENSIONS;
export const DIMENSIONS = Object.keys(SCORE_DIMENSIONS) as ScoreDimension[];

export const DIMENSION_LABELS: Record<ScoreDimension, string> = {
  comp: "Comp",
  matchup: "Matchup",
  mastery: "Mastery",
  bans: "Bans",
};

export const FEATURE_NOTES: Record<WinFeature, string> = {
  elo: "隊伍實力（Elo）",
  side: "藍方優勢",
  first: "先手",
  champWR: "英雄近 60 天同位置勝率",
  champGD: "英雄近 120 天同位置 15 分鐘金差",
  prof: "選手用這隻英雄的勝率（扣掉選手平時水準）",
  profGames: "選手用這隻英雄的場數",
  lane: "同位置對位勝率",
  synergy: "隊內英雄搭配勝率",
  bans: "禁用打到對手英雄池的程度",
};

export interface StageParams {
  mean: number[];
  sd: number[];
  weights: number[];
}

export interface StageEvaluation {
  stage: number;
  n: number;
  logLoss: number;
  baselineLogLoss: number;
  accuracy: number;
  baselineAccuracy: number;
  /** Log Loss 改善（Elo − 模型）的 95% 區間。 */
  liftLow: number;
  liftHigh: number;
  /** 這個階段的勝率是否勝過 Elo；否則畫面只顯示 Elo。 */
  enabled: boolean;
}

export interface WinModel {
  version: string;
  fittedAt: string;
  train: { from: string; to: string; games: number };
  stages: StageParams[];
  evaluation: {
    from: string;
    to: string;
    stages: StageEvaluation[];
    calibration: Array<{
      from: number;
      to: number;
      predicted: number;
      observed: number;
      n: number;
    }>;
  };
  score: {
    /** 每個因素換算評分用的權重（第 10 階段權重 ÷ 標準差；下限為很小的正數，方向不會反過來）。 */
    weights: SideValues;
    /** 各維度依該隊已選幾手的百分位表（0–100，每 5% 一點）；禁用依已禁幾手。 */
    quantiles: Record<ScoreDimension | "total", Record<string, number[]>>;
    /** 單一選手＋英雄的百分位表（對位表的 Score）。 */
    slot: number[];
  };
  /** 手動倍率（`--apply-weights` 且回測勝過才會寫入）。 */
  manual: Partial<Record<WinFeature, number>> | null;
}

export const logit = (p: number) => {
  const c = Math.min(0.999, Math.max(0.001, p));
  return Math.log(c / (1 - c));
};
export const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

/** 向 50% 收縮的勝率差。 */
export const shrunk = (wins: number, games: number, k: number) =>
  (wins + k) / (games + 2 * k) - 0.5;

function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[piv][c])) piv = r;
    [m[c], m[piv]] = [m[piv], m[c]];
    const d = m[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / d;
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / (row[i] || 1e-12));
}

/**
 * 邏輯斯迴歸（牛頓法＋L2）。`active` 為 false 的因素權重固定 0。
 * side、first 不標準化（本身就是 ±1 或常數），其餘標準化，權重才能互相比較。
 */
export function fitStage(
  x: readonly (readonly number[])[],
  y: readonly number[],
  options: { active?: readonly boolean[]; l2?: number; raw?: readonly boolean[] } = {},
): StageParams {
  const dims = x[0]?.length ?? WIN_FEATURES.length;
  const raw = options.raw ?? WIN_FEATURES.map((f) => f === "side" || f === "first");
  const active = options.active ?? new Array<boolean>(dims).fill(true);
  const mean = new Array<number>(dims).fill(0);
  const sd = new Array<number>(dims).fill(1);
  for (let k = 0; k < dims; k++) {
    if (raw[k]) continue;
    let s = 0;
    let sq = 0;
    for (const row of x) {
      s += row[k];
      sq += row[k] * row[k];
    }
    const n = Math.max(x.length, 1);
    mean[k] = s / n;
    sd[k] = Math.sqrt(Math.max(sq / n - mean[k] ** 2, 0)) || 1;
  }
  const idx = [...Array(dims).keys()].filter((k) => active[k]);
  const z = x.map((row) => idx.map((k) => (row[k] - mean[k]) / sd[k]));
  const w = new Array<number>(idx.length).fill(0);
  const l2 = options.l2 ?? 1e-3;
  for (let it = 0; it < 25; it++) {
    const g = new Array<number>(idx.length).fill(0);
    const h = idx.map(() => new Array<number>(idx.length).fill(0));
    for (let i = 0; i < z.length; i++) {
      const row = z[i];
      let u = 0;
      for (let a = 0; a < row.length; a++) u += row[a] * w[a];
      const p = sigmoid(u);
      const q = p * (1 - p);
      for (let a = 0; a < row.length; a++) {
        g[a] += (y[i] - p) * row[a];
        for (let b = a; b < row.length; b++) h[a][b] += q * row[a] * row[b];
      }
    }
    const n = Math.max(z.length, 1);
    for (let a = 0; a < idx.length; a++) {
      g[a] = g[a] / n - l2 * w[a];
      for (let b = a; b < idx.length; b++) {
        h[a][b] = h[a][b] / n + (a === b ? l2 : 0);
        h[b][a] = h[a][b];
      }
    }
    const step = solve(h, g);
    let moved = 0;
    step.forEach((v, a) => {
      w[a] += v;
      moved = Math.max(moved, Math.abs(v));
    });
    if (moved < 1e-7) break;
  }
  const weights = new Array<number>(dims).fill(0);
  idx.forEach((k, a) => (weights[k] = w[a]));
  return { mean, sd, weights };
}

/** 各因素對藍方勝率（logit）的貢獻與合計。 */
export function stageContributions(x: readonly number[], p: StageParams): number[] {
  return x.map((v, k) => ((v - p.mean[k]) / p.sd[k]) * p.weights[k]);
}

export function stageProbability(x: readonly number[], p: StageParams): number {
  return sigmoid(stageContributions(x, p).reduce((a, b) => a + b, 0));
}

/** 只含 Elo、藍方、先手的權重遮罩。 */
export const baselineMask = () =>
  WIN_FEATURES.map((f) => (BASELINE_FEATURES as readonly string[]).includes(f));

/** 由樣本建立每 5% 一點的百分位表。 */
export function quantileTable(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  return Array.from({ length: 21 }, (_, i) => sorted[Math.round((i / 20) * (sorted.length - 1))]);
}

/** 數值在百分位表上的位置（0–100，線性內插）；沒有表時回傳 null。 */
export function percentileOf(table: readonly number[] | undefined, v: number): number | null {
  if (!table || table.length === 0) return null;
  if (v <= table[0]) return 0;
  const last = table.length - 1;
  if (v >= table[last]) return 100;
  for (let i = 1; i <= last; i++) {
    if (v > table[i]) continue;
    const span = table[i] - table[i - 1];
    const f = span > 0 ? (v - table[i - 1]) / span : 0.5;
    return ((i - 1 + f) / last) * 100;
  }
  return 100;
}

export const dimensionRaw = (
  values: SideValues,
  weights: SideValues,
  dim: ScoreDimension,
): number => SCORE_DIMENSIONS[dim].reduce((s, f) => s + values[f] * weights[f], 0);

export const totalRaw = (values: SideValues, weights: SideValues): number =>
  DIMENSIONS.reduce((s, d) => s + dimensionRaw(values, weights, d), 0);

/** Log Loss 差的 bootstrap 95% 區間（固定種子，每次結果相同）。 */
export function bootstrapLift(diffs: readonly number[], rounds = 1000): [number, number] {
  if (diffs.length === 0) return [0, 0];
  let seed = 7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const out: number[] = [];
  for (let r = 0; r < rounds; r++) {
    let s = 0;
    for (let i = 0; i < diffs.length; i++) s += diffs[Math.floor(rand() * diffs.length)];
    out.push(s / diffs.length);
  }
  out.sort((a, b) => a - b);
  return [out[Math.floor(rounds * 0.025)], out[Math.floor(rounds * 0.975)]];
}
