import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { fixtureFetcher } from "@/server/providers/ddragon/fixture-fetcher";
import type { JsonFetcher } from "@/server/providers/ddragon/client";
import { CatalogService } from "./catalog-service";
import { syncCatalog } from "./catalog-sync";

let db: Database.Database;
let t: number;
const now = () => new Date(Date.UTC(2026, 10, 2, 0, 0, t++));
beforeEach(() => {
  db = openDatabase(":memory:");
  t = 0;
});

const sync = (opts: { version?: string; fetchJson?: JsonFetcher } = {}) =>
  syncCatalog({ db, source: "fixture", locale: "zh_TW", now, ...opts });

describe("syncCatalog (AC-01)", () => {
  it("syncs the newest version and activates it", async () => {
    const result = await sync();
    expect(result).toMatchObject({ ok: true, version: "16.21.1", champions: 4, items: 4 });
    const status = new CatalogService(db).status();
    expect(status.activePatch?.version).toBe("16.21.1");
    expect(status.stale).toBe(false);
  });

  it("keeps the previous active version when a later sync fails validation", async () => {
    await sync({ version: "16.20" });
    const real = fixtureFetcher();
    const corrupt: JsonFetcher = async (p) =>
      p.includes("item.json") ? { version: "16.21.1", data: { "1": { name: "" } } } : real(p);
    const result = await sync({ fetchJson: corrupt });
    expect(result.ok).toBe(false);

    const status = new CatalogService(db).status();
    expect(status.activePatch?.version).toBe("16.20.1");
    expect(status.patches.map((p) => p.version)).toEqual(["16.20.1"]);
    expect(status.lastAttempt?.status).toBe("failed");
    expect(status.stale).toBe(true);
  });

  it("records network failures without touching data", async () => {
    const offline: JsonFetcher = async () => {
      throw new Error("fetch failed");
    };
    const result = await sync({ fetchJson: offline });
    expect(result).toMatchObject({ ok: false, error: "fetch failed" });
    expect(new CatalogService(db).status()).toMatchObject({
      activePatch: null,
      lastSuccessAt: null,
      stale: false,
    });
  });

  it("re-syncing the same version replaces it atomically", async () => {
    await sync();
    await sync();
    expect(new CatalogService(db).champions("16.21.1")).toHaveLength(4);
  });
});

describe("CatalogService version resolution (AC-07)", () => {
  it("serves a requested older version and flags missing versions as fallback", async () => {
    await sync({ version: "16.20" });
    await sync({ version: "16.21" });
    const service = new CatalogService(db);

    expect(service.resolveVersion("16.20.1")).toEqual({
      version: "16.20.1",
      requested: "16.20.1",
      fallback: false,
    });
    expect(service.resolveVersion("15.1.1")).toEqual({
      version: "16.21.1",
      requested: "15.1.1",
      fallback: true,
    });

    const old = service.champion("ashe", "16.20.1")!;
    const current = service.champion("Ashe", "16.21.1")!;
    expect(old.stats.attackdamage).toBe(61);
    expect(current.stats.attackdamage).toBe(59);
  });

  it("compares a champion with the previous synced version", async () => {
    await sync({ version: "16.20" });
    await sync({ version: "16.21" });
    const service = new CatalogService(db);
    const changes = service.championChanges("Ashe", "16.21.1")!;
    expect(changes.fromVersion).toBe("16.20.1");
    expect(changes.diff.stats).toContainEqual({
      key: "attackdamage",
      label: "攻擊力",
      from: 61,
      to: 59,
    });
    expect(service.championChanges("Ashe", "16.20.1")).toBeNull();
  });

  it("returns null version when nothing has been synced", () => {
    expect(new CatalogService(db).resolveVersion()).toEqual({
      version: null,
      requested: null,
      fallback: false,
    });
  });
});
