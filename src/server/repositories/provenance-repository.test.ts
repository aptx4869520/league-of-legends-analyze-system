import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { ProvenanceRepository } from "./provenance-repository";

let db: Database.Database;
let repo: ProvenanceRepository;
let tick: number;
const clock = () => new Date(Date.UTC(2026, 10, 2, 0, 0, tick++));

beforeEach(() => {
  db = openDatabase(":memory:");
  tick = 0;
  repo = new ProvenanceRepository(db, clock);
  repo.upsertProvider({
    id: "riot-data-dragon",
    name: "Riot Data Dragon",
    kind: "official",
    licenseStatus: "approved",
    termsUrl: "https://developer.riotgames.com/docs/lol",
    checkedAt: "2026-11-02",
  });
});

describe("sync runs", () => {
  it("returns null when nothing has synced yet", () => {
    expect(repo.lastSuccessfulSync()).toBeNull();
  });

  it("tracks the latest successful run and ignores failures", () => {
    const ok = repo.startSyncRun("riot-data-dragon", "champions");
    repo.finishSyncRun(ok, { status: "succeeded", itemsWritten: 170 });
    const bad = repo.startSyncRun("riot-data-dragon", "champions");
    repo.finishSyncRun(bad, { status: "failed", error: "HTTP 503" });

    const last = repo.lastSuccessfulSync({ resource: "champions" });
    expect(last?.id).toBe(ok);
    expect(last?.itemsWritten).toBe(170);
    expect(repo.latestSyncRun("riot-data-dragon", "champions")).toMatchObject({
      id: bad,
      status: "failed",
      error: "HTTP 503",
    });
  });

  it("refuses to finish a run twice", () => {
    const id = repo.startSyncRun("riot-data-dragon", "items");
    repo.finishSyncRun(id, { status: "succeeded", itemsWritten: 1 });
    expect(() => repo.finishSyncRun(id, { status: "failed", error: "x" })).toThrow();
  });
});

describe("external identities", () => {
  it("maps and resolves external ids", () => {
    repo.linkExternalId("riot-data-dragon", "champion", "103", "ahri");
    repo.linkExternalId("riot-data-dragon", "champion", "103", "ahri"); // idempotent
    expect(repo.resolveExternalId("riot-data-dragon", "champion", "103")).toBe("ahri");
    expect(repo.resolveExternalId("riot-data-dragon", "champion", "999")).toBeNull();
  });

  it("rejects remapping an external id to a different entity", () => {
    repo.linkExternalId("riot-data-dragon", "champion", "103", "ahri");
    expect(() => repo.linkExternalId("riot-data-dragon", "champion", "103", "akali")).toThrow(
      /already maps/,
    );
  });
});

describe("manual edits", () => {
  it("keeps before, after, reason and time in order", () => {
    repo.recordManualEdit({
      entityType: "game_event",
      entityId: "e1",
      field: "payload.dragon",
      before: "infernal",
      after: "ocean",
      reason: "看錯龍種",
    });
    expect(repo.manualEdits("game_event", "e1")).toEqual([
      {
        field: "payload.dragon",
        before: "infernal",
        after: "ocean",
        reason: "看錯龍種",
        editedAt: "2026-11-02T00:00:00.000Z",
      },
    ]);
  });

  it("requires a reason", () => {
    expect(() =>
      repo.recordManualEdit({
        entityType: "x",
        entityId: "1",
        field: "f",
        before: 1,
        after: 2,
        reason: " ",
      }),
    ).toThrow(/reason/);
  });
});

describe("observations", () => {
  it("rejects unknown data modes at the database level", () => {
    expect(() =>
      repo.recordObservation({
        providerId: "riot-data-dragon",
        entityType: "champion",
        entityId: "ahri",
        dataMode: "LIVE" as never,
        confidence: "authoritative",
        licenseStatus: "approved",
        fetchedAt: "2026-11-02T00:00:00.000Z",
      }),
    ).toThrow(/CHECK/);
  });
});
