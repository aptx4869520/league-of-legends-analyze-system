/**
 * 合併重複隊伍（ADR-031 F-09a）：Leaguepedia 季中改名（BRION → HANJIN BRION 等）匯入時被拆成兩筆。
 * 把「舊隊伍」在系列賽、對局、勝方、參賽者、隊伍數據、名單、外部 ID 對應中的引用改到「保留隊伍」，
 * 舊隊名加入保留隊伍的別名，最後刪除舊隊伍列；全部在同一筆交易內。
 */
import type Database from "better-sqlite3";

export interface MergePair {
  from: string;
  into: string;
}

/** 每張表會被改寫的列數。 */
export interface MergeCounts {
  series: number;
  games: number;
  participants: number;
  teamStats: number;
  roster: number;
  externalIds: number;
}

export interface MergePreview {
  pairs: Array<MergePair & { fromName: string; intoName: string; counts: MergeCounts }>;
  /** 會讓合併失敗的情況（例如兩隊在同一局對戰、找不到隊伍）。 */
  problems: string[];
}

const COUNT_SQL = {
  series: "SELECT COUNT(*) AS n FROM series WHERE team1_id = ? OR team2_id = ?",
  games:
    "SELECT COUNT(*) AS n FROM game WHERE blue_team_id = ? OR red_team_id = ? OR winner_team_id = ?",
  participants: "SELECT COUNT(*) AS n FROM game_participant WHERE team_id = ?",
  teamStats: "SELECT COUNT(*) AS n FROM game_team_stat WHERE team_id = ?",
  roster: "SELECT COUNT(*) AS n FROM roster_membership WHERE team_id = ?",
  externalIds:
    "SELECT COUNT(*) AS n FROM external_identity WHERE entity_type = 'team' AND internal_id = ?",
} as const;

export function previewTeamMerge(db: Database.Database, pairs: readonly MergePair[]): MergePreview {
  const problems: string[] = [];
  const nameOf = (id: string) =>
    (db.prepare("SELECT name FROM team WHERE id = ?").get(id) as { name: string } | undefined)
      ?.name;
  const out: MergePreview["pairs"] = [];
  for (const p of pairs) {
    const fromName = nameOf(p.from);
    const intoName = nameOf(p.into);
    if (!fromName || !intoName || p.from === p.into) {
      problems.push(`找不到隊伍或兩者相同：${p.from} → ${p.into}`);
      continue;
    }
    const clash = db
      .prepare(
        `SELECT COUNT(*) AS n FROM game WHERE (blue_team_id = ? AND red_team_id = ?) OR (blue_team_id = ? AND red_team_id = ?)`,
      )
      .get(p.from, p.into, p.into, p.from) as { n: number };
    if (clash.n > 0) problems.push(`${fromName} 與 ${intoName} 曾在 ${clash.n} 局對戰，不是同一隊`);
    const count = (key: keyof typeof COUNT_SQL) => {
      const params =
        key === "series" ? [p.from, p.from] : key === "games" ? [p.from, p.from, p.from] : [p.from];
      return (db.prepare(COUNT_SQL[key]).get(...params) as { n: number }).n;
    };
    out.push({
      ...p,
      fromName,
      intoName,
      counts: {
        series: count("series"),
        games: count("games"),
        participants: count("participants"),
        teamStats: count("teamStats"),
        roster: count("roster"),
        externalIds: count("externalIds"),
      },
    });
  }
  return { pairs: out, problems };
}

/** 執行合併；預覽有問題時拒絕。 */
export function applyTeamMerge(db: Database.Database, preview: MergePreview): void {
  if (preview.problems.length > 0) throw new Error(`合併中止：${preview.problems.join("；")}`);
  db.transaction(() => {
    for (const { from, into, fromName } of preview.pairs) {
      const run = (sql: string, ...params: string[]) => db.prepare(sql).run(...params);
      run("UPDATE series SET team1_id = ? WHERE team1_id = ?", into, from);
      run("UPDATE series SET team2_id = ? WHERE team2_id = ?", into, from);
      run("UPDATE game SET blue_team_id = ? WHERE blue_team_id = ?", into, from);
      run("UPDATE game SET red_team_id = ? WHERE red_team_id = ?", into, from);
      run("UPDATE game SET winner_team_id = ? WHERE winner_team_id = ?", into, from);
      run("UPDATE game_participant SET team_id = ? WHERE team_id = ?", into, from);
      run("UPDATE game_team_stat SET team_id = ? WHERE team_id = ?", into, from);
      // 名單主鍵含 team_id：保留隊伍已有同一人同一天開始的名單時略過舊的那筆。
      run(
        `INSERT OR IGNORE INTO roster_membership (team_id, player_id, role, start_date, end_date)
         SELECT ?, player_id, role, start_date, end_date FROM roster_membership WHERE team_id = ?`,
        into,
        from,
      );
      run("DELETE FROM roster_membership WHERE team_id = ?", from);
      run(
        "UPDATE external_identity SET internal_id = ? WHERE entity_type = 'team' AND internal_id = ?",
        into,
        from,
      );
      // 舊隊名留作別名，之後其他來源用舊名也對得到（搜尋、OE 補欄位）。
      const target = db.prepare("SELECT aliases_json FROM team WHERE id = ?").get(into) as {
        aliases_json: string;
      };
      const aliases = new Set(JSON.parse(target.aliases_json || "[]") as string[]);
      aliases.add(fromName);
      run("UPDATE team SET aliases_json = ? WHERE id = ?", JSON.stringify([...aliases]), into);
      run("DELETE FROM team WHERE id = ?", from);
    }
  })();
}
