import { describe, expect, it } from "vitest";
import { dominantLogoColor, WHITE_LOGO_GLOW } from "./logo-glow";

const OPAQUE = 255;
/** 依序展開成 RGBA 像素。 */
const pixels = (...groups: Array<[count: number, r: number, g: number, b: number, a?: number]>) =>
  groups.flatMap(([count, r, g, b, a = OPAQUE]) =>
    Array.from({ length: count }, () => [r, g, b, a]).flat(),
  );

const WHITE: [number, number, number] = [240, 240, 240];
const RED: [number, number, number] = [230, 20, 30];
const BLACK: [number, number, number] = [10, 10, 10];

describe("dominantLogoColor", () => {
  it("白色為主、只有一點紅色點綴（G2）時是白光", () => {
    expect(dominantLogoColor(pixels([57, ...WHITE], [3, ...RED], [40, ...BLACK]))).toBe(
      WHITE_LOGO_GLOW,
    );
  });

  it("黑色為主、只有少量紅色（paiN）時仍是紅光", () => {
    expect(dominantLogoColor(pixels([96, ...BLACK], [4, ...RED]))).toBe("rgb(230 20 30)");
  });

  it("白色和彩色都不少（Hanwha Life）時取彩色", () => {
    const color = dominantLogoColor(pixels([31, 240, 240, 240], [38, 243, 115, 31]));
    expect(color).toBe("rgb(243 115 31)");
  });

  it("全黑取不到顏色", () => {
    expect(dominantLogoColor(pixels([100, ...BLACK]))).toBeNull();
  });

  it("透明像素不計入", () => {
    expect(dominantLogoColor(pixels([90, ...WHITE, 0], [10, ...RED]))).toBe("rgb(230 20 30)");
  });
});
