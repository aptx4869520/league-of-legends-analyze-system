import { describe, expect, it } from "vitest";
import { leader, playerMeetings, shareOf, type MeetingGame } from "./compare";

const g = (
  gameId: string,
  seriesId: string,
  teamId: string,
  role: string,
  won: boolean | null,
  scheduledAt = "2026-10-01T00:00:00Z",
): MeetingGame => ({ gameId, seriesId, teamId, role, won, scheduledAt });

describe("playerMeetings", () => {
  it("只算兩人在對面的局，分出勝負、對線局數與系列賽", () => {
    const a = [
      g("g1", "s1", "t1", "mid", true, "2026-10-01T00:00:00Z"),
      g("g2", "s1", "t1", "mid", false, "2026-10-01T00:00:00Z"),
      g("g3", "s2", "t1", "mid", true, "2026-10-05T00:00:00Z"),
      // 同隊出賽、沒有勝負、對方沒上場的局都不算。
      g("g4", "s3", "t1", "mid", true),
      g("g5", "s4", "t1", "mid", null),
      g("g6", "s5", "t1", "mid", true),
    ];
    const b = [
      g("g1", "s1", "gen", "mid", false),
      g("g2", "s1", "gen", "mid", true),
      g("g3", "s2", "gen", "jungle", false),
      g("g4", "s3", "t1", "top", false),
      g("g5", "s4", "gen", "mid", null),
    ];
    const m = playerMeetings(a, b);
    expect(m).toMatchObject({ games: 3, aWins: 2, bWins: 1, laneGames: 2 });
    expect(m.series.map((s) => [s.seriesId, s.aWins, s.bWins])).toEqual([
      ["s2", 1, 0],
      ["s1", 1, 1],
    ]);
  });

  it("沒交手過時全部為 0", () => {
    expect(playerMeetings([g("g1", "s1", "t1", "mid", true)], [])).toMatchObject({
      games: 0,
      series: [],
    });
  });
});

describe("leader", () => {
  it("越大越好時比大小；越小越好時反過來；相同或缺資料沒有領先方", () => {
    expect(leader(3, 2)).toBe("a");
    expect(leader(2, 3)).toBe("b");
    expect(leader(2, 3, true)).toBe("a");
    expect(leader(2, 2)).toBeNull();
    expect(leader(null, 2)).toBeNull();
  });
});

describe("shareOf", () => {
  it("一般依大小分；越小越好用倒數；相同各半；缺資料為 null", () => {
    expect(shareOf(3, 1)).toBe(0.75);
    expect(shareOf(1, 4, true)).toBeCloseTo(0.8);
    expect(shareOf(2, 2)).toBe(0.5);
    expect(shareOf(null, 2)).toBeNull();
  });
  it("有 0 或負數時依差值在一半上下調整，並限制在 10%–90%", () => {
    expect(shareOf(400, -400)).toBe(0.9);
    expect(shareOf(-200, 400)).toBeCloseTo(0.125);
    expect(shareOf(0, 100)).toBe(0.25);
  });
});
