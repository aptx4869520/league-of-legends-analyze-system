import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { applyPlayerMerge, buildTenures, mergedPlayerId, previewPlayerMerge } from "./player-merge";

let db: Database.Database;
beforeEach(() => {
  db = openDatabase(":memory:");
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
  // 模擬 Leaguepedia 匯入的同一人（0 場，只有名單與外部 ID）。
  db.prepare(
    "INSERT INTO player (id, handle, real_name, nationality, aliases_json) VALUES ('lp-player-arc', 'Arc', 'Real Arc', NULL, '[]')",
  ).run();
  db.prepare(
    "INSERT INTO external_identity (provider_id, entity_type, external_id, internal_id) VALUES ('esports-fixture', 'player', 'lp:player:Arc', 'lp-player-arc')",
  ).run();
});

const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;

describe("player merge", () => {
  it("把出賽、名單、外部 ID 改到保留的那筆，補本名並刪除舊列", () => {
    const games = count("SELECT COUNT(*) AS n FROM game_participant WHERE player_id = 'scm-arc'");
    expect(games).toBeGreaterThan(0);
    const p = previewPlayerMerge(db, [{ from: "scm-arc", into: "lp-player-arc" }]);
    expect(p.problems).toEqual([]);
    expect(p.pairs[0].counts.participants).toBe(games);
    applyPlayerMerge(db, p);
    expect(count("SELECT COUNT(*) AS n FROM player WHERE id = 'scm-arc'")).toBe(0);
    expect(
      count("SELECT COUNT(*) AS n FROM game_participant WHERE player_id = 'lp-player-arc'"),
    ).toBe(games);
    expect(count("SELECT COUNT(*) AS n FROM roster_membership WHERE player_id = 'scm-arc'")).toBe(
      0,
    );
    expect(
      count(
        "SELECT COUNT(*) AS n FROM external_identity WHERE entity_type = 'player' AND internal_id = 'scm-arc'",
      ),
    ).toBe(0);
    expect(
      (
        db.prepare("SELECT real_name FROM player WHERE id = 'lp-player-arc'").get() as {
          real_name: string;
        }
      ).real_name,
    ).toBe("Real Arc");
  });

  it("兩筆曾在同一局出現時拒絕合併", () => {
    const other = db
      .prepare(
        `SELECT b.player_id AS id FROM game_participant a JOIN game_participant b
           ON a.game_id = b.game_id AND b.player_id != a.player_id
          WHERE a.player_id = 'scm-arc' LIMIT 1`,
      )
      .get() as { id: string };
    const p = previewPlayerMerge(db, [{ from: "scm-arc", into: other.id }]);
    expect(p.problems[0]).toContain("同一局");
    expect(() => applyPlayerMerge(db, p)).toThrow();
  });

  it("舊網址的 ID 從外部 ID 找到保留的那筆", () => {
    db.prepare(
      "INSERT INTO external_identity (provider_id, entity_type, external_id, internal_id) VALUES ('esports-fixture', 'player', 'oe:player:abc123', 'lp-player-arc')",
    ).run();
    expect(mergedPlayerId("oe-player-abc123", db)).toBe("lp-player-arc");
    expect(mergedPlayerId("oe-player-none", db)).toBeNull();
    expect(mergedPlayerId("scm-arc", db)).toBeNull();
  });
});

describe("buildTenures", () => {
  it("同隊的加入／離開配成效力期間，還在隊上的 to 為 null", () => {
    expect(
      buildTenures([
        { team: "T1", date: "2020-01-01", direction: "Join" },
        { team: "T1", date: "2021-01-01", direction: "Leave" },
        { team: "Gen.G", date: "2021-02-01", direction: "Join" },
      ]),
    ).toEqual([
      { team: "T1", from: "2020-01-01", to: "2021-01-01" },
      { team: "Gen.G", from: "2021-02-01", to: null },
    ]);
  });
});
