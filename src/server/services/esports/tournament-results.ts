/**
 * 賽事最終名次的本機檔（data/tournament-results.json，不進版控）：`npm run import:results` 寫入，
 * 隊伍頁的賽事歷程與榮譽讀取。不動資料庫結構（與種子序 team-seeds.json 相同做法）。
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OE_LEAGUE_HISTORY } from "@/lib/config/oracles-leagues";
import {
  competitionForLeague,
  isDecisive,
  teamNameKey,
  type PlacementRow,
} from "@/lib/esports/placements";
import type { ResultRow, TeamRename } from "@/server/providers/leaguepedia/results";

export interface StoredResult extends PlacementRow {
  team: string;
  teamPage: string | null;
  /** 名次是否為該分段的最終名次（可算冠亞季）。 */
  decisive: boolean;
}

export interface ResultsFile {
  source: "leaguepedia";
  fetchedAt: string;
  rows: StoredResult[];
  /** 隊伍改名紀錄：比對當年隊名（SK Telecom T1）與現在的隊伍（T1）。 */
  renames: TeamRename[];
}

/** 要查詢的 Leaguepedia 聯盟簡稱：OE 沿革對照的聯盟＋國際賽。 */
export const RESULT_LEAGUES: readonly string[] = [
  ...new Set([...OE_LEAGUE_HISTORY.map((r) => r.code), "LTC", "WCS", "MSI", "FST", "EWC"]),
];

const defaultFile = () => path.join(process.cwd(), "data", "tournament-results.json");

/** 轉成本機賽事並標記決定名次的頁面；不支援的聯盟、資格賽頁略過。 */
export function toStoredResults(rows: readonly ResultRow[]): StoredResult[] {
  // TeamRedirects 同一隊名可能有多筆轉址，合併查詢會重複同一列；以頁面＋隊名去重。
  const seen = new Set<string>();
  const unique = rows.filter((r) => {
    const k = `${r.page}\u0000${r.team}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const mapped = unique.flatMap((r) => {
    const competitionId = competitionForLeague(r.league, r.region, Number(r.dateStart.slice(0, 4)));
    return competitionId ? [{ ...r, competitionId }] : [];
  });
  return mapped.map((r) => ({ ...r, decisive: isDecisive(r, mapped) }));
}

const EMPTY = { rows: [], renames: [] } satisfies Pick<ResultsFile, "rows" | "renames">;
let cache: { mtime: string; data: Pick<ResultsFile, "rows" | "renames"> } | null = null;

/** 盃賽名次（npm run sync:cups 寫入，使用者 2026-11-25）：和一級賽事名次分開存，讀取時合併。 */
export const cupResultsFile = () => path.join(process.cwd(), "data", "cache", "cup-results.json");

export function readResults(file = defaultFile()): Pick<ResultsFile, "rows" | "renames"> {
  if (!existsSync(file)) return EMPTY;
  try {
    const cupFile = file === defaultFile() ? cupResultsFile() : null;
    const cupTime = cupFile && existsSync(cupFile) ? statSync(cupFile).mtimeMs : 0;
    const mtime = `${statSync(file).mtimeMs}|${cupTime}`;
    if (cache && cache.mtime === mtime) return cache.data;
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<ResultsFile>;
    let cupRows: StoredResult[] = [];
    if (cupFile && cupTime) {
      try {
        cupRows =
          (JSON.parse(readFileSync(cupFile, "utf8")) as { rows?: StoredResult[] }).rows ?? [];
      } catch {
        cupRows = [];
      }
    }
    const data = { rows: [...(raw.rows ?? []), ...cupRows], renames: raw.renames ?? [] };
    cache = { mtime, data };
    return data;
  } catch {
    return EMPTY;
  }
}

export function writeResults(data: ResultsFile, file = defaultFile()) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data)}\n`);
  cache = null;
}

/**
 * 沿改名紀錄（雙向）展開隊名：T1 → SK Telecom T1。收購（acquire）是買下席位、不是同一隊，不沿用。
 */
export function expandTeamNames(
  names: readonly string[],
  renames: readonly TeamRename[],
): string[] {
  const edges = new Map<string, string[]>();
  const link = (a: string, b: string) => edges.set(a, [...(edges.get(a) ?? []), b]);
  for (const r of renames) {
    if (r.verb === "acquire") continue;
    const a = teamNameKey(r.from);
    const b = teamNameKey(r.to);
    link(a, b);
    link(b, a);
  }
  const seen = new Set(names.map(teamNameKey).filter(Boolean));
  const queue = [...seen];
  while (queue.length > 0) {
    for (const next of edges.get(queue.shift()!) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return [...seen];
}

/** 某賽事最近一次的最終冠軍（例行賽第一不算）；還沒有結果的賽事回傳 null。 */
export function latestChampionRow(
  rows: readonly StoredResult[],
  competitionId: string,
): StoredResult | null {
  const end = (r: StoredResult) => r.dateEnd ?? r.dateStart;
  let best: StoredResult | null = null;
  for (const r of rows) {
    if (r.competitionId !== competitionId || !r.decisive || r.placeNumber !== 1) continue;
    if (!best || end(r) > end(best)) best = r;
  }
  return best;
}

/** 某隊的名次列：當年隊名或隊伍頁名與本隊名稱、別名、Leaguepedia 隊伍頁（含改名前的隊名）相符。 */
export function resultsForTeam(
  data: Pick<ResultsFile, "rows" | "renames">,
  names: readonly string[],
): StoredResult[] {
  const keys = new Set(expandTeamNames(names, data.renames));
  return data.rows.filter(
    (r) =>
      keys.has(teamNameKey(r.team)) || (r.teamPage !== null && keys.has(teamNameKey(r.teamPage))),
  );
}
