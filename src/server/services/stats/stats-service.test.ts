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

  it("uses imported team bans when a game has no draft board record, never double counting", () => {
    const setBans = (gameId: string, teamId: string, bans: string[]) =>
      db
        .prepare(
          "INSERT INTO game_team_stat (game_id, team_id, bans_json) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET bans_json = excluded.bans_json",
        )
        .run(gameId, teamId, JSON.stringify(bans));
    setBans("worlds-sf1-g1", "scm", ["103", "22"]);
    setBans("worlds-sf1-g2", "scm", ["81"]);
    // worlds-sf1-g2 另有 BP 看板紀錄（禁 103）：該局以看板為準，匯入的 81 不計。
    new DraftService(db, () => new Date("2026-11-02T12:00:00Z"), "zh_TW").act(
      "worlds-sf1-g2",
      "103",
    );
    const r = new StatsService(db).championStats();
    expect(r.gamesWithBans).toBe(2);
    expect(r.champions.find((c) => c.championId === "103")).toMatchObject({ bans: 2 });
    expect(r.champions.find((c) => c.championId === "81")?.bans ?? 0).toBe(0);
  });
});

describe("StatsService matchups and items", () => {
  it("counts same-role opponents from the champion's side", () => {
    // worlds-sf1-g1：藍方 SCM 上路李星（64）勝；把紅方上路設成艾希（22）。
    db.prepare(
      "UPDATE game_participant SET champion_id = '22' WHERE game_id = 'worlds-sf1-g1' AND player_id = 'hbl-kite'",
    ).run();
    const s = new StatsService(db);
    expect(s.championMatchups("64")).toMatchObject([{ opponentId: "22", games: 1, wins: 1 }]);
    expect(s.championMatchups("22")).toMatchObject([{ opponentId: "64", games: 1, wins: 0 }]);
  });

  it("lists the players who used a champion most, with their team and totals", () => {
    db.prepare(
      "UPDATE game_participant SET kills = 4, deaths = 1, assists = 6 WHERE game_id = 'worlds-sf1-g1' AND champion_id = '64'",
    ).run();
    // demo 中李星（64）由兩位選手各用一場（scm-arc、bst-fjord），兩場都贏。
    const players = new StatsService(db).championPlayers("64");
    expect(players.map((p) => [p.playerId, p.games, p.wins]).sort()).toEqual([
      ["bst-fjord", 1, 1],
      ["scm-arc", 1, 1],
    ]);
    const arc = players.find((p) => p.playerId === "scm-arc")!;
    expect(arc).toMatchObject({ kills: 4, deaths: 1, assists: 6 });
    expect(arc.team?.id).toBe("scm");
  });

  it("counts each final item once per game and ignores games without item data", () => {
    db.prepare(
      `UPDATE game_participant SET items_json = '["3031","3006","3031"]'
       WHERE game_id = 'worlds-sf1-g1' AND champion_id = '64'`,
    ).run();
    const r = new StatsService(db).championItems("64");
    expect(r.games).toBe(1);
    expect(r.items).toEqual([
      { itemId: "3006", games: 1, wins: 1 },
      { itemId: "3031", games: 1, wins: 1 },
    ]);
  });
});

describe("StatsService role stats for the system tier", () => {
  it("groups picks and wins by champion and role, and lists patches newest first", () => {
    const s = new StatsService(db);
    const lee = s.championRoleStats().find((r) => r.championId === "64")!;
    expect(lee).toMatchObject({ role: "top", picks: 2, wins: 2 });
    expect(s.patches()).toEqual(["16.21"]);
    expect(s.patches({ competitionIds: ["lck"] })).toEqual([]);
  });
});

