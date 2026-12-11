import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/domain/catalog";
import { buildPath, itemCounts, itemPath, pathCore, roleShares, splitPaths } from "./build-paths";

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  version: "1",
  locale: "zh_TW",
  name: id,
  description: "<stats></stats>",
  plaintext: "",
  gold: { base: 0, total: 3000, sell: 0, purchasable: true },
  stats: {},
  tags: [],
  from: ["x"],
  into: [],
  maps: [],
  image: "",
  ...over,
});

const catalog = new Map(
  [
    item("ad", { stats: { FlatPhysicalDamageMod: 40 } }),
    item("ap", { stats: { FlatMagicDamageMod: 80 } }),
    item("tank", { stats: { FlatHPPoolMod: 400 } }),
    item("heal", {
      stats: { FlatMagicDamageMod: 30 },
      description: "<stats>10% 治療及護盾強度</stats>",
    }),
  ].map((i) => [i.id, i]),
);
const pathOf = (id: string) => itemPath(catalog.get(id));

describe("itemPath", () => {
  it("classifies by offensive stats, with gunblade-type items as AP", () => {
    expect(pathOf("ad")).toBe("AD");
    expect(pathOf("ap")).toBe("AP");
    expect(pathOf("tank")).toBe("Tank");
    expect(
      itemPath(item("3146", { stats: { FlatMagicDamageMod: 80, FlatPhysicalDamageMod: 40 } })),
    ).toBe("AP");
  });

  it("separates team utility items from AP and tank items", () => {
    expect(pathOf("heal")).toBe("Utility");
    expect(itemPath(item("3109", { stats: { FlatHPPoolMod: 200 } }))).toBe("Utility");
  });

  it("only reads heal and shield power from the stats block", () => {
    const passive = item("p", {
      stats: { FlatHPPoolMod: 400 },
      description: "<stats>400 生命</stats>增加受到的治療及護盾",
    });
    expect(itemPath(passive)).toBe("Tank");
  });

  it("ignores cheap items, boots and unknown ids", () => {
    const cheap = item("c", { gold: { base: 0, total: 1300, sell: 0, purchasable: true } });
    expect(itemPath(cheap)).toBeNull();
    expect(itemPath(item("b", { tags: ["Boots"] }))).toBeNull();
    expect(itemPath(undefined)).toBeNull();
  });
});

describe("buildPath", () => {
  it("needs two big items and a two-thirds majority", () => {
    expect(buildPath(["ap"], pathOf)).toBeNull();
    expect(buildPath(["ap", "ap", "ad"], pathOf)).toBe("AP");
    expect(buildPath(["ap", "ad"], pathOf)).toBe("Hybrid");
    expect(buildPath(["tank", "tank", "unknown"], pathOf)).toBe("Tank");
  });
});

describe("splitPaths", () => {
  it("sorts by games and keeps filtered groups in the denominator", () => {
    const rows = [
      ...Array.from({ length: 8 }, () => ({ items: ["ad", "ad"] })),
      ...Array.from({ length: 2 }, () => ({ items: ["ap", "ap"] })),
      { items: ["ad"] },
    ];
    const all = splitPaths(rows, pathOf, 1);
    expect(all.map((g) => [g.path, g.rows.length, g.share])).toEqual([
      ["AD", 8, 0.8],
      ["AP", 2, 0.2],
    ]);
    expect(splitPaths(rows, pathOf, 5).map((g) => g.share)).toEqual([0.8]);
  });
});

describe("pathCore", () => {
  const row = (ids: string[], win = true) => ({
    win,
    purchases: ids.map((id, i): [string, number] => [id, i * 60]),
  });
  const done = () => true;

  it("picks the common first pair before the third item", () => {
    const rows = [
      ...["C", "D", "E", "F"].flatMap((x) => Array.from({ length: 5 }, () => row(["A", "B", x]))),
      row(["A", "B", "C"], false),
      // 單看三件組合時，這一組 7 場會勝過 A>B>C 的 6 場。
      ...Array.from({ length: 7 }, () => row(["X", "Y", "Z"])),
    ];
    expect(pathCore(rows, done).items[0]).toMatchObject({
      value: ["A", "B", "C"],
      games: 6,
      wins: 5,
    });
  });

  it("shows only two items when the third has too few games", () => {
    const rows = [row(["A", "B", "C"]), row(["A", "B", "D"]), row(["A"])];
    expect(pathCore(rows, done)).toMatchObject({ total: 2, items: [{ value: ["A", "B"] }] });
    expect(pathCore([row(["A"])], done).items).toEqual([]);
  });
});

it("roleShares ignores games without a role", () => {
  expect(
    roleShares([{ role: "top" }, { role: "jungle" }, { role: "jungle" }, { role: null }]),
  ).toEqual([
    ["jungle", 2 / 3],
    ["top", 1 / 3],
  ]);
});

it("itemCounts counts an item once per game", () => {
  expect(
    itemCounts([
      { win: true, items: ["a", "a", "b"] },
      { win: false, items: ["a"] },
    ]),
  ).toEqual([
    { itemId: "a", games: 2, wins: 1 },
    { itemId: "b", games: 1, wins: 1 },
  ]);
});
