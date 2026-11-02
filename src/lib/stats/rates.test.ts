import { describe, expect, it } from "vitest";
import { pct, rateWithInterval, wilson } from "./rates";

describe("wilson", () => {
  it("matches known values", () => {
    const w = wilson(7, 10)!;
    expect(w.low).toBeCloseTo(0.3968, 3);
    expect(w.high).toBeCloseTo(0.8922, 3);
  });
  it("stays within [0, 1] at the extremes and is null for n = 0", () => {
    expect(wilson(0, 5)!.low).toBe(0);
    expect(wilson(5, 5)!.high).toBe(1);
    expect(wilson(0, 0)).toBeNull();
  });
});

describe("rateWithInterval", () => {
  it("flags insufficient samples", () => {
    expect(rateWithInterval(3, 4)).toMatchObject({ rate: 0.75, sufficient: false });
    expect(rateWithInterval(6, 12).sufficient).toBe(true);
    expect(rateWithInterval(0, 0)).toMatchObject({ rate: null, interval: null, sufficient: false });
  });
});

describe("pct", () => {
  it("formats percentages", () => {
    expect(pct(0.5)).toBe("50.0%");
    expect(pct(0.12345)).toBe("12.3%");
  });
});
