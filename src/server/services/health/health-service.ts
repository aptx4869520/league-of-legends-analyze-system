import type Database from "better-sqlite3";
import { getDatabase } from "@/server/db/client";
import { currentSchemaVersion, MIGRATIONS } from "@/server/db/migrations";

export interface DatabaseHealth {
  ok: boolean;
  schemaVersion: number | null;
  expectedSchemaVersion: number;
  sqliteVersion: string | null;
  error: string | null;
}

export interface HealthReport {
  status: "ok" | "degraded";
  checkedAt: string;
  database: DatabaseHealth;
}

const EXPECTED_SCHEMA_VERSION = Math.max(0, ...MIGRATIONS.map((m) => m.version));

/**
 * 檢查資料庫是否可用且 schema 為最新。
 * `openDb` 以函式注入，讓開啟失敗也能被回報為 degraded 而不是拋出例外。
 */
export function checkHealth(
  openDb: () => Database.Database,
  now: () => Date = () => new Date(),
): HealthReport {
  const checkedAt = now().toISOString();
  try {
    const db = openDb();
    const { version } = db.prepare("SELECT sqlite_version() AS version").get() as {
      version: string;
    };
    const schemaVersion = currentSchemaVersion(db);
    const ok = schemaVersion === EXPECTED_SCHEMA_VERSION;
    return {
      status: ok ? "ok" : "degraded",
      checkedAt,
      database: {
        ok,
        schemaVersion,
        expectedSchemaVersion: EXPECTED_SCHEMA_VERSION,
        sqliteVersion: version,
        error: ok ? null : "Schema version mismatch",
      },
    };
  } catch (error) {
    return {
      status: "degraded",
      checkedAt,
      database: {
        ok: false,
        schemaVersion: null,
        expectedSchemaVersion: EXPECTED_SCHEMA_VERSION,
        sqliteVersion: null,
        error: error instanceof Error ? error.message : "Unknown database error",
      },
    };
  }
}

/** UI 與 route 使用的入口：以應用程式資料庫產生健康報告。 */
export function getHealthReport(): HealthReport {
  return checkHealth(getDatabase);
}