describe("StatsService.championPerformance", () => {
  it("用總和相除算出比例與每分鐘數值", () => {
    // demo 有兩局 64 出場：全隊其他人擊殺歸零，數字才好驗算。
    const games = db
      .prepare("SELECT game_id AS g, team_id AS t FROM game_participant WHERE champion_id = '64'")
      .all() as Array<{ g: string; t: string }>;
    expect(games).toHaveLength(2);
    for (const [i, { g, t }] of games.entries()) {
      db.prepare("UPDATE game_participant SET kills = 0 WHERE game_id = ? AND team_id = ?").run(
        g,
        t,
      );
      db.prepare(
        "UPDATE game_participant SET kills = 4, deaths = 2, assists = 0, gold = 15000, damage = 30000, vision_score = 60, gold_diff_15 = ? WHERE game_id = ? AND champion_id = '64'",
      ).run(i === 0 ? 500 : -100, g);
      db.prepare(
        "UPDATE game SET started_at = '2026-01-01T00:00:00+00:00', ended_at = '2026-01-01T00:30:00.000Z' WHERE id = ?",
      ).run(g);
    }
    const lee = new StatsService(db).championPerformance().get("64")!;
    expect(lee.kda).toBe(2);
    expect(lee.kills).toBe(4);
    expect(lee.kp).toBe(1);
    expect(lee.laneWinRate).toBe(0.5);
    expect(lee.gd15).toBe(200);
    expect(lee.gpm).toBeCloseTo(500, 3);
    expect(lee.dpm).toBeCloseTo(1000, 3);
    expect(lee.vspm).toBeCloseTo(2, 3);
  });

  it("比賽時間不合理時不算每分鐘數值，也不會把分母當成 0", () => {
    db.prepare("UPDATE game SET started_at = NULL, ended_at = NULL").run();
    const lee = new StatsService(db).championPerformance().get("64")!;
    expect(lee.gpm).toBeNull();
    expect(lee.dpm).toBeNull();
    expect(lee.vspm).toBeNull();
  });

  it("後選率比較對位對手的 BP 順序，沒有 BP 紀錄時為 null", () => {
    const s = new StatsService(db);
    const me = db
      .prepare(
        "SELECT game_id AS g, team_id AS t, role FROM game_participant WHERE champion_id = '64' LIMIT 1",
      )
      .get() as { g: string; t: string; role: string };
    // 對位對手指定一隻英雄，測試才不依賴示範資料。
    const opp = { c: "103" };
    db.prepare(
      "UPDATE game_participant SET champion_id = ? WHERE game_id = ? AND role = ? AND team_id <> ?",
    ).run(opp.c, me.g, me.role, me.t);
    db.prepare("DELETE FROM draft_action").run();
    expect(s.championPerformance().get("64")!.counterRate).toBeNull();
    const add = db.prepare(
      "INSERT INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id) VALUES (?, ?, ?, 'pick', ?, 'test')",
    );
    add.run(me.g, 1, "red", opp.c);
    add.run(me.g, 2, "blue", "64");
    expect(s.championPerformance().get("64")!.counterRate).toBe(1);
    expect(s.championPerformance().get(opp.c)!.counterRate).toBe(0);
  });
});

