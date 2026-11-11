import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readApexCutoffs, summarizeLadder, syncApexCutoffs } from "./apex-cutoffs-service";

describe("summarizeLadder", () => {
  it("取最低、最高 LP 與人數", () => {
    expect(summarizeLadder([900, 1200, 850])).toEqual({ players: 3, minLp: 850, maxLp: 1200 });
  });
  it("沒人時門檻為 null", () => {
    expect(summarizeLadder([])).toEqual({ players: 0, minLp: null, maxLp: null });
  });
});

describe("syncApexCutoffs", () => {
  const file = () => path.join(mkdtempSync(path.join(os.tmpdir(), "apex-")), "apex.json");
  const lps = { challenger: [1000, 1500], grandmaster: [500, 700], master: [0, 300] };

  it("寫入各伺服器的門檻，依設定順序排列", async () => {
    const f = file();
    const client = { leagueLp: async (_p: string, t: keyof typeof lps) => lps[t] };
    const { data, failed } = await syncApexCutoffs(client, {
      platforms: ["kr", "tw2"],
      file: f,
      now: () => new Date("2026-11-11T00:00:00Z"),
    });
    expect(failed).toEqual([]);
    expect(data.platforms.map((p) => p.platform)).toEqual(["tw2", "kr"]);
    expect(readApexCutoffs(f)?.platforms[1].challenger.minLp).toBe(1000);
  });

  it("某伺服器失敗時沿用上一筆", async () => {
    const f = file();
    const ok = { leagueLp: async (_p: string, t: keyof typeof lps) => lps[t] };
    await syncApexCutoffs(ok, { platforms: ["kr"], file: f, now: () => new Date("2026-11-10") });
    const broken = {
      leagueLp: async () => {
        throw new Error("403");
      },
    };
    const { data, failed } = await syncApexCutoffs(broken, { platforms: ["kr"], file: f });
    expect(failed).toEqual([{ platform: "kr", error: "403" }]);
    expect(data.platforms[0].fetchedAt).toBe(new Date("2026-11-10").toISOString());
  });
});
