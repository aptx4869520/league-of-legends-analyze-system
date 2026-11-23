import { describe, expect, it } from "vitest";
import { percentileRank, radarProfile } from "./radar";

describe("percentileRank", () => {
  it("uses mid-rank and ignores unknown values", () => {
    expect(percentileRank(3, [1, 2, 3, 4])).toBeCloseTo(0.625);
    expect(percentileRank(4, [1, 2, 3, 4, null])).toBeCloseTo(0.875);
    expect(percentileRank(2, [2, 2, 2])).toBeCloseTo(0.5);
  });
  it("returns null for unknown values or too few peers", () => {
    expect(percentileRank(null, [1, 2, 3])).toBeNull();
    expect(percentileRank(1, [1, 2, null])).toBeNull();
  });
});

describe("radarProfile", () => {
  it("formats each axis and computes percentiles against peers", () => {
    const rows = [{ v: 1 }, { v: 2 }, { v: 3 }, { v: null }];
    const axes = [
      { key: "v", label: "V", value: (r: { v: number | null }) => r.v, format: String },
    ];
    expect(radarProfile(rows[2], rows, axes)).toEqual([
      {
        key: "v",
        label: "V",
        value: 3,
        display: "3",
        percentile: 5 / 6,
        rank: 1,
        total: 3,
        median: "2",
        // 區間條用的最低、最高與中位數（使用者 2026-11-23）。
        range: { min: 1, max: 3, median: 2, minText: "1", maxText: "3" },
      },
    ]);
    expect(radarProfile(rows[3], rows, axes)[0]).toMatchObject({
      display: "–",
      percentile: null,
      rank: null,
    });
    // 名次越大越好：值 1 在 3 個已知值中排第 3。
    expect(radarProfile(rows[0], rows, axes)[0]).toMatchObject({ rank: 3, total: 3 });
  });
});
