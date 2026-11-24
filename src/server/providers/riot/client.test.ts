import { describe, expect, it } from "vitest";
import { NETWORK_RETRY_SECONDS, RiotApiClient, RiotApiError } from "./client";

const ok = () =>
  new Response(
    JSON.stringify([
      {
        queueType: "RANKED_SOLO_5x5",
        tier: "MASTER",
        rank: "I",
        leaguePoints: 100,
        wins: 1,
        losses: 1,
      },
    ]),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );

describe("RiotApiClient 連線失敗重試", () => {
  it("連線失敗兩次後成功時繼續，不中止", async () => {
    let calls = 0;
    const waits: number[] = [];
    const client = new RiotApiClient("RGAPI-test", {
      minIntervalMs: 0,
      sleep: async (ms) => {
        waits.push(ms);
      },
      fetchImpl: async () => {
        calls++;
        if (calls <= 2) throw new TypeError("fetch failed");
        return ok();
      },
    });
    const rank = await client.soloRank("kr", "p");
    expect(rank?.tier).toBe("MASTER");
    expect(calls).toBe(3);
    expect(waits.filter((ms) => ms > 0)).toEqual([10_000, 30_000]);
  });

  it("一直連不上時重試完才放棄", async () => {
    let calls = 0;
    const client = new RiotApiClient("RGAPI-test", {
      minIntervalMs: 0,
      sleep: async () => {},
      fetchImpl: async () => {
        calls++;
        throw new TypeError("fetch failed");
      },
    });
    await expect(client.soloRank("kr", "p")).rejects.toBeInstanceOf(RiotApiError);
    expect(calls).toBe(NETWORK_RETRY_SECONDS.length + 1);
  });
});
