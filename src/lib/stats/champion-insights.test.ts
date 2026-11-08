import { describe, expect, it } from "vitest";
import {
  championInsights,
  championTier,
  championTrend,
  splitByLatestPatch,
  winRateTrend,
  type ChampionGameRow,
} from "./champion-insights";

const row = (over: Partial<ChampionGameRow>): ChampionGameRow => ({
  win: true,
  side: "blue",
  role: "mid",
  kills: 5,
  assists: 5,
  gold: 10000,
  damage: 20000,
  teamKills: 20,
  teamGold: 50000,
  teamDamage: 80000,
  durationS: 30 * 60,
  patch: "26.20",
  ...over,
});

describe("championInsights", () => {
  it("computes side win rates, shares, duration buckets and role win rates", () => {
    const i = championInsights([
      row({}),
      row({ win: false, side: "red", durationS: 20 * 60 }),
      row({ side: "red", role: "top", durationS: 40 * 60, teamKills: null }),
    ]);
    expect(i.blue).toMatchObject({ successes: 1, n: 1 });
    expect(i.red).toMatchObject({ successes: 1, n: 2 });
    expect(i.killParticipation).toEqual({ value: 0.5, games: 2 });
    expect(i.damageShare.value).toBeCloseTo(0.25);
    expect(i.goldShare.value).toBeCloseTo(0.2);
    expect(i.duration.map((d) => d.winRate.n)).toEqual([1, 1, 1]);
    expect(i.roles.map((r) => [r.role, r.winRate.n])).toEqual([
      ["mid", 2],
      ["top", 1],
    ]);
  });
});

describe("winRateTrend", () => {
  it("needs enough games on both sides and reports percentage points", () => {
    const many = (n: number, wins: number) =>
      Array.from({ length: n }, (_, i) => row({ win: i < wins }));
    expect(winRateTrend(many(9, 5), many(20, 10), "x")).toBeNull();
    const t = winRateTrend(many(10, 6), many(10, 5), "26.20 對比 26.19")!;
    expect(t.delta).toBeCloseTo(10);
  });

  it("splits by the latest two patches numerically", () => {
    const s = splitByLatestPatch([
      row({ patch: "26.9" }),
      row({ patch: "26.10" }),
      row({ patch: "26.8" }),
    ])!;
    expect(s.label).toBe("26.10 對比 26.9");
    expect(s.current).toHaveLength(1);
  });
});

describe("championTier", () => {
  const champ = (id: string, picks: number, wins: number, presence: number, role = "mid") => ({
    championId: id,
    picks,
    wins,
    presence,
    roles: [{ role, picks }],
  });
  it("ranks within the main role using adjusted win rate and presence", () => {
    const list = [
      champ("a", 100, 60, 0.5),
      champ("b", 100, 50, 0.3),
      champ("c", 100, 40, 0.1),
      champ("d", 3, 3, 0.01),
      champ("e", 100, 70, 0.9, "top"),
    ];
    expect(championTier("a", list, 10)).toEqual({
      tier: "S",
      score: 100,
      rank: 1,
      of: 3,
      role: "mid",
    });
    expect(championTier("c", list, 10)).toMatchObject({ tier: "D", rank: 3 });
    expect(championTier("d", list, 10)).toBeNull();
  });
});

describe("championTrend", () => {
  const at = (i: number) => `2026-10-${String(1 + i).padStart(2, "0")}T00:00:00Z`;
  it("falls back to recent games when patches are too thin", () => {
    // 25 場：前 15 場 5 勝、近 10 場 8 勝 → +46.7 百分點；版本都不同，無法用版本比較。
    const rows = Array.from({ length: 25 }, (_, i) =>
      row({ at: at(i), patch: `26.${i}`, win: i < 15 ? i < 5 : i < 23 }),
    );
    const t = championTrend(rows, { byPatch: true })!;
    expect(t.label).toBe("近 10 場對比前 15 場");
    expect(t.delta).toBeCloseTo((8 / 10 - 5 / 15) * 100);
  });
  it("prefers a previous period with enough games", () => {
    const now = Array.from({ length: 10 }, () => row({ win: true }));
    const before = Array.from({ length: 10 }, () => row({ win: false }));
    expect(
      championTrend(now, { byPatch: false, previousPeriod: before, periodLabel: "昨天對比前一段" }),
    ).toMatchObject({
      delta: 100,
      label: "昨天對比前一段",
    });
  });
  it("returns null with too few games", () => {
    expect(championTrend([row({}), row({})], { byPatch: true })).toBeNull();
  });
});
