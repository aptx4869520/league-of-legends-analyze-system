import { describe, expect, it } from "vitest";
import { diffItem, isEmptyItemDiff } from "./diff";

const base = {
  gold: { total: 3000 },
  from: ["1038", "1037"],
  stats: ["45 物理攻擊", "40% 攻擊速度"],
  effects: "x",
};

describe("diffItem", () => {
  it("相同時沒有差異", () => {
    expect(isEmptyItemDiff(diffItem(base, { ...base, from: ["1037", "1038"] }))).toBe(true);
  });
  it("比對價格、屬性數值、新增與移除的屬性", () => {
    const d = diffItem(base, {
      ...base,
      gold: { total: 2900 },
      stats: ["50 物理攻擊", "10 技能加速"],
    });
    expect(d.gold).toEqual({ from: 3000, to: 2900 });
    expect(d.stats).toEqual([
      { label: "物理攻擊", from: "45", to: "50" },
      { label: "技能加速", from: null, to: "10" },
      { label: "攻擊速度", from: "40%", to: null },
    ]);
  });
  it("合成材料與效果說明的變動", () => {
    const d = diffItem(base, { ...base, from: ["1038"], effects: "y" });
    expect(d.recipeChanged).toBe(true);
    expect(d.effectsChanged).toBe(true);
  });
});
