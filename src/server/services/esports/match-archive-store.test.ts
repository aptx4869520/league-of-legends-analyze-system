import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  archiveForSeries,
  mergeArchive,
  readArchive,
  writeArchive,
  type MatchArchive,
} from "./match-archive-store";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const base = (over: Partial<MatchArchive> = {}): MatchArchive => ({
  version: 1,
  eventId: "123",
  localSeriesId: "s1",
  createdAt: "2026-11-05T00:00:00Z",
  savedAt: "2026-11-05T00:00:00Z",
  item: {
    eventId: "123",
    startTime: "2026-11-04T22:00:00Z",
    state: "completed",
    leagueSlug: "worlds",
    blockName: null,
    bestOf: 5,
    teams: [],
    games: [],
    localSeriesId: "s1",
  },
  games: {},
  summaries: [],
  market: null,
  kalshi: null,
  bookmaker: null,
  bilibili: null,
  hupu: null,
  ...over,
});

describe("match archive store", () => {
  it("寫入後可依賽事或系列賽讀回；ID 格式不符時不讀", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "archive-"));
    dirs.push(dir);
    writeArchive(base(), dir);
    expect(readArchive("123", dir)?.localSeriesId).toBe("s1");
    expect(archiveForSeries("s1", dir)?.eventId).toBe("123");
    expect(readArchive("../x", dir)).toBeNull();
  });

  it("合併：新的取不到時保留舊的，各局合併，建立時間沿用", () => {
    const prev = base({
      market: { slug: "old" } as unknown as MatchArchive["market"],
      games: { "1": { gameNumber: 1 } as unknown as MatchArchive["games"][string] },
    });
    const next = base({
      createdAt: "2026-11-06T00:00:00Z",
      savedAt: "2026-11-06T00:00:00Z",
      games: { "2": { gameNumber: 2 } as unknown as MatchArchive["games"][string] },
    });
    const m = mergeArchive(prev, next);
    expect(m.market).toEqual({ slug: "old" });
    expect(Object.keys(m.games)).toEqual(["1", "2"]);
    expect(m.createdAt).toBe("2026-11-05T00:00:00Z");
    expect(m.savedAt).toBe("2026-11-06T00:00:00Z");
  });
});
