import { describe, expect, it } from "vitest";
import {
  createTimerLock,
  lockedPickCount,
  maxPickIndex,
  nextTimerLock,
  TIMER_LOCK_MISSES,
  valueAtLock,
} from "./timer-lock";

const run = (readings: Array<{ side: "blue" | "red"; ratio: number } | null>) => {
  let state = createTimerLock();
  return readings.map((r) => {
    const out = nextTimerLock(state, r);
    state = out.state;
    return out;
  });
};

describe("nextTimerLock", () => {
  it("條持續縮短不算鎖定", () => {
    const out = run([
      { side: "red", ratio: 0.8 },
      { side: "red", ratio: 0.7 },
      { side: "red", ratio: 0.6 },
    ]);
    expect(out.map((o) => o.locked)).toEqual([null, null, null]);
    expect(out[2].running).toBe("red");
  });

  it("換邊連續兩張才定案上一方", () => {
    const out = run([
      { side: "red", ratio: 0.4 },
      { side: "blue", ratio: 0.95 },
      { side: "blue", ratio: 0.93 },
    ]);
    expect(out[1].locked).toBeNull();
    expect(out[2].locked).toBe("red");
    expect(out[2].running).toBe("blue");
  });

  it("同一方重新裝滿也算定案（連選兩隻）", () => {
    const out = run([
      { side: "blue", ratio: 0.3 },
      { side: "blue", ratio: 0.95 },
      { side: "blue", ratio: 0.94 },
    ]);
    expect(out[2].locked).toBe("blue");
  });

  it("只有一張讀錯不算", () => {
    const out = run([
      { side: "red", ratio: 0.5 },
      { side: "blue", ratio: 0.5 },
      { side: "red", ratio: 0.48 },
      { side: "red", ratio: 0.46 },
    ]);
    expect(out.map((o) => o.locked)).toEqual([null, null, null, null]);
  });

  it("小幅變長是判讀誤差", () => {
    const out = run([
      { side: "red", ratio: 0.5 },
      { side: "red", ratio: 0.55 },
      { side: "red", ratio: 0.56 },
    ]);
    expect(out.map((o) => o.locked)).toEqual([null, null, null]);
  });

  it("短暫讀不到仍算在跑，太久才算不見", () => {
    const seq = [{ side: "red" as const, ratio: 0.5 }, ...Array(TIMER_LOCK_MISSES).fill(null)];
    const out = run(seq);
    expect(out[1].running).toBe("red");
    expect(out[TIMER_LOCK_MISSES - 1].running).toBe("red");
    expect(out[TIMER_LOCK_MISSES].running).toBeNull();
  });

  it("轉場後換邊一樣定案", () => {
    const out = run([
      { side: "red", ratio: 0.5 },
      null,
      null,
      { side: "blue", ratio: 0.9 },
      { side: "blue", ratio: 0.88 },
    ]);
    expect(out[4].locked).toBe("red");
  });
});

describe("時間跑完", () => {
  it("條見底後消失就定案，不等下一條", () => {
    const out = run([
      { side: "red", ratio: 0.2 },
      { side: "red", ratio: 0.04 },
      null,
      null,
      { side: "blue", ratio: 0.97 },
      { side: "blue", ratio: 0.95 },
    ]);
    expect(out.map((o) => o.locked)).toEqual([null, null, "red", null, null, null]);
  });

  it("還很長時消失（轉場）不算", () => {
    const out = run([{ side: "red", ratio: 0.6 }, null]);
    expect(out[1].locked).toBeNull();
    expect(out[1].running).toBe("red");
  });
});

describe("lockedPickCount", () => {
  it("依對手已選數算出這一方已鎖定幾格", () => {
    // 先手：對手 0 隻選第 1 格；對手 2 隻選第 2、3 格；對手 4 隻選第 4、5 格。
    expect([0, 2, 4].map(lockedPickCount)).toEqual([0, 1, 3]);
    // 後手：對手 1 隻選第 1、2 格；對手 3 隻選第 3、4 格；對手 5 隻選第 5 格。
    expect([1, 3, 5].map(lockedPickCount)).toEqual([0, 2, 4]);
  });
});

describe("maxPickIndex", () => {
  it("第一輪禁完才有選用，第二輪禁完才有第 4、5 隻", () => {
    expect([0, 5, 6, 9, 10].map(maxPickIndex)).toEqual([-1, -1, 2, 2, 4]);
  });
});

describe("valueAtLock", () => {
  it("用偵測到變化之前最後認到的英雄", () => {
    expect(valueAtLock(["A", "A", "B", "B", "誤認"])).toBe("B");
  });

  it("跳過認不出來的張", () => {
    expect(valueAtLock(["A", "A", null, null])).toBe("A");
  });

  it("只閃一次的不採用", () => {
    expect(valueAtLock([null, "特朗德", null, null])).toBeNull();
    expect(valueAtLock(["A", "A", "特朗德", null])).toBe("A");
  });

  it("完全沒認到回 null", () => {
    expect(valueAtLock([null, null])).toBeNull();
    expect(valueAtLock([])).toBeNull();
  });
});

describe("換位階段（使用者 2026-11-09）", () => {
  it("青色換位條出現：不再有人在選，也不回報鎖定（交給一般規則採用最後一手）", () => {
    let state = createTimerLock();
    for (const ratio of [0.9, 0.6, 0.3])
      state = nextTimerLock(state, { side: "blue", ratio }).state;
    const swap = nextTimerLock(state, { side: "swap", ratio: 1 });
    expect(swap).toMatchObject({ locked: null, running: null });
    expect(nextTimerLock(swap.state, { side: "swap", ratio: 0.9 })).toMatchObject({
      locked: null,
      running: null,
    });
  });
});
