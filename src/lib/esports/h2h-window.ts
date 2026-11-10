/**
 * 交手紀錄的時間範圍（使用者 2026-11-10，ADR-325）：主數字用開賽前 12 個月內的交手，
 * 歷年放副行；12 個月內沒交手時主數字退回歷年。
 */

export const H2H_RECENT_DAYS = 365;

export interface H2HMeeting {
  scheduledAt: string;
  result: "W" | "L" | null;
  /** team1：team2 局數；未知時為 null。 */
  score: [number, number] | null;
}

export interface H2HTally {
  meetings: number;
  series: { team1: number; team2: number };
  games: { team1: number; team2: number };
}

export function tallyH2H(meetings: readonly H2HMeeting[]): H2HTally {
  let s1 = 0;
  let s2 = 0;
  let g1 = 0;
  let g2 = 0;
  for (const m of meetings) {
    if (m.result === "W") s1++;
    else if (m.result === "L") s2++;
    g1 += m.score?.[0] ?? 0;
    g2 += m.score?.[1] ?? 0;
  }
  return {
    meetings: meetings.length,
    series: { team1: s1, team2: s2 },
    games: { team1: g1, team2: g2 },
  };
}

/**
 * 主數字用哪個範圍：`recent` 是 asOf 前 365 天內的交手。
 * - scope "recent"：近 12 個月有交手；`allTime` 只在比近 12 個月多時才給（副行顯示）。
 * - scope "all"：近 12 個月沒交手，主數字就是歷年。
 */
export function h2hWindow(
  meetings: readonly H2HMeeting[],
  asOf: string,
): { scope: "recent" | "all"; main: H2HTally; allTime: H2HTally | null } {
  const since = new Date(Date.parse(asOf) - H2H_RECENT_DAYS * 86_400_000).toISOString();
  const recent = meetings.filter((m) => m.scheduledAt >= since);
  const all = tallyH2H(meetings);
  if (recent.length === 0) return { scope: "all", main: all, allTime: null };
  return {
    scope: "recent",
    main: tallyH2H(recent),
    allTime: recent.length < meetings.length ? all : null,
  };
}
