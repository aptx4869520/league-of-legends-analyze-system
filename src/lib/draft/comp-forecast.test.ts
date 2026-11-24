import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/domain/esports";
import type { PhaseParams } from "./choice-model";
import {
  compKey,
  diversifyComps,
  enumerateComps,
  reconcileComps,
  type CompRoles,
  type SlotCandidate,
} from "./comp-forecast";

const params: PhaseParams = {
  mean: [0, 0, 0, 0, 0, 0, 0],
  sd: [1, 1, 1, 1, 1, 1, 1],
  weights: [1, 0, 0, 0, 0, 0, 0],
};

/** 每條路線的英雄與分數：只用第一個因素。 */
function slots(table: Record<Role, Record<string, number>>) {
  return Object.fromEntries(
    Object.entries(table).map(([role, list]) => [
      role,
      new Map<string, SlotCandidate>(
        Object.entries(list).map(([championId, v]) => [
          championId,
          { championId, x: [v, 0, 0, 0] },
        ]),
      ),
    ]),
  ) as Record<Role, Map<string, SlotCandidate>>;
}

const roles = (
  top: string,
  jungle: string,
  mid: string,
  bot: string,
  support: string,
): CompRoles => ({
  top,
  jungle,
  mid,
  bot,
  support,
});

const table = {
  top: { a1: 3, a2: 2, flex: 1 },
  jungle: { b1: 3, b2: 2 },
  mid: { c1: 3, c2: 2, flex: 2.5 },
  bot: { d1: 3, d2: 2 },
  support: { e1: 3, e2: 2 },
};

describe("enumerateComps", () => {
  it("分數最高的組合排第一，每組五隻都不重複", () => {
    const list = enumerateComps(slots(table), [], params);
    expect(list[0].roles).toEqual(roles("a1", "b1", "c1", "d1", "e1"));
    for (const c of list) expect(new Set(Object.values(c.roles)).size).toBe(5);
  });

  it("已選英雄一定在陣容裡，並放到它分數最高的路線", () => {
    const list = enumerateComps(slots(table), ["flex"], params);
    expect(list.every((c) => Object.values(c.roles).includes("flex"))).toBe(true);
    expect(list[0].roles.mid).toBe("flex");
  });

  it("同樣五隻只留分數最高的路線分配", () => {
    const list = enumerateComps(slots(table), ["flex"], params);
    expect(new Set(list.map((c) => c.key)).size).toBe(list.length);
  });

  it("路線分數加總留在 slotSum，訓練時用得到", () => {
    const [first] = enumerateComps(slots(table), [], params);
    expect(first.slotSum[0]).toBe(15);
  });
});

describe("diversifyComps", () => {
  const item = (...ids: string[]) => ({ key: compKey(ids) });

  it("略過只差一隻的組合", () => {
    const ranked = [
      item("a", "b", "c", "d", "e"),
      item("a", "b", "c", "d", "f"),
      item("a", "b", "c", "g", "h"),
      item("a", "i", "j", "k", "l"),
    ];
    expect(diversifyComps(ranked, 1)).toEqual([ranked[0], ranked[2], ranked[3]]);
  });

  it("只剩一隻沒選時差一隻就算不同", () => {
    const ranked = [
      item("a", "b", "c", "d", "e"),
      item("a", "b", "c", "d", "f"),
      item("a", "b", "c", "d", "g"),
    ];
    expect(diversifyComps(ranked, 4)).toEqual(ranked);
  });
});

describe("reconcileComps", () => {
  const item = (...ids: string[]) => ({ key: compKey(ids) });
  const a = item("a", "b", "c", "d", "e");
  const b = item("a", "f", "g", "h", "i");
  const c = item("a", "j", "k", "l", "m");
  const d = item("a", "n", "o", "p", "q");

  it("留下的不動、照原順序，空位補下一名", () => {
    expect(reconcileComps([c, a], [b, d], 1)).toEqual([c, a, b]);
  });

  it("跳過和留下的只差一隻的候選", () => {
    const close = item("a", "b", "c", "d", "z");
    expect(reconcileComps([a], [close, b, c], 1)).toEqual([a, b, c]);
  });

  it("不夠不同的候選在湊不滿時才放寬", () => {
    const close = item("a", "b", "c", "d", "z");
    expect(reconcileComps([a], [close], 1)).toEqual([a, close]);
  });

  it("候選排序裡也有留下的那組時不會重複", () => {
    expect(reconcileComps([a], [a, b, c], 1)).toEqual([a, b, c]);
  });
});
