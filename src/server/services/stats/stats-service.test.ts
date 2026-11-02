import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { DraftService } from "@/server/services/draft/draft-service";
import {
  applyImport,
  parseImportFile,
  previewImport,
} from "@/server/services/esports/import-service";
import { StatsService } from "./stats-service";

let db: Database.Database;
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

describe("StatsService.championStats", () => {
  it("counts picks and wins from completed games with participants", () => {
    // demo：worlds-sf1 第 1 局（SCM 藍方勝）與 worlds-sf2 第 1 局（BST 藍方勝）有藍方 4 位英雄。
    const r = new StatsService(db).championStats();
    expect(r.games).toBe(2);
    const lee = r.champions.find((c) => c.championId === "64")!;
    expect(lee).toMatchObject({ picks: 2, wins: 2, pickRate: 1, presence: 1, bans: 0 });
    expect(lee.winRate).toMatchObject({ rate: 1, n: 2, sufficient: false });
    expect(lee.roles).toEqual([{ role: "top", picks: 2 }]);
  });

  it("filters by competition and patch prefix", () => {
    const s = new StatsService(db);
    expect(s.championStats({ competitionIds: ["lck"] }).games).toBe(0);
    expect(s.championStats({ patch: "16.21" }).games).toBe(2);
    expect(s.championStats({ patch: "16.20" }).games).toBe(0);
  });

  it("counts bans from draft board records with their own denominator", () => {
    // 為已結束的 worlds-sf1 第 2 局補 BP：藍方禁 103。
    new DraftService(db, () => new Date("2026-11-02T12:00:00Z"), "zh_TW").act(
      "worlds-sf1-g2",
      "103",
    );
    const r = new StatsService(db).championStats();
    expect(r.gamesWithBans).toBe(1);
    const ahri = r.champions.find((c) => c.championId === "103")!;
    expect(ahri).toMatchObject({ bans: 1, banRate: 1 });
  });
});
