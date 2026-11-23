import { describe, expect, it } from "vitest";
import { squarify } from "./squarify";

describe("squarify", () => {
  const box = { x: 0, y: 0, w: 600, h: 400 };

  it("各格面積與數值成比例，且剛好鋪滿整個矩形", () => {
    const items = [6, 6, 4, 3, 2, 2, 1].map((value, i) => ({ id: i, value }));
    const cells = squarify(items, box);
    expect(cells).toHaveLength(7);
    const total = items.reduce((s, i) => s + i.value, 0);
    for (const c of cells) expect(c.w * c.h).toBeCloseTo((c.value / total) * 600 * 400, 3);
    const area = cells.reduce((s, c) => s + c.w * c.h, 0);
    expect(area).toBeCloseTo(600 * 400, 3);
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(-1e-9);
      expect(c.y).toBeGreaterThanOrEqual(-1e-9);
      expect(c.x + c.w).toBeLessThanOrEqual(600 + 1e-6);
      expect(c.y + c.h).toBeLessThanOrEqual(400 + 1e-6);
    }
  });

  it("略過 0 與負值；空輸入回傳空陣列", () => {
    expect(squarify([{ value: 0 }, { value: -1 }], box)).toEqual([]);
    expect(squarify([], box)).toEqual([]);
    expect(squarify([{ value: 3 }, { value: 0 }], box)).toHaveLength(1);
  });
});
