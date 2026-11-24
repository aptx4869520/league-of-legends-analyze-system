/**
 * 名單異動的本機檔（data/roster-changes.json，不進版控）：`npm run sync:transfers` 寫入，轉會頁讀取（ADR-055）。
 * 不動資料庫結構（與 tournament-results.json 相同做法）。
 */
import type { TournamentStaff } from "@/server/providers/leaguepedia/tournament-staff";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RosterChange } from "@/server/providers/leaguepedia/roster-changes";
import type { PlayerContract } from "@/server/providers/leaguepedia/contracts";
import type { RosterRumor } from "@/server/providers/leaguepedia/roster-rumors";

export interface RosterChangesFile {
  source: "leaguepedia";
  fetchedAt: string;
  since: string;
  changes: RosterChange[];
  /** 未經證實的傳言（RosterRumors，已排除作罷與結束的）；舊檔沒有此欄位。 */
  rumors?: RosterRumor[];
  /** 合約到期日（Contracts，到期日在同步當天 180 天前之後的，含近期已到期的）；舊檔沒有此欄位。 */
  contracts?: PlayerContract[];
  /** 各隊最近一次賽事登錄的教練（TournamentPlayers，ADR-499）；舊檔沒有此欄位。 */
  staff?: TournamentStaff[];
}

export const rosterChangesFile = () => path.join(process.cwd(), "data", "roster-changes.json");
const defaultFile = rosterChangesFile;

let cache: { mtime: number; data: RosterChangesFile } | null = null;

export function readRosterChanges(file = defaultFile()): RosterChangesFile | null {
  if (!existsSync(file)) return null;
  try {
    const { mtimeMs } = statSync(file);
    if (cache && cache.mtime === mtimeMs) return cache.data;
    const data = JSON.parse(readFileSync(file, "utf8")) as RosterChangesFile;
    if (!Array.isArray(data.changes)) return null;
    cache = { mtime: mtimeMs, data };
    return data;
  } catch {
    return null;
  }
}

export function writeRosterChanges(data: RosterChangesFile, file = defaultFile()) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data)}\n`);
  cache = null;
}
