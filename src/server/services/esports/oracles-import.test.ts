import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { applyOraclePreview, previewOracleCsv } from "./oracles-import";

const sample = readFileSync(
  path.join(process.cwd(), "data/fixtures/oracles-elixir/synthetic-sample.csv"),
  "utf8",
);

describe("previewOracleCsv end to end", () => {
  let db: Database.Database;
  beforeEach(async () => {
    db = openDatabase(":memory:");
    await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
    const demo = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
    applyImport(db, previewImport(db, parseImportFile(demo).bundle!, "esports-fixture"));
  });

  it("merges into the canonical competitions and writes historical games", () => {
    const { convert, preview } = previewOracleCsv(db, sample, { locale: "zh_TW" });
    expect(convert.warnings.join("\n")).toMatch(/Wukong/);
    expect(preview!.ok).toBe(true);
    expect(preview!.counts.competition).toEqual({ create: 0, update: 0, unchanged: 2 });
    applyOraclePreview(db, preview!);

    const repo = new EsportsRepository(db);
    expect(repo.competitions().map((c) => c.id)).toEqual(["lck", "lpl", "worlds"]);
    const lck = repo.listSeries({ competitionIds: ["lck"], finished: true });
    expect(lck.map((s) => [s.team1?.name, s.team1Score, s.team2Score, s.dataMode])).toEqual([
      ["Northwind Ravens", 2, 1, "historical"],
    ]);
    const g1 = repo.games(lck[0].id)[0];
    expect(repo.participants(g1.id).find((p) => p.handle === "Ash")?.championId).toBe("64");
    const ash = repo.participants(g1.id).find((p) => p.handle === "Ash")!;
    expect(ash.stats).toMatchObject({ kills: 2, deaths: 1, assists: 3, cs: 270 });
    const teamStats = repo.teamStats(g1.id);
    expect(teamStats).toHaveLength(2);
    expect(teamStats.find((t) => t.towers === 9)?.firstTower).toBe(true);
    expect(previewOracleCsv(db, sample, { locale: "zh_TW" }).preview!.counts.game).toEqual({
      create: 0,
      update: 0,
      unchanged: 6,
    });
  });
});
