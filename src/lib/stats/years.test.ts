import { describe, expect, it } from "vitest";
import { isDefaultYear, resolveYear } from "./years";

const today = new Date("2026-11-03T00:00:00Z");

describe("resolveYear", () => {
  it("網址指定且有資料時採用，否則今年，今年沒資料用最近一年", () => {
    expect(resolveYear("2024", [2026, 2025, 2024], today)).toBe(2024);
    expect(resolveYear("2019", [2026, 2025], today)).toBe(2026);
    expect(resolveYear(undefined, [2025, 2024], today)).toBe(2025);
    expect(resolveYear(undefined, [], today)).toBeNull();
  });

  it("判斷是否為預設年份", () => {
    expect(isDefaultYear(2026, [2026, 2025], today)).toBe(true);
    expect(isDefaultYear(2025, [2026, 2025], today)).toBe(false);
  });
});
