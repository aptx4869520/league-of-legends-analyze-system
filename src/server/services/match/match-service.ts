import type Database from "better-sqlite3";
import type { DataMode } from "@/lib/domain/data-mode";
import {
  buildScoreboard,
  gameEventPayloadSchema,
  type GameEventRecord,
  type Scoreboard,
} from "@/lib/match/events";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { GameEventRepository } from "@/server/repositories/game-event-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";

export const LOCAL_OPERATOR = "local-operator";

export interface GameState {
  gameId: string;
  scoreboard: Scoreboard;
  events: GameEventRecord[];
  meta: {
    dataMode: DataMode;
    source: string;
    /** 最後一筆事件的記錄時間；沒有事件時為 null。 */
    observedAt: string | null;
    stale: false;
  };
}

export type RecordResult =
  { ok: true; duplicate: boolean; eventId: number } | { ok: false; error: string };

/** 單局事件記錄、作廢、更正與狀態（E-01、AC-02〜AC-04）。 */
export class MatchService {
  private readonly events: GameEventRepository;
  private readonly esports: EsportsRepository;
  private readonly provenance: ProvenanceRepository;

  constructor(
    private readonly db: Database.Database,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.events = new GameEventRepository(db);
    this.esports = new EsportsRepository(db);
    this.provenance = new ProvenanceRepository(db, now);
    this.provenance.upsertProvider({
      id: LOCAL_OPERATOR,
      name: "本機手動輸入",
      kind: "manual",
      licenseStatus: "approved",
      termsUrl: null,
      checkedAt: null,
    });
  }

  state(gameId: string): GameState | null {
    const game = this.esports.game(gameId);
    if (!game) return null;
    const events = this.events.list(gameId);
    const live = events.filter((e) => !e.voided);
    return {
      gameId,
      scoreboard: buildScoreboard(events),
      events,
      meta: {
        dataMode: events.length > 0 ? "manual" : game.dataMode,
        source: events.length > 0 ? LOCAL_OPERATOR : "import",
        observedAt: live.at(-1)?.observedAt ?? null,
        stale: false,
      },
    };
  }

  /** 以 clientEventId 保證重送不重複（AC-03）。 */
  record(input: {
    gameId: string;
    clientEventId: string;
    payload: unknown;
    gameTimeMs: number | null;
  }): RecordResult {
    const payload = gameEventPayloadSchema.safeParse(input.payload);
    if (!payload.success) return { ok: false, error: "事件格式錯誤" };
    if (!/^[\w-]{8,64}$/.test(input.clientEventId))
      return { ok: false, error: "clientEventId 格式錯誤" };
    if (
      input.gameTimeMs !== null &&
      (!Number.isInteger(input.gameTimeMs) || input.gameTimeMs < 0)
    ) {
      return { ok: false, error: "遊戲時間錯誤" };
    }
    if (!this.esports.game(input.gameId)) return { ok: false, error: "找不到對局" };

    const existing = this.events.byClientId(input.clientEventId);
    if (existing) {
      return existing.gameId === input.gameId
        ? { ok: true, duplicate: true, eventId: existing.id }
        : { ok: false, error: "clientEventId 已用於其他對局" };
    }
    let eventId = 0;
    this.db.transaction(() => {
      eventId = this.events.insert({
        gameId: input.gameId,
        clientEventId: input.clientEventId,
        payload: payload.data,
        gameTimeMs: input.gameTimeMs,
        observedAt: this.now().toISOString(),
        providerId: LOCAL_OPERATOR,
        dataMode: "manual",
      });
      this.syncResult(input.gameId);
    })();
    return { ok: true, duplicate: false, eventId };
  }

  /** 作廢（復原）事件：不刪除，保留理由（AC-04）。 */
  void(gameId: string, eventId: number, reason: string): RecordResult {
    const event = this.events.byId(eventId);
    if (!event || event.gameId !== gameId) return { ok: false, error: "找不到事件" };
    if (event.voided) return { ok: true, duplicate: true, eventId };
    this.db.transaction(() => {
      this.events.setVoided(eventId, this.now().toISOString(), reason);
      this.provenance.recordManualEdit({
        entityType: "game_event",
        entityId: String(eventId),
        field: "voided",
        before: false,
        after: true,
        reason: reason.trim() || "復原",
      });
      this.syncResult(gameId);
    })();
    return { ok: true, duplicate: false, eventId };
  }

