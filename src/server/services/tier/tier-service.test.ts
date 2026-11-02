import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { moveChampion } from "@/lib/tier/tier-list";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import { TierService } from "./tier-service";

let db: Database.Database;
let n = 0;
const service = () =>
  new TierService(
    db,
    () => new Date(Date.UTC(2026, 10, 2, 0, 0, n)),
    () => `id${++n}`,
    "zh_TW",
  );

beforeEach(async () => {
  db = openDatabase(":memory:");
  n = 0;
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
});

describe("TierService", () => {
  it("creates a list bound to the active version and persists edits", () => {
    const s = service();
    const created = s.create("LCK 16.21");
    expect(created.filters.version).toBe("16.21.1");
    const edited = moveChampion(created, "103", "t1");
    expect(s.save(edited)).toMatchObject({ ok: true });
    expect(s.get(created.id)!.tiers[0].championIds).toEqual(["103"]);
    expect(s.list().map((l) => l.name)).toEqual(["LCK 16.21"]);
  });

  it("rejects invalid or unknown lists", () => {
    const s = service();
    expect(s.save({ id: "x" })).toMatchObject({ ok: false });
    const created = s.create("a");
    expect(s.save({ ...created, id: "ghost" })).toEqual({ ok: false, error: "找不到這份 Tier 表" });
  });

  it("imports as a new copy without overwriting", () => {
    const s = service();
    const original = s.create("原始");
    const result = s.importAsNew(moveChampion(original, "22", "t2"));
    expect(result.ok).toBe(true);
    expect(s.list()).toHaveLength(2);
    expect(s.get(original.id)!.tiers[1].championIds).toEqual([]);
  });

  it("deletes lists", () => {
    const s = service();
    const l = s.create("x");
    expect(s.remove(l.id)).toBe(true);
    expect(s.remove(l.id)).toBe(false);
  });
});
