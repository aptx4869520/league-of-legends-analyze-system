/**
 * Analysis 頁的 Elo 排行與走勢（使用者 2026-11-06 改版）：
 * 歷史資料橫跨十幾年，把每一局畫在同一條軸上只會糊成一團，所以預設看單一賽季、一天一點；
 * 全部年份一個月一點。只列這段期間有在比賽的隊伍，已解散的舊隊不會因為評分停在高點而佔位。
 */
import type { RatingPoint } from "./elo";

export interface EloBoardRow {
  teamId: string;
  /** 這段期間最後一局後的評分。 */
  rating: number;
  /** 期間第一局到最後一局的評分變化。 */
  delta: number;
  /** 期間內局數。 */
  games: number;
  recentWins: number;
  recentGames: number;
  points: Array<{ x: number; y: number }>;
}

export interface EloBoardOptions {
  /** 年份（例如 "2026"）；null 為全部年份，只列最新一年有比賽的隊伍。 */
  year: string | null;
  /** 只看這些隊伍（賽區篩選）；省略為全部。 */
  teamIds?: ReadonlySet<string>;
  limit?: number;
  /** 期間內至少要有幾局才列入，局數太少的評分不穩定。 */
  minGames?: number;
}

const RECENT_GAMES = 10;

/** 每個時間區間只留最後一局的評分（收盤值）。輸入須依時間排序。 */
export function closingPoints(points: readonly RatingPoint[], keyLength: 7 | 10) {
  const out: Array<{ x: number; y: number }> = [];
  let lastKey = "";
  for (const p of points) {
    const key = p.at.slice(0, keyLength);
    const point = { x: Date.parse(p.at), y: p.rating };
    if (key === lastKey) out[out.length - 1] = point;
    else out.push(point);
    lastKey = key;
  }
  return out;
}

export function eloYears(history: ReadonlyMap<string, readonly RatingPoint[]>): string[] {
  const years = new Set<string>();
  for (const points of history.values()) for (const p of points) years.add(p.at.slice(0, 4));
  return [...years].sort((a, b) => b.localeCompare(a));
}

export function buildEloBoard(
  history: ReadonlyMap<string, readonly RatingPoint[]>,
  winners: ReadonlyMap<string, string>,
  { year, teamIds, limit = 8, minGames = 10 }: EloBoardOptions,
): EloBoardRow[] {
  const activeYear = year ?? eloYears(history)[0];
  const rows: EloBoardRow[] = [];
  for (const [teamId, all] of history) {
    if (teamIds && !teamIds.has(teamId)) continue;
    const inYear = all.filter((p) => p.at.startsWith(activeYear));
    if (inYear.length < minGames) continue;
    const window = year ? inYear : all;
    const recent = window.slice(-RECENT_GAMES);
    rows.push({
      teamId,
      rating: window.at(-1)!.rating,
      delta: window.at(-1)!.rating - window[0].rating,
      games: window.length,
      recentWins: recent.filter((p) => winners.get(p.gameId) === teamId).length,
      recentGames: recent.length,
      points: closingPoints(window, year ? 10 : 7),
    });
  }
  return rows.sort((a, b) => b.rating - a.rating).slice(0, limit);
}