  /** 更正事件內容，保留前後值（AC-04）。 */
  correct(
    gameId: string,
    eventId: number,
    payload: unknown,
    gameTimeMs: number | null,
    reason: string,
  ): RecordResult {
    const event = this.events.byId(eventId);
    if (!event || event.gameId !== gameId) return { ok: false, error: "找不到事件" };
    const parsed = gameEventPayloadSchema.safeParse(payload);
    if (!parsed.success) return { ok: false, error: "事件格式錯誤" };
    if (!reason.trim()) return { ok: false, error: "請填寫更正理由" };
    this.db.transaction(() => {
      this.events.updatePayload(eventId, parsed.data, gameTimeMs);
      this.provenance.recordManualEdit({
        entityType: "game_event",
        entityId: String(eventId),
        field: "payload",
        before: { payload: event.payload, gameTimeMs: event.gameTimeMs },
        after: { payload: parsed.data, gameTimeMs },
        reason,
      });
      this.syncResult(gameId);
    })();
    return { ok: true, duplicate: false, eventId };
  }

  /**
   * 開始系列賽的下一局（手動模式）。檢查 BO 上限、系列賽未結束、兩隊已確定、藍方屬於本系列賽。
   */
  startNextGame(
    seriesId: string,
    blueTeamId: string,
  ): { ok: true; ordinal: number; gameId: string } | { ok: false; error: string } {
    const series = this.esports.series(seriesId);
    if (!series) return { ok: false, error: "找不到系列賽" };
    if (!series.team1Id || !series.team2Id) return { ok: false, error: "對戰隊伍尚未確定" };
    if (series.status === "completed" || series.status === "cancelled")
      return { ok: false, error: "系列賽已結束" };
    if (![series.team1Id, series.team2Id].includes(blueTeamId))
      return { ok: false, error: "藍方必須是本系列賽隊伍" };
    const games = this.esports.games(seriesId);
    if (games.some((g) => g.status !== "completed")) return { ok: false, error: "上一局尚未結束" };
    const ordinal = games.length + 1;
    if (ordinal > series.bestOf)
      return { ok: false, error: `BO${series.bestOf} 沒有第 ${ordinal} 局` };
    const redTeamId = blueTeamId === series.team1Id ? series.team2Id : series.team1Id;
    const gameId = `${seriesId}-g${ordinal}`;
    this.db.transaction(() => {
      this.esports.upsertGame({
        id: gameId,
        seriesId,
        ordinal,
        patchVersion: null,
        status: "in_progress",
        blueTeamId,
        redTeamId,
        winnerTeamId: null,
        startedAt: this.now().toISOString(),
        endedAt: null,
        dataMode: "manual",
      });
      this.esports.upsertSeries({ ...series, status: "in_progress", dataMode: "manual" });
    })();
    return { ok: true, ordinal, gameId };
  }

  history(eventId: number) {
    return this.provenance.manualEdits("game_event", String(eventId));
  }

  /**
   * 依事件更新該局勝負與系列賽比分。只處理有手動事件的對局，不改動匯入的結果。
   */
  private syncResult(gameId: string) {
    const game = this.esports.game(gameId);
    if (!game) return;
    const board = buildScoreboard(this.events.list(gameId));
    if (board.eventCount === 0 && this.events.list(gameId).length === 0) return;
    const winnerTeamId =
      board.winner === "blue" ? game.blueTeamId : board.winner === "red" ? game.redTeamId : null;
    this.esports.upsertGame({
      ...game,
      winnerTeamId,
      status: board.winner ? "completed" : "in_progress",
      dataMode: "manual",
    });

    const series = this.esports.series(game.seriesId);
    if (!series) return;
    const games = this.esports.games(series.id);
    const wins = (teamId: string | null) =>
      teamId
        ? games.filter((g) => g.status === "completed" && g.winnerTeamId === teamId).length
        : 0;
    const t1 = wins(series.team1Id);
    const t2 = wins(series.team2Id);
    const needed = Math.ceil(series.bestOf / 2);
    this.esports.upsertSeries({
      ...series,
      team1Score: t1,
      team2Score: t2,
      status: t1 >= needed || t2 >= needed ? "completed" : "in_progress",
      dataMode: "manual",
    });
  }
}

export function getMatchService(): MatchService {
  return new MatchService(getDatabase());
}
