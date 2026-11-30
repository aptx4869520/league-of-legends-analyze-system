import { describe, expect, it } from "vitest";
import type { GprSnapshot, GprTeam } from "@/lib/domain/gpr";
import { compareByGprRank, findGprTeam, gprRankByTeamId, pairGprTeams } from "./gpr-service";

describe("compareByGprRank", () => {
  const ranks = new Map([
    ["gen", 1],
    ["t1", 4],
  ]);
  const sort = (names: string[]) =>
    names
      .map((id) => ({ id, name: id }))
      .sort(compareByGprRank(ranks))
      .map((t) => t.id);

  it("名次高的在前，不照字母", () => {
    expect(sort(["t1", "gen"])).toEqual(["gen", "t1"]);
  });

  it("沒有名次的排在後面，彼此依隊名", () => {
    expect(sort(["zeta", "alpha", "t1"])).toEqual(["t1", "alpha", "zeta"]);
  });
});

describe("gprRankByTeamId", () => {
  it("沒有快照時回傳空的對照表", () => {
    expect(gprRankByTeamId(null, [{ id: "t1", code: "T1", name: "T1" }]).size).toBe(0);
  });
});

const team = (id: string, code: string, name: string): GprTeam => ({
  id,
  code,
  name,
  slug: id,
  image: null,
  league: null,
  rank: 1,
  score: 1500,
  previousRank: null,
  previousScore: null,
  matchRecord: { wins: 0, losses: 0 },
  gameRecord: { wins: 0, losses: 0 },
  averageOpponentScore: null,
  history: [],
  international: [],
});

const snapshot: GprSnapshot = {
  year: 2026,
  calculatedAt: null,
  leagues: [],
  teams: [
    team("gen", "GEN", "Gen.G Esports"),
    team("tlaw", "TLAW", "Team Liquid Alienware"),
    team("lyon", "LYON", "LYON"),
    team("t1", "T1", "T1"),
    team("tl-a", "TL", "Team Luna"),
    team("tl-b", "TL", "Tiger Legends"),
  ],
};

describe("findGprTeam", () => {
  it("名稱相同優先，其次唯一的簡稱", () => {
    expect(findGprTeam(snapshot, { code: "T1", name: "T1" })?.id).toBe("t1");
    expect(findGprTeam(snapshot, { code: "GEN", name: "Gen.G" })?.id).toBe("gen");
  });

  it("簡稱重複時要名稱相近；改名的隊伍用名稱前綴比對", () => {
    expect(findGprTeam(snapshot, { code: "TL", name: "Team Liquid" })?.id).toBe("tlaw");
    expect(findGprTeam(snapshot, { code: "L2AT", name: "LYON (2024 American Team)" })?.id).toBe(
      "lyon",
    );
    expect(findGprTeam(snapshot, { code: "TL", name: "Totally Lost" })).toBeNull();
    // 二軍名稱較長，不可配給一軍。
    expect(findGprTeam(snapshot, { code: "GENA", name: "Gen.G Esports Academy" })).toBeNull();
  });

  it("pairGprTeams 以 GPR 隊伍 ID 為鍵、每隊只配一次", () => {
    const m = pairGprTeams(snapshot, [
      { code: "T1", name: "T1" },
      { code: "T1", name: "T1 Academy" },
    ]);
    expect(m.get("t1")).toEqual({ code: "T1", name: "T1" });
    expect(m.size).toBe(1);
  });

  it("名稱完全相同的優先，不被名單前面同簡稱的隊伍搶走（TT：Team TheShy vs ThunderTalk Gaming）", () => {
    const snap: GprSnapshot = { ...snapshot, teams: [team("tt", "TT", "ThunderTalk Gaming")] };
    const m = pairGprTeams(snap, [
      { code: "TT", name: "Team TheShy" },
      { code: "TT", name: "ThunderTalk Gaming" },
    ]);
    expect(m.get("tt")?.name).toBe("ThunderTalk Gaming");
  });
});
