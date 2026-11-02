import { describe, expect, it } from "vitest";
import { DATA_MODES, isDataMode } from "@/lib/domain/data-mode";
import { SUPPORTED_COMPETITIONS } from "./competitions";
import { FEATURES } from "./features";

describe("configuration", () => {
  it("keeps live data disabled (ADR-009)", () => {
    expect(FEATURES.live).toBe(false);
  });

  it("supports LCK, LPL and Worlds with unique stable ids (ADR-010)", () => {
    const ids = SUPPORTED_COMPETITIONS.map((c) => c.id);
    expect(ids).toEqual(["lck", "lpl", "worlds"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("recognises exactly the five data modes (ADR-001)", () => {
    expect(DATA_MODES).toEqual(["live", "delayed", "manual", "simulated", "historical"]);
    expect(isDataMode("manual")).toBe(true);
    expect(isDataMode("LIVE")).toBe(false);
    expect(isDataMode(undefined)).toBe(false);
  });
});
