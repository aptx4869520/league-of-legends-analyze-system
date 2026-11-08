import { describe, expect, it } from "vitest";
import { scoreRecords, type EloGame } from "./elo";
import { matchupContext, seriesBacktestRecords } from "./context";

const g = (id: string, at: string, blue: string, red: string, winner: string): EloGame => ({
  id,
  at,
  blueTeamId: blue,
  redTeamId: red,
  winnerTeamId: winner,
});

describe("matchupContext", () => {
  const games = [
    g("1", "2025-06-01T00:00:00Z", "A", "B", "A"),
    g("2", "2026-02-01T00:00:00Z", "A", "C", "A"),
    g("3", "2026-02-02T00:00:00Z", "C", "A", "C"),
    g("4", "2026-02-03T00:00:00Z", "B", "A", "A"),
    // asOf 之後的對局不得影響結果。
    g("5", "2026-03-01T00:00:00Z", "A", "B", "B"),
  ];

  it("uses only games before asOf: side records this year, recent form and two-year head-to-head", () => {
    const c = matchupContext(games, "A", "B", "2026-03-01T00:00:00Z");
    expect(c.team1.blue).toEqual({ wins: 1, games: 1 });
    expect(c.team1.red).toEqual({ wins: 1, games: 2 });
    expect(c.team1.recent).toEqual({ wins: 3, games: 4 });
    expect(c.team2.recent).toEqual({ wins: 0, games: 2 });
    // 2025、2026 都算在近兩年內。
    expect(c.headToHead).toEqual({ team1Wins: 2, team2Wins: 0 });
    expect(c.team1.rating).toBeGreaterThan(c.team2.rating);
    expect(c.team1.momentum).toBeGreaterThan(0);
    expect(c.team2.momentum).toBeLessThan(0);
  });

  it("returns neutral values for teams without history", () => {
    const c = matchupContext([], "X", "Y", "2026-01-01T00:00:00Z");
    expect(c.team1).toMatchObject({ rating: 1500, momentum: 0, recent: { wins: 0, games: 0 } });
  });
});

describe("seriesBacktestRecords", () => {
  it("predicts each series with ratings from before its start and skips cold starts", () => {
    const games = Array.from({ length: 12 }, (_, i) =>
      g(`g${i}`, `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`, "A", "B", "A"),
    );
    const series = [
      {
        id: "early",
        at: "2026-01-02T00:00:00Z",
        team1Id: "A",
        team2Id: "B",
        bestOf: 3 as const,
        team1Won: true,
      },
      {
        id: "late",
        at: "2026-01-10T00:00:00Z",
        team1Id: "B",
        team2Id: "A",
        bestOf: 5 as const,
        team1Won: false,
      },
    ];
    const recs = seriesBacktestRecords(games, series, 5);
    expect(recs.map((r) => r.id)).toEqual(["late"]);
    // B 連敗，評分較低：預測 B 贏系列賽的機率低於 50%。
    expect(recs[0].p).toBeLessThan(0.5);
    expect(recs[0].y).toBe(0);
    expect(scoreRecords(recs).accuracy).toBe(1);
  });
});
