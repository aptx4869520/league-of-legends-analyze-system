import { describe, expect, it } from "vitest";
import { competitionOfPage, tallyPoms, type MatchMvp } from "./match-mvps";

const row = (playerId: string | null, at: string, competitionId: string): MatchMvp => ({
  matchId: `${competitionId}-${at}`,
  at,
  competitionId,
  playerId,
  page: playerId ?? "Unknown",
});

describe("POM", () => {
  it("賽事頁開頭對到本站賽事；不支援的賽事為 null", () => {
    expect(competitionOfPage("LCK/2026 Season/Rounds 1-2")).toBe("lck");
    expect(competitionOfPage("2025 Season World Championship/Main Event")).toBe("worlds");
    expect(competitionOfPage("2026 Mid-Season Invitational")).toBe("msi");
    expect(competitionOfPage("LCK CL/2026 Season/Kickoff")).toBeNull();
  });
  it("統計每位選手的總數、各年與各年各賽事；對不到選手的場次不算", () => {
    const t = tallyPoms([
      row("p1", "2026-04-01T08:00:00Z", "lck"),
      row("p1", "2026-10-20T08:00:00Z", "worlds"),
      row("p1", "2025-06-01T08:00:00Z", "lck"),
      row(null, "2026-04-02T08:00:00Z", "lck"),
    ]);
    expect(t.get("p1")).toEqual({
      total: 3,
      byYear: { "2026": 2, "2025": 1 },
      byEvent: { "2026|lck": 1, "2026|worlds": 1, "2025|lck": 1 },
    });
    expect(t.size).toBe(1);
  });
});
