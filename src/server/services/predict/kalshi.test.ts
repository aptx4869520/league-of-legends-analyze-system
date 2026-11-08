import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGames, parseTickerTime } from "@/server/providers/kalshi/client";
import { KalshiService } from "./kalshi-service";

// 假的 Kalshi events 回應（欄位同實測；不連線）。
const market = (team: string, bid: string, ask: string, volume: string) => ({
  yes_sub_title: team,
  status: "active",
  yes_bid_dollars: bid,
  yes_ask_dollars: ask,
  last_price_dollars: bid,
  volume_fp: volume,
});
const body = (events: unknown[]) => ({ events, cursor: "" });
const LYGEN = {
  event_ticker: "KXLOLGAME-26NOV041700LYGEN",
  title: "LYON vs. Gen.G",
  markets: [
    market("LYON", "0.0900", "0.1000", "311903.59"),
    market("Gen.G", "0.9000", "0.9100", "32054.88"),
  ],
};

describe("Kalshi parsing", () => {
  it("reads the start time from the ticker in US Eastern time (with daylight saving)", () => {
    expect(parseTickerTime("KXLOLGAME-26NOV041700LYGEN")).toBe("2026-11-04T22:00:00.000Z");
    expect(parseTickerTime("KXLOLGAME-26JUL211700T1GEN")).toBe("2026-07-21T21:00:00.000Z");
    expect(parseTickerTime("KXLOL-WORLDS26")).toBeNull();
  });

  it("uses the bid/ask midpoint as the price", () => {
    const [g] = parseGames(body([LYGEN])).games;
    expect(g.outcomes.map((o) => o.team)).toEqual(["LYON", "Gen.G"]);
    expect(g.outcomes[1].price).toBeCloseTo(0.905);
  });
});

describe("KalshiService", () => {
  const input = {
    startTime: "2026-11-04T22:00:00Z",
    teams: [
      { code: "GEN", name: "Gen.G Esports" },
      { code: "LYON", name: "LYON" },
    ],
  };

  it("orders by the given teams and keeps the last price after the market closes", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "kalshi-"));
    let clock = Date.parse("2026-11-04T12:00:00Z");
    let events: unknown[] = [LYGEN];
    let ok = true;
    const make = () =>
      new KalshiService({
        env: { MARKET_ODDS: "on" },
        cacheDir,
        now: () => new Date(clock),
        log: () => {},
        fetchImpl: async () => {
          if (!ok) throw new TypeError("fetch failed");
          return Response.json(body(events));
        },
      });
    const service = make();
    const open = await service.forLiveEvent(input);
    // 傳入順序是 GEN、LYON，與 Kalshi 相反：對調。
    expect(open!.probabilities[0]).toBeCloseTo(0.905 / 1);
    expect(open!.payouts[0]).toBeCloseTo(1 / 0.905);
    expect(open!.closed).toBe(false);

    events = [];
    clock += 2 * 60_000;
    await service.forLiveEvent(input);
    await new Promise((r) => setTimeout(r, 0));
    expect((await service.forLiveEvent(input))?.closed).toBe(true);

    ok = false;
    expect((await make().forLiveEvent(input))?.probabilities[0]).toBeCloseTo(0.905);
  });

  it("does nothing when the feature is off", async () => {
    const service = new KalshiService({
      env: {},
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    expect(await service.forLiveEvent(input)).toBeNull();
  });
});
