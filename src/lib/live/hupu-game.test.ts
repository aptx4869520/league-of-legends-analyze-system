import { describe, expect, it } from "vitest";
import { hupuGameIndex, hupuScoreAt } from "./hupu-game";

const player = {
  score: 8.5,
  games: [
    { number: 1, score: 9.1 },
    { number: 3, score: 7.2 },
  ],
};

describe("虎撲卡依局數顯示", () => {
  it("沒有選局時用全場分，選局時用該局分", () => {
    expect(hupuScoreAt(player, null)).toBe(8.5);
    expect(hupuScoreAt(player, 3)).toBe(7.2);
  });

  it("該局沒上場時沒有分數，不退回全場分", () => {
    expect(hupuScoreAt(player, 2)).toBeNull();
  });

  it("選手詳情停在目前的局，沒有這局時停在最近一局", () => {
    expect(hupuGameIndex(player, 1)).toBe(0);
    expect(hupuGameIndex(player, 2)).toBe(1);
    expect(hupuGameIndex(player, null)).toBe(1);
  });
});
