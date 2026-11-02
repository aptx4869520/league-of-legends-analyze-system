import { describe, expect, it } from "vitest";
import {
  average,
  damageShares,
  formatKda,
  formatSigned,
  formatThousands,
  kdaRatio,
  share,
  sumKda,
} from "./kda";

describe("kda", () => {
  it("returns perfect instead of dividing by zero", () => {
    expect(kdaRatio(6, 0, 7)).toBe("perfect");
    expect(kdaRatio(5, 2, 10)).toBe(7.5);
    expect(formatKda(kdaRatio(6, 0, 7))).toBe("Perfect");
    expect(formatKda(7.5)).toBe("7.5");
    expect(formatKda(null)).toBe("無資料");
  });

  it("sums only games with complete K/D/A", () => {
    expect(
      sumKda([
        { kills: 1, deaths: 2, assists: 3 },
        { kills: 4, deaths: null, assists: 1 },
        null,
        { kills: 0, deaths: 1, assists: 5 },
      ]),
    ).toEqual({ kills: 1, deaths: 3, assists: 8, games: 2 });
  });
});

describe("average and share", () => {
  it("excludes unknown values instead of treating them as zero", () => {
    expect(average([2, null, 4, undefined])).toEqual({ value: 3, games: 2 });
    expect(average([null])).toEqual({ value: null, games: 0 });
    expect(share([true, false, null, true])).toEqual({ wins: 2, games: 3, rate: 2 / 3 });
    expect(share([])).toEqual({ wins: 0, games: 0, rate: null });
  });
});

describe("damageShares", () => {
  it("computes shares within a team and refuses partial data", () => {
    expect(damageShares([100, 300])).toEqual([0.25, 0.75]);
    expect(damageShares([100, null])).toEqual([null, null]);
    expect(damageShares([0, 0])).toEqual([null, null]);
  });
});

describe("formatting", () => {
  it("formats thousands and signed differences", () => {
    expect(formatThousands(12345)).toBe("12.3k");
    expect(formatThousands(311)).toBe("311");
    expect(formatThousands(null)).toBe("–");
    expect(formatSigned(250)).toBe("+250");
    expect(formatSigned(-1234)).toBe("−1.2k");
    expect(formatSigned(-2.5, 1)).toBe("−2.5");
    expect(formatSigned(0)).toBe("0");
  });
});
