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
    // BP 模擬緊接在 Tier 之後（ADR-035）。
    const hrefs = NAV_ITEMS.map((i) => i.href);
    expect(hrefs.indexOf("/bp")).toBe(hrefs.indexOf("/tier") + 1);
    // 地圖內容在裝備右邊（ADR-078）。
    expect(hrefs.indexOf("/rift")).toBe(hrefs.indexOf("/items") + 1);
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
