import { describe, expect, it } from "vitest";
import { achievement, normalCdf, probit, ratingOf } from "./transfer-score";

const ev = (competitionId: string, year: number, placement: number | null, points: number) => ({
  competitionId,
  year,
  place: placement === null ? null : String(placement),
  placement,
  points,
});

describe("成就加分", () => {
  const editions = new Map([["worlds", [2026, 2025, 2024, 2023]]]);
  it("以屆折舊：最新一屆全額、上一屆 0.4、再上一屆 0.15、更早不計", () => {
    expect(achievement([ev("worlds", 2026, 1, 10)], editions).total).toBe(10);
    expect(achievement([ev("worlds", 2025, 1, 10)], editions).total).toBe(4);
    expect(achievement([ev("worlds", 2024, 1, 10)], editions).total).toBe(1.5);
    expect(achievement([ev("worlds", 2023, 1, 10)], editions).total).toBe(0);
  });
  it("最新兩屆都進前四：該項賽事加分×1.3；其中一屆沒進前四就不加成", () => {
    // (10 + 10×0.4) × 1.3 = 18.2
    expect(
      achievement([ev("worlds", 2026, 1, 10), ev("worlds", 2025, 1, 10)], editions).total,
    ).toBe(18.2);
    // 10 + 3×0.4 = 11.2
    expect(achievement([ev("worlds", 2026, 1, 10), ev("worlds", 2025, 6, 3)], editions).total).toBe(
      11.2,
    );
  });
});

describe("probit", () => {
  it("50% 為 0、對稱、極端值夾在 2%／98%", () => {
    expect(probit(0.5)).toBeCloseTo(0, 6);
    expect(probit(0.84)).toBeCloseTo(0.994, 2);
    expect(probit(0.16)).toBeCloseTo(-probit(0.84), 6);
    expect(probit(1)).toBeCloseTo(probit(0.98), 6);
  });
});

describe("評分刻度", () => {
  it("線性與百分位各半：平均 50、頂尖落在八九十分、上限 100", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(ratingOf(0)).toBeCloseTo(50, 6);
    expect(ratingOf(1.46)).toBeGreaterThan(80);
    expect(ratingOf(1.46)).toBeLessThan(90);
    expect(ratingOf(5)).toBe(100);
    expect(ratingOf(-5)).toBe(0);
  });
});
