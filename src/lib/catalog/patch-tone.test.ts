import { describe, expect, it } from "vitest";
import { patchTone, patchVerdict } from "./patch-tone";

describe("patchTone", () => {
  it("treats higher values as buffs and higher costs or cooldowns as nerfs", () => {
    expect(patchTone("基礎傷害", "50 / 90 / 130", "50 / 95 / 140")).toBe("buff");
    expect(patchTone("生命", "630（每級+105）", "610（每級+105）")).toBe("nerf");
    expect(patchTone("冷卻時間", "9 / 8 / 7 / 6 / 5秒", "9 / 8 / 7 / 6 / 4秒")).toBe("buff");
    expect(patchTone("總價格", "1000金錢", "1100金錢")).toBe("nerf");
  });

  it("is neutral when numbers cannot be compared", () => {
    expect(patchTone("破壞持續時間", "90秒", "永久")).toBe("neutral");
    expect(patchTone("錯誤修正", null, "不會再現形")).toBe("neutral");
  });
});

describe("patchVerdict", () => {
  const change = (before: string, after: string, label = "傷害") => ({ label, before, after });
  it("classifies buffs, nerfs, mixed changes and reworks", () => {
    expect(patchVerdict({ summary: null, groups: [{ changes: [change("10", "15")] }] })).toBe(
      "buff",
    );
    expect(patchVerdict({ summary: null, groups: [{ changes: [change("10", "5")] }] })).toBe(
      "nerf",
    );
    expect(
      patchVerdict({
        summary: null,
        groups: [{ changes: [change("10", "15"), change("10", "5")] }],
      }),
    ).toBe("adjust");
    expect(patchVerdict({ summary: "梅爾將迎來中型重製", groups: [] })).toBe("rework");
  });
});
