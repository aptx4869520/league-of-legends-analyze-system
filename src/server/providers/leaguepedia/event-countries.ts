/**
 * 賽事主辦國（Leaguepedia Cargo `Tournaments.Country`，2026-11-10 實測）：聯賽與國際賽都有填，
 * 獎金欄 `Prizepool` 幾乎都空白，所以這裡只取國家。
 */
import type { LeaguepediaClient } from "./client";

export interface TournamentCountryRow {
  league: string;
  region: string;
  country: string;
  dateStart: string;
}

const text = (v: string | null | undefined) => (v ?? "").trim();

/** 指定聯盟（簡稱）自 fromYear 起、有填國家的一級賽事。 */
export async function fetchTournamentCountries(
  client: Pick<LeaguepediaClient, "query">,
  leagues: readonly string[],
  fromYear: number,
): Promise<TournamentCountryRow[]> {
  const list = leagues.map((l) => `'${l.replace(/'/g, "\\'")}'`).join(",");
  const rows = await client.query({
    tables: "Tournaments=T,Leagues=L",
    joinOn: "T.League=L.League",
    fields: "L.League_Short=League,T.Region=Region,T.Country=Country,T.DateStart=DateStart",
    // 世界賽主頁沒有填 TournamentLevel，等級允許空白（同 results.ts）。
    where: `(T.TournamentLevel='Primary' OR T.TournamentLevel IS NULL OR T.TournamentLevel='') AND T.DateStart>='${fromYear}-01-01' AND L.League_Short IN (${list}) AND T.Country IS NOT NULL AND T.Country<>''`,
    orderBy: "T.DateStart",
  });
  return rows
    .map((r) => ({
      league: text(r.League),
      region: text(r.Region),
      country: text(r.Country),
      dateStart: text(r.DateStart),
    }))
    .filter((r) => r.league && r.country && r.dateStart);
}
