import { describe, expect, it } from "vitest";
import focus from "./champion-focus.json";
import { championLoadingPosition } from "./images";

describe("championLoadingPosition", () => {
  it("臉偏右的英雄往右對齊，副檔名不影響", () => {
    expect(championLoadingPosition("Camille.png")).toBe("100% 50%");
    expect(championLoadingPosition("Camille")).toBe("100% 50%");
  });

  it("臉偏左的英雄往左對齊", () => {
    expect(championLoadingPosition("Katarina.png")).toBe("0% 50%");
  });

  it("表裡沒有的英雄維持置中（新英雄也一樣）", () => {
    expect(championLoadingPosition("Garen2099.png")).toBe("50% 50%");
  });

  it("表裡的值都在 0～100", () => {
    for (const v of Object.values(focus)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });
});
