import { describe, expect, it } from "vitest";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { parseEvents } from "@/server/providers/lolesports-live/client";
import { body, eventMatch } from "@/server/providers/lolesports-live/test-helpers";
import { LiveScoreService, matchEvents } from "./live-score-service";

const team = (id: string, code: string, name: string, aliases: string[] = []): Team =>
  ({ id, code, name, aliases }) as unknown as Team;

const series = (
  id: string,
  scheduledAt: string,
  t1: Team | null,
  t2: Team | null,
  status: SeriesView["status"] = "scheduled",
): SeriesView =>
  ({
    id,
    competitionId: "worlds",
    stage: null,
    scheduledAt,
    bestOf: 5,
    team1Id: t1?.id ?? null,
    team2Id: t2?.id ?? null,
    team1Score: null,
    team2Score: null,
    status,
    dataMode: "manual",
    competition: {},
    team1: t1,
    team2: t2,
  }) as unknown as SeriesView;

const TES = team("tes", "TES", "Top Esports");
const IG = team("ig", "iG", "Invictus Gaming");
const TL = team("tl", "TL", "Team Liquid");
const LOS = team("los", "LØS", "LØS");

describe("matchEvents", () => {
  it("matches by time and team code or name, including reversed order and different codes", () => {
    const parsed = parseEvents(
      body([
        eventMatch("e1", "2026-11-03T22:00:00Z", "inProgress", [
          ["IG", "Invictus Gaming", 1],
          ["TES", "TOP ESPORTS", 2],
        ]),
        // TL 在 lolesports 是 TLAW；只靠 LØS 與時間對上。
        eventMatch("e2", "2026-10-30T20:00:00Z", "completed", [
          ["LOS", "LOS", 2],
          ["TLAW", "Team Liquid Alienware", 1],
        ]),
      ]),
    );
    const m = matchEvents(
      [
        series("qf1", "2026-11-03T22:00:00+00:00", TES, IG),
        series("r4", "2026-10-30T20:00:00+00:00", TL, LOS),
        series("other", "2026-11-03T22:00:00+00:00", team("x", "X", "X"), team("y", "Y", "Y")),
      ],
      parsed,
    );
    expect(m.get("qf1")).toMatchObject({ flipped: true });
    expect(m.get("r4")).toMatchObject({ flipped: true });
    expect(m.has("other")).toBe(false);
  });

  it("needs both teams when the start time is more than an hour apart", () => {
    const ev = {
      id: "e",
      startTime: "2026-11-03T23:30:00Z",
      state: "inProgress" as const,
      leagueSlug: "worlds",
      blockName: null,
      bestOf: 5,
      teams: [
        { code: "TES", name: "TOP ESPORTS", image: null, gameWins: 0 },
        { code: "??", name: "Someone", image: null, gameWins: 0 },
      ],
      games: [],
    };
    expect(matchEvents([series("a", "2026-11-03T22:00:00Z", TES, IG)], [ev]).size).toBe(0);
  });
});

