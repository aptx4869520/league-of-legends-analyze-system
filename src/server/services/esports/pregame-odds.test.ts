import { describe, expect, it } from "vitest";
import { mergePreGame, nextGameToCapture, type PreGameOdds } from "./pregame-odds";

const games = (...states: string[]) =>
  states.map((state, i) => ({ number: i + 1, state, hasId: true }));

describe("nextGameToCapture", () => {
  it("系列賽未開始：記第 1 局", () => {
    expect(nextGameToCapture({ state: "unstarted", games: games("unstarted", "unstarted") })).toBe(
      1,
    );
    expect(nextGameToCapture({ state: "unstarted", games: [] })).toBe(1);
  });

  it("局與局之間：記下一局", () => {
    expect(
      nextGameToCapture({
        state: "inProgress",
        games: games("completed", "unstarted", "unstarted"),
      }),
    ).toBe(2);
  });

  it("有局正在進行（含 BP）或系列賽已結束：不記", () => {
    expect(
      nextGameToCapture({
        state: "inProgress",
        games: games("completed", "inProgress", "unstarted"),
      }),
    ).toBeNull();
    expect(
      nextGameToCapture({ state: "completed", games: games("completed", "completed") }),
    ).toBeNull();
  });
});

describe("mergePreGame", () => {
  const snap = (over: Partial<PreGameOdds>): PreGameOdds => ({
    at: "2026-11-09T00:00:00Z",
    kalshi: null,
    bookmaker: null,
    bilibili: null,
    ...over,
  });
  const k = { probabilities: [0.6, 0.4] } as unknown as PreGameOdds["kalshi"];
  const b = { probabilities: [0.7, 0.3] } as unknown as PreGameOdds["bookmaker"];

  it("三個來源都取不到就不寫", () => {
    expect(mergePreGame(null, "1", 1, snap({}))).toBeNull();
  });

  it("取不到的來源保留這一局上一次的值，時間更新成最新", () => {
    const first = mergePreGame(null, "1", 2, snap({ kalshi: k, bookmaker: b }))!;
    const next = mergePreGame(first, "1", 2, snap({ at: "2026-11-09T00:05:00Z", kalshi: k }))!;
    expect(next.games["2"].bookmaker).toBe(b);
    expect(next.games["2"].at).toBe("2026-11-09T00:05:00Z");
  });

  it("不同局各自保存", () => {
    const g1 = mergePreGame(null, "1", 1, snap({ kalshi: k }))!;
    const g2 = mergePreGame(g1, "1", 2, snap({ bookmaker: b }))!;
    expect(Object.keys(g2.games)).toEqual(["1", "2"]);
  });
});
