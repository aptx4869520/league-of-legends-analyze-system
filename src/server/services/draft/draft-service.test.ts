import { startersOf } from "./draft-predictor";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import {
  applyImport,
  parseImportFile,
  previewImport,
} from "@/server/services/esports/import-service";
import { DraftService } from "./draft-service";

let db: Database.Database;
const now = () => new Date("2026-11-02T12:00:00Z");
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});
const svc = () => new DraftService(db, now, "zh_TW");
// worlds-sf2 第 2 局：藍 JDP、紅 BST；第 1 局藍方 BST 選了 64/103/22/61。
const GAME = "worlds-sf2-g2";

describe("DraftService", () => {
  it("records bans and picks in rule order and reports the next step", () => {
    const s = svc();
    expect(s.board(GAME)!.next).toMatchObject({ seq: 1, side: "blue", type: "ban" });
    expect(s.act(GAME, "103")).toEqual({ ok: true });
    expect(s.act(GAME, null)).toEqual({ ok: true });
    const b = s.board(GAME)!;
    expect(b.entries.map((e) => [e.seq, e.side, e.type, e.championId])).toEqual([
      [1, "blue", "ban", "103"],
      [2, "red", "ban", null],
    ]);
    expect(b.next).toMatchObject({ seq: 3, side: "blue", type: "ban" });
  });

  it("rejects duplicates and unknown champions, and undoes with an audit trail", () => {
    const s = svc();
    s.act(GAME, "103");
    expect(s.act(GAME, "103")).toMatchObject({ ok: false });
    expect(s.act(GAME, "999")).toEqual({ ok: false, error: "未知的英雄" });
    expect(s.undo(GAME)).toEqual({ ok: true });
    expect(s.board(GAME)!.entries).toEqual([]);
    expect(s.undo(GAME)).toMatchObject({ ok: false });
  });

  it("locks champions picked earlier in the series under fearless", () => {
    const s = svc();
    const b = s.board(GAME, "fearless-v1")!;
    expect(b.ruleset.id).toBe("fearless-v1");
    expect(new Set(b.fearlessLocked)).toEqual(new Set(["64", "103", "22", "61"]));
    for (let i = 0; i < 6; i++) s.act(GAME, null, "fearless-v1");
    expect(s.act(GAME, "64")).toMatchObject({
      ok: false,
      error: expect.stringContaining("Fearless"),
    });
    // 規則在第一步後固定，之後傳入其他規則無效。
    expect(s.board(GAME, "standard-v1")!.ruleset.id).toBe("fearless-v1");
  });

  it("builds team pools with only-this-player markers and the latest pick", () => {
    const s = svc();
    const pools = s.teamPool("bst");
    expect(pools.map((p) => p.player.handle)).toEqual(["Fjord", "Gale", "Haze", "Isle", "Jet"]);
    expect(pools[0].champions).toEqual([
      { championId: "64", games: 1, wins: 1, onlyThisPlayer: true },
    ]);

    for (let i = 0; i < 6; i++) s.act(GAME, null);
    s.act(GAME, "61"); // 第 7 步：藍方 JDP 選角
    s.act(GAME, "64"); // 第 8 步：紅方 BST 選角
    const b = s.board(GAME)!;
    expect(b.latestPick).toEqual({
      championId: "64",
      side: "red",
      players: [{ handle: "Fjord", games: 1, wins: 1 }],
    });
  });
});

describe("startersOf", () => {
  it("同位置只留最近上場的選手，沒紀錄的不會蓋掉有紀錄的", () => {
    const entries = [
      { playerId: "sub", role: "jungle" as const },
      { playerId: "main", role: "jungle" as const },
      { playerId: "mid", role: "mid" as const },
    ];
    const last: Record<string, number> = { sub: -1, main: 100, mid: 50 };
    expect(startersOf(entries, (id) => last[id]).map((e) => e.playerId)).toEqual(["main", "mid"]);
  });
});
