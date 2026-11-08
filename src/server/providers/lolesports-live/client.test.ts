import { describe, expect, it } from "vitest";
import { discoverQueryHash, fetchEvents, LolesportsLiveError, parseEvents } from "./client";
import { body, eventMatch } from "./test-helpers";

describe("parseEvents", () => {
  it("keeps matches, skips shows and normalizes teams and games", () => {
    const events = parseEvents(
      body([
        eventMatch(
          "1",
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
        { __typename: "EventShow", id: "s" },
      ]),
    );
    expect(events).toEqual([
      {
        id: "1",
        startTime: "2026-11-03T22:00:00Z",
        state: "inProgress",
        leagueSlug: "worlds",
        blockName: "Quarterfinals",
        bestOf: 5,
        teams: [
          { code: "TES", name: "TOP ESPORTS", image: null, gameWins: 1 },
          { code: "IG", name: "Invictus Gaming", image: null, gameWins: 0 },
        ],
        games: [
          { id: "1-1", number: 1, state: "completed" },
          { id: "1-2", number: 2, state: "inProgress" },
          { id: "1-3", number: 3, state: "unstarted" },
        ],
      },
    ]);
  });

  it("reports an expired persisted query separately", () => {
    const err = (() => {
      try {
        parseEvents({
          errors: [{ message: "x", extensions: { code: "PERSISTED_QUERY_NOT_IN_LIST" } }],
        });
      } catch (e) {
        return e as LolesportsLiveError;
      }
    })();
    expect(err?.code).toBe("query_not_found");
    expect(() => parseEvents("nope")).toThrow(LolesportsLiveError);
  });
});

describe("fetchEvents", () => {
  it("sends the persisted query id and client headers, without any API key", async () => {
    let seen: { url: string; headers: Record<string, string> } | null = null;
    const events = await fetchEvents({
      from: new Date("2026-11-03T00:00:00Z"),
      to: new Date("2026-11-04T00:00:00Z"),
      fetchImpl: async (url, init) => {
        seen = { url, headers: init?.headers as Record<string, string> };
        return Response.json(body([]));
      },
    });
    expect(events).toEqual([]);
    const u = new URL(seen!.url);
    expect(u.origin + u.pathname).toBe("https://lolesports.com/api/gql");
    expect(JSON.parse(u.searchParams.get("extensions")!).persistedQuery.sha256Hash).toMatch(
      /^[0-9a-f]{64}$/,
    );
    expect(JSON.parse(u.searchParams.get("variables")!)).toMatchObject({
      sport: ["lol"],
      eventDateStart: "2026-11-03T00:00:00.000Z",
    });
    expect(seen!.headers["apollographql-client-name"]).toBe("lolas-personal");
    expect(Object.keys(seen!.headers).some((h) => /api-key/i.test(h))).toBe(false);
  });

  it("throws on HTTP errors", async () => {
    await expect(
      fetchEvents({
        from: new Date(),
        to: new Date(),
        fetchImpl: async () => new Response("{}", { status: 503 }),
      }),
    ).rejects.toThrow(/HTTP 503/);
  });
});

describe("discoverQueryHash", () => {
  it("follows lazily loaded chunks to the persisted query list", async () => {
    const hash = "a".repeat(64);
    const files: Record<string, string> = {
      "https://lolesports.com/en-US": '<script src="/_next/static/chunks/main.js"></script>',
      "https://lolesports.com/_next/static/chunks/main.js": 'e.l("static/chunks/manifest.js")',
      "https://lolesports.com/_next/static/chunks/manifest.js": `[{"id":"${hash}","name":"homeEvents","type":"query"}]`,
    };
    const found = await discoverQueryHash(async (url) =>
      url in files ? new Response(files[url]) : new Response("", { status: 404 }),
    );
    expect(found).toBe(hash);
  });
});
