/**
 * 英雄池第二行（使用者 2026-11-10，ADR-347）：自己歷年拿手或常用、但對面很少選或表現不佳的英雄。
 * 只用兩人歷年（全部年份）的職業賽出場紀錄。
 */

export interface ChampionRecord {
  championId: string;
  games: number;
  wins: number;
}

/** 自己至少打過幾局才算常用。 */
export const EDGE_MIN_GAMES = 5;
/** 自己勝率至少多少才算拿手（常用但勝率太低的不列）。 */
export const EDGE_MIN_RATE = 0.5;
/** 對面少於幾局算「很少選」。 */
export const RARE_GAMES = 3;
/** 對面打過足夠局數、勝率低於此值算「表現不佳」。 */
export const POOR_RATE = 0.45;

export interface ChampionEdge {
  championId: string;
  /** 自己的歷年局數與勝場。 */
  games: number;
  wins: number;
  /** 對面的歷年局數與勝場（沒用過為 0）。 */
  theirGames: number;
  theirWins: number;
  reason: "rare" | "poor";
}

/** 依自己的局數多到少排，最多 `limit` 隻。 */
export function championEdges(
  mine: readonly ChampionRecord[],
  theirs: readonly ChampionRecord[],
  limit = 8,
): ChampionEdge[] {
  const other = new Map(theirs.map((c) => [c.championId, c]));
  return mine
    .filter((c) => c.games >= EDGE_MIN_GAMES && c.wins / c.games >= EDGE_MIN_RATE)
    .flatMap((c): ChampionEdge[] => {
      const t = other.get(c.championId);
      const tg = t?.games ?? 0;
      const tw = t?.wins ?? 0;
      if (tg < RARE_GAMES) return [{ ...c, theirGames: tg, theirWins: tw, reason: "rare" }];
      if (tw / tg < POOR_RATE) return [{ ...c, theirGames: tg, theirWins: tw, reason: "poor" }];
      return [];
    })
    .sort((a, b) => b.games - a.games || b.wins / b.games - a.wins / a.games)
    .slice(0, limit);
}
