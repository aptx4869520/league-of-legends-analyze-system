import { describe, expect, it } from "vitest";
import { DEFAULT_FONT_SCALE, DEFAULT_THEME, parseFontScale, parseTheme } from "./display-settings";
import { isActiveNav, NAV_ITEMS, visibleNavItems } from "./navigation";

describe("navigation", () => {
  it("always shows the schedule and hides disabled features", () => {
    const items = visibleNavItems(NAV_ITEMS, () => false);
    expect(items.map((i) => i.href)).toEqual(["/"]);
  });

  it("shows feature tabs when enabled", () => {
    const items = visibleNavItems(NAV_ITEMS, (key) => key === "catalog");
    expect(items.map((i) => i.href)).toEqual(["/", "/champions", "/items", "/rift", "/patches"]);
    expect(visibleNavItems(NAV_ITEMS, (k) => k === "liveAnalysis").map((i) => i.href)).toEqual([
      "/",
      "/live",
    ]);
    // 依用途分組（ADR-312、313）：看比賽 → 職業圈 → 遊戲資料（英雄、裝備、Tier、BP、地圖、改版）→ 模型。
    expect(NAV_ITEMS.map((i) => i.href)).toEqual([
      "/",
      "/live",
      "/competitions",
      "/rankings",
      "/teams",
      "/players",
      "/transfers",
      "/champions",
      "/items",
      "/tier",
      "/bp",
      "/rift",
      "/patches",
      "/predictions",
    ]);
  });

  it("marks the home tab active only on the exact path", () => {
    expect(isActiveNav("/", "/")).toBe(true);
    expect(isActiveNav("/", "/champions")).toBe(false);
    expect(isActiveNav("/champions", "/champions/ahri")).toBe(true);
    expect(isActiveNav("/champions", "/championship")).toBe(false);
  });
});

describe("display settings", () => {
  it("falls back to defaults for unknown values", () => {
    expect(parseTheme("neon")).toBe(DEFAULT_THEME);
    expect(parseTheme(null)).toBe(DEFAULT_THEME);
    expect(parseFontScale("3")).toBe(DEFAULT_FONT_SCALE);
    expect(parseFontScale(null)).toBe(DEFAULT_FONT_SCALE);
  });

  it("accepts known values", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseFontScale("1.25")).toBe(1.25);
  });
});
