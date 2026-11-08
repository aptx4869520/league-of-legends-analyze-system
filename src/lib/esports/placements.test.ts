import { describe, expect, it } from "vitest";
import { competitionForLeague, isDecisive, placementFor, type PlacementRow } from "./placements";

const row = (over: Partial<PlacementRow>): PlacementRow => ({
  page: "LCK/2024 Season/Spring Season",
  competitionId: "lck",
  league: "LCK",
  split: "Spring",
  isPlayoffs: false,
  dateStart: "2024-01-17",
  dateEnd: "2024-03-24",
  place: "1",
  placeNumber: 1,
  ...over,
});

describe("competitionForLeague", () => {
  it("maps league history and only international pages of international events", () => {
    expect(competitionForLeague("EU LCS", "Europe", 2017)).toBe("lec");
    expect(competitionForLeague("PCS", "Asia Pacific", 2025)).toBeNull();
    expect(competitionForLeague("WCS", "International", 2024)).toBe("worlds");
    expect(competitionForLeague("WCS", "Korea", 2024)).toBeNull();
  });
});

describe("isDecisive", () => {
  const season = row({});
  const playoffs = row({
    page: "LCK/2024 Season/Spring Playoffs",
    isPlayoffs: true,
    dateStart: "2024-03-27",
    dateEnd: "2024-04-14",
  });
  const cup = row({ page: "LCK/2025 Season/Cup", split: "Cup", dateStart: "2025-01-15" });
  const all = [season, playoffs, cup];

  it("treats regular seasons with a playoffs page as standings only", () => {
    expect(isDecisive(season, all)).toBe(false);
    expect(isDecisive(playoffs, all)).toBe(true);
    expect(isDecisive(cup, all)).toBe(true);
  });

  it("excludes international play-in pages", () => {
    const playIn = row({
      page: "2024 Season World Championship/Play-In",
      competitionId: "worlds",
      league: "WCS",
      split: null,
    });
    expect(isDecisive(playIn, [playIn])).toBe(false);
  });
});

describe("placementFor", () => {
  const season = { ...row({ place: "3", placeNumber: 3 }), decisive: false };
  const playoffs = {
    ...row({
      page: "LCK/2024 Season/Spring Playoffs",
      isPlayoffs: true,
      dateStart: "2024-03-27",
      dateEnd: "2024-04-14",
      place: "1",
      placeNumber: 1,
    }),
    decisive: true,
  };

  it("prefers the playoffs page when the local split spans both", () => {
    const r = placementFor([season, playoffs], {
      competitionId: "lck",
      firstAt: "2024-01-18T08:00:00Z",
      lastAt: "2024-04-14T08:00:00Z",
    });
    expect(r?.page).toBe(playoffs.page);
  });

  it("falls back to the regular season when the team missed playoffs", () => {
    const r = placementFor([season, playoffs], {
      competitionId: "lck",
      firstAt: "2024-01-18T08:00:00Z",
      lastAt: "2024-03-20T08:00:00Z",
    });
    expect(r?.place).toBe("3");
  });

  it("ignores other competitions and non-overlapping dates", () => {
    expect(
      placementFor([season], {
        competitionId: "lpl",
        firstAt: "2024-01-18T08:00:00Z",
        lastAt: "2024-03-20T08:00:00Z",
      }),
    ).toBeNull();
    expect(
      placementFor([season], {
        competitionId: "lck",
        firstAt: "2024-06-01T08:00:00Z",
        lastAt: "2024-08-01T08:00:00Z",
      }),
    ).toBeNull();
  });
});
