import { describe, expect, it } from "vitest";
import { gameWindows, marketPointFor, marketTimeline } from "./market-timeline";

const MIN = 60_000;
const T = Date.parse("2026-11-05T22:00:00Z");
const window1 = { number: 1, startMs: T + 13 * MIN, endMs: T + 46 * MIN };
const history: Array<[number, number]> = [
  [T - 24 * 60 * MIN - 5 * MIN, 0.5],
  [T - 5 * MIN, 0.55],
  [T + 10 * MIN, 0.56],
  [T + 40 * MIN, 0.7],
  [T + 50 * MIN, 0.75],
];

describe("gameWindows", () => {
  it("由最後畫面時間與已進行時間推算開始結束，依局數排序", () => {
    const end = "2026-11-05T22:46:00.000Z";
    expect(
      gameWindows({
        "2": { frameAt: "2026-11-05T23:39:00.000Z", elapsedMs: 32 * MIN, state: "finished" },
        "1": { frameAt: end, elapsedMs: 33 * MIN, state: "finished" },
      }),
    ).toEqual([
      { number: 1, startMs: Date.parse(end) - 33 * MIN, endMs: Date.parse(end) },
      {
        number: 2,
        startMs: Date.parse("2026-11-05T23:39:00.000Z") - 32 * MIN,
        endMs: Date.parse("2026-11-05T23:39:00.000Z"),
      },
    ]);
  });
  it("沒打完或沒有時間資料的局略過", () => {
    expect(
      gameWindows({
        "1": { frameAt: "2026-11-05T22:46:00Z", elapsedMs: 100, state: "inGame" },
        "2": { frameAt: null, elapsedMs: 100, state: "finished" },
        "3": { frameAt: "2026-11-05T22:46:00Z", elapsedMs: null, state: "finished" },
      }),
    ).toEqual([]);
  });
});

describe("marketTimeline", () => {
  const points = marketTimeline(history, T, [window1]);
  it("依序列出賽前一天、開賽前、每局開始前與結束後", () => {
    expect(points.map((p) => [p.label, p.probability])).toEqual([
      ["1 Day Before", 0.5],
      ["Pre-match", 0.55],
      ["Before G1", 0.56],
      ["After G1", 0.75],
    ]);
  });
  it("開始前取之前最後一筆，結束後取之後第一筆，不會拿到結果前的價格", () => {
    expect(points.find((p) => p.key === "before-1")?.at).toBe(T + 10 * MIN);
    expect(points.find((p) => p.key === "after-1")?.at).toBe(T + 50 * MIN);
  });
  it("離目標超過一小時的價格不充數", () => {
    const sparse: Array<[number, number]> = [
      [T - 5 * 60 * MIN, 0.4],
      [T + 5 * 60 * MIN, 0.9],
    ];
    expect(marketTimeline(sparse, T, [window1])).toEqual([]);
  });
  it("沒有歷史時沒有時間點", () => {
    expect(marketTimeline([], T, [window1])).toEqual([]);
  });
});

describe("marketPointFor", () => {
  const points = marketTimeline(history, T, [window1]);
  it("沒選局時是開賽前，選局時是該局開始前", () => {
    expect(marketPointFor(points, null)?.key).toBe("pre-match");
    expect(marketPointFor(points, 1)?.key).toBe("before-1");
  });
  it("該局沒有資料時回傳 null，不退回其他時間點", () => {
    expect(marketPointFor(points, 2)).toBeNull();
  });
});
