import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { applyImport, parseImportFile, previewImport } from "./import-service";
import { groupByDay, ScheduleService, toTaipeiDate } from "./schedule-service";

let db: Database.Database;
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

describe("ScheduleService", () => {
  it("groups upcoming series by Taipei date in ascending order", () => {
    const groups = new ScheduleService(db, "zh_TW").schedule("schedule", null);
    expect(groups.map((g) => g.date)).toEqual(["2026-11-02", "2026-11-04", "2026-11-08"]);
    expect(groups[1].series.map((s) => s.id)).toEqual(["lck-r1-scm-bst", "lpl-r1-hbl-jdp"]);
  });

  it("lists results newest first and filters by competition", () => {
    const service = new ScheduleService(db, "zh_TW");
    expect(service.schedule("results", null).flatMap((g) => g.series.map((s) => s.id))).toEqual([
      "worlds-sf1",
    ]);
    expect(service.schedule("schedule", "lck").flatMap((g) => g.series.map((s) => s.id))).toEqual([
      "lck-r1-scm-bst",
    ]);
  });

  it("computes standings from completed series only", () => {
    const st = new ScheduleService(db, "zh_TW").standings("worlds")!;
    expect(st.rows.map((r) => [r.team.code, r.wins, r.losses])).toEqual([
      ["SCM", 1, 0],
      ["HBL", 0, 1],
    ]);
  });

  it("resolves champion names for participants using the game's patch", () => {
    const detail = new ScheduleService(db, "zh_TW").seriesDetail("worlds-sf1")!;
    const top = detail.games[0].participants.find((p) => p.handle === "Arc")!;
    expect(top).toMatchObject({ championName: "李星", championSlug: "LeeSin" });
    // 示範資料只有 4 隻英雄：紅方英雄未知時保持 null，而不是重複或亂填。
    const redTop = detail.games[0].participants.find((p) => p.handle === "Kite")!;
    expect(redTop).toMatchObject({ championId: null, championName: null });
    expect(detail.series.team2?.code).toBe("HBL");
  });

  it("returns null for unknown series", () => {
    expect(new ScheduleService(db, "zh_TW").seriesDetail("nope")).toBeNull();
  });

  it("uses the Taipei calendar day", () => {
    expect(toTaipeiDate("2026-11-04T17:00:00Z")).toBe("2026-11-05");
    expect(groupByDay([])).toEqual([]);
  });
});
