import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HupuScoreService } from "./hupu-score-service";

// 假的虎撲評分樹（欄位同實測回應；不連線）：比賽 100（TES 1-3 IG），兩局。
const MATCH_TIME = 1793743200; // 2026-11-03T22:00:00Z
const matchNode = (id: number) => ({
  bizId: String(id),
  bizType: "lol_match",
  name: "TES 1-3 IG",
  infoJson: {
    matchTime: [String(MATCH_TIME)],
    homeTeamName: ["TES"],
    homeTeamId: ["42"],
    awayTeamName: ["IG"],
    awayTeamId: ["2"],
    matchStatus: ["COMPLETED"],
  },
});
const item = (
  id: number,
  name: string,
  teamId: string,
  score: number,
  count: number,
  likes = 1,
) => ({
  bizId: String(id),
  bizType: "lol_item",
  name,
  infoJson: { type: ["player"], teamId: [teamId], desc: ["K/D/A:1/2/3"] },
  scoreAvg: score,
  scorePersonCount: count,
  hotCommentModels: [{ commentContent: `${name} 評論`, lightCount: likes }],
});
const games: Record<string, unknown[]> = {
  "1": [item(1, "Wei", "2", 9, 100), item(2, "369", "42", 5, 100, 50)],
  "2": [item(3, "Wei", "2", 10, 300), item(4, "369", "42", 9, 300, 900)],
};

function fake(
  options: {
    failScores?: boolean;
    /** 比賽節點編號（預設 100）。 */
    matchId?: number;
    /** 往上層查詢：「類型:編號」→ 上一層編號。 */
    parents?: Record<string, number>;
  } = {},
) {
  const matchId = String(options.matchId ?? 100);
  let calls = 0;
  const fetchImpl = async (url: string) => {
    calls++;
    const q = new URL(url).searchParams;
    const type = q.get("outBizType");
    const no = q.get("outBizNo")!;
    const ok = (data: unknown) => Response.json({ code: 1, msg: "成功", data });
    if (q.get("relation") === "PARENT") {
      const parent = options.parents?.[`${type}:${no}`];
      const node = (bizId: string, bizType: string) => ({
        bizId,
        bizType,
        name: bizId,
        infoJson: {},
      });
      return ok(
        parent
          ? {
              self: { node: node(no, type!) },
              pageResult: { data: [{ node: node(String(parent), "parent") }] },
            }
          : null,
      );
    }
    if (type === "lol_match") {
      if (no !== matchId) return ok(null);
      if (options.failScores) throw new TypeError("fetch failed");
      return ok({
        self: { node: matchNode(Number(matchId)) },
        pageResult: {
          data: ["2", "1"].map((n) => ({
            node: { bizId: n, bizType: "lol_bo", name: `第${n}局`, infoJson: { boNum: [n] } },
          })),
        },
      });
    }
    if (options.failScores) throw new TypeError("fetch failed");
    return ok({ self: null, pageResult: { data: games[no].map((node) => ({ node })) } });
  };
  return { fetchImpl, calls: () => calls };
}

const input = {
  startTime: "2026-11-03T22:00:00Z",
  teams: [
    { code: "IG", name: "Invictus Gaming" },
    { code: "TES", name: "Top Esports" },
  ],
};

describe("HupuScoreService", () => {
  it("finds the match by probing ids and merges games with count-weighted scores", async () => {
    const { fetchImpl } = fake();
    const service = new HupuScoreService({
      env: { MARKET_ODDS: "on" },
      anchor: 99,
      now: () => new Date("2026-11-04T03:00:00Z"),
      log: () => {},
      fetchImpl,
    });
    const r = await service.forLiveEvent(input);
    expect(r?.url).toContain("outBizType=lol_match&outBizNo=100");
    const wei = r!.players.find((p) => p.name === "Wei")!;
    // IG 是傳入的第一隊。全場 = (9×100 + 10×300) ÷ 400。
    expect(wei.team).toBe(0);
    expect(wei.score).toBeCloseTo(9.75);
    expect(wei.games.map((g) => g.number)).toEqual([1, 2]);
    expect(r!.players.find((p) => p.name === "369")!.team).toBe(1);
    expect(r!.topComments[0]).toEqual({ subject: "369", text: "369 評論", likes: 900 });
  });

  it("比賽編號跳號時，從評分對象往上找到比賽", async () => {
    // 比賽 150 不在連續探測範圍（100 起連 3 個不存在就停）；評分對象 1020 → 局 7 → 比賽 150。
    const { fetchImpl } = fake({ matchId: 150, parents: { "lol_item:1020": 7, "lol_bo:7": 150 } });
    const service = new HupuScoreService({
      env: { MARKET_ODDS: "on" },
      anchor: 100,
      itemAnchor: 1000,
      now: () => new Date("2026-11-04T03:00:00Z"),
      log: () => {},
      fetchImpl,
    });
    const r = await service.forLiveEvent(input);
    expect(r?.url).toContain("outBizNo=150");
  });

  it("keeps the saved scores after a restart when Hupu is unreachable", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "hupu-"));
    const base = {
      env: { MARKET_ODDS: "on" },
      anchor: 99,
      cacheDir,
      now: () => new Date("2026-11-04T03:00:00Z"),
      log: () => {},
    };
    await new HupuScoreService({ ...base, fetchImpl: fake().fetchImpl }).forLiveEvent(input);
    const offline = new HupuScoreService({
      ...base,
      fetchImpl: fake({ failScores: true }).fetchImpl,
    });
    const r = await offline.forLiveEvent(input);
    expect(r?.players.find((p) => p.name === "Wei")?.score).toBeCloseTo(9.75);
  });

  it("does nothing when the feature is off", async () => {
    const { fetchImpl, calls } = fake();
    const service = new HupuScoreService({ env: {}, fetchImpl });
    expect(await service.forLiveEvent(input)).toBeNull();
    expect(calls()).toBe(0);
  });
});

describe("HupuScoreService.replies", () => {
  it("sorts by likes, keeps 20, and falls back to the snapshot when offline", async () => {
    const cacheDir = mkdtempSync(path.join(tmpdir(), "hupu-replies-"));
    const list = Array.from({ length: 21 }, (_, i) => ({
      commentContent: `回覆 ${i}`,
      lightCount: i,
      publishTime: 1793760768923,
      score: 10,
    }));
    let ok = true;
    let clock = Date.parse("2026-11-04T03:00:00Z");
    const make = () =>
      new HupuScoreService({
        env: { MARKET_ODDS: "on" },
        cacheDir,
        now: () => new Date(clock),
        log: () => {},
        fetchImpl: async () => {
          if (!ok) throw new TypeError("fetch failed");
          return Response.json({ code: 1, msg: "成功", data: list });
        },
      });
    const first = await make().replies(80473);
    expect(first.replies).toHaveLength(20);
    expect(first.replies[0]).toMatchObject({ text: "回覆 20", likes: 20, score: 10 });
    ok = false;
    clock += 10 * 60_000;
    const offline = await make().replies(80473);
    expect(offline.stale).toBe(true);
    expect(offline.replies[0].text).toBe("回覆 20");
  });
});
