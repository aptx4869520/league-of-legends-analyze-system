import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { applyTeamMerge, previewTeamMerge } from "./team-merge";
import { TeamService } from "./team-service";

let db: Database.Database;
const now = () => new Date("2026-11-02T12:00:00Z");
beforeEach(() => {
  db = openDatabase(":memory:");
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

describe("team merge", () => {
  it("把舊隊伍的所有引用改到保留隊伍、舊名變別名並刪除舊隊伍", () => {
    // demo：BST 和 HBL 沒有對戰過，模擬「BST 改名成 HBL」。
    const before = new TeamService(db, now, "zh_TW").profile("hbl")!.record.games;
    const bst = new TeamService(db, now, "zh_TW").profile("bst")!.record.games;
    const p = previewTeamMerge(db, [{ from: "bst", into: "hbl" }]);
    expect(p.problems).toEqual([]);
    expect(p.pairs[0].counts.participants).toBeGreaterThanOrEqual(0);
    applyTeamMerge(db, p);
    expect(db.prepare("SELECT COUNT(*) AS n FROM team WHERE id = 'bst'").get()).toEqual({ n: 0 });
    for (const sql of [
      "SELECT COUNT(*) AS n FROM series WHERE team1_id = 'bst' OR team2_id = 'bst'",
      "SELECT COUNT(*) AS n FROM game WHERE blue_team_id = 'bst' OR red_team_id = 'bst' OR winner_team_id = 'bst'",
      "SELECT COUNT(*) AS n FROM game_participant WHERE team_id = 'bst'",
      "SELECT COUNT(*) AS n FROM roster_membership WHERE team_id = 'bst'",
    ])
      expect(db.prepare(sql).get()).toEqual({ n: 0 });
    const merged = new TeamService(db, now, "zh_TW").profile("hbl")!;
    expect(merged.record.games).toBe(before + bst);
    expect(merged.team.aliases).toContain("Busan Tide");
  });

  it("兩隊曾互相對戰時拒絕合併", () => {
    const p = previewTeamMerge(db, [{ from: "scm", into: "hbl" }]);
    expect(p.problems[0]).toContain("對戰");
    expect(() => applyTeamMerge(db, p)).toThrow();
  });
});
