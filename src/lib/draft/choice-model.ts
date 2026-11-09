/**
 * 禁選機率模型（ADR-065）：條件邏輯斯迴歸（conditional logit）。
 * 每一手禁選視為「從所有還能選的英雄中挑一隻」：每隻英雄有一組因素分數 x，
 * 機率 P(英雄 i) = exp(w·z_i) ÷ Σ exp(w·z_j)，z 是標準化後的 x，w 由歷史禁選以最大概似估計。
 * 所以輸出是加總 100% 的機率；每個因素的貢獻 w_k·z_ik 可以拆開顯示「為什麼」。純函式，方便測試。
 */

/** 因素（順序固定，模型檔的權重依此排列）。 */
export const FEATURES = [
  "meta",
  "winRate",
  "teamHabit",
  "ownPool",
  "oppPool",
  "roleFit",
  "counter",
  "synergy",
  "response",
  "teamCombo",
  "comboBest",
  // 選手開賽前 14 天單排練過的英雄（ADR-285）：抓奇招與新絕活。放最後，舊模型檔缺這項時權重視為 0。
  "soloq",
] as const;
export type FeatureName = (typeof FEATURES)[number];

export const FEATURE_LABELS: Record<FeatureName, string> = {
  meta: "版本熱門",
  winRate: "近期勝率",
  teamHabit: "隊伍習慣",
  ownPool: "自家選手英雄池",
  oppPool: "對手選手英雄池",
  roleFit: "位置需求",
  counter: "對線克制",
  synergy: "搭配已選英雄",
  response: "回應對手已選",
  teamCombo: "隊伍固定組合",
  comboBest: "最強搭配",
  soloq: "選手單排練習",
};

/** 第一輪禁用、第二輪禁用、選用各一組權重。 */
export type Phase = "ban1" | "ban2" | "pick";

export interface PhaseParams {
  /** 標準化用的平均與標準差（訓練資料算出）。 */
  mean: number[];
  sd: number[];
  weights: number[];
}

export interface Evaluation {
  n: number;
  logLoss: number;
  /** 只看版本熱門的對照模型 log loss。 */
  baselineLogLoss: number;
  top1: number;
  top5: number;
  /** 校準：依預測機率分組，預測平均 vs 實際發生比例。 */
  calibration: Array<{ from: number; to: number; predicted: number; observed: number; n: number }>;
}

export interface ChoiceModel {
  version: string;
  fittedAt: string;
  train: { from: string; to: string; observations: Record<Phase, number> };
  phases: Record<Phase, PhaseParams>;
  evaluation: Record<Phase, Evaluation> | null;
}

export interface Observation {
  /** 每列一隻候選英雄的因素分數（未標準化）。 */
  x: number[][];
  /** 實際被選的那一列。 */
  chosen: number;
}

// 舊模型檔的因素可能比較少：缺的平均視為 0、標準差 1（權重另外視為 0）。
const standardize = (row: readonly number[], p: Pick<PhaseParams, "mean" | "sd">) =>
  row.map((v, k) => (v - (p.mean[k] ?? 0)) / (p.sd[k] || 1));

/** 每隻候選英雄的機率與各因素貢獻（w_k·z_k）。 */
export function choiceProbabilities(
  x: readonly (readonly number[])[],
  p: PhaseParams,
): Array<{ p: number; contributions: number[] }> {
  const contrib = x.map((row) => standardize(row, p).map((z, k) => z * (p.weights[k] ?? 0)));
  const u = contrib.map((c) => c.reduce((a, b) => a + b, 0));
  const max = Math.max(...u);
  const e = u.map((v) => Math.exp(v - max));
  const sum = e.reduce((a, b) => a + b, 0);
  return contrib.map((c, i) => ({ p: e[i] / sum, contributions: c }));
}

/** 標準化參數：所有觀察的所有候選合併計算。 */
export function featureScale(obs: readonly Observation[], dims: number) {
  const mean = new Array<number>(dims).fill(0);
  const sq = new Array<number>(dims).fill(0);
  let n = 0;
  for (const o of obs)
    for (const row of o.x) {
      n++;
      for (let k = 0; k < dims; k++) {
        mean[k] += row[k];
        sq[k] += row[k] * row[k];
      }
    }
  for (let k = 0; k < dims; k++) {
    mean[k] /= Math.max(n, 1);
    sq[k] = Math.sqrt(Math.max(sq[k] / Math.max(n, 1) - mean[k] ** 2, 0));
  }
  return { mean, sd: sq.map((s) => s || 1) };
}

/** 解 A·x = b（小型方陣，高斯消去）。 */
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
 * 最大概似（含 L2 懲罰，避免樣本少的因素權重爆大），用牛頓法：邏輯斯迴歸的概似是凹函數，十幾次就收斂。
 * `mask` 為 false 的因素權重固定為 0（例如禁用不看自家位置需求）。
 */