describe("StatsService 篩選", () => {
  const leeGame = () =>
    db
      .prepare(
        "SELECT game_id AS g, player_id AS p, team_id AS t FROM game_participant WHERE champion_id = '64'",
      )
      .all() as Array<{ g: string; p: string; t: string }>;

  it("路線只限制選用，總局數不變", () => {
    const s = new StatsService(db);
    const all = s.championStats();
    const mid = s.championStats({ role: "mid" });
    expect(mid.games).toBe(all.games);
    expect(mid.champions.find((c) => c.championId === "64")).toBeUndefined();
    expect(
      s.championStats({ role: "top" }).champions.find((c) => c.championId === "64")?.picks,
    ).toBe(2);
    expect(s.championPerformance({ role: "mid" }).get("64")).toBeUndefined();
  });

  it("選手只算他打的局與他的選用", () => {
    const s = new StatsService(db);
    const [first] = leeGame();
    const r = s.championStats({ playerId: first.p });
    expect(r.games).toBe(1);
    expect(r.champions).toHaveLength(1);
    expect(r.champions[0]).toMatchObject({ championId: "64", picks: 1 });
  });

  it("階段比主要名稱，也符合細項", () => {
    const s = new StatsService(db);
    const [first] = leeGame();
    db.prepare(
      "UPDATE series SET stage = 'Cup · Week 1' WHERE id = (SELECT series_id FROM game WHERE id = ?)",
    ).run(first.g);
    expect(s.championStats({ stage: "Cup" }).games).toBe(1);
    expect(s.championStats({ stage: "Cu" }).games).toBe(0);
    expect(s.filterOptions().stages).toContain("Cup");
  });

  it("日期區間含頭尾", () => {
    const s = new StatsService(db);
    const [first] = leeGame();
    const { at } = db
      .prepare(
        "SELECT s.scheduled_at AS at FROM game g JOIN series s ON s.id = g.series_id WHERE g.id = ?",
      )
      .get(first.g) as { at: string };
    const day = at.slice(0, 10);
    expect(s.championStats({ from: day, to: day }).games).toBeGreaterThanOrEqual(1);
    expect(s.championStats({ to: "2000-01-01" }).games).toBe(0);
    expect(s.championStats({ from: "2999-01-01" }).games).toBe(0);
  });

  it("承傷直接平均，補刀與傷害占比照算", () => {
    const [a, b] = leeGame();
    const update = db.prepare(
      "UPDATE game_participant SET dtpm = ? WHERE game_id = ? AND player_id = ?",
    );
    update.run(600, a.g, a.p);
    update.run(800, b.g, b.p);
    db.prepare("UPDATE game_participant SET damage = 0 WHERE game_id = ? AND team_id = ?").run(
      a.g,
      a.t,
    );
    db.prepare("UPDATE game_participant SET damage = 100 WHERE game_id = ? AND player_id = ?").run(
      a.g,
      a.p,
    );
    db.prepare("UPDATE game_participant SET damage = 0 WHERE game_id = ? AND team_id = ?").run(
      b.g,
      b.t,
    );
    db.prepare("UPDATE game_participant SET damage = 100 WHERE game_id = ? AND player_id = ?").run(
      b.g,
      b.p,
    );
    const lee = new StatsService(db).championPerformance().get("64")!;
    expect(lee.dtpm).toBe(700);
    expect(lee.damageShare).toBe(1);
  });
});

describe("StatsService.matchupTable", () => {
  const seed = () => {
    const me = db
      .prepare(
        "SELECT game_id AS g, team_id AS t, role FROM game_participant WHERE champion_id = '64'",
      )
      .all() as Array<{ g: string; t: string; role: string }>;
    for (const m of me)
      db.prepare(
        "UPDATE game_participant SET champion_id = '103' WHERE game_id = ? AND role = ? AND team_id <> ?",
      ).run(m.g, m.role, m.t);
  };

  it("沒指定英雄時每組只列一次，左邊是勝率高的一方", () => {
    seed();
    const { rows } = new StatsService(db).matchupTable();
    const pair = rows.filter(
      (r) =>
        [r.championId, r.opponentId].includes("64") && [r.championId, r.opponentId].includes("103"),
    );
    expect(pair).toHaveLength(1);
    expect(pair[0]).toMatchObject({
      championId: "64",
      opponentId: "103",
      games: 2,
      wins: 2,
      winRate: 1,
    });
  });

  it("指定英雄時左邊固定是該英雄，輸的一方也列出", () => {
    seed();
    const { rows } = new StatsService(db).matchupTable({}, { championId: "103" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      championId: "103",
      opponentId: "64",
      games: 2,
      wins: 0,
      winRate: 0,
    });
  });

  it("最少場數與筆數上限", () => {
    seed();
    const s = new StatsService(db);
    expect(s.matchupTable({}, { minGames: 3 }).rows).toHaveLength(0);
    const limited = s.matchupTable({}, { limit: 1 });
    expect(limited.rows).toHaveLength(1);
    expect(limited.total).toBeGreaterThanOrEqual(1);
  });
});

describe("StatsService.latestPlayedPatch", () => {
  it("取最近一場已結束對局的版本", () => {
    const s = new StatsService(db);
    db.prepare("UPDATE game SET patch_version = '26.20'").run();
    expect(s.latestPlayedPatch()).toBe("26.20");
    db.prepare("UPDATE game SET patch_version = NULL").run();
    expect(s.latestPlayedPatch()).toBeNull();
  });
});

