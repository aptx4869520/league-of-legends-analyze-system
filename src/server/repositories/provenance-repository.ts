import type Database from "better-sqlite3";
import type {
  ManualEditInput,
  ObservationInput,
  SourceProvider,
  SyncRun,
  SyncStatus,
} from "@/lib/domain/provenance";

type Clock = () => Date;
const systemClock: Clock = () => new Date();

interface SyncRunRow {
  id: number;
  provider_id: string;
  resource: string;
  status: SyncStatus;
  started_at: string;
  finished_at: string | null;
  items_written: number | null;
  error: string | null;
}

function toSyncRun(row: SyncRunRow): SyncRun {
  return {
    id: row.id,
    providerId: row.provider_id,
    resource: row.resource,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    itemsWritten: row.items_written,
    error: row.error,
  };
}

/** 來源、同步紀錄、觀測、外部 ID 映射與手動修改稽核。 */
export class ProvenanceRepository {
  constructor(
    private readonly db: Database.Database,
    private readonly now: Clock = systemClock,
  ) {}

  upsertProvider(provider: SourceProvider): void {
    this.db
      .prepare(
        `INSERT INTO source_provider (id, name, kind, license_status, terms_url, checked_at)
         VALUES (@id, @name, @kind, @licenseStatus, @termsUrl, @checkedAt)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind,
           license_status = excluded.license_status, terms_url = excluded.terms_url,
           checked_at = excluded.checked_at`,
      )
      .run(provider);
  }

  startSyncRun(providerId: string, resource: string): number {
    const result = this.db
      .prepare(
        `INSERT INTO sync_run (provider_id, resource, status, started_at)
         VALUES (?, ?, 'running', ?)`,
      )
      .run(providerId, resource, this.now().toISOString());
    return Number(result.lastInsertRowid);
  }

  finishSyncRun(
    id: number,
    outcome: { status: "succeeded"; itemsWritten: number } | { status: "failed"; error: string },
  ): void {
    const changes = this.db
      .prepare(
        `UPDATE sync_run SET status = ?, finished_at = ?, items_written = ?, error = ?
         WHERE id = ? AND status = 'running'`,
      )
      .run(
        outcome.status,
        this.now().toISOString(),
        outcome.status === "succeeded" ? outcome.itemsWritten : null,
        outcome.status === "failed" ? outcome.error : null,
        id,
      ).changes;
    if (changes !== 1) throw new Error(`Sync run ${id} is not running`);
  }

  /** 最近一次成功同步；可依來源與資源篩選。沒有時回傳 null（不可用 0 或現在時間冒充）。 */
  lastSuccessfulSync(filter: { providerId?: string; resource?: string } = {}): SyncRun | null {
    const row = this.db
      .prepare(
        `SELECT * FROM sync_run
         WHERE status = 'succeeded'
           AND (@providerId IS NULL OR provider_id = @providerId)
           AND (@resource IS NULL OR resource = @resource)
         ORDER BY finished_at DESC, id DESC LIMIT 1`,
      )
      .get({ providerId: filter.providerId ?? null, resource: filter.resource ?? null }) as
      SyncRunRow | undefined;
    return row ? toSyncRun(row) : null;
  }

  latestSyncRun(providerId: string, resource: string): SyncRun | null {
    const row = this.db
      .prepare(
        `SELECT * FROM sync_run WHERE provider_id = ? AND resource = ?
         ORDER BY started_at DESC, id DESC LIMIT 1`,
      )
      .get(providerId, resource) as SyncRunRow | undefined;
    return row ? toSyncRun(row) : null;
  }

  recordObservation(input: ObservationInput): number {
    const result = this.db
      .prepare(
        `INSERT INTO observation (provider_id, sync_run_id, entity_type, entity_id, data_mode,
           confidence, license_status, observed_at, fetched_at, raw_hash)
         VALUES (@providerId, @syncRunId, @entityType, @entityId, @dataMode, @confidence,
           @licenseStatus, @observedAt, @fetchedAt, @rawHash)`,
      )
      .run({ syncRunId: null, observedAt: null, rawHash: null, ...input });
    return Number(result.lastInsertRowid);
  }

  /** 建立外部 ID → 內部 ID 映射；同一外部 ID 不可改指向其他內部 ID。 */
  linkExternalId(
    providerId: string,
    entityType: string,
    externalId: string,
    internalId: string,
  ): void {
    const existing = this.resolveExternalId(providerId, entityType, externalId);
    if (existing !== null && existing !== internalId) {
      throw new Error(
        `External id ${providerId}/${entityType}/${externalId} already maps to ${existing}`,
      );
    }
    this.db
      .prepare(
        `INSERT OR IGNORE INTO external_identity (provider_id, entity_type, external_id, internal_id)
         VALUES (?, ?, ?, ?)`,
      )
      .run(providerId, entityType, externalId, internalId);
  }

  resolveExternalId(providerId: string, entityType: string, externalId: string): string | null {
    const row = this.db
      .prepare(
        `SELECT internal_id FROM external_identity
         WHERE provider_id = ? AND entity_type = ? AND external_id = ?`,
      )
      .get(providerId, entityType, externalId) as { internal_id: string } | undefined;
    return row?.internal_id ?? null;
  }

  recordManualEdit(input: ManualEditInput): number {
    if (!input.reason.trim()) throw new Error("Manual edit requires a reason");
    const result = this.db
      .prepare(
        `INSERT INTO manual_edit (entity_type, entity_id, field, before_json, after_json, reason, edited_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.entityType,
        input.entityId,
        input.field,
        JSON.stringify(input.before ?? null),
        JSON.stringify(input.after ?? null),
        input.reason,
        this.now().toISOString(),
      );
    return Number(result.lastInsertRowid);
  }

  manualEdits(entityType: string, entityId: string) {
    return (
      this.db
        .prepare(
          `SELECT field, before_json, after_json, reason, edited_at FROM manual_edit
           WHERE entity_type = ? AND entity_id = ? ORDER BY edited_at, id`,
        )
        .all(entityType, entityId) as Array<{
        field: string;
        before_json: string;
        after_json: string;
        reason: string;
        edited_at: string;
      }>
    ).map((r) => ({
      field: r.field,
      before: JSON.parse(r.before_json) as unknown,
      after: JSON.parse(r.after_json) as unknown,
      reason: r.reason,
      editedAt: r.edited_at,
    }));
  }
}
