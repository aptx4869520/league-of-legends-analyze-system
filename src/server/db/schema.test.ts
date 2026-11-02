import { describe, expect, it } from "vitest";
import { openDatabase } from "./client";

function seed() {
  const db = openDatabase(":memory:");
  db.exec(`
    INSERT INTO source_provider VALUES ('fixture', 'Fixture', 'fixture', 'approved', NULL, NULL);
    INSERT INTO competition VALUES ('worlds', 'World Championship', 'Worlds', 'international', NULL, '2026');
    INSERT INTO team (id, name, code) VALUES ('t1', 'T1', 'T1'), ('gen', 'Gen.G', 'GEN');
    INSERT INTO series VALUES ('s1', 'worlds', 'QF', '2026-11-05T10:00:00Z', 5, 't1', 'gen', NULL, NULL, 'scheduled', 'simulated');
    INSERT INTO game (id, series_id, ordinal, status, data_mode) VALUES ('g1', 's1', 1, 'scheduled', 'simulated');
  `);
  return db;
}

describe("core schema constraints", () => {
  it("allows only one active patch per locale", () => {
    const db = seed();
    db.exec(`INSERT INTO patch VALUES ('16.20.1', 'zh_TW', 'fixture', 'h1', 'x', 1)`);
    db.exec(`INSERT INTO patch VALUES ('16.21.1', 'en_US', 'fixture', 'h2', 'x', 1)`);
    expect(() =>
      db.exec(`INSERT INTO patch VALUES ('16.21.1', 'zh_TW', 'fixture', 'h3', 'x', 1)`),
    ).toThrow(/UNIQUE/);
  });

  it("keeps game ordinals unique within a series", () => {
    const db = seed();
    expect(() =>
      db.exec(
        `INSERT INTO game (id, series_id, ordinal, status, data_mode) VALUES ('g2', 's1', 1, 'scheduled', 'manual')`,
      ),
    ).toThrow(/UNIQUE/);
  });

  it("deduplicates game events by client event id", () => {
    const db = seed();
    const insert = db.prepare(
      `INSERT INTO game_event (game_id, client_event_id, type, payload_json, observed_at, provider_id, data_mode)
       VALUES ('g1', 'c-1', 'kill', '{}', 'x', 'fixture', 'manual')`,
    );
    insert.run();
    expect(() => insert.run()).toThrow(/UNIQUE/);
  });

  it("enforces foreign keys", () => {
    const db = seed();
    expect(() =>
      db.exec(
        `INSERT INTO game (id, series_id, ordinal, status, data_mode) VALUES ('g9', 'missing', 1, 'scheduled', 'manual')`,
      ),
    ).toThrow(/FOREIGN KEY/);
  });

  it("rejects invalid best-of values", () => {
    const db = seed();
    expect(() =>
      db.exec(
        `INSERT INTO series VALUES ('s2', 'worlds', NULL, 'x', 2, NULL, NULL, NULL, NULL, 'scheduled', 'manual')`,
      ),
    ).toThrow(/CHECK/);
  });
});
