/**
 * 前瞻頁角色池對比（使用者 2026-11-14）：同一路的兩位先發，英雄分成「只有左邊會」「兩邊都會」「只有右邊會」。
 * 「會」＝近半年職業賽用過（和 BP 頁英雄池同一個範圍）。
 */

export interface PoolChampionCount {
  championId: string;
  games: number;
  wins: number;
}

export interface SharedChampion {
  championId: string;
  left: PoolChampionCount;
  right: PoolChampionCount;
}

export interface LanePoolSplit {
  leftOnly: PoolChampionCount[];
  shared: SharedChampion[];
  rightOnly: PoolChampionCount[];
}

const byGames = (a: PoolChampionCount, b: PoolChampionCount) =>
  b.games - a.games || b.wins - a.wins || a.championId.localeCompare(b.championId);

/** 依場數由多到少排序；兩邊都會的依兩人合計場數排序。 */
export function splitLanePools(
  left: readonly PoolChampionCount[],
  right: readonly PoolChampionCount[],
): LanePoolSplit {
  const rightById = new Map(right.map((c) => [c.championId, c]));
  const leftIds = new Set(left.map((c) => c.championId));
  const shared = left
    .filter((c) => rightById.has(c.championId))
    .map((c) => ({ championId: c.championId, left: c, right: rightById.get(c.championId)! }))
    .sort(
      (a, b) =>
        b.left.games + b.right.games - (a.left.games + a.right.games) ||
        a.championId.localeCompare(b.championId),
    );
  return {
    leftOnly: left.filter((c) => !rightById.has(c.championId)).sort(byGames),
    shared,
    rightOnly: right.filter((c) => !leftIds.has(c.championId)).sort(byGames),
  };
}
