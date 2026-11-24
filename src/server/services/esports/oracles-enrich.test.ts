import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { applyOracleEnrich, previewOracleEnrich } from "./oracles-enrich";

let db: Database.Database;
beforeEach(() => {
  db = openDatabase(":memory:");
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

const HEAD =
  "gameid,league,date,game,side,position,teamname,result,firstblood,firstdragon,firstherald,firstbaron,firsttower";
const row = (id: string, date: string, side: string, team: string, cells: string) =>
  `${id},WLDs,${date},1,${side},team,${team},,${cells}`;

/** demo：worlds-sf1 第 1 局 SCM 藍方對 HBL 紅方，2026-11-01 09:10 UTC 開賽，SCM 有隊伍數據。 */
const statOf = (team: string) =>
  db
    .prepare(
      `SELECT t.first_blood, t.first_dragon, t.first_baron FROM game_team_stat t JOIN game g ON g.id = t.game_id
       JOIN series s ON s.id = g.series_id WHERE s.id = (SELECT internal_id FROM external_identity WHERE external_id = 'worlds-sf1' LIMIT 1) AND g.ordinal = 1 AND t.team_id = ?`,
    )
    .get(team) as Record<string, number | null> | undefined;

describe("previewOracleEnrich", () => {
  it("依隊名與開賽時間對到本機對局，只補空欄、不覆蓋既有值", () => {
    db.prepare("UPDATE game_team_stat SET first_dragon = NULL, first_baron = NULL").run();
    const before = statOf("scm")!;
    const csv = [
      HEAD,
      // 時間差 40 分鐘（在 6 小時內）；藍方 Seoul Comets、紅方 Harbor Lions（大小寫、符號不同也能對）。
      row("OE-1", "2026-11-01 09:50:00", "Blue", "SEOUL comets", "1,1,0,1,0"),
      row("OE-1", "2026-11-01 09:50:00", "Red", "Harbor Lions", "0,0,1,0,1"),
      // 本機沒有的隊伍。
      row("OE-2", "2026-11-01 12:00:00", "Blue", "Unknown Team", "1,1,1,1,1"),
      row("OE-2", "2026-11-01 12:00:00", "Red", "Harbor Lions", "0,0,0,0,0"),
      // 兩隊認得但時間差太多，視為本機沒有的對局。
      row("OE-3", "2026-10-20 09:00:00", "Blue", "Seoul Comets", "1,1,1,1,1"),
      row("OE-3", "2026-10-20 09:00:00", "Red", "Harbor Lions", "0,0,0,0,0"),
    ].join("\n");
    const p = previewOracleEnrich(db, [csv]);
    expect(p).toMatchObject({ oeGames: 3, matchedGames: 1, unmatchedGames: 1 });
    expect(p.unknownTeams).toEqual([{ name: "Unknown Team", games: 1 }]);
    const scm = p.updates.find((u) => u.teamId === "scm")!;
    expect(scm.values).toMatchObject({ first_dragon: 1, first_baron: 1 });
    // first_blood 原本就有值（demo），不覆蓋。
    expect("first_blood" in scm.values).toBe(before.first_blood === null);

    expect(applyOracleEnrich(db, p)).toBe(p.updates.length);
    expect(statOf("scm")).toMatchObject({
      first_dragon: 1,
      first_baron: 1,
      first_blood: before.first_blood,
    });
    // 冠名（「Lotte Harbor Lions」）也能對到 Harbor Lions；二軍（「Harbor Lions Academy」）不行。
    db.prepare("UPDATE game_team_stat SET first_herald = NULL").run();
    const renamed = [
      HEAD,
      row("OE-9", "2026-11-01 09:50:00", "Blue", "Seoul Comets", "1,1,0,1,0"),
      row("OE-9", "2026-11-01 09:50:00", "Red", "Lotte Harbor Lions", "0,0,1,0,1"),
      row("OE-8", "2026-11-01 09:50:00", "Blue", "Seoul Comets", "1,1,0,1,0"),
      row("OE-8", "2026-11-01 09:50:00", "Red", "Harbor Lions Academy", "0,0,1,0,1"),
    ].join("\n");
    const p2 = previewOracleEnrich(db, [renamed]);
    expect(p2.matchedGames).toBe(1);
    expect(p2.unknownTeams.map((t) => t.name)).toEqual(["Harbor Lions Academy"]);
    db.prepare("UPDATE game_team_stat SET first_herald = 0 WHERE first_herald IS NULL").run();

    // 再跑一次已無空欄可補。
    expect(previewOracleEnrich(db, [csv]).fieldsFilled).toBe(0);
  });
});

describe("previewOracleEnrich：15 分鐘差距", () => {
  const COLS =
    "gameid,league,date,game,side,position,playername,teamname,golddiffat15,csdiffat15,xpdiffat15";
  const line = (side: string, position: string, player: string, team: string, cells: string) =>
    `OE-1,WLDs,2026-11-01 09:50:00,1,${side},${position},${player},${team},${cells}`;
  const game = () =>
    db
      .prepare(
        "SELECT id FROM game WHERE blue_team_id = 'scm' AND red_team_id = 'hbl' ORDER BY started_at LIMIT 1",
      )
      .get() as { id: string };
  const players = (gameId: string) =>
    db
      .prepare(
        `SELECT p.player_id AS id, pl.handle, p.role, p.gold_diff_15 AS gd, p.cs_diff_15 AS cd, p.xp_diff_15 AS xd
         FROM game_participant p JOIN player pl ON pl.id = p.player_id
         WHERE p.game_id = ? AND p.team_id = 'scm' ORDER BY p.role`,
      )
      .all(gameId) as Array<{
      id: string;
      handle: string;
      role: string;
      gd: number | null;
      cd: number | null;
      xd: number | null;
    }>;
  const clear = () =>
    db
      .prepare(
        "UPDATE game_participant SET gold_diff_15 = NULL, cs_diff_15 = NULL, xp_diff_15 = NULL",
      )
      .run();
  const teams = [
    line("Blue", "team", "", "Seoul Comets", "120,,"),
    line("Red", "team", "", "Harbor Lions", "-120,,"),
  ];

  it("補每分鐘承傷，重新匯入時保留", () => {
    clear();
    const id = game().id;
    const [first] = players(id);
    const cols = `${COLS},damagetakenperminute`;
    const csv = [
      cols,
      ...teams.map((t) => `${t},`),
      `${line("Blue", first.role, first.handle, "Seoul Comets", "1,1,1")},640.6`,
    ];
    applyOracleEnrich(db, previewOracleEnrich(db, [csv.join("\n")]));
    const read = () =>
      (
        db
          .prepare("SELECT dtpm FROM game_participant WHERE game_id = ? AND player_id = ?")
          .get(id, first.id) as { dtpm: number | null }
      ).dtpm;
    expect(read()).toBe(641);
    const rows = db
      .prepare(
        "SELECT game_id AS gameId, player_id AS playerId, team_id AS teamId, role, champion_id AS championId FROM game_participant WHERE game_id = ?",
      )
      .all(id) as Parameters<EsportsRepository["replaceParticipants"]>[1];
    new EsportsRepository(db).replaceParticipants(id, rows);
    expect(read()).toBe(641);
  });

  it("依名字補選手差距，空白維持未知，不是 0", () => {
    clear();
    const [first] = players(game().id);
    const csv = [COLS, ...teams, line("Blue", "mid", first.handle, "Seoul Comets", "250.4,,7")];
    const p = previewOracleEnrich(db, [csv.join("\n")]);
    expect(p.playersSkipped).toBe(0);
    expect(applyOracleEnrich(db, p)).toBeGreaterThan(0);
    expect(players(game().id).find((x) => x.id === first.id)).toMatchObject({
      gd: 250,
      cd: null,
      xd: 7,
    });
  });

  it("換位時以名字為準，不寫到同位置的另一人", () => {
    clear();
    const [a, b] = players(game().id);
    const csv = [COLS, ...teams, line("Blue", b.role, a.handle, "Seoul Comets", "9,9,9")];
    applyOracleEnrich(db, previewOracleEnrich(db, [csv.join("\n")]));
    const after = players(game().id);
    expect(after.find((x) => x.id === a.id)?.gd).toBe(9);
    expect(after.find((x) => x.id === b.id)?.gd).toBeNull();
  });

  it("名字對不到時改用同位置，並計入預覽", () => {
    clear();
    const [a] = players(game().id);
    const csv = [COLS, ...teams, line("Blue", a.role, "Renamed", "Seoul Comets", "5,5,5")];
    const p = previewOracleEnrich(db, [csv.join("\n")]);
    expect(p.playersMatchedByRole).toBe(1);
    expect(p.playerUpdates[0]).toMatchObject({ playerId: a.id });
  });

  it("不覆蓋既有值", () => {
    clear();
    const [a] = players(game().id);
    db.prepare(
      "UPDATE game_participant SET gold_diff_15 = 77 WHERE game_id = ? AND player_id = ?",
    ).run(game().id, a.id);
    const csv = [COLS, ...teams, line("Blue", a.role, a.handle, "Seoul Comets", "5,,")];
    const p = previewOracleEnrich(db, [csv.join("\n")]);
    expect(p.playerUpdates).toEqual([]);
  });
});

describe("重新匯入不清掉補上的欄位", () => {
  const gameId = () =>
    (
      db
        .prepare("SELECT game_id AS id FROM game_team_stat WHERE team_id = 'scm' LIMIT 1")
        .get() as { id: string }
    ).id;

  it("來源的 15 分鐘差距是空值時保留舊值，有值時才更新", () => {
    const id = gameId();
    const p = db
      .prepare("SELECT player_id, team_id, role FROM game_participant WHERE game_id = ? LIMIT 1")
      .get(id) as { player_id: string; team_id: string; role: "mid" };
    db.prepare(
      "UPDATE game_participant SET gold_diff_15 = 321 WHERE game_id = ? AND player_id = ?",
    ).run(id, p.player_id);
    const participant = (goldDiff15: number | null) => ({
      gameId: id,
      playerId: p.player_id,
      teamId: p.team_id,
      role: p.role,
      championId: null,
      stats: {
        kills: 1,
        deaths: 1,
        assists: 1,
        cs: 1,
        gold: 1,
        damage: 1,
        visionScore: 1,
        goldDiff15,
        csDiff15: null,
        xpDiff15: null,
      },
    });
    const read = () =>
      (
        db.prepare("SELECT gold_diff_15 AS g FROM game_participant WHERE game_id = ?").get(id) as {
          g: number | null;
        }
      ).g;
    const repo = new EsportsRepository(db);
    repo.replaceParticipants(id, [participant(null)]);
    expect(read()).toBe(321);
    repo.replaceParticipants(id, [participant(50)]);
    expect(read()).toBe(50);
  });

  it("隊伍的經濟差與首物件也保留", () => {
    const id = gameId();
    db.prepare(
      "UPDATE game_team_stat SET gold_diff_15 = 500, first_tower = 1 WHERE game_id = ? AND team_id = 'scm'",
    ).run(id);
    new EsportsRepository(db).replaceTeamStats(id, [
      {
        gameId: id,
        teamId: "scm",
        kills: null,
        towers: null,
        inhibitors: null,
        dragons: null,
        barons: null,
        heralds: null,
        grubs: null,
        gold: null,
        goldDiff15: null,
        firstBlood: null,
        firstDragon: null,
        firstHerald: null,
        firstBaron: null,
        firstTower: null,
        bans: [],
      },
    ]);
    expect(
      db
        .prepare("SELECT gold_diff_15 AS g, first_tower AS f FROM game_team_stat WHERE game_id = ?")
        .get(id),
    ).toEqual({ g: 500, f: 1 });
  });
});
