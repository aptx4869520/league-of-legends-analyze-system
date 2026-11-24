import { describe, expect, it } from "vitest";
import { computeAutoTiers, flattenAutoTiers, tierForScore } from "./auto-tier";

const row = (championId: string, role: string, picks: number, wins: number) => ({
  championId,
  role,
  picks,
  wins,
  statGames: picks,
  kills: picks * 3,
  deaths: picks,
  assists: picks * 4,
});

describe("computeAutoTiers", () => {
  it("ranks within each role by presence and adjusted win rate", () => {
    const r = computeAutoTiers({
      games: 20,
      roleRows: [row("1", "mid", 10, 7), row("2", "mid", 4, 2), row("3", "mid", 1, 0)],
      totals: [
        { championId: "1", picks: 10, bans: 8 },
        { championId: "2", picks: 4, bans: 0 },
        { championId: "3", picks: 1, bans: 0 },
      ],
    });
    expect(r.roles.mid.map((e) => e.championId)).toEqual(["1", "2", "3"]);
    expect(r.roles.mid[0]).toMatchObject({ tier: "S", score: 100, presence: 0.9, kda: 7 });
    expect(r.roles.mid[2].tier).toBe("D");
  });

  it("skips off-roles under 20% of picks and lists ban-only champions", () => {
    const r = computeAutoTiers({
      games: 10,
      roleRows: [row("1", "top", 9, 5), row("1", "mid", 1, 1)],
      totals: [
        { championId: "1", picks: 10, bans: 0 },
        { championId: "9", picks: 0, bans: 6 },
      ],
    });
    expect(r.roles.top).toHaveLength(1);
    expect(r.roles.mid).toHaveLength(0);
    expect(r.banOnly).toEqual([{ championId: "9", bans: 6 }]);
  });

  it("flattens to each champion's best tier for the manual list", () => {
    const r = computeAutoTiers({
      games: 10,
      roleRows: [row("1", "top", 5, 3), row("1", "mid", 5, 3), row("2", "mid", 1, 0)],
      totals: [
        { championId: "1", picks: 10, bans: 0 },
        { championId: "2", picks: 1, bans: 0 },
      ],
    });
    const flat = flattenAutoTiers(r);
    expect(Object.values(flat).flat().sort()).toEqual(["1", "2"]);
    expect(flat.S).toContain("1");
  });
});

describe("tierForScore", () => {
  it("uses the ADR-027 thresholds", () => {
    expect([95, 75, 50, 20, 5].map(tierForScore)).toEqual(["S", "A", "B", "C", "D"]);
  });
});
