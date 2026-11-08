/** 測試用：組出 homeEvents 回應的形狀（欄位依 2026-11-04 實測）。 */
export const eventMatch = (
  id: string,
  startTime: string,
  state: "unstarted" | "inProgress" | "completed",
  teams: Array<[code: string, name: string, wins: number]>,
  games: Array<[number, string]> = [],
) => ({
  __typename: "EventMatch",
  id,
  startTime,
  state,
  blockName: "Quarterfinals",
  league: { __typename: "League", slug: "worlds" },
  match: {
    __typename: "Match",
    strategy: { __typename: "MatchStrategy", type: "bestOf", count: 5 },
    games: games.map(([number, s]) => ({
      __typename: "Game",
      id: `${id}-${number}`,
      number,
      state: s,
    })),
  },
  matchTeams: teams.map(([code, name, gameWins]) => ({
    __typename: "MatchTeam",
    code,
    name,
    result: { __typename: "TeamResult", gameWins, outcome: null },
  })),
});

export const body = (events: unknown[]) => ({ data: { esports: { events } } });
