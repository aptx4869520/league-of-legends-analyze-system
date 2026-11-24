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
    expect(list.map((c) => c.competition.id)).toEqual(["worlds", "lck", "lpl"]);
    const worlds = list.find((c) => c.competition.id === "worlds")!;
    expect(worlds.years).toEqual([2026]);
    expect(worlds.seriesCount).toBe(3);
    expect(worlds.completedCount).toBe(1);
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

describe("CompetitionService.playerYearRanking", () => {
  it("ranks a player against same-role peers across the whole year", () => {
    const r = service().playerYearRanking("scm-cinder")!;
    expect(r.role).toBe("mid");
    expect(r.games).toBeGreaterThan(0);
    expect(r.peers).toBeGreaterThanOrEqual(1);
    expect(r.axes.map((a) => a.key)).toContain("gpm");
    for (const a of r.axes) if (a.rank !== null) expect(a.rank).toBeLessThanOrEqual(a.total);
  });

  it("表現列表比雷達多，雷達是列表的子集", () => {
    const r = service().playerYearRanking("scm-cinder")!;
    const keys = r.metrics.map((a) => a.key);
    expect(r.axes.length).toBe(8);
    expect(r.axes.map((a) => a.key)).not.toContain("kp");
    expect(keys).toContain("kp");
    expect(keys.length).toBeGreaterThanOrEqual(11);
    for (const a of r.axes) expect(keys).toContain(a.key);
  });

  it("死亡數越少名次越前，但顯示正數", () => {
    const deaths = service()
      .playerYearRanking("scm-cinder")!
      .metrics.find((a) => a.key === "deaths")!;
    expect(deaths.display).not.toContain("-");
  });

  it("returns null for players without games", () => {
    expect(service().playerYearRanking("nobody")).toBeNull();
  });
});

describe("CompetitionService.playerRadar", () => {
  it("compares a player with same-role peers in their main competition", () => {
    const r = service().playerRadar("scm-cinder")!;
    expect(r.competition.id).toBe("worlds");
    expect(r.role).toBe("mid");
    expect(r.axes.map((a) => a.key)).toEqual([
      "kda",
      "csm",
      "gpm",
      "dpm",
      "vspm",
      "csd15",
      "xpd15",
      "gd15",
    ]);
    for (const a of r.axes) {
      if (a.percentile !== null) {
        expect(a.percentile).toBeGreaterThan(0);
        expect(a.percentile).toBeLessThanOrEqual(1);
      }
    }
    expect(r.peers).toBeGreaterThanOrEqual(1);
  });

  it("returns null for players without games", () => {
    expect(service().playerRadar("nobody")).toBeNull();
  });
});
