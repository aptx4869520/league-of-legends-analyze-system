/**
 * 賽後統計的純計算（H-10）。輸入的 null 代表未知，一律排除而不是當 0。
 */

export interface KdaTotals {
  kills: number;
  deaths: number;
  assists: number;
  /** 有 K/D/A 完整數據的局數。 */
  games: number;
}

/** (K+A)/D；D 為 0 時回傳 "perfect"（不除以 1 假裝成數字）。 */
export function kdaRatio(kills: number, deaths: number, assists: number): number | "perfect" {
  return deaths === 0 ? "perfect" : (kills + assists) / deaths;
}

export function formatKda(value: number | "perfect" | null, digits = 1): string {
  if (value === null) return "無資料";
  if (value === "perfect") return "Perfect";
  return value.toFixed(digits);
}

/** 加總 K/D/A；只計入三項皆有值的局。 */
export function sumKda(
  rows: ReadonlyArray<{
    kills: number | null;
    deaths: number | null;
    assists: number | null;
  } | null>,
): KdaTotals {
  const t: KdaTotals = { kills: 0, deaths: 0, assists: 0, games: 0 };
  for (const r of rows) {
    if (!r || r.kills === null || r.deaths === null || r.assists === null) continue;
    t.kills += r.kills;
    t.deaths += r.deaths;
    t.assists += r.assists;
    t.games++;
  }
  return t;
}

/** 平均值與樣本數；沒有樣本時 value 為 null。 */
export interface Average {
  value: number | null;
  games: number;
}

export function average(values: ReadonlyArray<number | null | undefined>): Average {
  const known = values.filter((v): v is number => v !== null && v !== undefined);
  return {
    value: known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : null,
    games: known.length,
  };
}

/** 布林比例（例如首殺率）；未知值排除。 */
export function share(values: ReadonlyArray<boolean | null | undefined>): {
  wins: number;
  games: number;
  rate: number | null;
} {
  const known = values.filter((v): v is boolean => v !== null && v !== undefined);
  const wins = known.filter(Boolean).length;
  return { wins, games: known.length, rate: known.length > 0 ? wins / known.length : null };
}

/** 隊內傷害佔比：任一成員傷害未知時整隊回傳 null（避免分母偏小）。 */
export function damageShares(damages: ReadonlyArray<number | null>): Array<number | null> {
  if (damages.length === 0 || damages.some((d) => d === null)) return damages.map(() => null);
  const total = (damages as number[]).reduce((a, b) => a + b, 0);
  return damages.map((d) => (total > 0 ? (d as number) / total : null));
}

/** 12345 → "12.3k"；小於 1000 直接顯示。 */
export function formatThousands(v: number | null): string {
  if (v === null) return "–";
  return Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v));
}

/** 有正負號的差距：+250、−1.2k。 */
export function formatSigned(v: number | null, digits = 0): string {
  if (v === null) return "–";
  if (v === 0) return "0";
  const abs = Math.abs(v);
  const body = abs >= 1000 ? `${(abs / 1000).toFixed(1)}k` : abs.toFixed(digits);
  return `${v > 0 ? "+" : "−"}${body}`;
}
