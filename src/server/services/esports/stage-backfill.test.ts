import { describe, expect, it } from "vitest";
import { matchStages, stageOfRow, type LocalSeries } from "./stage-backfill";

const PAGE = "2023 Season World Championship";
const local = (over: Partial<LocalSeries> & { id: string }): LocalSeries => ({
  team1Id: "t1",
  team2Id: "gen",
  scheduledAt: "2023-10-20T09:00:00Z",
  team1Score: 1,
  team2Score: 0,
  ...over,
});
const row = (over: Record<string, string | null> = {}) => ({
  OverviewPage: `${PAGE}/Main Event`,
  Tab: "Round 1",
  Round: null,
  Team1: "T1",
  Team2: "Gen.G",
  At: "2023-10-20 09:00:00",
  S1: "1",
  S2: "0",
  ...over,
});
const names = new Map([
  ["t1", ["T1"]],
  ["gen", ["Gen.G"]],
]);

describe("stageOfRow", () => {
  it("子頁加輪次，格式與 Leaguepedia 匯入相同；只有主頁時就是輪次", () => {
    expect(stageOfRow(row(), PAGE)).toBe("Main Event · Round 1");
    expect(stageOfRow(row({ OverviewPage: PAGE, Tab: "Day 1" }), PAGE)).toBe("Day 1");
    expect(stageOfRow(row({ Tab: null }), PAGE)).toBeNull();
  });
});

describe("matchStages", () => {
  it("時間與兩隊對上就補階段，主客相反也算", () => {
    const r = matchStages(
      [row({ Team1: "Gen.G", Team2: "T1", S1: "0", S2: "1" })],
      PAGE,
      [local({ id: "a" })],
      names,
      [],
    );
    expect(r.updates).toEqual([{ seriesId: "a", stage: "Main Event · Round 1" }]);
    expect(r.unmatchedLocal).toEqual([]);
  });

  it("沿改名紀錄對到現在的隊名，隊名括號說明會去掉", () => {
    const r = matchStages(
      [row({ Team1: "SK Telecom T1 (Korean Team)" })],
      PAGE,
      [local({ id: "a" })],
      names,
      [{ from: "SK Telecom T1", to: "T1", verb: "rename" }] as never,
    );
    expect(r.updates).toHaveLength(1);
    expect(r.unknownTeams).toEqual([]);
  });

  it("超過 36 小時不算同一場；對不到的兩邊都列出來，隊名不認得也列出", () => {
    const r = matchStages(
      [row({ At: "2023-10-25 09:00:00" }), row({ Team1: "Unknown FC" })],
      PAGE,
      [local({ id: "a" })],
      names,
      [],
    );
    expect(r.updates).toEqual([]);
    expect(r.unmatchedRemote).toHaveLength(2);
    expect(r.unmatchedLocal).toEqual(["a"]);
    expect(r.unknownTeams).toEqual(["Unknown FC"]);
  });

  it("同一對打兩場時依比分配對，一場本機系列賽只用一次", () => {
    const r = matchStages(
      [row({ Tab: "Round 1", S1: "0", S2: "1" }), row({ Tab: "Round 3", S1: "1", S2: "0" })],
      PAGE,
      [local({ id: "win" }), local({ id: "lose", team1Score: 0, team2Score: 1 })],
      names,
      [],
    );
    expect(r.updates).toEqual([
      { seriesId: "lose", stage: "Main Event · Round 1" },
      { seriesId: "win", stage: "Main Event · Round 3" },
    ]);
  });

  it("只有一場可對、比分不同：照補階段並列出差異（本機比分可能不完整）", () => {
    const r = matchStages([row({ S1: "0", S2: "1" })], PAGE, [local({ id: "a" })], names, []);
    expect(r.updates).toEqual([{ seriesId: "a", stage: "Main Event · Round 1" }]);
    expect(r.scoreDiffs).toEqual([
      expect.objectContaining({ seriesId: "a", lpScore: "0-1", localScore: "1-0" }),
    ]);
    expect(r.conflicts).toEqual([]);
  });

  it("多場可選又都比分不同：分不出是哪一場，不寫入", () => {
    const r = matchStages(
      [row({ S1: "3", S2: "2" })],
      PAGE,
      [local({ id: "a" }), local({ id: "b", scheduledAt: "2023-10-20T15:00:00Z" })],
      names,
      [],
    );
    expect(r.updates).toEqual([]);
    expect(r.conflicts).toHaveLength(1);
  });

  it("賽區後綴會去掉", () => {
    const r = matchStages([row({ Team1: "T1.KR" })], PAGE, [local({ id: "a" })], names, []);
    expect(r.updates).toHaveLength(1);
  });
});
