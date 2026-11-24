import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ProSoloqRepository } from "@/server/repositories/pro-soloq-repository";
import { capturePreviousScores, PREVIOUS_SCORES_FILE, type PreviousScores } from "./pro-soloq-sync";

const repoWith = (lp: number) =>
  ({
    accounts: () => [
      { puuid: "a", tier: "CHALLENGER", division: null, lp },
      { puuid: "b", tier: null, division: null, lp: null },
    ],
  }) as unknown as ProSoloqRepository;

describe("capturePreviousScores", () => {
  it("每天只拍一次：同一天重跑不覆寫，隔天才換成新的分數", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "pro-soloq-"));
    const read = () =>
      JSON.parse(readFileSync(path.join(dir, PREVIOUS_SCORES_FILE), "utf8")) as PreviousScores;
    capturePreviousScores(repoWith(100), dir, new Date("2026-11-08T03:00:00Z"));
    const first = read();
    expect(first.date).toBe("2026-11-08");
    expect(Object.keys(first.scores)).toEqual(["a"]);
    capturePreviousScores(repoWith(900), dir, new Date("2026-11-08T20:00:00Z"));
    expect(read().scores.a).toBe(first.scores.a);
    capturePreviousScores(repoWith(900), dir, new Date("2026-11-09T03:00:00Z"));
    expect(read().scores.a).toBeGreaterThan(first.scores.a);
  });
});
