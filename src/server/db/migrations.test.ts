import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { currentSchemaVersion, migrate, MIGRATIONS, type Migration } from "./migrations";

const fixedNow = () => new Date("2026-11-02T00:00:00.000Z");

describe("migrate", () => {
  it("applies all migrations to an empty database", () => {
    const db = new Database(":memory:");
    const applied = migrate(db, MIGRATIONS, fixedNow);
    expect(applied).toEqual(MIGRATIONS.map((m) => m.version));
    expect(currentSchemaVersion(db)).toBe(Math.max(...MIGRATIONS.map((m) => m.version)));
  });

  it("is idempotent", () => {
    const db = new Database(":memory:");
    migrate(db, MIGRATIONS, fixedNow);
    expect(migrate(db, MIGRATIONS, fixedNow)).toEqual([]);
  });

  it("applies migrations in version order regardless of declaration order", () => {
    const db = new Database(":memory:");
    const outOfOrder: Migration[] = [
      { version: 2, name: "b", sql: "ALTER TABLE t ADD COLUMN b TEXT;" },
      { version: 1, name: "a", sql: "CREATE TABLE t (a TEXT);" },
    ];
    expect(migrate(db, outOfOrder, fixedNow)).toEqual([1, 2]);
  });

  it("rolls back a failing migration and keeps earlier ones", () => {
    const db = new Database(":memory:");
    const migrations: Migration[] = [
      { version: 1, name: "ok", sql: "CREATE TABLE ok (id INTEGER);" },
      { version: 2, name: "broken", sql: "CREATE TABLE half (id INTEGER); NOT VALID SQL;" },
    ];
    expect(() => migrate(db, migrations, fixedNow)).toThrow();
    expect(currentSchemaVersion(db)).toBe(1);
    const half = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'half'")
      .get();
    expect(half).toBeUndefined();
  });

  it("rejects duplicate versions", () => {
    const db = new Database(":memory:");
    const duplicated: Migration[] = [
      { version: 1, name: "a", sql: "CREATE TABLE a (id INTEGER);" },
      { version: 1, name: "b", sql: "CREATE TABLE b (id INTEGER);" },
    ];
    expect(() => migrate(db, duplicated, fixedNow)).toThrow("Duplicate migration version");
  });
});
