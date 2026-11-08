import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { goldAtMinute } from "@/server/providers/riot/client";
import { readLpHistory, saveLpSnapshot } from "./pro-soloq-sync";

describe("goldAtMinute", () => {
  it("取第 N 分鐘各格（slot 0–9）的總金錢；那一分鐘不存在時為空", () => {
    const frames = Array.from({ length: 16 }, (_, m) => ({
      participantFrames: { "1": { totalGold: 500 + m * 100 }, "6": { totalGold: 500 + m * 90 } },
    }));
    const g = goldAtMinute({ info: { frames } }, 15);
    expect(g.get(0)).toBe(2000);
    expect(g.get(5)).toBe(1850);
    expect(goldAtMinute({ info: { frames: frames.slice(0, 10) } }, 15).size).toBe(0);
  });
});

describe("saveLpSnapshot", () => {
  it("同一天重跑合併，只保留最近 15 天", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "lp-"));
    for (let d = 1; d <= 17; d++)
      saveLpSnapshot(dir, new Date(Date.UTC(2026, 9, d, 12)), {
        a: { tier: "MASTER", division: null, lp: d * 10 },
      });
    saveLpSnapshot(dir, new Date(Date.UTC(2026, 9, 17, 20)), {
      b: { tier: "GRANDMASTER", division: null, lp: 700 },
    });
    const h = readLpHistory(dir);
    expect(h).toHaveLength(15);
    expect(h[0].date).toBe("2026-10-03");
    expect(h.at(-1)?.ranks).toMatchObject({ a: { lp: 170 }, b: { lp: 700 } });
  });
});
