import { describe, expect, it } from "vitest";
import { marketFallback, type LiveMarketOdds } from "./market-service";

const saved = {
  source: "polymarket",
  slug: "lol-blg-t1-2026-11-08",
  probabilities: [0.9995, 0.0005],
  payouts: [1.0005, 2000],
  volume: 4966731,
  lowVolume: false,
  updatedAt: null,
  fetchedAt: "2026-11-09T02:17:23.923Z",
  stale: true,
  history: null,
} satisfies LiveMarketOdds;

describe("marketFallback", () => {
  it("比賽結束：沿用存檔最後一筆，標成已收盤而不是連不上", () => {
    const m = marketFallback(saved, true)!;
    expect(m.closed).toBe(true);
    expect(m.stale).toBe(false);
    expect(m.probabilities).toEqual([0.9995, 0.0005]);
  });

  it("比賽還在進行：沿用存檔但標成舊資料", () => {
    const m = marketFallback({ ...saved, stale: false }, false)!;
    expect(m.stale).toBe(true);
    expect(m.closed).toBeUndefined();
  });

  it("存檔沒有就不顯示", () => {
    expect(marketFallback(null, true)).toBeNull();
    expect(marketFallback(undefined, false)).toBeNull();
  });
});
