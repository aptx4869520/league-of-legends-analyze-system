import type Database from "better-sqlite3";
import { SOLOQ_DETAIL_VERSION, type SoloqMatch } from "@/lib/domain/soloq";

/** 單排對局的讀寫（ADR-026）。 */
export class SoloqRepository {
  constructor(private readonly db: Database.Database) {}

  hasMatch(id: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM soloq_match WHERE id = ?").get(id);
  }

  /** 已存且細節版本是目前版本（不必重抓）。 */
  isComplete(id: string): boolean {
    const row = this.db
      .prepare("SELECT detail_version AS v FROM soloq_match WHERE id = ?")
      .get(id) as { v: number } | undefined;
    return !!row && row.v >= SOLOQ_DETAIL_VERSION;
  }

  saveMatch(m: SoloqMatch, fetchedAt: string): void {
    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO soloq_match (id, platform, queue_id, game_start, duration_s, patch, bans_json,
             fetched_at, detail_version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET duration_s = excluded.duration_s, patch = excluded.patch,
             bans_json = excluded.bans_json, fetched_at = excluded.fetched_at,
             detail_version = excluded.detail_version`,
        )
        .run(
          m.id,
          m.platform,
          m.queueId,
          m.gameStart,
          m.durationS,
          m.patch,
          JSON.stringify(m.bans),
          fetchedAt,
          m.detailVersion ?? 1,
        );
      // 升級舊資料時整批取代 10 位玩家。
      this.db.prepare("DELETE FROM soloq_participant WHERE match_id = ?").run(m.id);
      const insert = this.db.prepare(
        `INSERT INTO soloq_participant (match_id, slot, team_id, position, champion_id, win, items_json,
           kills, deaths, assists, gold, damage, runes_json, spells_json, purchases_json, skills)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));
      for (const p of m.participants)
        insert.run(
          m.id,
          p.slot,
          p.teamId,
          p.position,
          p.championId,
          p.win ? 1 : 0,
          JSON.stringify(p.items),
          p.kills ?? null,
          p.deaths ?? null,
          p.assists ?? null,
          p.gold ?? null,
          p.damage ?? null,
          json(p.runes),
          json(p.spells),
          json(p.purchases),
          p.skills ?? null,
        );
    })();
  }

  countMatches(range?: { start: string; end: string }): number {
    const row = range
      ? this.db
          .prepare("SELECT COUNT(*) AS n FROM soloq_match WHERE game_start >= ? AND game_start < ?")
          .get(range.start, range.end)
      : this.db.prepare("SELECT COUNT(*) AS n FROM soloq_match").get();
    return (row as { n: number }).n;
  }
}
