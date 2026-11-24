import { describe, expect, it } from "vitest";
import { seriesLights } from "./series-lights";

describe("seriesLights", () => {
  it("差一勝才是賽點，雙方可以同時是", () => {
    expect(seriesLights({ blue: 2, red: 0 }, 3).matchPoint).toEqual({ blue: true, red: false });
    expect(seriesLights({ blue: 2, red: 2 }, 3).matchPoint).toEqual({ blue: true, red: true });
    expect(seriesLights({ blue: 1, red: 0 }, 3).matchPoint).toEqual({ blue: false, red: false });
  });

  it("Bo3 贏一場就是賽點（等同 Bo5 贏兩場）", () => {
    expect(seriesLights({ blue: 1, red: 0 }, 2).matchPoint).toEqual({ blue: true, red: false });
    expect(seriesLights({ blue: 1, red: 1 }, 2).matchPoint).toEqual({ blue: true, red: true });
    expect(seriesLights({ blue: 0, red: 0 }, 2).matchPoint).toEqual({ blue: false, red: false });
    expect(seriesLights({ blue: 2, red: 1 }, 2).finished).toBe(true);
  });

  it("分出勝負後停止，也沒有賽點", () => {
    const done = seriesLights({ blue: 3, red: 2 }, 3);
    expect(done.finished).toBe(true);
    expect(done.matchPoint).toEqual({ blue: false, red: false });
  });

  it("Bo1 沒有賽點", () => {
    const bo1 = seriesLights({ blue: 0, red: 0 }, 1);
    expect(bo1.finished).toBe(false);
    expect(bo1.matchPoint).toEqual({ blue: false, red: false });
  });
});
