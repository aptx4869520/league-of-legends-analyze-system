import { describe, expect, it } from "vitest";
import { MarketService } from "./market-service";

// 假的 Gamma 回應（欄位同 Polymarket；不連線）。
const gammaEvent = (
  slug: string,
  outcomes: [string, string],
  prices: [number, number],
  start: string,
) => ({
  slug,
  title: `LoL: ${outcomes[0]} vs ${outcomes[1]} (BO5) - Worlds Playoffs`,
  closed: false,
  markets: [
    {
      question: `${outcomes[0]} vs ${outcomes[1]}`,
      sportsMarketType: "moneyline",
      outcomes: JSON.stringify(outcomes),
      outcomePrices: JSON.stringify(prices.map(String)),
      volume: "250000",
      gameStartTime: start,
      updatedAt: "2026-11-04T01:00:00Z",
      clobTokenIds: JSON.stringify(["1", "2"]),
    },
  ],
});

function service(env: Record<string, string> = { MARKET_ODDS: "on" }) {
  const urls: string[] = [];
  const fetchImpl = async (url: string) => {
    urls.push(url);
    return Response.json([
      gammaEvent(
        "lol-tes-ig1-2026-11-06",
        ["Top Esports", "Invictus Gaming"],
        [0.21, 0.8],
        "2026-11-03 22:00:00+00",
      ),
      gammaEvent("lol-gen-lyon", ["Gen.G", "LYON"], [0.9, 0.1], "2026-11-04 22:00:00+00"),
    ]);
  };
  return {
    urls,
    market: new MarketService({
      fetchImpl,
      env,
      now: () => new Date("2026-11-04T01:00:00Z"),
      log: () => {},
    }),
  };
}

const ig = { code: "IG", name: "Invictus Gaming" };
const tes = { code: "TES", name: "TOP ESPORTS" };

describe("MarketService.forLiveEvent", () => {
  it("orders the probabilities by the lolesports team order (auto match by time and names)", async () => {
    const { market } = service();
    const odds = await market.forLiveEvent({
      slug: null,
      startTime: "2026-11-03T22:00:00Z",
      teams: [ig, tes],
    });
    expect(odds?.slug).toBe("lol-tes-ig1-2026-11-06");
    // 市場順序是 TES、IG；lolesports 順序是 IG、TES，所以對調（價格正規化後相加為 1）。
    expect(odds!.probabilities[0]).toBeCloseTo(0.8 / 1.01);
    expect(odds!.probabilities[1]).toBeCloseTo(0.21 / 1.01);
    // 賠率倍數用原始價格：1 ÷ 0.8、1 ÷ 0.21。
    expect(odds!.payouts[0]).toBeCloseTo(1.25);
    expect(odds!.payouts[1]).toBeCloseTo(4.76, 2);
  });

  it("matches a market name that is a prefix of the full team name", async () => {
    const { market } = service();
    const odds = await market.forLiveEvent({
      slug: null,
      startTime: "2026-11-04T22:00:00Z",
      teams: [
        { code: "GEN", name: "GEN.G ESPORTS" },
        { code: "LYON", name: "LYON" },
      ],
    });
    expect(odds?.slug).toBe("lol-gen-lyon");
    expect(odds!.probabilities[0]).toBeCloseTo(0.9);
  });

  it("uses a manual slug even when the start times differ", async () => {
    const { market } = service();
    const odds = await market.forLiveEvent({
      slug: "lol-tes-ig1-2026-11-06",
      startTime: "2026-11-10T00:00:00Z",
      teams: [tes, ig],
    });
    expect(odds!.probabilities[0]).toBeCloseTo(0.21 / 1.01);
  });

  it("does not connect when the feature is off", async () => {
    const { market, urls } = service({});
    expect(
      await market.forLiveEvent({
        slug: null,
        startTime: "2026-11-03T22:00:00Z",
        teams: [ig, tes],
      }),
    ).toBeNull();
    expect(urls).toEqual([]);
  });
});

