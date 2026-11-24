/**
 * 段位分布彙總（ADR-394）：把各伺服器的逐級人數（OP.GG）加總成段位占比、累計前 X% 與各分級占比。
 * 純函式，伺服器與瀏覽器共用（Rank 分頁切換伺服器時在瀏覽器重算）。
 */
import { TIERS, type RankedTier } from "./ranked-rules";

export interface DivisionCount {
  tier: string;
  division: number;
  players: number;
}

export interface TierSummary {
  tier: RankedTier;
  players: number;
  /** 占全部有段位玩家的比例（%）。 */
  share: number;
  /** 這個段位以上的累計比例（%）＝前 X%。 */
  topShare: number;
  /** 由高到低（I → IV）；大師以上只有一項。 */
  divisions: Array<{ division: number; players: number; share: number }>;
}

export function summarizeDistribution(rows: readonly DivisionCount[]): {
  total: number;
  tiers: TierSummary[];
} {
  const total = rows.reduce((n, r) => n + r.players, 0);
  if (total === 0) return { total: 0, tiers: [] };
  const pct = (n: number) => (n / total) * 100;
  // 由高到低累加，才算得出「前 X%」。
  let above = 0;
  const highToLow = [...TIERS].reverse().map((t) => {
    const own = rows.filter((r) => r.tier === t.id);
    const byDivision = new Map<number, number>();
    for (const r of own) byDivision.set(r.division, (byDivision.get(r.division) ?? 0) + r.players);
    const players = own.reduce((n, r) => n + r.players, 0);
    above += players;
    return {
      tier: t.id,
      players,
      share: pct(players),
      topShare: pct(above),
      divisions: [...byDivision.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([division, n]) => ({ division, players: n, share: pct(n) })),
    } satisfies TierSummary;
  });
  return { total, tiers: highToLow.reverse() };
}

/** 依伺服器加總逐級人數（同段位同分級合併）。 */
export function mergeRegions(regions: ReadonlyArray<readonly DivisionCount[]>): DivisionCount[] {
  const map = new Map<string, DivisionCount>();
  for (const rows of regions)
    for (const r of rows) {
      const key = `${r.tier}-${r.division}`;
      const hit = map.get(key);
      if (hit) hit.players += r.players;
      else map.set(key, { ...r });
    }
  return [...map.values()];
}
