import { describe, expect, it } from "vitest";
import { DATA_MODES, isDataMode } from "@/lib/domain/data-mode";
import {
  FEATURED_COMPETITION_IDS,
  resolveCompetitionFilter,
  SUPPORTED_COMPETITIONS,
} from "./competitions";
import { FEATURES } from "./features";

describe("configuration", () => {
  it("keeps live data disabled (ADR-009)", () => {
    expect(FEATURES.live).toBe(false);
  });

  it("features LCK, LPL and international events, with other tier-1 leagues imported (ADR-024)", () => {
    const ids = SUPPORTED_COMPETITIONS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(FEATURED_COMPETITION_IDS).toEqual(["worlds", "msi", "ewc", "first-stand", "lck", "lpl"]);
    expect(ids).toEqual(expect.arrayContaining(["lec", "lcs", "lcp", "cblol"]));
  });

  it("resolves the competition filter: featured by default, all, or one competition", () => {
    expect(resolveCompetitionFilter(undefined)).toEqual({
      key: null,
      ids: [...FEATURED_COMPETITION_IDS],
    });
    expect(resolveCompetitionFilter("unknown").key).toBeNull();
    expect(resolveCompetitionFilter("all")).toEqual({ key: "all", ids: undefined });
    expect(resolveCompetitionFilter("lec")).toEqual({ key: "lec", ids: ["lec"] });
  });

  it("recognises exactly the five data modes (ADR-001)", () => {
    expect(DATA_MODES).toEqual(["live", "delayed", "manual", "simulated", "historical"]);
    expect(isDataMode("manual")).toBe(true);
    expect(isDataMode("LIVE")).toBe(false);
    expect(isDataMode(undefined)).toBe(false);
  });
});
