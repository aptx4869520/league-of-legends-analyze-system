/**
 * 比對頁（ADR-188）的純函式：兩名選手的交手紀錄、比對列的領先方。
 */

/** 交手計算需要的單局欄位（選手出賽紀錄的子集）。 */
export interface MeetingGame {
  gameId: string;
  seriesId: string;
  teamId: string;
  role: string;
  won: boolean | null;
  scheduledAt: string;
}

export interface PlayerMeetings {
  /** 兩人在對面（不同隊）同場的局數。 */
  games: number;
  aWins: number;
  bWins: number;
  /** 其中兩人同位置（對線）的局數。 */
  laneGames: number;
  /** 交手過的系列賽，新到舊。 */
  series: Array<{ seriesId: string; scheduledAt: string; aWins: number; bWins: number }>;
}

/** 兩名選手在對面交手的局數與勝負；同隊出賽的局不算。 */
export function playerMeetings(
  a: readonly MeetingGame[],
  b: readonly MeetingGame[],
): PlayerMeetings {
  const bByGame = new Map(b.map((g) => [g.gameId, g]));
  const bySeries = new Map<
    string,
    { seriesId: string; scheduledAt: string; aWins: number; bWins: number }
  >();
  let games = 0;
  let aWins = 0;
  let bWins = 0;
  let laneGames = 0;
  for (const g of a) {
    const o = bByGame.get(g.gameId);
    if (!o || o.teamId === g.teamId || g.won === null) continue;
    games++;
    if (g.role === o.role) laneGames++;
    const s = bySeries.get(g.seriesId) ?? {
      seriesId: g.seriesId,
      scheduledAt: g.scheduledAt,
      aWins: 0,
      bWins: 0,
    };
    if (g.won) {
      aWins++;
      s.aWins++;
    } else {
      bWins++;
      s.bWins++;
    }
    bySeries.set(g.seriesId, s);
  }
  return {
    games,
    aWins,
    bWins,
    laneGames,
    series: [...bySeries.values()].sort((x, y) => y.scheduledAt.localeCompare(x.scheduledAt)),
  };
}

/**
 * 比對列的領先方：越大越好的數值比大小，越小越好（例如死亡數）時反過來；相同或任一方缺資料時沒有領先方。
 */
export function leader(
  a: number | null,
  b: number | null,
  lowerIsBetter = false,
): "a" | "b" | null {
  if (a === null || b === null || a === b) return null;
  return a > b !== lowerIsBetter ? "a" : "b";
}

/**
 * 分段比例條裡 A 的占比（0–1，UI_DESIGN 第 16 條「滿寬左右分段」）。
 * 一般數值依大小分；越小越好時用倒數；有 0 或負數（例如經濟差）時依差值在 50% 上下調整，
 * 最多到 10%／90%，避免一邊整段消失。任一邊缺資料時為 null（只畫底軌）。
 */
export function shareOf(a: number | null, b: number | null, lowerIsBetter = false): number | null {
  if (a === null || b === null) return null;
  if (a === b) return 0.5;
  const clamp = (x: number) => Math.min(0.9, Math.max(0.1, x));
  if (a > 0 && b > 0) {
    const [x, y] = lowerIsBetter ? [1 / a, 1 / b] : [a, b];
    return x / (x + y);
  }
  const span = Math.max(Math.abs(a), Math.abs(b));
  const diff = ((a - b) / span) * (lowerIsBetter ? -1 : 1);
  return clamp(0.5 + diff / 4);
}
