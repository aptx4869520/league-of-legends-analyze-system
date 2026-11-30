import { describe, expect, it } from "vitest";
import { CUP_COMPETITIONS, countsForStats, dbKindOf, SUPPORTED_COMPETITIONS } from "./competitions";

describe("盃賽設定（使用者 2026-11-25）", () => {
  it("盃賽不算統計，其餘賽事都算", () => {
    expect(countsForStats("kespa-cup")).toBe(false);
    expect(countsForStats("asian-games")).toBe(false);
    expect(countsForStats("lck")).toBe(true);
    expect(countsForStats("worlds")).toBe(true);
  });

  it("存進資料庫的類別只會是 league／international", () => {
    for (const c of SUPPORTED_COMPETITIONS)
      expect(["league", "international"]).toContain(dbKindOf(c));
  });

  it("Leaguepedia 賽事頁比對：只收正賽，不收資格賽與表演賽", () => {
    const match = (page: string) =>
      CUP_COMPETITIONS.find((c) => c.leaguepediaPages?.test(page))?.id;
    expect(match("2025 LoL KeSPA Cup")).toBe("kespa-cup");
    expect(match("Demacia Cup 2024")).toBe("demacia-cup");
    expect(match("2026 Demacia Cup Global Invitational")).toBe("demacia-cup");
    expect(match("2026 Asian Games")).toBe("asian-games");
    expect(match("LCK 2026 Season Opening")).toBe("lck-opening");
    expect(match("2026 Asian Games/Qualifier")).toBeUndefined();
    expect(match("KOREA Pre Evaluation for 2026 Asian Games")).toBeUndefined();
    expect(match("LPL All-Star 2024")).toBeUndefined();
  });
});
