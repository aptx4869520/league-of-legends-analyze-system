import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/domain/catalog";
import { goldValue, recipeTree, similarItems, statCategoryShare, statPrices } from "./item-detail";

const item = (id: string, total: number, stats: string[], over: Partial<Item> = {}): Item => ({
  id,
  version: "16.21.1",
  locale: "zh_TW",
  name: id,
  description: `<mainText><stats>${stats.join("<br>")}</stats></mainText>`,
  plaintext: "",
  gold: { base: total, total, sell: Math.round(total * 0.7), purchasable: true },
  stats: {},
  tags: [],
  from: [],
  into: ["X"],
  maps: ["11"],
  image: `${id}.png`,
  ...over,
});

const longSword = item("1036", 350, ["10 物理攻擊"]);
const pickaxe = item("1037", 875, ["25 物理攻擊"]);
const ruby = item("1028", 400, ["150 生命"]);
const mixed = item("1082", 350, ["15 魔法攻擊", "50 生命"]);

describe("statPrices", () => {
  it("uses the cheapest single-stat basic item per stat", () => {
    const p = statPrices([pickaxe, longSword, ruby, mixed]);
    expect(p.get("物理攻擊")).toMatchObject({ gold: 35, source: { id: "1036" } });
    expect(p.get("生命")!.gold).toBeCloseTo(400 / 150);
    expect(p.has("魔法攻擊")).toBe(false);
  });
});

describe("goldValue", () => {
  it("sums priced stats and lists unpriced ones", () => {
    const p = statPrices([longSword, ruby]);
    const blade = item("3071", 3000, ["40 物理攻擊", "400 生命", "18 物理致命"], {
      from: ["1036"],
      into: [],
    });
    const v = goldValue(blade, p);
    expect(v.total).toBeCloseTo(40 * 35 + 400 * (400 / 150));
    expect(v.efficiency).toBeCloseTo(v.total / 3000);
    expect(v.unpriced).toEqual(["物理致命"]);
  });
});

describe("statCategoryShare", () => {
  it("weights categories by gold value and keeps exact label matches", () => {
    const p = statPrices([longSword, ruby]);
    const blade = item("3071", 3000, ["40 物理攻擊", "400 生命", "18 物理致命"]);
    const share = statCategoryShare(goldValue(blade, p));
    const physical = share.find((c) => c.key === "physical")!;
    const tank = share.find((c) => c.key === "tank")!;
    expect(physical.share + tank.share).toBeCloseTo(1);
    expect(physical.share).toBeCloseTo(1400 / (1400 + 400 * (400 / 150)));
    expect(physical.labels).toEqual(["物理攻擊", "物理致命"]);
    expect(share.find((c) => c.key === "sustain")!.share).toBe(0);
  });

  it("falls back to counting lines when nothing can be priced", () => {
    const share = statCategoryShare(
      goldValue(item("9", 100, ["10 技能加速", "5 基礎生命回復"]), new Map()),
    );
    expect(share.find((c) => c.key === "haste")!.share).toBe(0.5);
    expect(share.find((c) => c.key === "sustain")!.share).toBe(0.5);
    expect(share.find((c) => c.key === "tank")!.share).toBe(0);
  });
});

describe("recipeTree", () => {
  it("expands components recursively", () => {
    const epic = item("3133", 1050, ["25 物理攻擊"], { from: ["1036", "1036"] });
    const legend = item("6609", 3000, ["45 物理攻擊"], { from: ["3133", "1028"], into: [] });
    const catalog = new Map([longSword, ruby, epic, legend].map((i) => [i.id, i]));
    const tree = recipeTree(legend, catalog);
    expect(tree.children.map((c) => c.item.id)).toEqual(["3133", "1028"]);
    expect(tree.children[0].children.map((c) => c.item.id)).toEqual(["1036", "1036"]);
  });
});

describe("similarItems", () => {
  it("ranks same-tier items by shared stats", () => {
    const a = item("A", 3000, ["40 物理攻擊", "400 生命"], { from: ["1036"], into: [] });
    const b = item("B", 3100, ["50 物理攻擊", "300 生命"], { from: ["1036"], into: [] });
    const c = item("C", 2900, ["60 物理攻擊"], { from: ["1036"], into: [] });
    const d = item("D", 3000, ["80 魔法攻擊"], { from: ["1052"], into: [] });
    expect(similarItems(a, [a, b, c, d, longSword]).map((i) => i.id)).toEqual(["B", "C"]);
  });
});
