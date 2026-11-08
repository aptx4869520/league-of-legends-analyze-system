import { describe, expect, it } from "vitest";
import { body, eventMatch } from "@/server/providers/lolesports-live/test-helpers";
import { inferWinner, LiveGameService } from "./live-game-service";
import { LiveScoreService } from "./live-score-service";

const START = Date.parse("2026-11-03T22:10:00Z");

const teamFrame = (gold: number, kills: number) => ({
  totalGold: gold,
  inhibitors: 0,
  towers: 1,
  barons: 0,
  totalKills: kills,
  dragons: ["ocean"],
  participants: [
    {
      participantId: 1,
      totalGold: gold / 5,
      level: 9,
      kills,
      deaths: 0,
      assists: 1,
      creepScore: 150,
      currentHealth: 500,
      maxHealth: 1000,
    },
  ],
});
const meta = (prefix: string, id: number) => ({
  participantMetadata: [
    { participantId: id, summonerName: `${prefix} Player${id}`, championId: "Ahri", role: "mid" },
  ],
});
/** 時間 t（毫秒）時藍方（IG）比紅方（TES）多 t/100 金。 */
const windowAt = (t: number) => ({
  esportsGameId: "g2",
  gameMetadata: {
    patchVersion: "16.21",
    blueTeamMetadata: meta("IG", 1),
    redTeamMetadata: meta("TES", 6),
  },
  frames: [
    {
      rfc460Timestamp: new Date(START + t).toISOString(),
      gameState: "in_game",
      blueTeam: teamFrame(20_000 + t / 100, 3),
      redTeam: teamFrame(20_000, 1),
    },
  ],
});

function setup(
  now: Date,
  options: {
    failDetails?: () => boolean;
    /** 帶時間的 window 查詢回 404（來源時有時無）。 */
    missing?: (startingTime: string) => boolean;
  } = {},
) {
  const urls: string[] = [];
  const fetchImpl = async (url: string) => {
    urls.push(url);
    if (url.includes("/api/gql"))
      return Response.json(
        body([
          eventMatch(
            "ev1",
            "2026-11-03T22:00:00Z",
            "inProgress",
            [
              ["TES", "TOP ESPORTS", 1],
              ["IG", "Invictus Gaming", 0],
            ],
            [
              [1, "completed"],
              [2, "inProgress"],
              [3, "unstarted"],
            ],
          ),
        ]),
      );
    if (url.includes("/details/") && options.failDetails?.())
      return new Response("error", { status: 500 });
    if (url.includes("/details/"))
      return Response.json({
        frames: [
          {
            rfc460Timestamp: "x",
            participants: [
              {
                participantId: 1,
                items: [3089],
                killParticipation: 0.5,
                championDamageShare: 0.3,
                wardsPlaced: 4,
              },
            ],
          },
        ],
      });
    const at = new URL(url).searchParams.get("startingTime");
    if (at && options.missing?.(at)) return new Response("", { status: 404 });
    const t = at ? Math.min(Date.parse(at), now.getTime() - 60_000) - START : 0;
    return Response.json(windowAt(t));
  };
  const scores = new LiveScoreService({ now: () => now, fetchImpl, log: () => {} });
  const service = new LiveGameService(scores, { now: () => now, fetchImpl, localSeries: () => [] });
  return { service, urls };
}

