import os from "node:os";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { syncStaff } from "./staff-sync";
import { TeamService } from "./team-service";

let db: Database.Database;
const now = () => new Date("2026-11-02T12:00:00Z");
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

/** 測試的職稱對照寫到暫存檔，不碰 data/staff-titles.json。 */
const titlesTmp = path.join(os.tmpdir(), `staff-titles-test-${process.pid}.json`);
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
    expect(p.standings?.label).toBe("Worlds");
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
        kda: { kills: 3, deaths: 2, assists: 5, games: 1, ratio: 4 },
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

describe("TeamService post-game stats (H-10)", () => {
  it("averages objectives and first-objective rates over games with team stats", () => {
    const p = new TeamService(db, now, "zh_TW").profile("scm")!;
    // demo：SCM 只有 worlds-sf1 第 1 局有隊伍數據（勝）。
    expect(p.objectives.games).toBe(1);
    expect(p.objectives.towers).toEqual({ value: 8, games: 1 });
    expect(p.objectives.firstTower).toEqual({ wins: 1, games: 1, rate: 1 });
    expect(p.objectives.firstBlood).toEqual({ wins: 0, games: 1, rate: 0 });
    const hbl = new TeamService(db, now, "zh_TW").profile("hbl")!;
    expect(hbl.objectives.dragons.value).toBe(2);
  });

  it("filters by tournament split and lists every player who played", () => {
    const svc = new TeamService(db, now, "zh_TW");
    const all = svc.profile("scm")!;
    expect(all.tournament).toBeNull();
    expect(all.tournaments.map((t) => [t.key, t.label, t.wins, t.games])).toEqual([
      ["worlds~2026", "Worlds", 3, 4],
    ]);
    const worlds = svc.profile("scm", "worlds~2026")!;
    expect(worlds.tournament?.key).toBe("worlds~2026");
    expect(worlds.record).toEqual(all.record);
    // 找不到的分段視為全部，不回空資料。
    expect(svc.profile("scm", "lck~2026~Nope")!.tournament).toBeNull();
    expect(worlds.players.map((p) => p.role)).toEqual(["top", "jungle", "mid", "bot", "support"]);
    expect(worlds.players.every((p) => p.games > 0)).toBe(true);
    // 勝率、參團率、傷害佔比都是 0–1 的比例；參團率由同局本隊總擊殺當分母，不會超過 1。
    for (const pl of worlds.players) {
      expect(pl.winRate).not.toBeNull();
      for (const v of [pl.winRate, pl.killParticipation, pl.damageShare])
        if (v !== null) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
    }
    // 選定分段時名單來自該分段實際出場的選手，場次只算該分段。
    expect(worlds.roster.filter((r) => r.status === "starter").map((r) => r.role)).toEqual([
      "top",
      "jungle",
      "mid",
      "bot",
      "support",
    ]);
    expect(worlds.roster.every((r) => r.status === "coach" || r.games > 0)).toBe(true);
    // 首塔勝率：拿到首塔的 1 局都贏。
    expect(worlds.objectives.firstTowerWin).toEqual({ wins: 1, games: 1, rate: 1 });
  });

  it("returns empty averages (not zero) for teams without stats", () => {
    db.prepare("DELETE FROM game_team_stat").run();
    const p = new TeamService(db, now, "zh_TW").profile("jdp")!;
    expect(p.objectives.games).toBe(0);
    expect(p.objectives.towers).toEqual({ value: null, games: 0 });
    expect(p.objectives.firstTower.rate).toBeNull();
  });

  it("computes roster and player KDA and per-minute averages", () => {
    const service = new TeamService(db, now, "zh_TW");
    const mid = service.profile("scm")!.roster.find((r) => r.role === "mid")!;
    expect(mid.kda).toEqual({ kills: 6, deaths: 1, assists: 7, games: 1, ratio: 13 });
    const p = service.player(mid.playerId)!;
    expect(p.kda.ratio).toBe(13);
    expect(p.recentGames[0]).toMatchObject({ kills: 6, deaths: 1, assists: 7 });
    // 32 分鐘、288 補刀。
    expect(p.averages.csPerMin.value).toBeCloseTo(288 / 32);
    expect(p.averages.visionScore).toEqual({ value: 30, games: 1 });
  });
});

