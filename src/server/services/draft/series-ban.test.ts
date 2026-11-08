import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import {
  applyImport,
  parseImportFile,
  previewImport,
} from "@/server/services/esports/import-service";
import { findSeriesBan } from "./series-ban";

let db: Database.Database;
const TEAMS = ["scm", "hbl"] as const;
const G1 = "worlds-sf1-g1";
const G2 = "worlds-sf1-g2";

/** 在這一局放幾隻禁用；ID 用不會和示範資料重複的值。 */
const addBans = (game: string, ids: string[]) => {
  const insert = db.prepare(
    "INSERT INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id) VALUES (?, ?, 'blue', 'ban', ?, 'test')",
  );
  ids.forEach((id, i) => insert.run(game, i + 1, id));
};
const picksOf = (game: string): string[] =>
  (
    db
      .prepare(
        `SELECT p.champion_id AS c FROM game_participant p JOIN game g ON g.id = p.game_id
         WHERE p.game_id = ? AND p.champion_id IS NOT NULL ORDER BY p.team_id = g.blue_team_id DESC,
           CASE p.role WHEN 'top' THEN 1 WHEN 'jungle' THEN 2 WHEN 'mid' THEN 3 WHEN 'bot' THEN 4 ELSE 5 END`,
      )
      .all(game) as Array<{ c: string }>
  ).map((r) => r.c);

beforeEach(() => {
  db = openDatabase(":memory:");
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
  db.prepare("DELETE FROM draft_action").run();
  db.prepare("UPDATE game SET status = 'completed'").run();
});

describe("findSeriesBan", () => {
  it("認出正在看第幾局，帶入前幾局的選用（藍方在前、依路線）", () => {
    addBans(G2, ["x1", "x2", "x3"]);
    const r = findSeriesBan(db, TEAMS, ["x1", "x2", "x3"]);
    expect(r).toMatchObject({ game: 2 });
    expect(r?.fearless).toEqual(picksOf(G1));
    expect(r?.fearless.length).toBeGreaterThan(0);
  });

  it("隊伍順序反過來也找得到", () => {
    addBans(G2, ["x1", "x2", "x3"]);
    expect(findSeriesBan(db, ["hbl", "scm"], ["x1", "x2", "x3"])?.game).toBe(2);
  });

  it("第一局沒有前面的選用", () => {
    addBans(G1, ["x1", "x2", "x3"]);
    expect(findSeriesBan(db, TEAMS, ["x1", "x2", "x3"])).toMatchObject({ game: 1, fearless: [] });
  });

  it("讀到的英雄太少時不比對", () => {
    addBans(G2, ["x1", "x2", "x3"]);
    expect(findSeriesBan(db, TEAMS, ["x1", "x2"])).toBeNull();
  });

  it("容許認錯一隻，但差太多就不算", () => {
    addBans(G2, ["x1", "x2", "x3", "x4"]);
    expect(findSeriesBan(db, TEAMS, ["x1", "x2", "x3", "x4", "wrong"])?.game).toBe(2);
    expect(findSeriesBan(db, TEAMS, ["x1", "x2", "wrong", "bad"])).toBeNull();
  });

  it("同時符合好幾局時先不猜", () => {
    addBans(G1, ["x1", "x2", "x3"]);
    addBans(G2, ["x1", "x2", "x3"]);
    expect(findSeriesBan(db, TEAMS, ["x1", "x2", "x3"])).toBeNull();
  });

  it("其他隊伍的對局不算", () => {
    addBans(G2, ["x1", "x2", "x3"]);
    expect(findSeriesBan(db, ["scm", "bst"], ["x1", "x2", "x3"])).toBeNull();
  });
});