describe("LiveScoreService.overlay", () => {
  const live = body([
    eventMatch(
      "e1",
      "2026-11-03T22:00:00Z",
      "inProgress",
      [
        ["TES", "TOP ESPORTS", 1],
        ["IG", "Invictus Gaming", 0],
      ],
      [
        [1, "completed"],
        [2, "inProgress"],
      ],
    ),
  ]);

  it("overlays score and status as delayed data, and caches for 60 seconds", async () => {
    let now = new Date("2026-11-03T22:40:00Z");
    let calls = 0;
    const service = new LiveScoreService({
      now: () => now,
      fetchImpl: async () => {
        calls++;
        return Response.json(live);
      },
    });
    const input = [
      series("qf1", "2026-11-03T22:00:00Z", TES, IG),
      series("done", "2026-11-03T22:00:00Z", TES, IG, "completed"),
    ];
    const [qf1, done] = await service.overlay(input);
    expect(qf1).toMatchObject({
      status: "in_progress",
      team1Score: 1,
      team2Score: 0,
      dataMode: "delayed",
      live: { source: "lolesports-web", currentGame: 2 },
    });
    // 本機已結束的不覆蓋。
    expect(done).toBe(input[1]);
    await service.overlay(input);
    expect(calls).toBe(1);
    now = new Date(now.getTime() + 61_000);
    await service.overlay(input);
    expect(calls).toBe(2);
  });

  it("marks a finished event as post-game instead of delayed", async () => {
    const service = new LiveScoreService({
      now: () => new Date("2026-11-03T23:40:00Z"),
      fetchImpl: async () =>
        Response.json(
          body([
            eventMatch("e1", "2026-11-03T22:00:00Z", "completed", [
              ["TES", "TOP ESPORTS", 1],
              ["IG", "Invictus Gaming", 3],
            ]),
          ]),
        ),
    });
    const [qf1] = await service.overlay([series("qf1", "2026-11-03T22:00:00Z", TES, IG)]);
    expect(qf1).toMatchObject({
      status: "completed",
      team1Score: 1,
      team2Score: 3,
      dataMode: "historical",
      live: { source: "lolesports-web", currentGame: null },
    });
  });

  it("does not query when nothing is near its start time", async () => {
    let calls = 0;
    const service = new LiveScoreService({
      now: () => new Date("2026-11-03T12:00:00Z"),
      fetchImpl: async () => {
        calls++;
        return Response.json(live);
      },
    });
    const input = [series("qf1", "2026-11-03T22:00:00Z", TES, IG)];
    expect(await service.overlay(input)).toBe(input);
    expect(calls).toBe(0);
  });

  it("falls back to the original data on errors and backs off", async () => {
    let calls = 0;
    const logs: string[] = [];
    const service = new LiveScoreService({
      now: () => new Date("2026-11-03T22:40:00Z"),
      log: (m) => logs.push(m),
      fetchImpl: async () => {
        calls++;
        return new Response("{}", { status: 503 });
      },
    });
    const input = [series("qf1", "2026-11-03T22:00:00Z", TES, IG)];
    expect(await service.overlay(input)).toEqual(input);
    await service.overlay(input);
    expect(calls).toBe(1);
    expect(logs[0]).toMatch(/HTTP 503/);
  });

  it("keeps the last good score while the site is unreachable, also after a restart", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const cacheDir = mkdtempSync(path.join(tmpdir(), "lolesports-"));
    let now = new Date("2026-11-03T22:40:00Z");
    let ok = true;
    const make = () =>
      new LiveScoreService({
        now: () => now,
        cacheDir,
        log: () => {},
        fetchImpl: async () => (ok ? Response.json(live) : new Response("{}", { status: 503 })),
      });
    const input = [series("qf1", "2026-11-03T22:00:00Z", TES, IG)];
    const service = make();
    expect((await service.overlay(input))[0].team1Score).toBe(1);
    ok = false;
    now = new Date(now.getTime() + 61_000);
    expect((await service.overlay(input))[0].team1Score).toBe(1);
    // 重啟（新的服務）也從快照沿用，不設期限（ADR-043）。
    now = new Date(now.getTime() + 2 * 3_600_000);
    expect((await make().overlay(input))[0].team1Score).toBe(1);
  });

  it("rediscovers the query id once when the site no longer knows it", async () => {
    const fresh = "b".repeat(64);
    const service = new LiveScoreService({
      now: () => new Date("2026-11-03T22:40:00Z"),
      log: () => {},
      fetchImpl: async (url) => {
        if (url.includes("/api/gql")) {
          const hash = JSON.parse(new URL(url).searchParams.get("extensions")!).persistedQuery
            .sha256Hash;
          return hash === fresh
            ? Response.json(live)
            : Response.json(
                {
                  errors: [
                    { message: "gone", extensions: { code: "PERSISTED_QUERY_NOT_IN_LIST" } },
                  ],
                },
                { status: 404 },
              );
        }
        if (url.endsWith("/en-US"))
          return new Response('<script src="/_next/static/chunks/m.js"></script>');
        return new Response(`{"id":"${fresh}","name":"homeEvents"}`);
      },
    });
    const [qf1] = await service.overlay([series("qf1", "2026-11-03T22:00:00Z", TES, IG)]);
    expect(qf1.team1Score).toBe(1);
  });
});
