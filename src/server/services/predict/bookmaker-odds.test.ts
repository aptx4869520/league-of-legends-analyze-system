import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BookmakerOddsService, MONTHLY_BUDGET } from "./bookmaker-odds-service";

// 假的 OddsPapi 回應（欄位同 2026-11-04 實測；不連線）。
const fixtures = [
  {
    fixtureId: "id1800254976269200",
    tournamentName: "World Championship",
    startTime: "2026-11-04T22:00:00.000Z",
    participant1Name: "Gen.g Esports",
    participant1Abbr: "GEN",
    participant2Name: "Lyon Gaming",
    participant2Abbr: "LYO",
  },
];
const odds = (p1: number, p2: number) => ({
  fixtureId: "id1800254976269200",
  bookmakerOdds: {
    pinnacle: {
      fixturePath: "https://www.pinnacle.com/en/e/e/e/1639751042",
      suspended: false,
      markets: {
        "181": {
          outcomes: {
            "181": {
              players: { "0": { active: true, price: p1, changedAt: "2026-11-04T07:34:46Z" } },
            },
            "182": {
              players: { "0": { active: true, price: p2, changedAt: "2026-11-04T07:34:46Z" } },
            },
          },
        },
      },
    },
  },
});

function make(options: {
  cacheDir?: string;
  clock: { t: number };
  fail?: () => boolean;
  key?: string;
}) {
  const calls: string[] = [];
  const service = new BookmakerOddsService({
    env: { MARKET_ODDS: "on", ODDSPAPI_KEY: options.key ?? "test-key" },
    cacheDir: options.cacheDir,
    now: () => new Date(options.clock.t),
    log: () => {},
    fetchImpl: async (url: string) => {
      const u = new URL(url);
      calls.push(u.pathname);
      if (options.fail?.()) throw new TypeError("fetch failed");
      return Response.json(u.pathname.endsWith("/fixtures") ? fixtures : odds(1.045, 9.8));
    },
  });
  return { service, calls };
}

const input = {
  startTime: "2026-11-04T22:00:00Z",
  teams: [
    { code: "LYON", name: "LYON" },
    { code: "GEN", name: "Gen.G Esports" },
  ],
};

describe("BookmakerOddsService", () => {
  it("matches LYON to Lyon Gaming, orders by the given teams and removes the margin", async () => {
    const clock = { t: Date.parse("2026-11-04T12:00:00Z") };
    const { service, calls } = make({ clock });
    const r = await service.forLiveEvent(input);
    // 傳入順序是 LYON、GEN：賠率對調。
    expect(r?.payouts).toEqual([9.8, 1.045]);
    const inv = 1 / 1.045 + 1 / 9.8;
    expect(r!.probabilities[1]).toBeCloseTo(1 / 1.045 / inv);
    expect(r!.margin).toBeCloseTo(inv - 1);
    expect(r?.bookmaker).toBe("pinnacle");
    // 快取期間不再請求。
    clock.t += 30 * 60_000;
    await service.forLiveEvent(input);
    expect(calls).toEqual(["/v4/fixtures", "/v4/odds"]);
  });

  it("does not connect without a key", async () => {
    const clock = { t: Date.parse("2026-11-04T12:00:00Z") };
    const { service, calls } = make({ clock, key: "" });
    expect(await service.forLiveEvent(input)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("stops at the monthly budget and keeps serving the snapshot", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "oddspapi-"));
    const clock = { t: Date.parse("2026-11-04T12:00:00Z") };
    const first = make({ cacheDir, clock });
    expect(await first.service.forLiveEvent(input)).not.toBeNull();
    // 模擬本月已用完額度：之後即使過期也不再請求，只用快照。
    const { writeFileSync } = await import("node:fs");
    writeFileSync(
      path.join(cacheDir, "usage.json"),
      JSON.stringify({ month: "2026-11", requests: MONTHLY_BUDGET }),
    );
    clock.t += 3 * 3_600_000;
    const second = make({ cacheDir, clock });
    const r = await second.service.forLiveEvent(input);
    expect(second.calls).toEqual([]);
    expect(r?.payouts).toEqual([9.8, 1.045]);
    expect(r?.stale).toBe(true);
  });

  it("sends one request when several pages ask at the same time", async () => {
    const clock = { t: Date.parse("2026-11-04T12:00:00Z") };
    const { service, calls } = make({ clock });
    await Promise.all([1, 2, 3].map(() => service.forLiveEvent(input)));
    expect(calls).toEqual(["/v4/fixtures", "/v4/odds"]);
  });
});
