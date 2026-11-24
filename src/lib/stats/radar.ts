/**
 * 選手雷達圖（同位置百分位）。
 * 百分位＝母體中「低於此值」的比例＋相同值的一半（mid-rank），範圍 0–1；
 * 母體（含本人、值已知者）不足 MIN_RADAR_PEERS 人時回傳 null，UI 顯示樣本不足而非假數字。
 */
export const MIN_RADAR_PEERS = 3;

export function percentileRank(
  value: number | null,
  population: ReadonlyArray<number | null>,
): number | null {
  if (value === null) return null;
  const known = population.filter((v): v is number => v !== null && Number.isFinite(v));
  if (known.length < MIN_RADAR_PEERS) return null;
  const below = known.filter((v) => v < value).length;
  const equal = known.filter((v) => v === value).length;
  return (below + equal / 2) / known.length;
}

export interface RadarAxisSpec<T> {
  key: string;
  label: string;
  /** 越大越好；值未知時回傳 null。 */
  value: (row: T) => number | null;
  format: (v: number) => string;
}

export interface RadarAxis {
  key: string;
  label: string;
  value: number | null;
  display: string;
  percentile: number | null;
  /** 名次（越大越好，第 1 名最好）與母體數；母體不足時為 null（懸停卡片用）。 */
  rank: number | null;
  total: number;
  /** 母體中位數（已格式化）；母體不足時為 null。 */
  median: string | null;
  /** 母體的最低、最高與中位數（原始數值，畫區間條用，使用者 2026-11-23）；母體不足時為 null。 */
  range?: { min: number; max: number; median: number; minText: string; maxText: string } | null;
}

export function radarProfile<T>(
  target: T,
  peers: readonly T[],
  axes: ReadonlyArray<RadarAxisSpec<T>>,
): RadarAxis[] {
  return axes.map((a) => {
    const value = a.value(target);
    const known = peers
      .map((p) => a.value(p))
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const enough = known.length >= MIN_RADAR_PEERS;
    const sorted = [...known].sort((x, y) => x - y);
    const mid = sorted.length / 2;
    const median =
      sorted.length === 0
        ? null
        : sorted.length % 2
          ? sorted[Math.floor(mid)]
          : (sorted[mid - 1] + sorted[mid]) / 2;
    return {
      key: a.key,
      label: a.label,
      value,
      display: value === null ? "–" : a.format(value),
      percentile: percentileRank(
        value,
        peers.map((p) => a.value(p)),
      ),
      rank: enough && value !== null ? 1 + known.filter((v) => v > value).length : null,
      total: known.length,
      median: enough && median !== null ? a.format(median) : null,
      range:
        enough && median !== null
          ? {
              min: sorted[0],
              max: sorted[sorted.length - 1],
              median,
              minText: a.format(sorted[0]),
              maxText: a.format(sorted[sorted.length - 1]),
            }
          : null,
    };
  });
}
