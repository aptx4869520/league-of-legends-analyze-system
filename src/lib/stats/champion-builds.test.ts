import { describe, expect, it } from "vitest";
import {
  completedOrder,
  coreBuilds,
  itemSlots,
  maxOrder,
  spellPairs,
  type BuildRow,
} from "./champion-builds";

const legendary = new Set(["A", "B", "C", "D", "BOOTS"]);
const isCompleted = (id: string) => legendary.has(id);
const row = (
  win: boolean,
  purchases: Array<[string, number]>,
  skills = "QEWQQRQEQEREEWWRWW",
): BuildRow => ({
  win,
  runes: null,
  spells: ["4", "14"],
  purchases,
  skills,
});

describe("champion builds", () => {
  it("keeps completed items in first-purchase order", () => {
    expect(
      completedOrder(
        [
          ["x", 1],
          ["A", 600],
          ["BOOTS", 700],
          ["A", 800],
          ["B", 1200],
        ],
        isCompleted,
      ),
    ).toEqual([
      ["A", 600],
      ["BOOTS", 700],
      ["B", 1200],
    ]);
  });

  it("counts core builds and compares item choices per slot", () => {
    const rows = [
      row(true, [
        ["A", 600],
        ["B", 1000],
        ["C", 1500],
      ]),
      row(true, [
        ["A", 650],
        ["B", 1100],
        ["C", 1600],
      ]),
      row(false, [
        ["A", 700],
        ["D", 1200],
        ["C", 1700],
      ]),
      row(false, [["B", 800]]),
    ];
    expect(coreBuilds(rows, isCompleted).items[0]).toMatchObject({
      value: ["A", "B", "C"],
      games: 2,
      wins: 2,
    });
    const [first, second] = itemSlots(rows, isCompleted);
    expect(first.options[0]).toMatchObject({ itemId: "A", games: 3, medianSec: 650 });
    // 第 2 件：B（2 場 2 勝）對該位置平均 2/3 → +33.3 百分點。
    expect(second.options.find((o) => o.itemId === "B")!.delta).toBeCloseTo(33.33, 1);
    expect(spellPairs(rows).items[0]).toMatchObject({ value: ["4", "14"], games: 4, pickRate: 1 });
  });

  it("derives the skill max order", () => {
    expect(maxOrder("QEWQQRQEQEREEWWRWW")).toBe("QEW");
    expect(maxOrder("QWE")).toBeNull();
  });
});
