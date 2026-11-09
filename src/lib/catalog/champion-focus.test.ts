import { describe, expect, it } from "vitest";
import focus from "./champion-focus.json";
import cardFocus from "./champion-card-focus.json";
import { cardFaceShift, championLoadingPosition } from "./images";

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

describe("cardFaceShift（使用者 2026-11-09：臉往 1/3、不要太近、不碰原畫暗邊）", () => {
  const zoom = 1.35;
  const visible = (f: number, d: number) => [f - (d + f) / zoom, f + (1 - d - f) / zoom];

  it("看得到的範圍不碰到四周暗邊（左右 5%、上下 3%）", () => {
    for (const [x, y] of Object.values(cardFocus as unknown as Record<string, [number, number]>)) {
      const { dx, dy } = cardFaceShift(x / 100, y / 100, zoom);
      const [l, r] = visible(x / 100, dx);
      const [t, b] = visible(y / 100, dy);
      expect(l).toBeGreaterThanOrEqual(0.05 - 1e-9);
      expect(r).toBeLessThanOrEqual(0.95 + 1e-9);
      expect(t).toBeGreaterThanOrEqual(0.03 - 1e-9);
      expect(b).toBeLessThanOrEqual(0.97 + 1e-9);
    }
  });

  it("臉往 1/3 與水平中央移，但不超過目標", () => {
    const { dx, dy } = cardFaceShift(0.5, 0.23, zoom);
    expect(dx).toBeCloseTo(0, 5);
    expect(dy).toBeGreaterThan(0);
    expect(0.23 + dy).toBeLessThanOrEqual(1 / 3);
  });
});
