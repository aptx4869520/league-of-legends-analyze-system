import { describe, expect, it } from "vitest";
import { backtest, expectedScore, ratingHistory, ratingsAsOf, type EloGame } from "./elo";
import { seriesDistribution, seriesWinProbability } from "./series";

describe("series probabilities", () => {
  it("matches the known BO5 value for p = 0.6 and sums to 1", () => {
    expect(seriesWinProbability(0.6, 5)).toBeCloseTo(0.68256, 5);
    const d = seriesDistribution(0.6, 5);
    expect(d.map((o) => o.score)).toEqual(["3:0", "3:1", "3:2", "2:3", "1:3", "0:3"]);
    expect(d.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(1, 10);
    expect(d[0].probability).toBeCloseTo(0.216, 6);
  });
  it("handles BO1, BO3 and symmetric cases", () => {
    expect(seriesWinProbability(0.7, 1)).toBeCloseTo(0.7, 10);
    expect(seriesWinProbability(0.6, 3)).toBeCloseTo(0.648, 6);
    expect(seriesWinProbability(0.5, 5)).toBeCloseTo(0.5, 10);
    expect(() => seriesDistribution(1.2, 3)).toThrow();
  });
});

const g = (id: string, at: string, blue: string, red: string, winner: string): EloGame => ({
  id,
  at,
  blueTeamId: blue,
  redTeamId: red,
  winnerTeamId: winner,
});

describe("elo", () => {
  it("rates the winner higher and is symmetric", () => {
    const s = ratingsAsOf([g("1", "2026-01-01", "A", "B", "A")], null);
    expect(s.ratings.get("A")).toBe(1516);
    expect(s.ratings.get("B")).toBe(1484);
    expect(expectedScore(1600, 1400) + expectedScore(1400, 1600)).toBeCloseTo(1, 10);
  });

  it("never uses games at or after asOf (no leakage)", () => {
    const history = [g("1", "2026-01-01T00:00:00Z", "A", "B", "A")];
    const future = g("2", "2026-02-01T00:00:00Z", "B", "A", "B");
    const asOf = "2026-02-01T00:00:00Z";
    // 注入未來（含同一時間點）的對局，結果必須完全相同。
    expect(ratingsAsOf([...history, future], asOf)).toEqual(ratingsAsOf(history, asOf));
    expect(ratingsAsOf([...history, future], null).ratings.get("B")).not.toBe(
      ratingsAsOf(history, asOf).ratings.get("B"),
    );
  });

  it("pulls ratings 40% back toward 1500 at the first game of a new year", () => {
    const last = g("1", "2025-12-01", "A", "B", "A"); // A 1516、B 1484
    // 預測時間在新一年：回傳值已套用回歸（1500 + 16 × 0.6）。
    const s = ratingsAsOf([last], "2026-01-10");
    expect(s.ratings.get("A")).toBeCloseTo(1509.6, 6);
    expect(s.ratings.get("B")).toBeCloseTo(1490.4, 6);
    // 同年內不回歸。
    expect(ratingsAsOf([last], "2025-12-31").ratings.get("A")).toBe(1516);
    // 新一年第一局以回歸後的評分計算期望值，走勢也一致。
    const next = g("2", "2026-01-15", "A", "B", "B");
    const history = ratingHistory([last, next]).get("A")!;
    const exp = expectedScore(1509.6, 1490.4);
    expect(history[1].rating).toBeCloseTo(1509.6 - 32 * exp, 6);
  });
});

describe("backtest", () => {
  it("scores better than the coin-flip baseline when one team is consistently stronger", () => {
    const games = Array.from({ length: 40 }, (_, i) =>
      g(
        String(i),
        `2026-01-${String(1 + (i % 28)).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}:00:00Z`,
        i % 2 ? "A" : "B",
        i % 2 ? "B" : "A",
        "A",
      ),
    );
    const r = backtest(games, 3);
    expect(r.n).toBeGreaterThan(30);
    expect(r.logLoss!).toBeLessThan(r.baseline.logLoss);
    expect(r.brier!).toBeLessThan(r.baseline.brier);
    expect(r.calibration.reduce((s, b) => s + b.n, 0)).toBe(r.n);
  });

  it("returns null metrics when no game qualifies", () => {
    expect(backtest([g("1", "2026-01-01", "A", "B", "A")], 3)).toMatchObject({
      n: 0,
      logLoss: null,
      brier: null,
    });
  });
});

describe("ratingHistory", () => {
  it("records one point per team per game and ends at ratingsAsOf", () => {
    const games = [
      g("2", "2026-01-02", "a", "b", "b"),
      g("1", "2026-01-01", "a", "b", "a"),
      g("3", "2026-01-03", "b", "c", "b"),
    ];
    const h = ratingHistory(games);
    expect(h.get("a")!.map((p) => p.gameId)).toEqual(["1", "2"]);
    expect(h.get("b")!).toHaveLength(3);
    const final = ratingsAsOf(games, null);
    for (const [team, points] of h)
      expect(points.at(-1)!.rating).toBeCloseTo(final.ratings.get(team)!);
  });
});
