import { describe, expect, it } from "vitest";
import {
  teamFormScore,
  accountScope,
  activeWindows,
  eventWindows,
  formScore,
  inferHosts,
  previousRanks,
  rankScore,
  tagEventGames,
  tierLabel,
  type AbroadGame,
  type InternationalSeries,
} from "./pro-soloq";

describe("accountScope", () => {
  it("選手所屬賽區的伺服器算本地，其他算海外", () => {
    expect(accountScope("lck", "kr")).toBe("home");
    expect(accountScope("lck", "na1")).toBe("abroad");
    // 國服不在 Riot API 範圍內，LPL 以韓服為本地。
    expect(accountScope("lpl", "kr")).toBe("home");
    expect(accountScope("lpl", "euw1")).toBe("abroad");
    expect(accountScope("lcp", "vn2")).toBe("home");
    expect(accountScope("cblol-brazil", "br1")).toBe("home");
  });
  it("對不到賽區時一律算海外", () => {
    expect(accountScope(null, "kr")).toBe("abroad");
  });
});

describe("rankScore", () => {
  it("段位優先，再比分級與 LP；沒有牌位最低", () => {
    const ch = rankScore({ tier: "CHALLENGER", division: null, lp: 900 });
    const gm = rankScore({ tier: "GRANDMASTER", division: null, lp: 1800 });
    const d1 = rankScore({ tier: "DIAMOND", division: "I", lp: 75 });
    const d2 = rankScore({ tier: "DIAMOND", division: "II", lp: 99 });
    expect(ch).toBeGreaterThan(gm);
    expect(gm).toBeGreaterThan(d1);
    expect(d1).toBeGreaterThan(d2);
    expect(rankScore({ tier: null, division: null, lp: null })).toBeLessThan(d2);
  });
});

describe("tierLabel", () => {
  it("大師以上不帶分級", () => {
    expect(tierLabel("GRANDMASTER", null)).toBe("Grandmaster");
    expect(tierLabel("DIAMOND", "II")).toBe("Diamond II");
  });
});

describe("國際賽期間與主辦伺服器（ADR-184）", () => {
  const series = (
    competitionId: string,
    at: string,
    a: string,
    b: string,
  ): InternationalSeries => ({
    competitionId,
    name: competitionId === "worlds" ? "World Championship" : "Mid-Season Invitational",
    code: competitionId === "worlds" ? "Worlds" : "MSI",
    scheduledAt: at,
    teamIds: [a, b],
  });
  const all = [
    series("worlds", "2026-10-15T08:00:00Z", "gen", "blg"),
    series("worlds", "2026-11-14T08:00:00Z", "gen", "t1"),
    series("worlds", "2025-10-20T08:00:00Z", "t1", "blg"),
    series("msi", "2026-06-28T08:00:00Z", "gen", "g2"),
  ];

  it("同一個賽事依年份分屆，期間前後各留緩衝", () => {
    const w = eventWindows(all);
    expect(w.map((x) => x.key)).toEqual(["worlds:2026", "msi:2026", "worlds:2025"]);
    const worlds = w[0];
    expect(worlds.start).toBe("2026-10-05T08:00:00.000Z");
    expect(worlds.end).toBe("2026-11-16T08:00:00.000Z");
    expect(worlds.teamIds.sort()).toEqual(["blg", "gen", "t1"]);
  });

  const game = (n: number, platform: string, at: string, teamId: string | null): AbroadGame => ({
    matchId: `m${n}`,
    puuid: "p",
    platform,
    gameStart: at,
    teamId,
  });

  it("主辦伺服器取參賽隊伍海外對局最集中的伺服器；場數不足就不推定", () => {
    const games = [
      ...Array.from({ length: 25 }, (_, i) => game(i, "na1", "2026-10-20T00:00:00Z", "gen")),
      ...Array.from({ length: 5 }, (_, i) => game(100 + i, "euw1", "2026-10-21T00:00:00Z", "blg")),
      // 沒參賽的隊伍、期間外的對局不算。
      ...Array.from({ length: 40 }, (_, i) => game(200 + i, "euw1", "2026-10-21T00:00:00Z", "g2")),
      ...Array.from({ length: 40 }, (_, i) => game(300 + i, "euw1", "2026-09-01T00:00:00Z", "gen")),
    ];
    const hosts = inferHosts(eventWindows(all), games);
    expect(hosts.find((w) => w.key === "worlds:2026")!.host).toBe("na1");
    expect(hosts.find((w) => w.key === "msi:2026")!.host).toBeNull();
  });

  it("對局要在期間內、主辦伺服器上、隊伍有參賽才標記", () => {
    const windows = eventWindows(all).map((w) =>
      w.key === "worlds:2026" ? { ...w, host: "na1" } : w,
    );
    const tags = tagEventGames(windows, [
      game(1, "na1", "2026-10-20T00:00:00Z", "gen"),
      game(2, "euw1", "2026-10-20T00:00:00Z", "gen"),
      game(3, "na1", "2026-10-20T00:00:00Z", "g2"),
      game(4, "na1", "2026-12-01T00:00:00Z", "gen"),
    ]);
    expect([...tags.entries()]).toEqual([["m1|p", "worlds:2026"]]);
  });

  it("目前是否在國際賽期間內", () => {
    const w = eventWindows(all);
    expect(activeWindows(w, new Date("2026-11-08T00:00:00Z")).map((x) => x.key)).toEqual([
      "worlds:2026",
    ]);
    expect(activeWindows(w, new Date("2026-12-20T00:00:00Z"))).toEqual([]);
  });
});

describe("previousRanks", () => {
  it("用前一天分數在目前清單裡重排，沒有分數的列為 null", () => {
    const rows = [
      { previousScore: 300 },
      { previousScore: 500 },
      { previousScore: null },
      { previousScore: 100 },
    ];
    expect(previousRanks(rows)).toEqual([2, 1, null, 3]);
  });
  it("當時沒牌位（-1）不列入", () => {
    expect(previousRanks([{ previousScore: -1 }, { previousScore: 10 }])).toEqual([null, 1]);
  });
});

describe("formScore", () => {
  it("沒有場次時為 null", () => {
    expect(formScore({ games: 0, wins: 0, kda: null, goldDiff15: null })).toBeNull();
  });
  it("一場輸、KDA 低時略低於 50，場數少往 50 收", () => {
    const s = formScore({ games: 1, wins: 0, kda: 1, goldDiff15: 309 })!;
    expect(s).toBeLessThan(50);
    expect(s).toBeGreaterThan(40);
  });
  it("場數多、表現好時明顯高於 50", () => {
    const s = formScore({ games: 20, wins: 15, kda: 5, goldDiff15: 600 })!;
    expect(s).toBeGreaterThan(70);
  });
  it("沒有 GD@15 時只用勝率與 KDA", () => {
    const a = formScore({ games: 10, wins: 5, kda: 3, goldDiff15: null })!;
    expect(a).toBeCloseTo(50, 5);
  });
});

describe("teamFormScore", () => {
  it("依場數加權平均，沒評分的選手不算", () => {
    expect(
      teamFormScore([
        { games: 30, score: 60 },
        { games: 10, score: 40 },
        { games: 0, score: null },
      ]),
    ).toBe(55);
  });
  it("沒有任何評分時為 null", () => {
    expect(teamFormScore([{ games: 0, score: null }])).toBeNull();
  });
});
