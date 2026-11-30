import { describe, expect, it } from "vitest";
import { pickTeamPhoto, pickTeamPhotos } from "./team-photos";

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

  it("輪播用：只取最新一年、依賽事順序、最多 4 張，第一張同 pickTeamPhoto", () => {
    const row = (file: string, tournament: string) => ({ file, team: "T1", tournament });
    const rows = [
      row("2026 T1 LCK.jpg", "LCK/2026 Season"),
      row("2026 T1 MSI.jpg", "2026 Mid-Season Invitational"),
      row("T1 Worlds 2025.jpg", "2025 Season World Championship"),
      row("2026 T1 EWC.jpg", "Esports World Cup 2026"),
      row("T1 Worlds 2026.jpg", "2026 Season World Championship"),
      row("2026 T1 LCK.jpg", "LCK/2026 Season"),
    ];
    const files = pickTeamPhotos(rows).map((r) => r.file);
    expect(files).toEqual([
      "T1 Worlds 2026.jpg",
      "2026 T1 EWC.jpg",
      "2026 T1 MSI.jpg",
      "2026 T1 LCK.jpg",
    ]);
    expect(files[0]).toBe(pickTeamPhoto(rows)?.file);
    expect(pickTeamPhotos(rows, 2)).toHaveLength(2);
    expect(pickTeamPhotos([])).toEqual([]);
  });
});
