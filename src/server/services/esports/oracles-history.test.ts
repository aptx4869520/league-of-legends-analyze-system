import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { oeLeaguesForYear } from "@/lib/config/oracles-leagues";
import { openDatabase } from "@/server/db/client";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { applyOraclePreview } from "./oracles-import";
import { previewOracleHistory, resolveRenames } from "./oracles-history";

let db: Database.Database;
beforeEach(() => {
  db = openDatabase(":memory:");
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

const HEAD =
  "gameid,league,split,playoffs,date,game,patch,side,position,playername,playerid,teamname,teamid,champion,result";
/** 每局兩列隊伍＋兩列 top 選手。 */
const game = (
  id: string,
  league: string,
  date: string,
  blue: [string, string, string, string],
  red: [string, string, string, string],
  split = "",
) => {
  const line = (side: string, pos: string, [name, tid, player, pid]: string[], win: string) =>
    `${id},${league},${split},0,${date},1,14.1,${side},${pos},${pos === "team" ? "" : player},${pos === "team" ? "" : pid},${name},${tid},${pos === "team" ? "" : "Ahri"},${win}`;
  return [
    line("Blue", "team", blue, "1"),
    line("Red", "team", red, "0"),
    line("Blue", "top", blue, "1"),
    line("Red", "top", red, "0"),
  ].join("\n");
};

describe("oeLeaguesForYear", () => {
  it("依年份套用聯盟沿革：PCS 到 2024 年併入 LCP，之後不收", () => {
    expect(oeLeaguesForYear(2018)).toMatchObject({ "EU LCS": "lec", LMS: "lcp", PCS: "lcp" });
    expect(oeLeaguesForYear(2025).PCS).toBeUndefined();
    expect(oeLeaguesForYear(2025)["LTA S"]).toBe("cblol");
  });
});

describe("previewOracleHistory", () => {
  it("用錨點、名稱對到本機隊伍與選手，本機已有的時段略過，不覆寫本機名稱", () => {
    const hblPlayer = (
      db
        .prepare("SELECT player_id AS id FROM game_participant WHERE team_id = 'hbl' LIMIT 1")
        .get() as { id: string }
    ).id;
    const csv = [
      HEAD,
      // OE 舊名「Old Lions」靠錨點（teamid）對到 Harbor Lions；Seoul Comets 用名稱對到。
      game(
        "G1",
        "LCK",
        "2025-06-01 08:00:00",
        ["Seoul Comets", "oe:t:scm", "NewTop", "oe:p:new"],
        ["Old Lions", "oe:t:hbl", "LionTop", "oe:p:hbl"],
        "Summer",
      ),
      // 本機沒有的隊伍 → 新增。
      game(
        "G2",
        "LCK",
        "2025-06-02 08:00:00",
        ["Brand New", "oe:t:new", "X", "oe:p:x"],
        ["Seoul Comets", "oe:t:scm", "NewTop", "oe:p:new"],
        "Summer",
      ),
      // 本機 LCK 最早一場在 2026-11-04 之後 → 略過。
      game(
        "G3",
        "LCK",
        "2026-11-05 08:00:00",
        ["Seoul Comets", "oe:t:scm", "NewTop", "oe:p:new"],
        ["Old Lions", "oe:t:hbl", "LionTop", "oe:p:hbl"],
      ),
      // 不收錄的聯盟。
      game(
        "G4",
        "LCKC",
        "2025-06-03 08:00:00",
        ["A", "oe:t:a", "A1", "oe:p:a"],
        ["B", "oe:t:b", "B1", "oe:p:b"],
      ),
    ].join("\n");
    const r = previewOracleHistory(db, {
      text: csv,
      year: 2025,
      anchors: {
        teams: new Map([["oe:t:hbl", "hbl"]]),
        players: new Map([["oe:p:hbl", hblPlayer]]),
        matchedGames: 1,
      },
    });
    expect(r.convert.stats).toMatchObject({ games: 2, excludedGames: 1 });
    expect(r.gamesByCompetition).toEqual({ lck: 2 });
    expect(r.mappedTeams.map((m) => [m.oeName, m.localId, m.method]).sort()).toEqual([
      ["Old Lions", "hbl", "anchor"],
      ["Seoul Comets", "scm", "exact"],
    ]);
    expect(r.newTeams.map((t) => t.name)).toEqual(["Brand New"]);
    expect(r.players).toEqual({ mapped: 1, created: 2 });
    expect(r.preview?.ok).toBe(true);

    applyOraclePreview(db, r.preview!);
    const name = db.prepare("SELECT name FROM team WHERE id = 'hbl'").get() as { name: string };
    expect(name.name).toBe("Harbor Lions");
    const series = db
      .prepare(
        "SELECT stage, team1_id, team2_id, data_mode FROM series WHERE scheduled_at LIKE '2025-06-01%'",
      )
      .get();
    expect(series).toEqual({
      stage: "Summer · Regular Season",
      team1_id: "scm",
      team2_id: "hbl",
      data_mode: "historical",
    });
    // 歷史名單有結束日，不會被當成現役。
    const roster = db
      .prepare("SELECT end_date FROM roster_membership WHERE team_id = 'hbl' AND player_id = ?")
      .all(hblPlayer) as Array<{ end_date: string | null }>;
    expect(roster.some((x) => x.end_date === "2025-06-01")).toBe(true);
  });

  it("同一局兩隊對到同一支本機隊伍時，名稱不符的一方另立隊伍並列為衝突", () => {
    const csv = [
      HEAD,
      game(
        "G1",
        "LCK",
        "2025-06-01 08:00:00",
        ["Seoul Comets", "oe:t:scm", "A", "oe:p:a"],
        ["Seoul Comets Old", "oe:t:old", "B", "oe:p:b"],
      ),
    ].join("\n");
    const r = previewOracleHistory(db, {
      text: csv,
      year: 2025,
      anchors: { teams: new Map([["oe:t:old", "scm"]]), players: new Map(), matchedGames: 0 },
    });
    // 隊名與本機相符的 Seoul Comets 保留；另一方改用專屬 ID 新增為獨立隊伍。
    expect(r.conflicts).toHaveLength(1);
    expect(r.mappedTeams.map((m) => [m.oeName, m.localId])).toEqual([["Seoul Comets", "scm"]]);
    expect(r.newTeams.map((t) => [t.name, t.oeId])).toEqual([["Seoul Comets Old", "oe:t:old#alt"]]);
    expect(r.preview?.ok).toBe(true);
  });
});

describe("resolveRenames", () => {
  it("沿著改名紀錄追到本機認得的隊名", async () => {
    const chain: Record<string, string> = { "Old Lions": "Mid Lions", "Mid Lions": "Harbor Lions" };
    const out = await resolveRenames(db, ["Old Lions", "Nobody"], async (names) => {
      return new Map(names.filter((n) => chain[n]).map((n) => [n, chain[n]]));
    });
    expect(out).toEqual({ "Old Lions": "hbl" });
  });
});
