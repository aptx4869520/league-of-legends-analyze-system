import { describe, expect, it } from "vitest";
import { coreTally, type CoreHit } from "./h2h-core";

const hits = (
  gameId: string,
  seriesId: string,
  n1: number,
  n2: number,
  team1Won: boolean,
): CoreHit[] => [
  ...Array.from({ length: n1 }, () => ({
    gameId,
    seriesId,
    side: "team1" as const,
    won: team1Won,
  })),
  ...Array.from({ length: n2 }, () => ({
    gameId,
    seriesId,
    side: "team2" as const,
    won: !team1Won,
  })),
];

describe("coreTally", () => {
  it("雙方各至少 3 名先發上場的局才計入", () => {
    const t = coreTally([
      ...hits("g1", "s1", 4, 3, false),
      ...hits("g2", "s1", 4, 3, true),
      ...hits("g3", "s2", 3, 1, true), // team2 只有 1 人：不算
    ]);
    expect(t.games).toEqual({ team1: 1, team2: 1 });
    expect(t.series).toBe(1);
  });

  it("沒有符合的局時為 0", () => {
    const t = coreTally(hits("g1", "s1", 2, 5, true));
    expect(t.games).toEqual({ team1: 0, team2: 0 });
    expect(t.series).toBe(0);
  });

  it("team1 勝負不明時改看 team2", () => {
    const t = coreTally([
      ...Array.from({ length: 3 }, () => ({
        gameId: "g1",
        seriesId: "s1",
        side: "team1" as const,
        won: null,
      })),
      ...hits("g1", "s1", 0, 3, true),
    ]);
    expect(t.games).toEqual({ team1: 1, team2: 0 });
  });
});
