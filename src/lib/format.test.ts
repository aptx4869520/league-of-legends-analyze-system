import { describe, expect, it } from "vitest";
import { formatDateSlash, formatDateTime, formatTime, ordinal } from "./format";

describe("formatDateTime", () => {
  it("formats in Taipei time with a plain ASCII space (stable across ICU versions)", () => {
    const s = formatDateTime("2026-11-02T09:32:00Z");
    expect(s).toBe("11/02 17:32");
    expect([...s].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });

  it("uses 00 for midnight, not 24", () => {
    expect(formatDateTime("2026-11-02T16:05:00Z")).toBe("11/03 00:05");
  });

  it("shows 未知 for missing or invalid input", () => {
    expect(formatDateTime(null)).toBe("未知");
    expect(formatDateTime("nope")).toBe("未知");
  });
});

describe("formatTime", () => {
  it("formats 24-hour Taipei time", () => {
    expect(formatTime("2026-11-02T16:05:00Z")).toBe("00:05");
    expect(formatTime("2026-11-02T09:00:00Z")).toBe("17:00");
  });
});

describe("formatDateSlash", () => {
  it("separates date parts with thin spaces around slashes", () => {
    expect(formatDateSlash("2012-09-13")).toBe("2012\u2009/\u200909\u2009/\u200913");
    expect(formatDateSlash(null)).toBe("—");
    expect(formatDateSlash("unknown")).toBe("unknown");
  });
});

describe("ordinal", () => {
  it("英文序數，11–13 用 th", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "103rd",
    ]);
  });
});
