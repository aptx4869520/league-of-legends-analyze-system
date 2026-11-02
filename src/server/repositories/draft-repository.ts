import type Database from "better-sqlite3";
import type { DraftEntry, DraftSide, DraftType } from "@/lib/draft/rules";

interface Row {
  game_id: string;
  seq: number;
  side: DraftSide;
  type: DraftType;
  champion_id: string | null;
  ruleset_id: string;
}

export class DraftRepository {
  constructor(private readonly db: Database.Database) {}

  entries(gameId: string): Array<DraftEntry & { rulesetId: string }> {
    return (
      this.db
        .prepare("SELECT * FROM draft_action WHERE game_id = ? ORDER BY seq")
        .all(gameId) as Row[]
    ).map((r) => ({
      seq: r.seq,
      side: r.side,
      type: r.type,
      championId: r.champion_id,
      rulesetId: r.ruleset_id,
    }));
  }

  insert(gameId: string, entry: DraftEntry, rulesetId: string) {
    this.db
      .prepare(
        `INSERT INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(gameId, entry.seq, entry.side, entry.type, entry.championId, rulesetId);
  }

  deleteSeq(gameId: string, seq: number) {
    this.db.prepare("DELETE FROM draft_action WHERE game_id = ? AND seq = ?").run(gameId, seq);
  }

  /** 系列賽中指定局數之前，所有對局選過的英雄（BP 紀錄與匯入的出賽英雄）。 */
  pickedInEarlierGames(seriesId: string, beforeOrdinal: number): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT da.champion_id AS c FROM draft_action da JOIN game g ON g.id = da.game_id
           WHERE g.series_id = ? AND g.ordinal < ? AND da.type = 'pick' AND da.champion_id IS NOT NULL
         UNION
         SELECT gp.champion_id AS c FROM game_participant gp JOIN game g ON g.id = gp.game_id
           WHERE g.series_id = ? AND g.ordinal < ? AND gp.champion_id IS NOT NULL`,
      )
      .all(seriesId, beforeOrdinal, seriesId, beforeOrdinal) as Array<{ c: string }>;
    return new Set(rows.map((r) => r.c));
  }
}
