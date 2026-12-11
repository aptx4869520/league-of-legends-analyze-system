import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { RIOT_PROVIDER } from "./soloq-crawl";
import { olderRangeLabel, resolveSoloqRange } from "./soloq-range";

const NOW = new Date("2026-12-11T15:00:00Z");
/** 測試用門檻：一天 2 場就算整天。 */
const MIN = 2;

function setup() {
  const db = openDatabase(":memory:");
  let id = 0;
  const add = (day: string, n: number, fetchedAt = "2026-11-20T00:00:00.000Z") => {
    for (let i = 0; i < n; i++)
      db.prepare(
        "INSERT INTO soloq_match (id, platform, queue_id, game_start, fetched_at) VALUES (?, 'kr', 420, ?, ?)",
      ).run(`KR_${++id}`, new Date(`${day}T12:00:00+08:00`).toISOString(), fetchedAt);
  };
  return { db, add };
}

describe("resolveSoloqRange", () => {
  it("近期有整天的資料時用現在往回推的範圍", () => {
    const { db, add } = setup();
    add("2026-11-14", 5);
    add("2026-12-09", 2);
    const r = resolveSoloqRange(db, "14d", NOW, MIN);
    expect(r.older).toBe(false);
    expect(r.end).toEqual(NOW);
    expect(olderRangeLabel(r)).toBeNull();
  });

  it("近期只有零星幾場時退回最近一段，略過不完整的最後一天", () => {
    const { db, add } = setup();
    for (let d = 1; d <= 14; d++) add(`2026-11-${String(d).padStart(2, "0")}`, 3);
    add("2026-11-15", 1);
    add("2026-12-10", 1);
    expect(olderRangeLabel(resolveSoloqRange(db, "14d", NOW, MIN))).toBe("11/1–11/14");
    expect(olderRangeLabel(resolveSoloqRange(db, "3d", NOW, MIN))).toBe("11/12–11/14");
    expect(olderRangeLabel(resolveSoloqRange(db, "yesterday", NOW, MIN))).toBe("11/14");
  });

  it("補抓進行中的新對局先不算，抓完才切換", () => {
    const { db, add } = setup();
    add("2026-11-14", 3);
    let at = new Date("2026-12-11T10:00:00Z");
    const runs = new ProvenanceRepository(db, () => at);
    runs.upsertProvider(RIOT_PROVIDER);
    const run = runs.startSyncRun(RIOT_PROVIDER.id, "soloq:kr:master:14d");
    at = new Date("2026-12-11T10:05:00Z");
    // 重複啟動後被停掉、永遠停在 running 的另一筆。
    runs.startSyncRun(RIOT_PROVIDER.id, "soloq:kr:master:14d");
    add("2026-12-09", 5, "2026-12-11T12:00:00.000Z");
    expect(resolveSoloqRange(db, "14d", NOW, MIN).older).toBe(true);
    at = new Date("2026-12-11T14:00:00Z");
    runs.finishSyncRun(run, { status: "succeeded", itemsWritten: 5 });
    expect(resolveSoloqRange(db, "14d", NOW, MIN).older).toBe(false);
  });

  it("沒有任何整天的資料時維持原本的範圍", () => {
    const { db, add } = setup();
    expect(resolveSoloqRange(db, "7d", NOW, MIN).older).toBe(false);
    add("2026-11-14", 1);
    expect(resolveSoloqRange(db, "7d", NOW, MIN).older).toBe(false);
  });
});
