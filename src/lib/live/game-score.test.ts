import { describe, expect, it } from "vitest";
import { gameScore, percentileOf, quantiles, type GameScoreScale } from "./game-score";

const line = (from: number, to: number) =>
  quantiles(
    Array.from({ length: 101 }, (_, i) => from + ((to - from) * i) / 100),
    10,
  );

const scale: GameScoreScale = {
  games: 100,
  from: "2025-11-08",
  roles: {
    mid: {
      kda: line(0, 10),
      kp: line(0, 1),
      damageShare: line(0, 0.4),
      conv: line(0, 2),
      gd: line(-3000, 3000),
      deathShare: line(0, 0.5),
    },
  },
};

describe("quantiles", () => {
  it("頭尾是最小值與最大值", () => {
    const q = quantiles([5, 1, 3, 2, 4], 4);
    expect(q[0]).toBe(1);
    expect(q[4]).toBe(5);
    expect(q[2]).toBe(3);
  });

  it("空資料回空陣列", () => {
    expect(quantiles([])).toEqual([]);
  });
});

describe("percentileOf", () => {
  const q = line(0, 10);

  it("中間值約 0.5，超出範圍夾在 0 與 1", () => {
    expect(percentileOf(5, q)).toBeCloseTo(0.5);
    expect(percentileOf(-1, q)).toBe(0);
    expect(percentileOf(99, q)).toBe(1);
  });
});

describe("gameScore", () => {
  it("每項都在中間約 50 分", () => {
    const r = gameScore(
      { kda: 5, kp: 0.5, damageShare: 0.2, conv: 1, gd: 0, deathShare: 0.25 },
      "mid",
      scale,
    );
    expect(r?.score).toBeCloseTo(50, 0);
  });

  it("死亡佔比越低越好", () => {
    const low = gameScore(
      { kda: 5, kp: 0.5, damageShare: 0.2, conv: 1, deathShare: 0 },
      "mid",
      scale,
    )!;
    const high = gameScore(
      { kda: 5, kp: 0.5, damageShare: 0.2, conv: 1, deathShare: 0.5 },
      "mid",
      scale,
    )!;
    expect(low.score).toBeGreaterThan(high.score);
  });

  it("沒有分布的指標不算（例如還沒有視野分）", () => {
    const r = gameScore({ kda: 10, kp: 1, damageShare: 0.4, conv: 2, vspm: 3 }, "mid", scale)!;
    expect(r.parts.map((p) => p.metric)).not.toContain("vspm");
    expect(r.score).toBe(100);
  });

  it("可比的指標太少或路線沒有資料回 null", () => {
    expect(gameScore({ kda: 5, kp: 0.5 }, "mid", scale)).toBeNull();
    expect(gameScore({ kda: 5, kp: 0.5, damageShare: 0.2, conv: 1 }, "top", scale)).toBeNull();
  });
});
