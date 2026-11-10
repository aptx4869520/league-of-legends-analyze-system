import { describe, expect, it } from "vitest";
import { h2hWindow } from "./h2h-window";

const m = (at: string, result: "W" | "L", score: [number, number]) => ({
  scheduledAt: at,
  result,
  score,
});

describe("h2hWindow", () => {
  const asOf = "2026-11-14T19:00:00.000Z";

  it("近 12 個月有交手時主數字只算近期，歷年放副行", () => {
    const w = h2hWindow(
      [m("2026-05-01T00:00:00.000Z", "W", [3, 1]), m("2024-05-19T00:00:00.000Z", "L", [1, 3])],
      asOf,
    );
    expect(w.scope).toBe("recent");
    expect(w.main.games).toEqual({ team1: 3, team2: 1 });
    expect(w.allTime?.games).toEqual({ team1: 4, team2: 4 });
    expect(w.allTime?.series).toEqual({ team1: 1, team2: 1 });
  });

  it("近 12 個月沒交手時退回歷年", () => {
    const w = h2hWindow([m("2024-05-19T00:00:00.000Z", "L", [1, 3])], asOf);
    expect(w.scope).toBe("all");
    expect(w.main.games).toEqual({ team1: 1, team2: 3 });
    expect(w.allTime).toBeNull();
  });

  it("全部交手都在近 12 個月內時不重複顯示歷年", () => {
    const w = h2hWindow([m("2026-10-01T00:00:00.000Z", "W", [2, 0])], asOf);
    expect(w.scope).toBe("recent");
    expect(w.allTime).toBeNull();
  });
});