describe("StatsService.championPhaseOne", () => {
  it("只算前 12 手、禁與選分開；分母是有禁選順序的局數", () => {
    const s = new StatsService(db);
    const games = db
      .prepare("SELECT g.id FROM game g WHERE g.winner_team_id IS NOT NULL ORDER BY g.id LIMIT 2")
      .all() as Array<{ id: string }>;
    db.prepare("DELETE FROM draft_action").run();
    expect(s.championPhaseOne().games).toBe(0);
    const add = db.prepare(
      "INSERT INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id) VALUES (?, ?, 'blue', ?, ?, 'test')",
    );
    add.run(games[0].id, 1, "ban", "64");
    add.run(games[0].id, 13, "ban", "103");
    add.run(games[1].id, 7, "pick", "64");
    add.run(games[1].id, 20, "pick", "103");
    const r = s.championPhaseOne();
    expect(r.games).toBe(2);
    expect(r.bans.get("64")).toBe(0.5);
    expect(r.picks.get("64")).toBe(0.5);
    expect(r.bans.has("103")).toBe(false);
    expect(r.picks.has("103")).toBe(false);
  });
});

describe("StatsService.championStats Fearless BP%", () => {
  it("同系列前面的局選過的英雄，後面的局算鎖定出場；系列有重複選用就不是 Fearless", () => {
    const s = new StatsService(db);
    const [first, second] = db
      .prepare(
        `SELECT g.id, g.series_id AS sid FROM game g
         WHERE g.series_id = (SELECT g1.series_id FROM game g1 JOIN game_participant gp ON gp.game_id = g1.id
                              GROUP BY g1.series_id ORDER BY COUNT(*) DESC LIMIT 1)
         ORDER BY g.ordinal LIMIT 2`,
      )
      .all() as Array<{ id: string; sid: string }>;
    const firstPicks = db
      .prepare(
        "SELECT player_id, team_id, role, champion_id FROM game_participant WHERE game_id = ? AND champion_id IS NOT NULL",
      )
      .all(first.id) as Array<{
      player_id: string;
      team_id: string;
      role: string;
      champion_id: string;
    }>;
    const champ = firstPicks[0].champion_id;
    const countOf = () => {
      const r = s.championStats();
      return Math.round((r.champions.find((c) => c.championId === champ)?.presence ?? 0) * r.games);
    };
    const before = countOf();
    // 第 2 局：同一批選手換成第 1 局沒出現過的英雄，並設定勝方。
    // champion_id 沒有外鍵：用不存在的編號當第 1 局沒出現過的英雄。
    const fresh = firstPicks.map((_, k) => String(9000 + k));
    db.prepare("UPDATE game SET status = 'completed', winner_team_id = ? WHERE id = ?").run(
      firstPicks[0].team_id,
      second.id,
    );
    const add = db.prepare(
      "INSERT INTO game_participant (game_id, player_id, team_id, role, champion_id) VALUES (?, ?, ?, ?, ?)",
    );
    firstPicks.forEach((p, i) => add.run(second.id, p.player_id, p.team_id, p.role, fresh[i]));
    expect(countOf()).toBe(before + 1);
    // 第 2 局重複選了第 1 局的英雄：這個系列不是 Fearless，不算鎖定。
    db.prepare(
      "UPDATE game_participant SET champion_id = ? WHERE game_id = ? AND player_id = ?",
    ).run(firstPicks[1].champion_id, second.id, firstPicks[1].player_id);
    expect(countOf()).toBe(before);
  });
});

describe("StatsService.latestGameDate", () => {
  it("回傳範圍內最新一場的日期；範圍外沒有比賽時為 null", () => {
    const s = new StatsService(db);
    const d = s.latestGameDate();
    expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(s.latestGameDate({ to: d! })).toBe(d);
    expect(s.latestGameDate({ year: 1990 })).toBeNull();
  });
});
