import { describe, expect, it } from "vitest";
import { interleaveDraft, isFearlessSeries } from "./oracles-draft-order";

const side = (t: string) => ({
  bans: [1, 2, 3, 4, 5].map((i) => `${t}b${i}`),
  picks: [1, 2, 3, 4, 5].map((i) => `${t}p${i}`),
});

describe("interleaveDraft", () => {
  it("藍方先手照職業賽順序交錯：B1 R1 R2 B2 B3 R3，第二輪禁用紅先", () => {
    const out = interleaveDraft("blue", side("B"), side("R"))!;
    expect(out).toHaveLength(20);
    expect(out.slice(0, 6).map((a) => a.championId)).toEqual([
      "Bb1",
      "Rb1",
      "Bb2",
      "Rb2",
      "Bb3",
      "Rb3",
    ]);
    expect(out.filter((a) => a.type === "pick").map((a) => a.championId)).toEqual([
      "Bp1",
      "Rp1",
      "Rp2",
      "Bp2",
      "Bp3",
      "Rp3",
      "Rp4",
      "Bp4",
      "Bp5",
      "Rp5",
    ]);
  });

  it("紅方先手時每一步換邊，隊伍自己的順序不變", () => {
    const out = interleaveDraft("red", side("B"), side("R"))!;
    expect(out[0]).toMatchObject({ seq: 1, side: "red", championId: "Rb1" });
    expect(out.filter((a) => a.type === "pick")[0]).toMatchObject({
      side: "red",
      championId: "Rp1",
    });
  });

  it("禁用可以空過，選用少一手不寫入", () => {
    const blue = { ...side("B"), bans: ["Bb1", null, "Bb3", "Bb4", "Bb5"] };
    expect(interleaveDraft("blue", blue, side("R"))![2].championId).toBeNull();
    expect(interleaveDraft("blue", { ...side("B"), picks: ["a"] }, side("R"))).toBeNull();
  });
});

describe("isFearlessSeries", () => {
  it("至少兩局且英雄不重複才算", () => {
    expect(isFearlessSeries([["a", "b"]])).toBe(false);
    expect(
      isFearlessSeries([
        ["a", "b"],
        ["c", "d"],
      ]),
    ).toBe(true);
    expect(
      isFearlessSeries([
        ["a", "b"],
        ["a", "d"],
      ]),
    ).toBe(false);
  });
});
