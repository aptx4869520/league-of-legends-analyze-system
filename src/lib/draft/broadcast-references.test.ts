import { describe, expect, it } from "vitest";
import {
  addBroadcastReference,
  MAX_PER_CHAMPION,
  withBroadcastReferences,
} from "./broadcast-references";

const values = (v: number) => Float32Array.from([v, v, Number.NaN]);

describe("addBroadcastReference", () => {
  it("量化成 int8，NaN 變 0，超出範圍夾住", () => {
    const f = addBroadcastReference({ dims: 3, refs: [] }, "1", Float32Array.from([1, 9, NaN]));
    expect(f.refs[0].values).toEqual([32, 127, 0]);
  });

  it("同一隻超過上限時丟最舊的，其他英雄不受影響", () => {
    let f = addBroadcastReference({ dims: 3, refs: [] }, "2", values(0.5));
    for (let i = 0; i < MAX_PER_CHAMPION + 1; i++) f = addBroadcastReference(f, "1", values(i));
    expect(f.refs.filter((r) => r.championId === "1")).toHaveLength(MAX_PER_CHAMPION);
    expect(f.refs.filter((r) => r.championId === "1")[0].values[0]).toBe(32);
    expect(f.refs.some((r) => r.championId === "2")).toBe(true);
  });
});

describe("withBroadcastReferences", () => {
  const pack = { championIds: ["9"], dims: 3, data: Int8Array.from([1, 2, 3]) };

  it("併在原資料後面", () => {
    const out = withBroadcastReferences(pack, {
      dims: 3,
      refs: [{ championId: "1", values: [4, 5, 6] }],
    });
    expect(out.championIds).toEqual(["9", "1"]);
    expect([...out.data]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("維度不同或沒有資料時不動", () => {
    expect(withBroadcastReferences(pack, { dims: 4, refs: [] })).toBe(pack);
    expect(
      withBroadcastReferences(pack, { dims: 9, refs: [{ championId: "1", values: [] }] }),
    ).toBe(pack);
  });
});
