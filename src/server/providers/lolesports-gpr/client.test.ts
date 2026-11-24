import { describe, expect, it } from "vitest";
import { GprError, parseGprPage } from "./client";

const winLoss = (wins: number, losses: number) => ({ __typename: "WinLoss", wins, losses });
const gpr = (gprScore: number, rank: number, dateCalculated: string) => ({
  __typename: "GPR",
  gprScore,
  elo: gprScore + 20,
  rank,
  dateCalculated,
});
const lck = { id: "L1", name: "LCK", slug: "lck", image: "http://x/lck.png" };

function team(id: string, code: string, rank: number, score: number) {
  return {
    __typename: "TeamGPR",
    averageOpponentGPR: 1400,
    teamMatchRecord: winLoss(10, 2),
    teamGameRecord: winLoss(22, 8),
    currentTeamGPR: gpr(score, rank, "2026-11-01T05:00:00Z"),
    previousTeamGPR: gpr(score - 5, rank + 1, "2026-10-31T05:00:00Z"),
    teamGPRHistory: [
      gpr(score, rank, "2026-11-01T05:00:00Z"),
      gpr(score - 5, rank + 1, "2026-10-31T05:00:00Z"),
    ],
    team: {
      id,
      code,
      name: `${code} Esports`,
      slug: code.toLowerCase(),
      image: null,
      homeLeague: lck,
    },
    tournaments: [
      {
        tournamentRecord: winLoss(3, 1),
        tournament: {
          id: "W",
          name: "2026",
          slug: "worlds_2026",
          state: "inProgress",
          league: { name: "Worlds", regionSlug: "intl" },
          standings: [{ team: { id }, placement: 1 }],
        },
      },
      {
        tournamentRecord: winLoss(4, 0),
        tournament: {
          id: "M",
          name: "2026",
          slug: "msi_2026",
          state: "completed",
          league: { name: "MSI", regionSlug: "intl" },
          standings: [{ team: { id }, placement: 2 }],
        },
      },
      {
        tournamentRecord: winLoss(8, 0),
        tournament: {
          id: "D",
          name: "LCK 盃",
          slug: "lck_split_1_2026",
          state: "completed",
          league: { name: "LCK", regionSlug: "kr" },
          standings: [{ team: { id }, placement: 1 }],
        },
      },
    ],
  };
}

/** 模擬頁面：一個 rehydrate 區塊（含 JS 的 undefined）、一個串流事件區塊。 */
function page(...blocks: unknown[]) {
  const push = (b: unknown) =>
    `<script>(window[Symbol.for("ApolloSSRDataTransport")] ??= []).push(${JSON.stringify(b).replace('"__undef__"', "undefined")})</script>`;
  return `<html><body>${blocks.map(push).join("")}</body></html>`;
}

describe("parseGprPage", () => {
  const html = page(
    {
      rehydrate: { a: { data: { teamGPR: [team("2", "HLE", 2, 1541)] } } },
      events: [{ type: "started", options: { nextFetchPolicy: "__undef__" } }],
    },
    {
      rehydrate: {},
      events: [
        { type: "next", value: { data: { teamGPR: [team("1", "GEN", 1, 1552)] } } },
        {
          type: "next",
          value: {
            data: {
              leagueELO: [
                {
                  leagueElo: 1419,
                  league: lck,
                  currentYearRecord: winLoss(20, 5),
                  previousYearRecord: winLoss(18, 6),
                },
              ],
            },
          },
        },
      ],
    },
  );

  it("合併各區塊、依名次排序並正規化欄位", () => {
    const s = parseGprPage(html, 2026);
    expect(s.year).toBe(2026);
    expect(s.calculatedAt).toBe("2026-11-01T05:00:00Z");
    expect(s.teams.map((t) => t.code)).toEqual(["GEN", "HLE"]);
    const gen = s.teams[0];
    expect(gen).toMatchObject({
      rank: 1,
      previousRank: 2,
      score: 1552,
      league: { name: "LCK" },
      matchRecord: { wins: 10, losses: 2 },
    });
    expect(gen.history.map((h) => h.date)).toEqual([
      "2026-10-31T05:00:00Z",
      "2026-11-01T05:00:00Z",
    ]);
    expect(s.leagues).toEqual([
      {
        league: { id: "L1", name: "LCK", slug: "lck", image: "http://x/lck.png" },
        score: 1419,
        currentYear: { wins: 20, losses: 5 },
        previousYear: { wins: 18, losses: 6 },
      },
    ]);
  });

  it("只收國際賽；進行中的賽事沒有名次", () => {
    const gen = parseGprPage(html, 2026).teams[0];
    expect(gen.international).toEqual([
      {
        event: "worlds",
        name: "Worlds",
        state: "inProgress",
        placement: null,
        record: { wins: 3, losses: 1 },
      },
      {
        event: "msi",
        name: "MSI",
        state: "completed",
        placement: 2,
        record: { wins: 4, losses: 0 },
      },
    ]);
  });

  it("找不到資料或格式不符時丟出 GprError", () => {
    expect(() => parseGprPage("<html></html>", 2026)).toThrow(GprError);
    expect(() =>
      parseGprPage(page({ rehydrate: { a: { data: { teamGPR: [{ team: {} }] } } } }), 2026),
    ).toThrow(GprError);
  });
});
