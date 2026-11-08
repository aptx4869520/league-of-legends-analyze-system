/**
 * 賽事最終名次（Leaguepedia TournamentResults）與本機賽事分段的對應。
 * - 聯盟簡稱沿用 Oracle's Elixir 的沿革對照（EU LCS → LEC、LMS／PCS → LCP…），世界賽在 Leaguepedia 叫 WCS；
 *   國際賽只取 Region 為 International 的頁面（排除各賽區資格賽）。
 * - 「決定名次」的頁面：季後賽、國際賽正賽，或同一分段沒有季後賽頁（例如 LCK Cup）；
 *   例行賽頁（同分段另有季後賽頁）只是例行賽排名，不算冠亞季。
 * - 本機分段（例如 OE 的「Spring」含例行賽與季後賽）以日期重疊找對應頁，優先取季後賽頁。
 */
import { oeLeaguesForYear } from "@/lib/config/oracles-leagues";

const INTERNATIONAL: Record<string, string> = {
  WCS: "worlds",
  MSI: "msi",
  FST: "first-stand",
  EWC: "ewc",
};

/** 對應的本機賽事 ID；不支援的聯盟或國際賽的賽區資格賽回傳 null。 */
export function competitionForLeague(league: string, region: string, year: number): string | null {
  const intl = INTERNATIONAL[league];
  if (intl) return region === "International" ? intl : null;
  // 2015 年以前 LCK 在 Leaguepedia 叫 OGN Champions（LTC）。
  if (league === "LTC") return year <= 2015 ? "lck" : null;
  return oeLeaguesForYear(year)[league] ?? null;
}

/** 本機賽事名次所需的欄位。 */
export interface PlacementRow {
  page: string;
  competitionId: string;
  league: string;
  split: string | null;
  isPlayoffs: boolean;
  dateStart: string;
  dateEnd: string | null;
  place: string;
  placeNumber: number | null;
}

/** 附屬頁（入圍賽、資格賽、升降級賽）：名次不是整個賽事的最終名次。 */
const SUB_EVENT = /play-?in|qualif|promotion/i;

/** 這一頁的名次是否為該分段的最終名次（可算冠亞季）。 */
export function isDecisive(row: PlacementRow, all: readonly PlacementRow[]): boolean {
  if (SUB_EVENT.test(row.page)) return false;
  if (row.competitionId in REVERSE_INTERNATIONAL) return true;
  if (row.isPlayoffs || !row.split) return true;
  const year = row.dateStart.slice(0, 4);
  return !all.some(
    (r) =>
      r.isPlayoffs &&
      r.league === row.league &&
      r.split === row.split &&
      r.dateStart.slice(0, 4) === year,
  );
}

const REVERSE_INTERNATIONAL = Object.fromEntries(
  Object.entries(INTERNATIONAL).map(([k, v]) => [v, k]),
);

const DAY = 86_400_000;
const day = (iso: string) => Date.parse(iso.slice(0, 10));
/** 沒有結束日的頁面視為開始後 120 天內（一般分段長度）。 */
const endOf = (r: PlacementRow) => (r.dateEnd ? day(r.dateEnd) : day(r.dateStart) + 120 * DAY);

/**
 * 找本機分段（某隊在該分段第一場到最後一場）對應的名次頁：同賽事、日期重疊（前後各留 1 天）；
 * 多頁重疊時優先決定名次的頁，再取開始較晚者（季後賽在例行賽之後）。
 */
export function placementFor<T extends PlacementRow & { decisive: boolean }>(
  rows: readonly T[],
  tournament: { competitionId: string; firstAt: string; lastAt: string },
): T | null {
  const from = day(tournament.firstAt) - DAY;
  const to = day(tournament.lastAt) + DAY;
  const hits = rows.filter(
    (r) =>
      r.competitionId === tournament.competitionId && day(r.dateStart) <= to && endOf(r) >= from,
  );
  hits.sort(
    (a, b) => Number(b.decisive) - Number(a.decisive) || b.dateStart.localeCompare(a.dateStart),
  );
  return hits[0] ?? null;
}

/** 隊名比對用：只留小寫英數（"Dplus KIA" ↔ "Dplus Kia"）。 */
export const teamNameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
