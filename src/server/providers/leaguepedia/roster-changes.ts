/**
 * 名單異動（ADR-055）：Leaguepedia Cargo `RosterChanges`（2026-11-04 實測欄位）。
 * 每筆為某人某天加入或離開某隊的某個職位；同一天同隊同人「離隊＋加入」代表續約。
 * 只有官方確認的異動，沒有傳聞（Leaguepedia 的傳聞表查詢會回 MWException）。
 * 欄位別名避開 Date／Player 等字（Cargo 會回 MWException）。
 */
import type { LeaguepediaClient } from "./client";

export interface RosterChange {
  /** YYYY-MM-DD。 */
  date: string;
  /** Leaguepedia 選手頁名（例如 "PerfecT (Lee Seung-min)"）。 */
  player: string;
  /** 當時的隊名（隊伍頁名）。 */
  team: string;
  direction: "join" | "leave";
  /** 原始職位文字，例如 "Top"、"Head Coach"。 */
  role: string;
}

const text = (v: string | null | undefined) => (v ?? "").trim();

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 讀取指定隊伍（隊伍頁名）在指定日期（含）之後的異動；全區一年份有上萬筆，所以只查需要的隊伍，每 40 隊一批。 */
export async function fetchRosterChanges(
  client: Pick<LeaguepediaClient, "query">,
  since: string,
  teams: readonly string[],
): Promise<RosterChange[]> {
  const rows: Array<Record<string, string | null>> = [];
  for (let i = 0; i < teams.length; i += 40) {
    rows.push(
      ...(await client.query({
        tables: "RosterChanges=RC",
        fields:
          "RC.Date_Sort=ChangeDate,RC.Player=PlayerName,RC.Team=TeamName,RC.Direction=Dir,RC.Role=RoleName",
        where: `RC.Date_Sort >= ${quote(since)} AND RC.Team IN (${teams
          .slice(i, i + 40)
          .map(quote)
          .join(",")})`,
        orderBy: "RC.Date_Sort",
      })),
    );
  }
  return rows
    .map((r) => {
      const dir = text(r.Dir).toLowerCase();
      return {
        date: text(r.ChangeDate).slice(0, 10),
        player: text(r.PlayerName),
        team: text(r.TeamName),
        direction: dir === "join" ? "join" : dir === "leave" ? "leave" : null,
        role: text(r.RoleName),
      };
    })
    .filter((r): r is RosterChange => !!r.date && !!r.player && !!r.team && r.direction !== null);
}
