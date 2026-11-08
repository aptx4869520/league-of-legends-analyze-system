import { describe, expect, it } from "vitest";
import {
  blendScore,
  buildPlayerTable,
  buildTeamTable,
  ratingOf,
  type PlayerGameRow,
  type TeamGameRow,
} from "./entity-table";

const teamGame = (over: Partial<TeamGameRow> = {}): TeamGameRow => ({
  gameId: "g",
  seriesId: "s",
  ordinal: 1,
  teamId: "t1",
  name: "T1",
  code: "T1",
  blue: true,
  won: true,
  minutes: 30,
  firstPick: true,
  lostPrevious: null,
  firstTower: true,
  firstDragon: false,
  firstBaron: true,
  heralds: 1,
  grubs: 3,
  dragons: 2,
  goldDiff10: 100,
  goldDiff25: 1100,
  kills: 15,
  deaths: 6,
  gold: 60000,
  damage: 75000,
  vision: 300,
  ...over,
});

const playerGame = (over: Partial<PlayerGameRow> = {}): PlayerGameRow => ({
  playerId: "p1",
  handle: "Faker",
  teamId: "t1",
  teamCode: "T1",
  teamName: "T1",
  role: "mid",
  championId: "103",
  at: "2026-01-01",
  won: true,
  minutes: 30,
  kills: 4,
  deaths: 2,
  assists: 6,
  gold: 12000,
  damage: 18000,
  vision: 30,
  dtpm: 600,
  goldDiff10: 100,
  goldDiff25: 600,
  kills10: 1,
  deaths10: 0,
  assists10: 1,
  oppKills10: 0,
  oppDeaths10: 1,
  oppAssists10: 0,
  firstBloodKill: 1,
  firstBloodAssist: 0,
  firstBloodVictim: 0,
  teamKills: 20,
  teamDeaths: 10,
  teamDamage: 60000,
  counter: true,
  ...over,
});

describe("ratingOf", () => {
  const peers = [{ v: 1 }, { v: 2 }, { v: 3 }];

  it("越高越好與越低越好相反", () => {
    expect(ratingOf(peers[2], peers, [["v", true]])).toBe(100);
    expect(ratingOf(peers[2], peers, [["v", false]])).toBe(0);
  });

  it("缺值不算", () => {
    const list = [{ v: 1 as number | null }, { v: null }];
    expect(ratingOf(list[1], list, [["v", true]])).toBeNull();
  });
});

describe("blendScore", () => {
  it("攻七防三，場次多時接近原值", () => {
    expect(blendScore(100, 0, 1_000_000)).toBeCloseTo(70, 1);
  });

  it("場次少往 50 收", () => {
    expect(blendScore(100, 100, 2)).toBe(75);
  });

  it("缺攻或防回 null", () => {
    expect(blendScore(null, 50, 5)).toBeNull();
  });
});

describe("buildTeamTable", () => {
  const games = [
    teamGame({ gameId: "a", seriesId: "s1", ordinal: 1, won: false, blue: true, firstPick: false }),
    teamGame({
      gameId: "b",
      seriesId: "s1",
      ordinal: 2,
      won: true,
      blue: false,
      firstPick: true,
      lostPrevious: true,
    }),
    teamGame({
      gameId: "c",
      seriesId: "s1",
      ordinal: 3,
      won: true,
      blue: true,
      firstPick: false,
      lostPrevious: false,
    }),
    teamGame({ gameId: "d", teamId: "t2", code: "T2", name: "T2" }),
  ];
  const { rows, total } = buildTeamTable(games, new Map([["t1", 12]]));
  const t1 = rows[0];

  it("少於 3 場不列入，總數仍算", () => {
    expect(rows).toHaveLength(1);
    expect(total).toBe(2);
  });

  it("勝率與系列賽勝負", () => {
    expect(t1.winRate).toBeCloseTo(2 / 3);
    expect([t1.seriesWins, t1.series]).toEqual([1, 1]);
  });

  it("先手率與輸掉上一局後先手率", () => {
    expect(t1.firstPickRate).toBeCloseTo(1 / 3);
    expect(t1.firstPickAfterLoss).toBe(1);
    expect(t1.afterLossGames).toBe(1);
  });

  it("藍紅勝率差", () => {
    expect(t1.blueRate).toBeCloseTo(2 / 3);
    expect(t1.sideDiff).toBeCloseTo(0.5 - 1);
  });

  it("中期金差是 @25 減 @10", () => {
    expect(t1.midGold).toBe(1000);
  });

  it("每分鐘數值用總和相除", () => {
    expect(t1.gpm).toBe(2000);
    expect(t1.killsPerMin).toBe(0.5);
    expect(t1.pool).toBe(12);
  });

  it("沒有資料的欄位是 null，不是 0", () => {
    const [row] = buildTeamTable(
      [1, 2, 3].map((i) =>
        teamGame({ gameId: String(i), goldDiff10: null, goldDiff25: null, firstTower: null }),
      ),
      new Map(),
    ).rows;
    expect(row.gd10).toBeNull();
    expect(row.midGold).toBeNull();
    expect(row.firstTower).toBeNull();
  });
});

describe("buildPlayerTable", () => {
  const { rows, total } = buildPlayerTable([
    playerGame({ championId: "103" }),
    playerGame({ championId: "4", won: false, firstBloodKill: 0, firstBloodVictim: 1 }),
    playerGame({
      championId: "4",
      at: "2026-02-01",
      teamId: "t9",
      teamCode: "NEW",
      firstBloodKill: 0,
      firstBloodAssist: 1,
      goldDiff10: -100,
    }),
    playerGame({ playerId: "p2", handle: "Solo" }),
  ]);
  const p = rows[0];

  it("少於 3 場不列入", () => {
    expect(rows).toHaveLength(1);
    expect(total).toBe(2);
  });

  it("隊伍用最後一場", () => {
    expect(p.teamCode).toBe("NEW");
  });

  it("英雄池算不重複", () => {
    expect(p.pool).toBe(2);
  });

  it("KDA 用總和相除，KP 和輸出比用全隊", () => {
    expect(p.kda).toBe(5);
    expect(p.kp).toBeCloseTo(0.5);
    expect(p.damageShare).toBeCloseTo(0.3);
    expect(p.deathShare).toBeCloseTo(0.2);
  });

  it("首殺差是參與首殺減被首殺", () => {
    expect(p.firstBloodDiff).toBeCloseTo(2 / 3 - 1 / 3);
  });

  it("KDA 差用 @10 和對位比", () => {
    expect(p.kdaDiff10).toBeCloseTo(6 / 1 - 0 / 3);
  });

  it("贏線率看 @10", () => {
    expect(p.laneWinRate).toBeCloseTo(2 / 3);
    expect(p.damagePerGold).toBe(1.5);
  });
});