describe("MarketService network failures", () => {
  const gen = [
    { code: "GEN", name: "GEN.G ESPORTS" },
    { code: "LYON", name: "LYON" },
  ];
  const ask = (m: MarketService) =>
    m.forLiveEvent({ slug: null, startTime: "2026-11-04T22:00:00Z", teams: gen });

  function flaky(results: boolean[]) {
    let clock = Date.parse("2026-11-04T01:00:00Z");
    let calls = 0;
    const market = new MarketService({
      env: { MARKET_ODDS: "on" },
      now: () => new Date(clock),
      log: () => {},
      fetchImpl: async (url: string) => {
        // 價格歷史另外計，這裡只數市場清單的請求。
        if (url.includes("prices-history")) return Response.json({ history: [] });
        if (!results[calls++]) throw new TypeError("fetch failed");
        return Response.json([
          gammaEvent("lol-gen-lyon", ["Gen.G", "LYON"], [0.9, 0.1], "2026-11-04 22:00:00+00"),
        ]);
      },
    });
    return { market, tick: (ms: number) => (clock += ms), calls: () => calls };
  }

  it("keeps the last good market when a refresh fails, then retries after 30 s", async () => {
    const f = flaky([true, false, true]);
    expect((await ask(f.market))?.slug).toBe("lol-gen-lyon");
    f.tick(61_000);
    expect((await ask(f.market))?.slug).toBe("lol-gen-lyon");
    f.tick(10_000);
    await ask(f.market);
    expect(f.calls()).toBe(2);
    f.tick(25_000);
    await ask(f.market);
    expect(f.calls()).toBe(3);
  });

  it("retries 30 s after a first failure instead of staying empty for minutes", async () => {
    const f = flaky([false, true]);
    expect(await ask(f.market)).toBeNull();
    f.tick(31_000);
    expect((await ask(f.market))?.slug).toBe("lol-gen-lyon");
  });
});

describe("MarketService snapshot", () => {
  it("serves the saved snapshot after a restart while Polymarket is unreachable", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const cacheDir = mkdtempSync(path.join(tmpdir(), "market-"));
    let clock = Date.parse("2026-11-04T01:00:00Z");
    const make = (ok: boolean) =>
      new MarketService({
        env: { MARKET_ODDS: "on" },
        cacheDir,
        now: () => new Date(clock),
        log: () => {},
        fetchImpl: async () => {
          if (!ok) throw new TypeError("fetch failed");
          return Response.json([
            gammaEvent("lol-gen-lyon", ["Gen.G", "LYON"], [0.9, 0.1], "2026-11-04 22:00:00+00"),
          ]);
        },
      });
    const input = {
      slug: null,
      startTime: "2026-11-04T22:00:00Z",
      teams: [
        { code: "GEN", name: "GEN.G ESPORTS" },
        { code: "LYON", name: "LYON" },
      ],
    };
    expect((await make(true).forLiveEvent(input))?.stale).toBe(false);
    clock += 5 * 60_000;
    const odds = await make(false).forLiveEvent(input);
    expect(odds?.slug).toBe("lol-gen-lyon");
    expect(odds?.stale).toBe(true);
    // 不設期限：一直連不上也沿用，直到下次成功（ADR-043）。
    clock += 6 * 3_600_000;
    expect((await make(false).forLiveEvent(input))?.slug).toBe("lol-gen-lyon");
  });
});

describe("MarketService price history", () => {
  it("returns the history in the lolesports team order", async () => {
    const market = new MarketService({
      env: { MARKET_ODDS: "on" },
      now: () => new Date("2026-11-04T01:00:00Z"),
      log: () => {},
      fetchImpl: async (url: string) =>
        url.includes("prices-history")
          ? Response.json({
              history: [
                { t: 1_000, p: 0.9 },
                { t: 2_000, p: 0.8 },
              ],
            })
          : Response.json([
              gammaEvent("lol-gen-lyon", ["Gen.G", "LYON"], [0.9, 0.1], "2026-11-04 22:00:00+00"),
            ]),
    });
    // lolesports 順序是 LYON、Gen.G：走勢取 1 − Gen.G 的價格。
    const odds = await market.forLiveEvent({
      slug: null,
      startTime: "2026-11-04T22:00:00Z",
      teams: [
        { code: "LYON", name: "LYON" },
        { code: "GEN", name: "GEN.G ESPORTS" },
      ],
    });
    expect(odds?.history?.map(([t]) => t)).toEqual([1_000_000, 2_000_000]);
    expect(odds!.history![0][1]).toBeCloseTo(0.1);
    expect(odds!.history![1][1]).toBeCloseTo(0.2);
  });
});
