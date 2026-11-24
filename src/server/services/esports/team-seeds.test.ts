import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TeamSeed } from "@/server/providers/leaguepedia/seeds";
import { findTeamSeed, teamSeeds, writeTeamSeeds } from "./team-seeds";

const seed = (page: string, name: string, short: string | null, league: string, n: number) =>
  ({ page, name, short, league, seed: n }) satisfies TeamSeed;
const SEEDS = [
  seed("Gen.G", "Gen.G", null, "LCK", 1),
  seed("LYON (2024 American Team)", "LYON", "LYON", "LCS", 2),
  seed("Invictus Gaming", "Invictus Gaming", "IG", "LPL", 4),
];

describe("findTeamSeed", () => {
  it("matches by short code, prefix of the full name, or exact name", () => {
    expect(findTeamSeed(SEEDS, { code: "IG", name: "Invictus Gaming" })?.seed).toBe(4);
    expect(findTeamSeed(SEEDS, { code: "GEN", name: "Gen.G Esports" })?.league).toBe("LCK");
    expect(findTeamSeed(SEEDS, { code: "LYON", name: "LYON" })?.seed).toBe(2);
    expect(findTeamSeed(SEEDS, { code: "TES", name: "Top Esports" })).toBeNull();
  });
});

describe("team seed file", () => {
  it("stores seeds per competition and season", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "seeds-")), "team-seeds.json");
    writeTeamSeeds(
      "worlds",
      "2026",
      { source: "leaguepedia", page: "p", fetchedAt: "t", teams: SEEDS },
      file,
    );
    expect(teamSeeds("worlds", "2026", file)).toHaveLength(3);
    expect(teamSeeds("worlds", "2025", file)).toEqual([]);
  });
});
