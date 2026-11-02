/** 統計工具（AI_ANALYSIS §2.4）。 */
export const MIN_SAMPLE = 10;

/** Wilson score 區間（95%）；n = 0 時回傳 null。 */
export function wilson(
  successes: number,
  n: number,
  z = 1.96,
): { low: number; high: number } | null {
  if (n <= 0) return null;
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) };
}

export interface RateWithInterval {
  successes: number;
  n: number;
  rate: number | null;
  interval: { low: number; high: number } | null;
  /** 樣本不足時不應顯示百分比。 */
  sufficient: boolean;
}

export function rateWithInterval(successes: number, n: number, min = MIN_SAMPLE): RateWithInterval {
  return {
    successes,
    n,
    rate: n > 0 ? successes / n : null,
    interval: wilson(successes, n),
    sufficient: n >= min,
  };
}

export const pct = (x: number, digits = 1) =>
  `${(Math.round(x * 10 ** (digits + 2)) / 10 ** digits).toFixed(digits)}%`;
