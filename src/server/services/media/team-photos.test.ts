import { describe, expect, it } from "vitest";
import { pickTeamPhoto } from "./team-photos";

describe("team photos", () => {
  it("挑年份最新的；同年依世界賽 > EWC > MSI > 聯賽", () => {
    const row = (file: string, tournament: string) => ({ file, team: "T1", tournament });
    const best = pickTeamPhoto([
      row("2026 T1 EWC.jpg", "Esports World Cup 2026"),
      row("2026 T1 LCK.jpg", "LCK/2026 Season"),
      row("2026 T1 MSI.jpg", "2026 Mid-Season Invitational"),
      row("T1 Worlds 2026.jpg", "2026 Season World Championship"),
      row("T1 Worlds 2025.jpg", "2025 Season World Championship"),
    ]);
    expect(best?.file).toBe("T1 Worlds 2026.jpg");
    expect(pickTeamPhoto([row("GenG 2024Roster.jpg", "N/A"), row("x.jpg", "N/A")])?.file).toBe(
      "GenG 2024Roster.jpg",
    );
    expect(pickTeamPhoto([])).toBeNull();
  });
});