describe("roster memberships", () => {
  const entry = (startDate: string) => ({
    teamId: "scm",
    playerId: "scm-arc",
    role: "top" as const,
    startDate,
    endDate: null,
  });

  it("does not add another open membership for the same team, player and role", () => {
    const repo = new EsportsRepository(db);
    repo.upsertRosterEntry(entry("2026-06-28"));
    repo.upsertRosterEntry(entry("2025-12-01"));
    const rows = db
      .prepare(
        "SELECT start_date FROM roster_membership WHERE team_id = 'scm' AND player_id = 'scm-arc'",
      )
      .all() as Array<{ start_date: string }>;
    expect(rows.map((r) => r.start_date)).toEqual(["2025-12-01"]);
  });

  it("lists each player once even if older imports left duplicate memberships", () => {
    db.prepare(
      "INSERT INTO roster_membership (team_id, player_id, role, start_date) VALUES ('scm', 'scm-arc', 'top', '2026-06-28')",
    ).run();
    const roster = new EsportsRepository(db).roster("scm", "2026-11-02");
    expect(roster.filter((r) => r.playerId === "scm-arc")).toHaveLength(1);
    expect(roster.find((r) => r.playerId === "scm-arc")?.startDate).toBe("2026-01-01");
  });
});

describe("roster status and coaches", () => {
  it("marks the most-played player per role as starter and the rest as subs", () => {
    // scm-arc 是上路先發；加一位沒有出場紀錄的上路替補。
    db.prepare("INSERT INTO player (id, handle) VALUES ('scm-sub', 'SubTop')").run();
    new EsportsRepository(db).upsertRosterEntry({
      teamId: "scm",
      playerId: "scm-sub",
      role: "top",
      startDate: "2026-01-01",
      endDate: null,
    });
    const roster = new TeamService(db, now, "zh_TW").profile("scm")!.roster;
    expect(roster.find((r) => r.playerId === "scm-arc")?.status).toBe("starter");
    expect(roster.find((r) => r.playerId === "scm-sub")?.status).toBe("sub");
  });

  it("syncs active coaches from Leaguepedia once", async () => {
    db.prepare(
      "INSERT INTO source_provider (id, name, kind, license_status) VALUES ('leaguepedia', 'Leaguepedia', 'third_party', 'review-required') ON CONFLICT DO NOTHING",
    ).run();
    db.prepare(
      "INSERT INTO external_identity (provider_id, entity_type, external_id, internal_id) VALUES ('leaguepedia', 'team', 'lp:team:Scarlet Monarchs', 'scm')",
    ).run();
    const client = {
      query: async () => [
        {
          ID: "Coachy",
          OverviewPage: "Coachy",
          Team: "Scarlet Monarchs",
          Role: "Coach",
          IsRetired: "0",
        },
        { ID: "Old", OverviewPage: "Old", Team: "Scarlet Monarchs", Role: "Coach", IsRetired: "1" },
      ],
    } as unknown as LeaguepediaClient;
    const first = await syncStaff({ db, client, today: "2026-11-01", titlesFile: titlesTmp });
    expect(first).toMatchObject({ coaches: 1, added: 1 });
    expect(
      (await syncStaff({ db, client, today: "2026-11-02", titlesFile: titlesTmp })).added,
    ).toBe(0);
    const roster = new TeamService(db, now, "zh_TW").profile("scm")!.roster;
    expect(roster.filter((r) => r.status === "coach").map((r) => r.player.handle)).toEqual([
      "Coachy",
    ]);
  });
});
