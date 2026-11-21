/**
 * 各隊最近一次賽事登錄的教練（ADR-499）：Leaguepedia Cargo `TournamentPlayers`（賽事登錄名單，含教練）
 * join `Tournaments`（取開始日）。`Players.Team` 是「目前隊伍」欄位，長期休假的人不會更新（例如 kkOma 2026-03 起請假，
 * 仍記在 T1），所以「上季教練」改看最近一次賽事實際登錄的教練名單（2026-11-21 實測：kkOma 只在 LCK Cup 登錄）。
 */
import type { LeaguepediaClient } from "./client";

export interface TournamentStaff {
  /** Leaguepedia 隊名（與查詢用的隊名相同）。 */
  team: string;
  /** 賽事頁名（例如 LCK/2026 Season/Season Playoffs）。 */
  tournament: string;
  /** 賽事開始日 YYYY-MM-DD。 */
  date: string;
  /** 選手頁名（可能帶括號消歧義）與登錄職位（Coach、Head Coach…）。 */
  coaches: Array<{ player: string; role: string }>;
  /** 查詢期間內曾在此隊登錄過的教練頁名 → 最後一次登錄的賽事開始日（ADR-499）。 */
  lastSeen: Record<string, string>;
  /** 此隊查詢期間內的聯賽賽段（`<聯賽>/<年> Season/…`）開始日，由舊到新；不含世界賽、盃賽、青訓等短期賽事。 */
  leagueStarts: string[];
}

/** 聯賽賽段頁名（例如 LCK/2026 Season/Rounds 1-2）；世界賽（2026 Season World Championship/…）與盃賽不算。 */
export const isLeagueSplit = (page: string) => /^[^/]+\/\d{4} Season\//.test(page);

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 讀取指定隊伍 since 之後開始的賽事中登錄的教練，每隊只留開始日最晚的那個賽事；每 40 隊一批。 */
export async function fetchTournamentStaff(
  client: Pick<LeaguepediaClient, "query">,
  since: string,
  teams: readonly string[],
): Promise<TournamentStaff[]> {
  const byTeam = new Map<string, TournamentStaff>();
  const seen = new Map<string, Record<string, string>>();
  const splits = new Map<string, Set<string>>();
  for (let i = 0; i < teams.length; i += 40) {
    const rows = await client.query({
      tables: "TournamentPlayers=TP,Tournaments=T",
      joinOn: "TP.OverviewPage=T.OverviewPage",
      fields:
        "TP.Team=TeamName,TP.Link=PlayerLink,TP.Role=RoleName,TP.OverviewPage=Tour,T.DateStart=Start",
      where: `TP.Role LIKE '%Coach%' AND T.DateStart >= ${quote(since)} AND TP.Team IN (${teams
        .slice(i, i + 40)
        .map(quote)
        .join(",")})`,
    });
    for (const r of rows) {
      const team = r.TeamName?.trim();
      const tour = r.Tour?.trim();
      const date = (r.Start ?? "").slice(0, 10);
      const player = r.PlayerLink?.trim();
      if (!team || !tour || !date || !player) continue;
      const last = seen.get(team) ?? {};
      if (!last[player] || date > last[player]) last[player] = date;
      seen.set(team, last);
      if (isLeagueSplit(tour)) {
        const set = splits.get(team) ?? new Set<string>();
        set.add(`${date}|${tour}`);
        splits.set(team, set);
      }
      const cur = byTeam.get(team);
      if (!cur || date > cur.date) {
        byTeam.set(team, {
          team,
          tournament: tour,
          date,
          coaches: [],
          lastSeen: {},
          leagueStarts: [],
        });
      }
      const target = byTeam.get(team)!;
      if (target.tournament === tour && !target.coaches.some((c) => c.player === player))
        target.coaches.push({ player, role: r.RoleName?.trim() ?? "Coach" });
    }
  }
  return [...byTeam.values()].map((x) => ({
    ...x,
    lastSeen: seen.get(x.team) ?? {},
    leagueStarts: [...(splits.get(x.team) ?? [])].map((k) => k.slice(0, 10)).sort(),
  }));
}
