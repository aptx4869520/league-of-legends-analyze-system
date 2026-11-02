import { describe, expect, it } from "vitest";
import {
  addTier,
  createTierList,
  moveChampion,
  moveTier,
  pruneUnknown,
  removeTier,
  tierListSchema,
  tierOf,
  updateTier,
} from "./tier-list";

const base = () => createTierList("x", "測試", "16.21.1", "2026-11-02T00:00:00.000Z");

describe("tier list operations", () => {
  it("creates five default tiers", () => {
    expect(base().tiers.map((t) => t.label)).toEqual(["S", "A", "B", "C", "D"]);
  });

  it("moves champions between tiers and back to the pool without duplicates", () => {
    let l = moveChampion(base(), "103", "t1");
    l = moveChampion(l, "22", "t1");
    l = moveChampion(l, "103", "t2");
    expect(l.tiers[0].championIds).toEqual(["22"]);
    expect(tierOf(l, "103")).toBe("t2");
    l = moveChampion(l, "103", null);
    expect(tierOf(l, "103")).toBeNull();
    expect(tierListSchema.safeParse(l).success).toBe(true);
  });

  it("inserts at an index and clamps out-of-range indexes", () => {
    let l = moveChampion(base(), "1", "t1");
    l = moveChampion(l, "2", "t1");
    l = moveChampion(l, "3", "t1", 1);
    l = moveChampion(l, "4", "t1", 99);
    expect(l.tiers[0].championIds).toEqual(["1", "3", "2", "4"]);
    l = moveChampion(l, "4", "t1", 0);
    expect(l.tiers[0].championIds).toEqual(["4", "1", "3", "2"]);
  });

  it("ignores moves to unknown tiers", () => {
    const l = base();
    expect(moveChampion(l, "1", "nope")).toBe(l);
  });

  it("adds, renames, recolors, reorders and removes tiers", () => {
    let l = addTier(base(), "奇招");
    expect(l.tiers.at(-1)).toMatchObject({ id: "t6", label: "奇招" });
    l = moveChampion(l, "64", "t6");
    l = updateTier(l, "t6", { label: "Off-meta", color: "#a78bfa" });
    l = moveTier(l, "t6", -1);
    expect(l.tiers.map((t) => t.label)).toEqual(["S", "A", "B", "C", "Off-meta", "D"]);
    l = removeTier(l, "t6");
    expect(tierOf(l, "64")).toBeNull();
    expect(l.tiers).toHaveLength(5);
  });

  it("keeps at least one tier and ignores out-of-bounds moves", () => {
    let l = base();
    for (const t of [...l.tiers]) l = removeTier(l, t.id);
    expect(l.tiers).toHaveLength(1);
    expect(moveTier(l, l.tiers[0].id, -1)).toBe(l);
  });

  it("prunes champions unknown to the current version", () => {
    const l = moveChampion(moveChampion(base(), "103", "t1"), "999", "t1");
    const { list, removed } = pruneUnknown(l, new Set(["103"]));
    expect(removed).toEqual(["999"]);
    expect(list.tiers[0].championIds).toEqual(["103"]);
  });

  it("rejects duplicated champions in the schema", () => {
    const l = base();
    l.tiers[0].championIds = ["1"];
    l.tiers[1].championIds = ["1"];
    expect(tierListSchema.safeParse(l).success).toBe(false);
  });
});
