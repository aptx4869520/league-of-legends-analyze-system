import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/domain/catalog";
import { inCategory, isRiftItem, itemTier, riftShopItems, uniqueByName } from "./item-groups";

const item = (over: Partial<Item>): Item => ({
  id: "1",
  version: "16.21.1",
  locale: "zh_TW",
  name: "測試",
  description: "",
  plaintext: "",
  gold: { base: 0, total: 0, sell: 0, purchasable: true },
  stats: {},
  tags: [],
  from: [],
  into: [],
  maps: ["11"],
  image: "1.png",
  ...over,
});

describe("isRiftItem", () => {
  it("keeps purchasable Summoner's Rift items only", () => {
    expect(isRiftItem(item({}))).toBe(true);
    expect(isRiftItem(item({ maps: ["12"] }))).toBe(false);
    expect(isRiftItem(item({ id: "663039" }))).toBe(false);
    expect(isRiftItem(item({ gold: { base: 0, total: 0, sell: 0, purchasable: false } }))).toBe(
      false,
    );
  });
});

describe("itemTier", () => {
  it("classifies by tag first, then by build path", () => {
    expect(itemTier(item({ tags: ["Trinket", "Vision"] }))).toBe("trinket");
    expect(itemTier(item({ tags: ["Consumable"] }))).toBe("consumable");
    expect(itemTier(item({ tags: ["Boots"], into: ["3006"] }))).toBe("boots");
    expect(itemTier(item({ tags: ["Lane"] }))).toBe("starter");
    expect(itemTier(item({ into: ["3031"] }))).toBe("basic");
    expect(itemTier(item({ from: ["1036"], into: ["3031"] }))).toBe("epic");
    expect(itemTier(item({ from: ["1036", "1037"] }))).toBe("legendary");
  });
});

describe("inCategory", () => {
  it("matches synonymous tags", () => {
    expect(inCategory(item({ tags: ["MagicResist"] }), "mr")).toBe(true);
    expect(inCategory(item({ tags: ["CooldownReduction"] }), "haste")).toBe(true);
    expect(inCategory(item({ tags: ["Armor"] }), "mr")).toBe(false);
  });
});

describe("uniqueByName", () => {
  it("keeps the shortest, lowest id per name in original order", () => {
    const list = [
      item({ id: "323003", name: "大天使之杖" }),
      item({ id: "1001", name: "鞋子" }),
      item({ id: "3003", name: "大天使之杖" }),
    ];
    expect(uniqueByName(list).map((i) => i.id)).toEqual(["1001", "3003"]);
  });
});

describe("riftShopItems", () => {
  it("requires map 453 when the data has it, excluding ARAM-only items flagged as map 11", () => {
    const list = [
      item({ id: "3031", name: "無盡之刃", maps: ["11", "12", "453"] }),
      item({ id: "2051", name: "保衛者號角", maps: ["11", "12"] }),
      item({ id: "3364", name: "先知透視鏡", maps: ["11", "453"] }),
    ];
    expect(riftShopItems(list).map((i) => i.id)).toEqual(["3031", "3364"]);
  });
  it("falls back to map 11 alone for older data without 453", () => {
    const list = [item({ id: "3031", maps: ["11", "12"] }), item({ id: "2051", maps: ["12"] })];
    expect(riftShopItems(list).map((i) => i.id)).toEqual(["3031"]);
  });
  it("still respects explicit map requirements in isRiftItem", () => {
    expect(isRiftItem(item({ maps: ["11", "12"] }), ["11", "453"])).toBe(false);
  });
});
