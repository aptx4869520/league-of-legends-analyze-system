import { describe, expect, it } from "vitest";
import { formatDateTime, formatTime } from "./format";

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