describe("LiveGameService.game", () => {
  it("picks the game in progress, maps sides by player prefix and backfills the gold line", async () => {
    const now = new Date(START + 11 * 60_000);
    const { service, urls } = setup(now);
    const view = await service.game("ev1");
    expect(view).toMatchObject({ gameNumber: 2, state: "in_game", patch: "16.21" });
    // lolesports 的第一隊是 TES，但藍方是 IG（選手名稱前綴）。
    expect(view!.blue).toMatchObject({ code: "IG", kills: 3 });
    expect(view!.red).toMatchObject({ code: "TES", kills: 1 });
    expect(view!.players[0]).toMatchObject({
      name: "Player1",
      items: [3089],
      killParticipation: 0.5,
    });
    // 開局到現在 10 分鐘：每分鐘補一點。
    expect(view!.gold.length).toBeGreaterThanOrEqual(10);
    expect(view!.gold.at(-1)!.diff).toBeGreaterThan(view!.gold[0].diff);
    expect(view!.notes[0].favors).toBe("blue");
    const count = urls.length;
    // 10 秒內再查走快取。
    await service.game("ev1");
    expect(urls.length).toBe(count);
  });

  it("stale 模式：快取過期時先回舊資料、背景更新，下一次拿到新的", async () => {
    const now = new Date(START + 11 * 60_000);
    const { service, urls } = setup(now);
    const first = await service.game("ev1");
    const count = urls.length;
    now.setTime(now.getTime() + 20_000);
    const stale = await service.game("ev1", null, { stale: true });
    // 立刻回傳同一筆舊資料，背景更新。
    expect(stale).toBe(first);
    let fresh = stale;
    for (let i = 0; i < 50 && fresh === first; i++) {
      await new Promise((r) => setTimeout(r, 0));
      fresh = await service.game("ev1", null, { stale: true });
    }
    expect(fresh).not.toBe(first);
    expect(urls.length).toBeGreaterThan(count);
  });

  it("帶時間的查詢回 404 時往前 10 秒再試，不退回開頭影格", async () => {
    const now = new Date(START + 11 * 60_000);
    const exact = new Date(Math.floor((now.getTime() - 60_000) / 10_000) * 10_000).toISOString();
    const { service } = setup(now, { missing: (at) => at === exact });
    const view = await service.game("ev1");
    expect(view!.statsFrozen).toBe(false);
    expect(view!.elapsedMs).toBeGreaterThan(9 * 60_000);
  });

  it("之後的查詢全部 404 時保留已有進度的畫面，不被開頭影格蓋掉", async () => {
    const now = new Date(START + 11 * 60_000);
    let gone = false;
    const { service } = setup(now, { missing: () => gone });
    const first = await service.game("ev1");
    gone = true;
    now.setTime(now.getTime() + 20_000);
    const later = await service.game("ev1");
    expect(later).toBe(first);
    expect(later!.elapsedMs).toBeGreaterThan(0);
  });

  it("keeps the last player details when a later details request fails", async () => {
    const now = new Date(START + 11 * 60_000);
    let fail = false;
    const { service } = setup(now, { failDetails: () => fail });
    expect((await service.game("ev1"))!.players[0].items).toEqual([3089]);
    fail = true;
    // 超過 10 秒快取後重新取得：details 失敗，仍沿用上一次的出裝與參團率。
    now.setTime(now.getTime() + 20_000);
    const view = await service.game("ev1");
    expect(view!.players[0]).toMatchObject({ items: [3089], killParticipation: 0.5 });
  });

  it("summarises kills per finished and live game, keyed by team code", async () => {
    const { service } = setup(new Date(START + 11 * 60_000));
    const games = await service.gameSummaries("ev1");
    // 第 3 局未開始，不列；藍方是 IG（3 殺）、紅方 TES（1 殺），塔數不足以判定勝方。
    expect(games.map((g) => g.number)).toEqual([1, 2]);
    expect(games[0]).toMatchObject({ state: "completed", winner: null, kills: { IG: 3, TES: 1 } });
    expect(games[1]).toMatchObject({ state: "inProgress", kills: { IG: 3, TES: 1 } });
    expect(await service.gameWinners("ev1")).toEqual({});
  });

  it("returns an empty view for a game that has not started", async () => {
    const { service, urls } = setup(new Date(START + 60_000));
    const view = await service.game("ev1", 3);
    expect(view).toMatchObject({ gameNumber: 3, state: "unstarted", players: [] });
    expect(urls.some((u) => u.includes("livestats"))).toBe(false);
  });

  it("returns null for an unknown event", async () => {
    const { service } = setup(new Date(START));
    expect(await service.game("nope")).toBeNull();
  });
});

describe("inferWinner", () => {
  const frame = (blue: [number, number], red: [number, number]) =>
    ({
      rfc460Timestamp: "x",
      gameState: "finished",
      blueTeam: { ...teamFrame(0, 0), towers: blue[0], inhibitors: blue[1] },
      redTeam: { ...teamFrame(0, 0), towers: red[0], inhibitors: red[1] },
    }) as Parameters<typeof inferWinner>[0];

  it("names a winner only when exactly one side broke 5 towers and an inhibitor", () => {
    expect(inferWinner(frame([9, 2], [3, 0]))).toBe("blue");
    expect(inferWinner(frame([2, 0], [8, 1]))).toBe("red");
    // 兩邊都達標或都沒達標：判斷不出，不標示。
    expect(inferWinner(frame([6, 1], [7, 1]))).toBeNull();
    expect(inferWinner(frame([4, 0], [3, 0]))).toBeNull();
  });
});
