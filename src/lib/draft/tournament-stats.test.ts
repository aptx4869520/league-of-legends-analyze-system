import { describe, expect, it } from "vitest";
import { fearlessChampionStats, pct1 } from "./tournament-stats";

const pick = (championId: string, teamId: string) => ({ championId, teamId });

describe("fearlessChampionStats", () => {
  it("同系列前面選過的英雄，後面的局也算出現，但不算勝敗", () => {
    const { champions, games } = fearlessChampionStats([
      { seriesId: "s", winnerTeamId: "a", picks: [pick("1", "a"), pick("2", "b")], bans: ["3"] },
      { seriesId: "s", winnerTeamId: "b", picks: [pick("4", "a")], bans: [] },
    ]);
    expect(games).toBe(2);
    expect(champions["1"]).toEqual({ wins: 1, losses: 0, presence: 2 });
    expect(champions["2"]).toEqual({ wins: 0, losses: 1, presence: 2 });
    expect(champions["4"]).toEqual({ wins: 0, losses: 1, presence: 1 });
  });

  it("被禁不會延續到下一局，換系列也重算", () => {
    const { champions } = fearlessChampionStats([
      { seriesId: "s", winnerTeamId: "a", picks: [pick("1", "a")], bans: ["3"] },
      { seriesId: "s", winnerTeamId: "a", picks: [], bans: [] },
      { seriesId: "t", winnerTeamId: "a", picks: [], bans: [] },
    ]);
    expect(champions["3"].presence).toBe(1);
    expect(champions["1"].presence).toBe(2);
  });

  it("同一局又禁又鎖定只算一次", () => {
    const { champions } = fearlessChampionStats([
      { seriesId: "s", winnerTeamId: "a", picks: [pick("1", "a")], bans: [] },
      { seriesId: "s", winnerTeamId: "a", picks: [pick("1", "b")], bans: ["1"] },
    ]);
    expect(champions["1"].presence).toBe(2);
  });
});

describe("pct1", () => {
  it("和轉播一樣取一位小數", () => {
    expect(pct1(28, 82)).toBe("34.1%");
    expect(pct1(13, 82)).toBe("15.9%");
    expect(pct1(1, 0)).toBe("–");
  });
});
