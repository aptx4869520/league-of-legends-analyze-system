import { describe, expect, it } from "vitest";
import {
  parseTournamentKey,
  splitOf,
  stagePhase,
  tournamentKey,
  tournamentLabel,
} from "./tournament";

describe("tournament split", () => {
  it("取階段名稱「 · 」前的分段；國際賽不切", () => {
    expect(splitOf("Rounds 1-2 · Week 3", "league")).toBe("Rounds 1-2");
    expect(splitOf("Cup · Playoffs Round 1", "league")).toBe("Cup");
    expect(splitOf("Main Event · Quarterfinals", "international")).toBeNull();
    expect(splitOf(null, "league")).toBeNull();
  });

  it("鍵含年份、可以來回轉換並產生顯示名稱", () => {
    expect(tournamentKey("lck", 2026, "Rounds 1-2")).toBe("lck~2026~Rounds 1-2");
    expect(tournamentKey("worlds", 2024, null)).toBe("worlds~2024");
    expect(parseTournamentKey("lck~2024~Spring")).toEqual({
      competitionId: "lck",
      year: 2024,
      split: "Spring",
    });
    expect(parseTournamentKey("worlds~2026")).toEqual({
      competitionId: "worlds",
      year: 2026,
      split: null,
    });
    const lck = {
      id: "lck",
      name: "LCK",
      code: "LCK",
      kind: "league" as const,
      region: null,
      season: null,
    };
    expect(tournamentLabel(lck, "Cup")).toBe("LCK Cup");
    expect(tournamentLabel(lck, null)).toBe("LCK");
  });
});

describe("stagePhase", () => {
  it("舊制小組賽的 Day N、Tiebreakers 算小組賽；入圍賽優先", () => {
    expect(stagePhase("Main Event · Day 3")).toBe("groups");
    expect(stagePhase("Day 1")).toBe("groups");
    expect(stagePhase("Main Event · Tiebreakers")).toBe("groups");
    expect(stagePhase("Play-In · Day 2")).toBe("play-in");
    expect(stagePhase("Play-In · Tiebreakers")).toBe("play-in");
    expect(stagePhase("Main Event · Quarterfinals")).toBe("knockout");
  });
});
