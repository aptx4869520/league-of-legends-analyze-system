import { describe, expect, it } from "vitest";
import {
  careerTimeline,
  laneMatchups,
  matchStyle,
  vsTeams,
  yearTrend,
  type InsightGame,
} from "./player-insights";

const stats = (kills: number, deaths: number, assists: number, damage = 20000, cs = 300) => ({
  kills,
  deaths,
  assists,
  cs,
  gold: 12000,
  damage,
  visionScore: null,
  goldDiff15: null,
  csDiff15: null,
  xpDiff15: null,
});

let n = 0;
const game = (over: Partial<InsightGame>): InsightGame => ({
  gameId: `g${++n}`,
  teamId: "t1",
  opponentId: "gen",
  won: true,
  scheduledAt: "2025-01-10T10:00:00Z",
  startedAt: "2025-01-10T10:00:00Z",
  endedAt: "2025-01-10T10:30:00Z",
  stats: stats(3, 1, 5),
  side: "blue",
  bestOf: 3,
  ordinal: 1,
  ...over,
});

describe("player insights", () => {
  it("groups consecutive games per team into career stints, newest first", () => {
    const stints = careerTimeline([
      game({ teamId: "skt", scheduledAt: "2013-03-01T00:00:00Z" }),
      game({ teamId: "skt", scheduledAt: "2014-03-01T00:00:00Z", won: false }),
      game({ teamId: "t1", scheduledAt: "2020-03-01T00:00:00Z" }),
    ]);
    expect(stints.map((s) => [s.teamId, s.from, s.to, s.games, s.wins])).toEqual([
      ["t1", "2020-03-01", "2020-03-01", 1, 1],
      ["skt", "2013-03-01", "2014-03-01", 2, 1],
    ]);
  });

  it("builds a yearly trend with per-minute stats", () => {
    const [y] = yearTrend([game({}), game({ won: false, stats: stats(1, 3, 2) })]);
    expect(y).toMatchObject({ year: 2025, games: 2, wins: 1, rate: 0.5 });
    expect(y.dpm).toBeCloseTo(20000 / 30);
    expect(y.cspm).toBeCloseTo(10);
  });

  it("ranks opponent teams by games played", () => {
    const r = vsTeams([game({ opponentId: "dk" }), game({}), game({ won: false })]);
    expect(r.map((t) => [t.teamId, t.games, t.wins])).toEqual([
      ["gen", 2, 1],
      ["dk", 1, 1],
    ]);
  });

  it("summarises lane matchups with both players' stats", () => {
    const g1 = game({});
    const g2 = game({ won: false });
    const [m] = laneMatchups(
      [g1, g2],
      [
        {
          gameId: g1.gameId,
          playerId: "chovy",
          handle: "Chovy",
          teamId: "gen",
          stats: stats(1, 3, 1, 15000),
        },
        {
          gameId: g2.gameId,
          playerId: "chovy",
          handle: "Chovy",
          teamId: "gen",
          stats: stats(5, 1, 3, 30000),
        },
      ],
    );
    expect(m).toMatchObject({ playerId: "chovy", games: 2, wins: 1 });
    expect(m.theirs.dpm).toBeCloseTo((15000 + 30000) / 2 / 30);
  });

  it("splits sides, game lengths and decisive games", () => {
    const s = matchStyle([
      game({ side: "blue" }),
      game({ side: "red", won: false, endedAt: "2025-01-10T10:42:00Z" }),
      game({ bestOf: 5, ordinal: 5 }),
    ]);
    expect(s.blue).toMatchObject({ games: 2, wins: 2 });
    expect(s.red).toMatchObject({ games: 1, wins: 0 });
    expect(s.lengths.find((b) => b.label === "40+")?.games).toBe(1);
    expect(s.decisive).toMatchObject({ games: 1, wins: 1 });
  });
});
