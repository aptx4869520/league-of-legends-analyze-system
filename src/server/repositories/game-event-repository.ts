import type Database from "better-sqlite3";
import type { DataMode } from "@/lib/domain/data-mode";
import {
  gameEventPayloadSchema,
  type GameEventPayload,
  type GameEventRecord,
} from "@/lib/match/events";

interface Row {
  id: number;
  game_id: string;
  client_event_id: string;
  game_time_ms: number | null;
  payload_json: string;
  observed_at: string;
  provider_id: string;
  data_mode: DataMode;
  voided_at: string | null;
}

const toRecord = (r: Row): GameEventRecord & { gameId: string; dataMode: DataMode } => ({
  id: r.id,
  gameId: r.game_id,
  clientEventId: r.client_event_id,
  gameTimeMs: r.game_time_ms,
  observedAt: r.observed_at,
  payload: gameEventPayloadSchema.parse(JSON.parse(r.payload_json)),
  voided: r.voided_at !== null,
  dataMode: r.data_mode,
});

export class GameEventRepository {
  constructor(private readonly db: Database.Database) {}

  byClientId(clientEventId: string) {
    const r = this.db
      .prepare("SELECT * FROM game_event WHERE client_event_id = ?")
      .get(clientEventId) as Row | undefined;
    return r ? toRecord(r) : null;
  }

  byId(id: number) {
    const r = this.db.prepare("SELECT * FROM game_event WHERE id = ?").get(id) as Row | undefined;
    return r ? toRecord(r) : null;
  }

  insert(input: {
    gameId: string;
    clientEventId: string;
    payload: GameEventPayload;
    gameTimeMs: number | null;
    observedAt: string;
    providerId: string;
    dataMode: DataMode;
  }): number {
    const result = this.db
      .prepare(
        `INSERT INTO game_event (game_id, client_event_id, type, game_time_ms, payload_json, observed_at,
           provider_id, data_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.gameId,
        input.clientEventId,
        input.payload.type,
        input.gameTimeMs,
        JSON.stringify(input.payload),
        input.observedAt,
        input.providerId,
        input.dataMode,
      );
    return Number(result.lastInsertRowid);
  }

  /** 依遊戲時間排序；沒有時間的依記錄順序。 */
  list(gameId: string) {
    return (
      this.db
        .prepare(
          `SELECT * FROM game_event WHERE game_id = ?
           ORDER BY COALESCE(game_time_ms, 9e15), id`,
        )
        .all(gameId) as Row[]
    ).map(toRecord);
  }

  setVoided(id: number, at: string | null, reason: string | null) {
    this.db
      .prepare("UPDATE game_event SET voided_at = ?, void_reason = ? WHERE id = ?")
      .run(at, reason, id);
  }

  updatePayload(id: number, payload: GameEventPayload, gameTimeMs: number | null) {
    this.db
      .prepare("UPDATE game_event SET type = ?, payload_json = ?, game_time_ms = ? WHERE id = ?")
      .run(payload.type, JSON.stringify(payload), gameTimeMs, id);
  }
}
