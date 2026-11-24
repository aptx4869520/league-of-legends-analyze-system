/**
 * 英雄在這段賽事的 Fearless 數據（ADR-124），算法和轉播的鎖定資訊一致（2026 Worlds 實測吻合）：
 * - Fearless PB%：這一局被選、被禁，或被同系列前面的局選走（Fearless 鎖定）的局數 ÷ 總局數。
 * - Pick%：選用局數 ÷ 總局數。
 * 純函式，方便測試。
 */
export interface TournamentGame {
  seriesId: string;
  winnerTeamId: string | null;
  picks: ReadonlyArray<{ championId: string; teamId: string }>;
  bans: readonly string[];
}

export interface ChampionTournamentStat {
  wins: number;
  losses: number;
  /** 被選、被禁或被 Fearless 鎖定的局數。 */
  presence: number;
}

/** `games` 要依時間排序：同系列前面的局才算鎖定。 */
export function fearlessChampionStats(games: readonly TournamentGame[]) {
  const champions: Record<string, ChampionTournamentStat> = {};
  const stat = (id: string) => (champions[id] ??= { wins: 0, losses: 0, presence: 0 });
  const usedInSeries = new Map<string, Set<string>>();
  for (const g of games) {
    const used = usedInSeries.get(g.seriesId) ?? new Set<string>();
    const present = new Set([...used, ...g.bans, ...g.picks.map((p) => p.championId)]);
    for (const id of present) stat(id).presence++;
    for (const p of g.picks) {
      if (g.winnerTeamId === p.teamId) stat(p.championId).wins++;
      else stat(p.championId).losses++;
      used.add(p.championId);
    }
    usedInSeries.set(g.seriesId, used);
  }
  return { games: games.length, champions };
}

export const pct1 = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toFixed(1)}%` : "–";