export function fitChoiceModel(
  obs: readonly Observation[],
  options: {
    mask?: readonly boolean[];
    l2?: number;
    iterations?: number;
    /**
     * 只估計 mask 為 true 的因素、其餘沿用這組（ADR-285）：新因素的資料只有近期時，
     * 固定已擬合好的權重與標準化參數，只加估新的一項。
     */
    base?: PhaseParams;
  } = {},
): PhaseParams {
  const dims = obs[0]?.x[0]?.length ?? FEATURES.length;
  const { mean, sd } = featureScale(obs, dims);
  const mask = options.mask ?? new Array<boolean>(dims).fill(true);
  const active = [...Array(dims).keys()].filter((k) => mask[k]);
  const base = options.base;
  if (base)
    for (let k = 0; k < dims; k++)
      if (!mask[k]) {
        mean[k] = base.mean[k] ?? 0;
        sd[k] = base.sd[k] ?? 1;
      }
  const l2 = options.l2 ?? 0.01;
  const z = obs.map((o) => ({
    x: o.x.map((row) => standardize(row, { mean, sd })),
    chosen: o.chosen,
  }));
  const w = new Array<number>(dims).fill(0);
  if (base) for (let k = 0; k < dims; k++) if (!mask[k]) w[k] = base.weights[k] ?? 0;
  for (let it = 0; it < (options.iterations ?? 40); it++) {
    const grad = new Array<number>(active.length).fill(0);
    const cov = active.map(() => new Array<number>(active.length).fill(0));
    for (const o of z) {
      const u = o.x.map((row) => row.reduce((s, v, k) => s + v * w[k], 0));
      const max = Math.max(...u);
      const e = u.map((v) => Math.exp(v - max));
      const sum = e.reduce((a, b) => a + b, 0);
      const ez = active.map(() => 0);
      const ezz = active.map(() => new Array<number>(active.length).fill(0));
      for (let i = 0; i < o.x.length; i++) {
        const p = e[i] / sum;
        if (p < 1e-9) continue;
        for (let a = 0; a < active.length; a++) {
          const va = o.x[i][active[a]];
          ez[a] += p * va;
          for (let b = a; b < active.length; b++) ezz[a][b] += p * va * o.x[i][active[b]];
        }
      }
      for (let a = 0; a < active.length; a++) {
        grad[a] += o.x[o.chosen][active[a]] - ez[a];
        for (let b = a; b < active.length; b++) cov[a][b] += ezz[a][b] - ez[a] * ez[b];
      }
    }
    const n = Math.max(z.length, 1);
    for (let a = 0; a < active.length; a++) {
      grad[a] = grad[a] / n - l2 * w[active[a]];
      for (let b = a; b < active.length; b++) {
        cov[a][b] = cov[a][b] / n + (a === b ? l2 : 0);
        cov[b][a] = cov[a][b];
      }
    }
    const raw = solve(cov, grad);
    // 阻尼：單步最大改變 1（標準化後），避免共線或資料稀疏時牛頓步跳太遠而發散。
    const big = Math.max(...raw.map(Math.abs));
    const step = big > 1 ? raw.map((v) => v / big) : raw;
    let moved = 0;
    active.forEach((k, a) => {
      w[k] += step[a];
      moved = Math.max(moved, Math.abs(step[a]));
    });
    if (moved < 1e-6) break;
  }
  return { mean, sd, weights: w };
}

/** 評估：log loss、top-1／top-5、校準；baseline 只用版本熱門（第一個因素）單獨擬合。 */
export function evaluateChoiceModel(
  obs: readonly Observation[],
  p: PhaseParams,
  baseline: PhaseParams,
): Evaluation {
  const bins = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 1];
  const cal = bins.slice(0, -1).map((from, i) => ({ from, to: bins[i + 1], ps: 0, hits: 0, n: 0 }));
  let ll = 0;
  let bll = 0;
  let top1 = 0;
  let top5 = 0;
  for (const o of obs) {
    const probs = choiceProbabilities(o.x, p).map((r) => r.p);
    const bprobs = choiceProbabilities(o.x, baseline).map((r) => r.p);
    ll -= Math.log(Math.max(probs[o.chosen], 1e-12));
    bll -= Math.log(Math.max(bprobs[o.chosen], 1e-12));
    const rank = probs.filter((v) => v > probs[o.chosen]).length;
    if (rank === 0) top1++;
    if (rank < 5) top5++;
    probs.forEach((v, i) => {
      const b = cal.find((c) => v >= c.from && v < c.to) ?? cal[cal.length - 1];
      b.ps += v;
      b.n++;
      if (i === o.chosen) b.hits++;
    });
  }
  const n = Math.max(obs.length, 1);
  return {
    n: obs.length,
    logLoss: ll / n,
    baselineLogLoss: bll / n,
    top1: top1 / n,
    top5: top5 / n,
    calibration: cal
      .filter((c) => c.n > 0)
      .map((c) => ({
        from: c.from,
        to: c.to,
        predicted: c.ps / c.n,
        observed: c.hits / c.n,
        n: c.n,
      })),
  };
}
