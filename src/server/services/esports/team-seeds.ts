/**
 * 賽事種子序的本機檔（data/team-seeds.json，不進版控）：Leaguepedia 匯入時寫入，/live 頁首讀取。
 * 以「賽事:年份」分組，例如 "worlds:2026"；不動資料庫結構。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TeamSeed } from "@/server/providers/leaguepedia/seeds";

export type { TeamSeed };

export interface SeedFile {
  [key: string]: { source: "leaguepedia"; page: string; fetchedAt: string; teams: TeamSeed[] };
}

const defaultFile = () => path.join(process.cwd(), "data", "team-seeds.json");
const seedKey = (competitionId: string, season: string) => `${competitionId}:${season}`;

export function readSeedFile(file = defaultFile()): SeedFile {
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SeedFile;
  } catch {
    return {};
  }
}

export function writeTeamSeeds(
  competitionId: string,
  season: string,
  entry: SeedFile[string],
  file = defaultFile(),
) {
  const all = readSeedFile(file);
  all[seedKey(competitionId, season)] = entry;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
}

/** 隊名比對用：只留小寫英數。 */
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * 找某隊的種子序：簡稱等於代號，或顯示名相同、前綴相符（"Gen.G" ↔ "Gen.G Esports"）。
 * 對不到時回傳 null。
 */
export function findTeamSeed(
  seeds: readonly TeamSeed[],
  team: { code: string; name: string },
): TeamSeed | null {
  const code = nameKey(team.code);
  const name = nameKey(team.name);
  return (
    seeds.find((s) => s.short !== null && nameKey(s.short) === code) ??
    seeds.find((s) => {
      const n = nameKey(s.name);
      return (
        n === name ||
        n === code ||
        (Math.min(n.length, name.length) >= 3 && (name.startsWith(n) || n.startsWith(name)))
      );
    }) ??
    null
  );
}

/** 依賽事與年份取各隊種子序；沒有資料時回傳空陣列。 */
export function teamSeeds(competitionId: string, season: string, file?: string): TeamSeed[] {
  return readSeedFile(file)[seedKey(competitionId, season)]?.teams ?? [];
}
