import { describe, expect, it } from "vitest";
import { monthsBetween } from "./player-debuts";

describe("職業年資", () => {
  it("算整月數：還沒到當月的同一天不算滿一個月", () => {
    // Faker 2013-04-06 出道，到 2026-11-24 是 13 年 7 個月。
    expect(monthsBetween("2013-04-06", "2026-11-24")).toBe(13 * 12 + 7);
    expect(monthsBetween("2021-02-21", "2026-11-20")).toBe(5 * 12 + 8);
    expect(monthsBetween("2026-11-24", "2026-11-24")).toBe(0);
    expect(monthsBetween("2027-01-01", "2026-11-24")).toBe(0);
  });
});
