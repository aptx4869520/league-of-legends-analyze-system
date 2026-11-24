/**
 * 選手合約到期日：Leaguepedia Cargo `Contracts`（Player、Team、ContractEnd、IsRemoval；2026-11-06 實測）。
 * 同一人同隊可能有多筆（續約後新增一筆），取最晚的到期日；IsRemoval 為合約解除，排除。
 */
import type { LeaguepediaClient } from "./client";

export interface PlayerContract {
  player: string;
  team: string;
  /** YYYY-MM-DD。 */
  end: string;
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 讀取指定隊伍、到期日在 since 之後的合約；每 40 隊一批。 */
export async function fetchContracts(
  client: Pick<LeaguepediaClient, "query">,
  since: string,
  teams: readonly string[],
): Promise<PlayerContract[]> {
  const out: PlayerContract[] = [];
  for (let i = 0; i < teams.length; i += 40) {
    const rows = await client.query({
      tables: "Contracts=C",
      fields: "C.Player=PlayerName,C.Team=TeamName,C.ContractEnd=EndDate,C.IsRemoval=Removed",
      where: `C.ContractEnd >= ${quote(since)} AND C.Team IN (${teams
        .slice(i, i + 40)
        .map(quote)
        .join(",")})`,
    });
    for (const r of rows) {
      const end = (r.EndDate ?? "").slice(0, 10);
      if ((r.Removed ?? "") === "1" || !end || !r.PlayerName || !r.TeamName) continue;
      out.push({ player: r.PlayerName.trim(), team: r.TeamName.trim(), end });
    }
  }
  return out;
}
