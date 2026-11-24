import { describe, expect, it } from "vitest";
import { mergeRegions, summarizeDistribution } from "./distribution";

describe("summarizeDistribution", () => {
  const rows = [
    { tier: "challenger", division: 1, players: 10 },
    { tier: "gold", division: 4, players: 60 },
    { tier: "gold", division: 1, players: 30 },
  ];
  const { total, tiers } = summarizeDistribution(rows);
  const gold = tiers.find((t) => t.tier === "gold")!;

  it("算出段位占比與由高到低的累計", () => {
    expect(total).toBe(100);
    expect(gold.share).toBe(90);
    expect(gold.topShare).toBe(100);
    expect(tiers.find((t) => t.tier === "challenger")!.topShare).toBe(10);
  });
  it("分級由 I 到 IV、段位由低到高", () => {
    expect(gold.divisions.map((d) => d.division)).toEqual([1, 4]);
    expect(tiers[0].tier).toBe("iron");
    expect(tiers.at(-1)!.tier).toBe("challenger");
  });
  it("沒有資料時回傳空", () => {
    expect(summarizeDistribution([])).toEqual({ total: 0, tiers: [] });
  });
});

describe("mergeRegions", () => {
  it("同段位同分級相加", () => {
    const a = [{ tier: "gold", division: 4, players: 5 }];
    const b = [
      { tier: "gold", division: 4, players: 7 },
      { tier: "iron", division: 1, players: 1 },
    ];
    expect(mergeRegions([a, b])).toEqual([
      { tier: "gold", division: 4, players: 12 },
      { tier: "iron", division: 1, players: 1 },
    ]);
    expect(a[0].players).toBe(5);
  });
});
