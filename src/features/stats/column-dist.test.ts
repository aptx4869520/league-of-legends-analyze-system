import { describe, expect, it } from "vitest";
import { niceRange } from "./column-dist";

describe("分佈卡刻度", () => {
  it("兩端往外取到整齊的數字，且不和資料的最低、最高重疊", () => {
    expect(niceRange(275, 502)).toEqual([250, 550]);
    expect(niceRange(0.42, 0.68)).toEqual([0.4, 0.7]);
    const [lo, hi] = niceRange(100, 200);
    expect(lo).toBeLessThan(100);
    expect(hi).toBeGreaterThan(200);
  });
  it("有上下限時不超出：勝率不低於 0、不高於 100%", () => {
    expect(niceRange(0, 0.737, { floor: 0, ceil: 1 })).toEqual([0, 0.8]);
    expect(niceRange(0.05, 0.98, { floor: 0, ceil: 1 })).toEqual([0, 1]);
  });
});
