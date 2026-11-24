import { describe, expect, it } from "vitest";
import { buildEloBoard, closingPoints, eloYears } from "./elo-board";
import type { RatingPoint } from "./elo";

/** 依序產生對局：day 為該年第幾天，rating 為局後評分。 */
const pts = (team: string, year: string, ratings: number[]): RatingPoint[] =>
  ratings.map((rating, i) => ({
    gameId: `${team}-${year}-${i}`,
    at: new Date(Date.UTC(Number(year), 0, 1 + i)).toISOString(),
    rating,
  }));

describe("closingPoints", () => {
  it("同一天只留最後一局", () => {
    const out = closingPoints(
      [
        { gameId: "a", at: "2026-01-01T01:00:00Z", rating: 1510 },
        { gameId: "b", at: "2026-01-01T05:00:00Z", rating: 1525 },
        { gameId: "c", at: "2026-01-02T01:00:00Z", rating: 1500 },
      ],
      10,
    );
    expect(out.map((p) => p.y)).toEqual([1525, 1500]);
  });

  it("月收盤跨日合併", () => {
    const out = closingPoints(pts("t", "2026", [1500, 1510, 1520]), 7);
    expect(out.map((p) => p.y)).toEqual([1520]);
  });
});

describe("buildEloBoard", () => {
  const ten = [1500, 1510, 1520, 1530, 1540, 1550, 1560, 1570, 1580, 1590];

  it("單季：評分與變化只看該年，依評分排序並限制筆數", () => {
    const history = new Map([
      [
        "a",
        [
          ...pts(
            "a",
            "2025",
            ten.map((r) => r + 500),
          ),
          ...pts("a", "2026", ten),
        ],
      ],
      [
        "b",
        pts(
          "b",
          "2026",
          ten.map((r) => r + 100),
        ),
      ],
      [
        "c",
        pts(
          "c",
          "2026",
          ten.map((r) => r + 50),
        ),
      ],
    ]);
    const rows = buildEloBoard(history, new Map(), { year: "2026", limit: 2 });
    expect(rows.map((r) => r.teamId)).toEqual(["b", "c"]);
    expect(rows[0]).toMatchObject({ rating: 1690, delta: 90, games: 10 });
    const a = buildEloBoard(history, new Map(), { year: "2026" }).find((r) => r.teamId === "a")!;
    expect(a).toMatchObject({ rating: 1590, delta: 90, games: 10 });
    expect(a.points).toHaveLength(10);
  });

  it("局數不足不列入；全部年份只列最新一年有比賽的隊伍", () => {
    const history = new Map([
      [
        "old",
        pts(
          "old",
          "2025",
          ten.map((r) => r + 900),
        ),
      ],
      ["few", pts("few", "2026", [1800, 1810])],
      ["now", [...pts("now", "2025", ten), ...pts("now", "2026", ten)]],
    ]);
    expect(buildEloBoard(history, new Map(), { year: "2026" }).map((r) => r.teamId)).toEqual([
      "now",
    ]);
    const all = buildEloBoard(history, new Map(), { year: null });
    expect(all.map((r) => r.teamId)).toEqual(["now"]);
    expect(all[0].games).toBe(20);
  });

  it("近 10 局用實際勝者計算，不靠評分漲跌（跨年回歸會讓贏球也掉分）", () => {
    const points = pts("a", "2026", ten);
    const winners = new Map(points.slice(0, 7).map((p) => [p.gameId, "a"]));
    const [row] = buildEloBoard(new Map([["a", points]]), winners, { year: "2026" });
    expect(row).toMatchObject({ recentWins: 7, recentGames: 10 });
  });

  it("賽區篩選只留指定隊伍", () => {
    const history = new Map([
      ["a", pts("a", "2026", ten)],
      ["b", pts("b", "2026", ten)],
    ]);
    const rows = buildEloBoard(history, new Map(), { year: "2026", teamIds: new Set(["b"]) });
    expect(rows.map((r) => r.teamId)).toEqual(["b"]);
  });
});

describe("eloYears", () => {
  it("由新到舊", () => {
    expect(
      eloYears(new Map([["a", [...pts("a", "2024", [1500]), ...pts("a", "2026", [1500])]]])),
    ).toEqual(["2026", "2024"]);
  });
});
