import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import type { ImportBundle } from "@/lib/esports/import-schema";
import { applyImport, parseImportFile, previewImport } from "./import-service";

const demoText = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
const demo = () => parseImportFile(demoText).bundle!;

let db: Database.Database;
beforeEach(() => {
  db = openDatabase(":memory:");
});

const minimal = (overrides: Partial<ImportBundle> = {}): ImportBundle => ({
  dataMode: "manual",
  competitions: [{ externalId: "lck", name: "LCK", code: "LCK", kind: "league" }],
  teams: [
    { externalId: "a", name: "Alpha", code: "ALP", aliases: [] },
    { externalId: "b", name: "Bravo", code: "BRV", aliases: [] },
  ],
  players: [],
  rosters: [],
  series: [],
  ...overrides,
});

describe("parseImportFile", () => {
  it("parses the demo fixture", () => {
    expect(parseImportFile(demoText).errors).toEqual([]);
  });

  it("reports invalid JSON and schema errors with paths", () => {
    expect(parseImportFile("{").errors[0].path).toBe("(file)");
    const bad = parseImportFile(JSON.stringify({ dataMode: "live", teams: [{ externalId: "x" }] }));
    expect(bad.bundle).toBeNull();
    expect(bad.errors.map((e) => e.path)).toEqual(
      expect.arrayContaining(["dataMode", "teams.0.name", "teams.0.code"]),
    );
  });
});

describe("previewImport (AC-08)", () => {
  it("does not write anything", () => {
    const preview = previewImport(db, demo(), "esports-fixture");
    expect(preview.ok).toBe(true);
    expect(preview.counts.series.create).toBe(5);
    expect(new EsportsRepository(db).teams()).toEqual([]);
  });

  it("is idempotent after applying", () => {
    applyImport(db, previewImport(db, demo(), "esports-fixture"));
    const again = previewImport(db, demo(), "esports-fixture");
    for (const c of Object.values(again.counts)) expect(c.create + c.update).toBe(0);
  });

  it("detects updates", () => {
    applyImport(db, previewImport(db, minimal()));
    const changed = minimal({
      teams: [
        { externalId: "a", name: "Alpha Esports", code: "ALP", aliases: [] },
        { externalId: "b", name: "Bravo", code: "BRV", aliases: [] },
      ],
    });
    expect(previewImport(db, changed).counts.team).toEqual({ create: 0, update: 1, unchanged: 1 });
  });

  it("flags duplicates, unknown references, formulas and impossible results", () => {
    const preview = previewImport(
      db,
      minimal({
        teams: [
          { externalId: "a", name: "=HYPERLINK(1)", code: "ALP", aliases: [] },
          { externalId: "a", name: "Dup", code: "DUP", aliases: [] },
        ],
        series: [
          {
            externalId: "s1",
            competition: "lck",
            scheduledAt: "2026-11-04T08:00:00+00:00",
            bestOf: 3,
            team1: "a",
            team2: "zzz",
            team1Score: 3,
            status: "completed",
            games: [
              {
                ordinal: 4,
                status: "completed",
                blue: "a",
                red: "a",
                winner: "zzz",
                participants: [],
              },
            ],
          },
        ],
      }),
    );
    expect(preview.ok).toBe(false);
    expect(preview.plan).toBeNull();
    const messages = preview.errors.map((e) => `${e.path}: ${e.message}`).join("\n");
    expect(messages).toMatch(/teams\.0\.name: 疑似試算表公式/);
    expect(messages).toMatch(/teams\.1\.externalId: 重複的 externalId/);
    expect(messages).toMatch(/series\.0\.team2: 找不到 team：zzz/);
    expect(messages).toMatch(/BO3 比分不可超過 2/);
    expect(messages).toMatch(/BO3 沒有第 4 局/);
  });

  it("refuses to apply a preview with errors", () => {
    const preview = previewImport(
      db,
      minimal({
        teams: [],
        series: [
          {
            externalId: "s",
            competition: "nope",
            scheduledAt: "2026-11-04T08:00:00+00:00",
            bestOf: 1,
            status: "scheduled",
            games: [],
          },
        ],
      }),
    );
    expect(() => applyImport(db, preview)).toThrow(/預覽有錯誤/);
  });
});

describe("applyImport", () => {
  it("writes series, games, rosters and maps external ids", () => {
    applyImport(db, previewImport(db, demo(), "esports-fixture"));
    const repo = new EsportsRepository(db);
    const sf1 = repo.series("worlds-sf1")!;
    expect(sf1).toMatchObject({
      team1Id: "scm",
      team1Score: 3,
      team2Score: 1,
      dataMode: "simulated",
    });
    expect(repo.games("worlds-sf1").map((g) => g.winnerTeamId)).toEqual([
      "scm",
      "hbl",
      "scm",
      "scm",
    ]);
    expect(repo.participants("worlds-sf1-g1")).toHaveLength(10);
    expect(repo.roster("scm", "2026-11-02").map((r) => r.player.handle)).toEqual([
      "Arc",
      "Briar",
      "Cinder",
      "Dune",
      "Ember",
    ]);
    expect(repo.searchTeams("鳳凰").map((t) => t.code)).toEqual(["JDP"]);
  });

  it("keeps ids stable when another provider uses the same external id", () => {
    applyImport(db, previewImport(db, minimal(), "source-a"));
    const second = previewImport(db, minimal(), "source-b");
    expect(second.plan!.teams.map((t) => t.id)).toEqual(["a-2", "b-2"]);
  });
});
