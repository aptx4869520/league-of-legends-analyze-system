import { describe, expect, it } from "vitest";
import { radarProfile } from "./radar";
import { TEAM_RADAR_AXES, teamRadarSummary, type TeamRadarGame } from "./team-radar";

const game = (over: Partial<TeamRadarGame> = {}): TeamRadarGame => ({
  won: true,
  minutes: 30,
  kills: 15,
  deaths: 10,
  gold: 60_000,
  damage: 90_000,
  vision: 300,
  grubs: 3,
  heralds: 1,
  firstTower: true,
  firstDragon: false,
  firstBaron: true,
  champions: ["Ahri", "Sejuani"],
  ...over,
});

describe("teamRadarSummary", () => {
  it("每分鐘數據以總量除以總分鐘，長局權重較大", () => {
    const s = teamRadarSummary([game(), game({ minutes: 20, gold: 30_000 })]);
    expect(s.goldPerMin).toBeCloseTo(90_000 / 50);
  });

  it("K/D 用總擊殺除以總死亡，不是每局比值的平均", () => {
    const s = teamRadarSummary([game({ kills: 30, deaths: 10 }), game({ kills: 0, deaths: 30 })]);
    expect(s.killDeath).toBeCloseTo(30 / 40);
  });

  it("比例只計已知的局，未知不算成沒拿到", () => {
    const s = teamRadarSummary([
      game({ firstTower: true }),
      game({ firstTower: false }),
      game({ firstTower: null }),
    ]);
    expect(s.firstTower).toBeCloseTo(0.5);
  });

  it("完全沒有資料時是 null，不是 0%", () => {
    const s = teamRadarSummary([game({ firstBaron: null, firstTower: null, firstDragon: null })]);
    expect(s.firstBaron).toBeNull();
    expect(s.firstTower).toBeNull();
    expect(s.firstDragon).toBeNull();
  });

  it("巢蟲是每場平均，未知的局不算進分母", () => {
    const s = teamRadarSummary([
      game({ grubs: 0 }),
      game({ grubs: 1 }),
      game({ grubs: 3 }),
      game({ grubs: null }),
    ]);
    expect(s.grubs).toBeCloseTo(4 / 3);
  });

  it("巢蟲全部未知時是 null，不是 0", () => {
    expect(teamRadarSummary([game({ grubs: null })]).grubs).toBeNull();
  });

  it("預示者只看有沒有拿到", () => {
    const s = teamRadarSummary([
      game({ heralds: 0 }),
      game({ heralds: 2 }),
      game({ heralds: 1 }),
      game({ heralds: 0 }),
    ]);
    expect(s.herald).toBeCloseTo(0.5);
  });

  it("角色池是不重複的英雄數", () => {
    const s = teamRadarSummary([game(), game({ champions: ["Ahri", "Vi"] })]);
    expect(s.championPool).toBe(3);
  });
});

describe("TEAM_RADAR_AXES", () => {
  it("沒有資料的軸顯示 –、不給名次，其他軸不受影響", () => {
    const summaries = [100_000, 80_000, 60_000].map((damage) =>
      teamRadarSummary([game({ damage, firstBaron: null })]),
    );
    const axes = radarProfile(summaries[0], summaries, TEAM_RADAR_AXES);
    expect(axes.find((a) => a.key === "firstBaron")).toMatchObject({
      display: "–",
      percentile: null,
      rank: null,
    });
    expect(axes.find((a) => a.key === "dpm")).toMatchObject({ rank: 1, total: 3 });
  });
});
