import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { championResolver, convertOracleCsv, inferTeamCode } from "./adapter";
import { parseCsv } from "./csv";

const sample = readFileSync(
  path.join(process.cwd(), "data/fixtures/oracles-elixir/synthetic-sample.csv"),
  "utf8",
);

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, newlines in quotes, CRLF and BOM", () => {
    const { headers, rows } = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n"multi\nline",2\n');
    expect(headers).toEqual(["a", "b"]);
    expect(rows).toEqual([
      { a: "x, y", b: 'say "hi"' },
      { a: "multi\nline", b: "2" },
    ]);
  });
});

describe("championResolver", () => {
  it("maps English names to Data Dragon ids including exceptions", () => {
    const resolve = championResolver([
      { id: "64", slug: "LeeSin" },
      { id: "145", slug: "Kaisa" },
      { id: "62", slug: "MonkeyKing" },
    ]);
    expect(resolve("Lee Sin")).toBe("64");
    expect(resolve("Kai'Sa")).toBe("145");
    expect(resolve("Wukong")).toBe("62");
    expect(resolve("Unknown")).toBeNull();
  });
});

describe("inferTeamCode", () => {
  it("uses short names, initials or a 3-letter prefix", () => {
    expect(inferTeamCode("T1")).toBe("T1");
    expect(inferTeamCode("Gen.G")).toBe("GENG");
    expect(inferTeamCode("Bilibili Gaming")).toBe("BG");
    expect(inferTeamCode("Fnatic")).toBe("FNA");
  });
});

describe("convertOracleCsv", () => {
  const base = {
    leagues: { LCK: "lck", WLDs: "worlds" },
    resolveChampion: championResolver([{ id: "64", slug: "LeeSin" }]),
    competitionInfo: {
      lck: { name: "LCK", code: "LCK", kind: "league" as const, region: "KR" },
      worlds: { name: "Worlds", code: "Worlds", kind: "international" as const, region: null },
    },
  };

  it("lists missing required columns instead of guessing", () => {
    const r = convertOracleCsv(["gameid", "league"], [], base);
    expect(r.bundle).toBeNull();
    expect(r.missingColumns).toContain("champion");
  });

  it("filters leagues, groups games into series and computes scores", () => {
    const { headers, rows } = parseCsv(sample);
    const r = convertOracleCsv(headers, rows, {
      ...base,
      teamCodes: { "Northwind Ravens": "NWR" },
    });
    expect(r.stats).toMatchObject({ rowsRead: 84, rowsKept: 72, games: 6, series: 2 });
    const lck = r.bundle!.series.find((s) => s.competition === "lck")!;
    expect(lck).toMatchObject({
      bestOf: 3,
      team1: "oe:team:nwr",
      team1Score: 2,
      team2Score: 1,
      status: "completed",
    });
    expect(lck.games.map((g) => g.ordinal)).toEqual([1, 2, 3]);
    const worlds = r.bundle!.series.find((s) => s.competition === "worlds")!;
    // 階段為「分段 · 階段」，與 Leaguepedia 匯入的格式一致。
    expect(worlds).toMatchObject({ bestOf: 5, stage: "Split 2 · Playoffs" });
    expect(r.bundle!.teams.find((t) => t.externalId === "oe:team:nwr")!.code).toBe("NWR");
    expect(r.warnings.join("\n")).toMatch(/無法對應的英雄名稱.*Ahri/);
    expect(r.bundle!.rosters.find((x) => x.player === "oe:player:ash")).toMatchObject({
      role: "top",
    });
  });
});

describe("convertOracleCsv post-game stats (H-10)", () => {
  const base = {
    leagues: { LCK: "lck", WLDs: "worlds" },
    resolveChampion: championResolver([
      { id: "64", slug: "LeeSin" },
      { id: "103", slug: "Ahri" },
      { id: "22", slug: "Ashe" },
      { id: "61", slug: "Orianna" },
    ]),
    competitionInfo: {
      lck: { name: "LCK", code: "LCK", kind: "league" as const, region: "KR" },
      worlds: { name: "Worlds", code: "Worlds", kind: "international" as const, region: null },
    },
  };

  it("reads player and team stats, bans and first objectives", () => {
    const { headers, rows } = parseCsv(sample);
    const r = convertOracleCsv(headers, rows, base);
    const game = r.bundle!.series.find((s) => s.competition === "lck")!.games[0];
    const ash = game.participants.find((p) => p.player === "oe:player:ash")!;
    expect(ash.stats).toMatchObject({ kills: 2, deaths: 1, assists: 3, cs: 270, damage: 18000 });
    expect(ash.stats!.goldDiff15).toBe(150);
    const blue = game.teamStats!.find((t) => t.team === "oe:team:nwr")!;
    expect(blue).toMatchObject({ kills: 10, towers: 9, dragons: 3, barons: 1, firstTower: true });
    const red = game.teamStats!.find((t) => t.team !== "oe:team:nwr")!;
    expect(red.firstTower).toBe(false);
    expect(red.bans).toEqual(["22"]);
    expect(r.warnings.join("\n")).not.toMatch(/缺少賽後統計欄位/);
  });

  it("keeps stats unknown (null) and warns when stat columns are missing", () => {
    const { headers, rows } = parseCsv(sample);
    const drop = new Set(["total cs", "damagetochampions", "towers"]);
    const r = convertOracleCsv(
      headers.filter((h) => !drop.has(h)),
      rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !drop.has(k)))),
      base,
    );
    const game = r.bundle!.series.find((s) => s.competition === "lck")!.games[0];
    const ash = game.participants.find((p) => p.player === "oe:player:ash")!;
    expect(ash.stats!.cs).toBeNull();
    expect(ash.stats!.damage).toBeNull();
    expect(ash.stats!.kills).toBe(2);
    expect(game.teamStats![0].towers).toBeNull();
    expect(r.warnings.join("\n")).toMatch(/缺少賽後統計欄位.*total cs.*damagetochampions.*towers/);
  });
});
