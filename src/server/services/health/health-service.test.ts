import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { checkHealth } from "./health-service";

const fixedNow = () => new Date("2026-11-02T00:00:00.000Z");

describe("checkHealth", () => {
  it("reports ok for a migrated database", () => {
    const db = openDatabase(":memory:");
    const report = checkHealth(() => db, fixedNow);
    expect(report.status).toBe("ok");
    expect(report.checkedAt).toBe("2026-11-02T00:00:00.000Z");
    expect(report.database.ok).toBe(true);
    expect(report.database.schemaVersion).toBe(report.database.expectedSchemaVersion);
    expect(report.database.sqliteVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("reports degraded when the schema is behind", () => {
    const db = new Database(":memory:");
    db.exec(
      "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);",
    );
    const report = checkHealth(() => db, fixedNow);
    expect(report.status).toBe("degraded");
    expect(report.database.schemaVersion).toBe(0);
    expect(report.database.error).toBe("Schema version mismatch");
  });

  it("reports degraded instead of throwing when the database cannot open", () => {
    const report = checkHealth(() => {
      throw new Error("disk unavailable");
    }, fixedNow);
    expect(report.status).toBe("degraded");
    expect(report.database.ok).toBe(false);
    expect(report.database.schemaVersion).toBeNull();
    expect(report.database.error).toBe("disk unavailable");
  });
});
