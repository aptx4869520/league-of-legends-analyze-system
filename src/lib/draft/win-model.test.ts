import { describe, expect, it } from "vitest";
import {
  bootstrapLift,
  fitStage,
  percentileOf,
  quantileTable,
  shrunk,
  sigmoid,
  stageContributions,
  stageProbability,
} from "./win-model";

describe("fitStage", () => {
  // 確定性資料：第一欄越大越容易贏，第二欄是雜訊。
  const rows: number[][] = [];
  const y: number[] = [];
  for (let i = 0; i < 400; i++) {
    const a = ((i % 21) - 10) / 3;
    const noise = (((i * 7) % 13) - 6) / 3;
    rows.push([a, noise]);
    y.push(i % 100 < sigmoid(a * 1.2) * 100 ? 1 : 0);
  }
  const raw = [false, false];

  it("有訊號的因素權重明顯為正，雜訊接近 0", () => {
    const p = fitStage(rows, y, { raw });
    expect(p.weights[0]).toBeGreaterThan(0.5);
    expect(Math.abs(p.weights[1])).toBeLessThan(Math.abs(p.weights[0]) / 3);
  });

  it("關掉的因素權重固定 0；機率等於各因素貢獻相加", () => {
    const p = fitStage(rows, y, { raw, active: [true, false] });
    expect(p.weights[1]).toBe(0);
    const sum = stageContributions([1, 2], p).reduce((a, b) => a + b, 0);
    expect(stageProbability([1, 2], p)).toBeCloseTo(sigmoid(sum), 10);
  });

  it("不標準化的因素平均 0、標準差 1", () => {
    const p = fitStage(rows, y, { raw: [true, false] });
    expect(p.mean[0]).toBe(0);
    expect(p.sd[0]).toBe(1);
  });
});

describe("percentileOf", () => {
  const table = quantileTable([...Array(101).keys()]);

  it("百分位表 21 點；中間線性內插、超出範圍夾在 0 與 100", () => {
    expect(table).toHaveLength(21);
    expect(percentileOf(table, 50)).toBeCloseTo(50, 5);
    expect(percentileOf(table, 52.5)).toBeCloseTo(52.5, 5);
    expect(percentileOf(table, -5)).toBe(0);
    expect(percentileOf(table, 999)).toBe(100);
  });

  it("沒有表回傳 null", () => {
    expect(percentileOf(undefined, 1)).toBeNull();
    expect(percentileOf([], 1)).toBeNull();
  });
});

describe("shrunk", () => {
  it("沒有樣本為 0，樣本越多越接近真實勝率差", () => {
    expect(shrunk(0, 0, 5)).toBe(0);
    expect(shrunk(10, 10, 5)).toBeLessThan(shrunk(100, 100, 5));
  });
});

describe("bootstrapLift", () => {
  it("全部為正時區間也為正，結果可重現", () => {
    const d = [...Array(200).keys()].map((i) => 0.01 + i / 10000);
    const [lo, hi] = bootstrapLift(d, 200);
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThan(lo);
    expect(bootstrapLift(d, 200)).toEqual([lo, hi]);
  });
});
