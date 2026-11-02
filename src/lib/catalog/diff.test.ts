import { describe, expect, it } from "vitest";
import type { Champion } from "@/lib/domain/catalog";
import { diffChampion, isEmptyDiff } from "./diff";

const base: Champion = {
  id: "22",
  slug: "Ashe",
  version: "16.20.1",
  locale: "zh_TW",
  name: "艾希",
  title: "寒冰射手",
  tags: ["Marksman"],
  stats: { hp: 610, attackdamage: 61, armor: 26 },
  abilities: [
    { key: "Q", name: "遊俠專注", description: "a", cooldown: null, cost: "50", image: "q" },
    { key: "W", name: "萬箭齊發", description: "b", cooldown: "14/11.5/9", cost: "75", image: "w" },
  ],
  image: "Ashe.png",
};

describe("diffChampion", () => {
  it("returns no changes for identical data", () => {
    expect(isEmptyDiff(diffChampion(base, { ...base, version: "16.21.1" }))).toBe(true);
  });

  it("lists stat changes in label order with labels", () => {
    const next = { ...base, stats: { ...base.stats, attackdamage: 59, hp: 620, movespeed: 330 } };
    expect(diffChampion(base, next).stats).toEqual([
      { key: "hp", label: "生命", from: 610, to: 620 },
      { key: "attackdamage", label: "攻擊力", from: 61, to: 59 },
      { key: "movespeed", label: "移動速度", from: null, to: 330 },
    ]);
  });

  it("detects ability cooldown, cost and description changes", () => {
    const next: Champion = {
      ...base,
      abilities: [
        base.abilities[0],
        { ...base.abilities[1], cooldown: "13/11/9", description: "b2" },
      ],
    };
    expect(diffChampion(base, next).abilities).toEqual([
      {
        key: "W",
        name: "萬箭齊發",
        fields: [{ field: "冷卻", from: "14/11.5/9", to: "13/11/9" }],
        descriptionChanged: true,
      },
    ]);
  });
});
