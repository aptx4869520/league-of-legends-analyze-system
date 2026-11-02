import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { TeamService } from "./team-service";

let db: Database.Database;
const now = () => new Date("2026-11-02T12:00:00Z");
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

describe("TeamService.profile", () => {
  it("computes game record, side win rates and average length with sample sizes", () => {
    const p = new TeamService(db, now, "zh_TW").profile("scm")!;
    expect(p.record).toEqual({ wins: 3, losses: 1, games: 4, rate: 0.75 });
    expect(p.blueSide).toEqual({ wins: 2, games: 2, rate: 1 });
    expect(p.redSide).toEqual({ wins: 1, games: 2, rate: 0.5 });
    expect(p.avgGameMinutes.games).toBe(4);
    expect(p.avgGameMinutes.value).toBeCloseTo((32 + 33 + 29 + 36) / 4);
  });

  it("lists roster in role order with games played", () => {
    const p = new TeamService(db, now, "zh_TW").profile("scm")!;
    expect(p.roster.map((r) => [r.role, r.player.handle, r.games])).toEqual([
      ["top", "Arc", 1],
      ["jungle", "Briar", 1],
      ["mid", "Cinder", 1],
      ["bot", "Dune", 1],
      ["support", "Ember", 1],
    ]);
  });

  it("finds the next series and recent results", () => {
    const p = new TeamService(db, now, "zh_TW").profile("scm")!;
    expect(p.upcoming?.id).toBe("lck-r1-scm-bst");
    expect(p.recent.map((r) => [r.series.id, r.result, r.opponent?.code])).toEqual([
      ["worlds-sf1", "W", "HBL"],
    ]);
    // 下一場是 LCK，但積分榜應取最近已結束系列賽的賽事（Worlds）。
    expect(p.standings?.competitionCode).toBe("Worlds");
    expect(p.standings?.rows.map((r) => r.team.code)).toEqual(["SCM", "HBL"]);
  });

  it("returns null rates instead of 0% when there are no games", () => {
    const p = new TeamService(db, now, "zh_TW").profile("jdp")!;
    expect(p.record.games).toBe(1);
    const empty = new TeamService(db, now, "zh_TW");
    db.exec("INSERT INTO team (id, name, code) VALUES ('new', 'New Team', 'NEW')");
    expect(empty.profile("new")!.record).toEqual({ wins: 0, losses: 0, games: 0, rate: null });
    expect(empty.profile("new")!.avgGameMinutes).toEqual({ value: null, games: 0 });
  });
});

describe("TeamService.player", () => {
  it("builds a champion pool from completed games", () => {
    const p = new TeamService(db, now, "zh_TW").player("scm-arc")!;
    expect(p.team?.code).toBe("SCM");
    expect(p.role).toBe("top");
    expect(p.record).toEqual({ wins: 1, games: 1, rate: 1 });
    expect(p.champions).toEqual([
      {
        championId: "64",
        name: "李星",
        slug: "LeeSin",
        image: expect.stringMatching(/\/img\/champion\/LeeSin\.png$/),
        wins: 1,
        games: 1,
        rate: 1,
      },
    ]);
  });

  it("returns null for unknown ids", () => {
    const s = new TeamService(db, now, "zh_TW");
    expect(s.profile("nope")).toBeNull();
    expect(s.player("nope")).toBeNull();
  });
});

describe("TeamService history views", () => {
  it("aggregates game record per competition", () => {
    const p = new TeamService(db, now, "zh_TW").profile("scm")!;
    expect(p.competitions.map((c) => [c.competition.code, c.wins, c.games])).toEqual([
      ["Worlds", 3, 4],
    ]);
  });

  it("computes head-to-head from both perspectives and excludes later series", () => {
    const service = new TeamService(db, now, "zh_TW");
    const h = service.headToHead("scm", "hbl");
    expect(h.series).toEqual({ team1: 1, team2: 0 });
    expect(h.games).toEqual({ team1: 3, team2: 1 });
    expect(service.headToHead("hbl", "scm").games).toEqual({ team1: 1, team2: 3 });
    // 只看比賽開始前，避免洩漏該場結果。
    expect(service.headToHead("scm", "hbl", "2026-11-01T09:00:00+00:00").meetings).toEqual([]);
  });

  it("returns recent form with scores from the team's perspective", () => {
    const form = new TeamService(db, now, "zh_TW").form("hbl");
    expect(form.map((f) => [f.result, f.score, f.opponent?.code])).toEqual([["L", [1, 3], "SCM"]]);
  });

  it("lists a player's recent games with champion, opponent and duration", () => {
    const service = new TeamService(db, now, "zh_TW");
    const mid = service.profile("scm")!.roster.find((r) => r.role === "mid")!;
    const p = service.player(mid.playerId)!;
    expect(p.recentGames).toHaveLength(1);
    expect(p.recentGames[0]).toMatchObject({ result: "W", minutes: 32, ordinal: 1 });
    expect(p.recentGames[0].opponent?.code).toBe("HBL");
    expect(p.competitions.map((c) => [c.competition.code, c.teamCode, c.wins, c.games])).toEqual([
      ["Worlds", "SCM", 1, 1],
    ]);
  });
});
