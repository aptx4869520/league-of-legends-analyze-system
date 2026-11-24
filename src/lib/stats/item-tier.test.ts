import { describe, expect, it } from "vitest";
import { itemTierRank, type ItemUseRow } from "./item-usage";

const row = (items: string[], win: boolean): ItemUseRow => ({
  championId: "1",
  role: null,
  win,
  items,
  purchases: null,
});
const many = (n: number, items: string[], win: boolean) =>
  Array.from({ length: n }, () => row(items, win));

describe("itemTierRank", () => {
  // A：30 場全勝；B：20 場一半；C：12 場全敗；D：5 場（不足門檻）；Z：不同等級。
  const rows = [
    ...many(30, ["A", "Z"], true),
    ...many(10, ["B"], true),
    ...many(10, ["B"], false),
    ...many(12, ["C"], false),
    ...many(5, ["D"], true),
  ];
  const legendary = (id: string) => ["A", "B", "C", "D"].includes(id);

  it("勝率高、出裝多的排第一，分數最高", () => {
    const t = itemTierRank("A", rows, legendary)!;
    expect(t.rank).toBe(1);
    expect(t.of).toBe(3);
    expect(t.score).toBe(100);
    expect(t.tier).toBe("S");
    expect(t.role).toBe("");
  });

  it("勝率低、出裝少的排最後", () => {
    const t = itemTierRank("C", rows, legendary)!;
    expect(t.rank).toBe(3);
    expect(t.tier).toBe("D");
  });

  it("場數不足門檻不列入", () => {
    expect(itemTierRank("D", rows, legendary)).toBeNull();
  });

  it("不同等級的裝備不比較", () => {
    expect(itemTierRank("Z", rows, legendary)).toBeNull();
  });
});
