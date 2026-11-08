import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGuesses } from "@/server/providers/bilibili/client";
import { BilibiliGuessService } from "./bilibili-guess-service";

// 假的 B 站預測清單（欄位同實測回應；不連線）。
const item = (
  id: number,
  gameType: number,
  stime: number,
  home: [number, string],
  away: [number, string],
  odds: [number, number],
) => ({
  contest: {
    id,
    game_stage: "淘汰赛",
    stime,
    home_team: { id: home[0], title: home[1], sub_title: "", logo: "/bfs/legacy/a.png" },
    away_team: { id: away[0], title: away[1], sub_title: "", logo: null },
    season: { title: "2026全球总决赛", game_type: gameType },
  },
  questions: [
    {
      title: `${home[1]} vs ${away[1]} 的胜者是？`,
      details: [
        { team_id: home[0], option: home[1], odds: odds[0] },
        { team_id: away[0], option: away[1], odds: odds[1] },
      ],
    },
  ],
});
// 2026-11-04 22:00Z 開賽。
const START = 1793829600;
const body = (list: unknown[]) => ({
  code: 0,
  message: "0",
  data: { list, page: { total: list.length } },
});

describe("parseGuesses", () => {
  it("keeps League of Legends winner questions only", () => {
    const parsed = parseGuesses(
      body([
        item(37751, 1, START, [19, "GEN"], [4321, "LYON"], [1.31, 3.9]),
        item(37801, 0, START, [1, "广州TTG"], [2, "重庆狼队"], [1.65, 2.39]),
      ]),
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      contestId: 37751,
      startTime: "2026-11-04T22:00:00.000Z",
      odds: [1.31, 3.9],
      teams: [{ code: "GEN", logo: "https://i0.hdslb.com/bfs/legacy/a.png" }, { code: "LYON" }],
    });
  });

  it("rejects error responses", () => {
    expect(() => parseGuesses({ code: -412, message: "请求被拦截" })).toThrow(/-412/);
  });
});

describe("BilibiliGuessService", () => {
  const teams = [
    { code: "LYON", name: "LYON" },
    { code: "GEN", name: "Gen.G Esports" },
  ];

  it("orders odds by the given teams and keeps the last odds after the contest leaves the list", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "bilibili-"));
    let clock = Date.parse("2026-11-04T12:00:00Z");
    let list: unknown[] = [item(37751, 1, START, [19, "GEN"], [4321, "LYON"], [1.31, 3.9])];
    let ok = true;
    const make = () =>
      new BilibiliGuessService({
        env: { MARKET_ODDS: "on" },
        cacheDir,
        now: () => new Date(clock),
        log: () => {},
        fetchImpl: async () => {
          if (!ok) throw new TypeError("fetch failed");
          return Response.json(body(list));
        },
      });
    const service = make();
    const input = { startTime: "2026-11-04T22:00:00Z", teams };
    const open = await service.forLiveEvent(input);
    // 傳入順序是 LYON、GEN：賠率對調；隱含勝率 = 1 ÷ 賠率後正規化。
    expect(open?.odds).toEqual([3.9, 1.31]);
    expect(open!.probabilities[1]).toBeCloseTo(1 / 1.31 / (1 / 1.31 + 1 / 3.9));
    expect(open?.closed).toBe(false);

    // 開賽後從清單消失：仍顯示最後一次看到的賠率，標為已截止。
    list = [];
    clock += 11 * 3_600_000;
    // 第一次呼叫先回快照、背景更新；等更新完成再讀。
    await service.forLiveEvent(input);
    await new Promise((r) => setTimeout(r, 0));
    const closed = await service.forLiveEvent(input);
    expect(closed?.odds).toEqual([3.9, 1.31]);
    expect(closed?.closed).toBe(true);

    // 重啟後連不上：從快照沿用（ADR-043）。
    ok = false;
    expect((await make().forLiveEvent(input))?.odds).toEqual([3.9, 1.31]);
  });

  it("does nothing when the feature is off", async () => {
    const service = new BilibiliGuessService({
      env: {},
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    expect(await service.forLiveEvent({ startTime: "2026-11-04T22:00:00Z", teams })).toBeNull();
  });
});
