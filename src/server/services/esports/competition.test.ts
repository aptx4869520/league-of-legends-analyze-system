import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { CompetitionService } from "./competition-service";
import { applyImport, parseImportFile, previewImport } from "./import-service";

let db: Database.Database;
const now = () => new Date("2026-11-02T12:00:00Z");
const service = () => new CompetitionService(db, now, "zh_TW");

beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

describe("CompetitionService.list", () => {
  it("lists supported competitions in config order with years and ongoing flag", () => {
    const list = service().list();
    expect(list.map((c) => c.competition.id)).toEqual(["lck", "lpl", "worlds"]);
    const worlds = list.find((c) => c.competition.id === "worlds")!;
    expect(worlds.years).toEqual([2026]);
    expect(worlds.seriesCount).toBe(3);
    expect(worlds.ongoing).toBe(true);
  });
});

describe("CompetitionService.detail", () => {
  it("returns null for unknown competitions and falls back to the latest year", () => {
    expect(service().detail("nope")).toBeNull();
    expect(service().detail("worlds", 1999)!.year).toBe(2026);
  });

  it("groups participants by stage and splits upcoming from results", () => {
    const d = service().detail("worlds")!;
    expect(d.stages.map((s) => [s.stage, s.teams.map((t) => t.code)])).toEqual([
      ["SF", ["BST", "HBL", "JDP", "SCM"]],
      ["Final", []],
    ]);
    expect(d.results.map((s) => s.id)).toEqual(["worlds-sf1"]);
    expect(d.upcoming.map((s) => s.id)).toEqual(["worlds-sf2", "worlds-final"]);
    expect(d.standings.map((r) => [r.team.code, r.wins, r.losses])).toEqual([
      ["SCM", 1, 0],
      ["HBL", 0, 1],
    ]);
  });

  it("computes player stats including kill participation from team kills", () => {
    const d = service().detail("worlds")!;
    const cinder = d.players.find((p) => p.handle === "Cinder")!;
    expect(cinder).toMatchObject({ games: 1, wins: 1, role: "mid" });
    expect(cinder.kda.ratio).toBe(13);
    // SCM 第 1 局隊伍擊殺 21：(6 + 7) / 21。
    expect(cinder.killParticipation.value).toBeCloseTo(13 / 21);
    expect(cinder.csPerMin.value).toBeCloseTo(288 / 32);
    expect(cinder.champions.map((c) => c.slug)).toEqual(["Ashe"]);
    // 沒有賽後數據的局只計勝敗，數據平均不受影響。
    const arc = d.players.find((p) => p.handle === "Arc")!;
    expect(arc.games).toBe(1);
  });

  it("computes team stats and leaves unknown objective data empty", () => {
    const d = service().detail("worlds")!;
    const scm = d.teams.find((t) => t.team.code === "SCM")!;
    expect(scm.games).toBe(4);
    expect(scm.wins).toBe(3);
    expect(scm.firstTower).toEqual({ wins: 1, games: 1, rate: 1 });
    expect(scm.dragons).toEqual({ value: 3, games: 1 });
    expect(scm.gameMinutes.games).toBe(4);
  });

  it("aggregates champion picks with distinct player counts", () => {
    const d = service().detail("worlds")!;
    const ashe = d.champions.find((c) => c.champion.slug === "Ashe")!;
    expect(ashe.picks).toBe(2);
    expect(ashe.players).toBe(2);
    expect(ashe.roles).toEqual(["mid"]);
  });
});
