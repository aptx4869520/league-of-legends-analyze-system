import { describe, expect, it } from "vitest";
import {
  createTimerBarStore,
  nextTimerBar,
  TIMER_HOLD_TICKS,
  TIMER_URGENT_RATIO,
} from "./timer-bar";

describe("nextTimerBar", () => {
  it("第一次讀到直接顯示，不用動畫", () => {
    expect(nextTimerBar(null, { side: "blue", ratio: 0.9 })).toMatchObject({
      ratio: 0.9,
      instant: true,
      visible: true,
    });
  });

  it("同一輪縮短時用動畫，判讀誤差不讓條往回長", () => {
    const a = nextTimerBar(null, { side: "blue", ratio: 0.8 });
    const b = nextTimerBar(a, { side: "blue", ratio: 0.78 });
    expect(b).toMatchObject({ ratio: 0.78, instant: false });
    expect(nextTimerBar(b, { side: "blue", ratio: 0.79 })).toMatchObject({
      ratio: 0.78,
      instant: false,
    });
  });

  it("一偵測到回填就拉滿，不跟著每張取樣走", () => {
    const a = nextTimerBar(null, { side: "blue", ratio: 0.1 });
    const b = nextTimerBar(a, { side: "blue", ratio: 0.3 });
    expect(b).toMatchObject({ ratio: 1, refilling: true, instant: false, urgent: false });
    expect(nextTimerBar(b, { side: "blue", ratio: 0.6 })).toMatchObject({
      ratio: 1,
      refilling: true,
    });
  });

  it("換邊也算回填", () => {
    const a = nextTimerBar(null, { side: "blue", ratio: 0.1 });
    expect(nextTimerBar(a, { side: "red", ratio: 0.3 })).toMatchObject({
      side: "red",
      ratio: 1,
      refilling: true,
    });
  });

  it("畫面上的條填回來就回到讀值，開始縮短", () => {
    const a = nextTimerBar(null, { side: "blue", ratio: 0.1 });
    const b = nextTimerBar(a, { side: "blue", ratio: 0.5 });
    const c = nextTimerBar(b, { side: "blue", ratio: 0.97 });
    expect(c).toMatchObject({ ratio: 0.97, refilling: false });
    expect(nextTimerBar(c, { side: "blue", ratio: 0.95 })).toMatchObject({ ratio: 0.95 });
  });

  it("沒填滿就開始縮（其實不是回填）也回到讀值", () => {
    const a = nextTimerBar(null, { side: "blue", ratio: 0.1 });
    const b = nextTimerBar(a, { side: "blue", ratio: 0.5 });
    expect(nextTimerBar(b, { side: "blue", ratio: 0.45 })).toMatchObject({
      ratio: 0.45,
      refilling: false,
    });
  });

  it("快見底時讀不到＝這一輪結束，立刻收掉", () => {
    const s = nextTimerBar(nextTimerBar(null, { side: "blue", ratio: 0.5 }), {
      side: "blue",
      ratio: 0.1,
    });
    expect(nextTimerBar(s, null)).toMatchObject({ ratio: 0, visible: false, ending: true });
  });

  it("短暫讀不到時保留，連續讀不到才收起來", () => {
    let s = nextTimerBar(null, { side: "red", ratio: 0.5 });
    for (let i = 1; i < TIMER_HOLD_TICKS; i++) {
      s = nextTimerBar(s, null);
      expect(s).toMatchObject({ ratio: 0.5, visible: true });
    }
    s = nextTimerBar(s, null);
    // 收起時往中線縮到 0 並淡出，不留一小段停在原地（使用者 2026-11-09）。
    expect(s).toMatchObject({ ratio: 0, visible: false, ending: true });
    expect(nextTimerBar(s, { side: "red", ratio: 0.45 })).toMatchObject({
      instant: true,
      visible: true,
      misses: 0,
    });
  });

  it("快結束時閃爍，重新裝滿或讀不到就停", () => {
    const long = nextTimerBar(null, { side: "red", ratio: 0.5 });
    expect(long?.urgent).toBe(false);
    const short = nextTimerBar(long, { side: "red", ratio: TIMER_URGENT_RATIO });
    expect(short?.urgent).toBe(true);
    expect(nextTimerBar(short, null)?.urgent).toBe(false);
    expect(nextTimerBar(short, { side: "blue", ratio: 0.99 })?.urgent).toBe(false);
  });

  it("還沒讀到過時維持空的", () => {
    expect(nextTimerBar(null, null)).toBeNull();
  });
});

describe("createTimerBarStore", () => {
  it("更新時通知，清除後回到空的", () => {
    const store = createTimerBarStore();
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.push({ side: "blue", ratio: 0.7 });
    expect(store.get()?.ratio).toBe(0.7);
    store.clear();
    expect(store.get()).toBeNull();
    expect(calls).toBe(2);
    off();
    store.push({ side: "blue", ratio: 0.6 });
    expect(calls).toBe(2);
  });
});

describe("換位條讀不到時照速度倒數（使用者 2026-11-09：轉播快跑完時切走畫面）", () => {
  it("照最近的速度繼續縮短，到 0 才收掉", () => {
    let s = nextTimerBar(null, { side: "swap", ratio: 0.5 });
    s = nextTimerBar(s, { side: "swap", ratio: 0.45 });
    s = nextTimerBar(s, { side: "swap", ratio: 0.4 });
    const a = nextTimerBar(s, null)!;
    expect(a.visible).toBe(true);
    expect(a.ratio).toBeCloseTo(0.35, 2);
    let t = a;
    for (let i = 0; i < 20 && t.visible; i++) t = nextTimerBar(t, null)!;
    expect(t).toMatchObject({ ratio: 0, visible: false, ending: true });
  });

  it("選角的條讀不到時照舊保留長度（只有換位條會繼續倒數）", () => {
    let s = nextTimerBar(null, { side: "blue", ratio: 0.5 });
    s = nextTimerBar(s, { side: "blue", ratio: 0.45 });
    expect(nextTimerBar(s, null)).toMatchObject({ ratio: 0.45, visible: true });
  });
});
