import { describe, expect, it } from "vitest";
import {
  choiceProbabilities,
  evaluateChoiceModel,
  fitChoiceModel,
  type Observation,
} from "./choice-model";

/** 固定種子亂數。 */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** 依已知權重（第 1 個因素 +1.5、第 2 個 −0.8、第 3 個 0）模擬選擇。 */
function simulate(n: number, seed: number): Observation[] {
  const r = rng(seed);
  const truth = [1.5, -0.8, 0];
  return Array.from({ length: n }, () => {
    const x = Array.from({ length: 12 }, () => [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]);
    const e = x.map((row) => Math.exp(row.reduce((s, v, k) => s + v * truth[k], 0)));
    let pick = r() * e.reduce((a, b) => a + b, 0);
    let chosen = 0;
    while (chosen < 11 && pick > e[chosen]) pick -= e[chosen++];
    return { x, chosen };
  });
}

describe("choice model", () => {
  it("機率加總為 1，分數高的機率高", () => {
    const probs = choiceProbabilities([[2], [0], [-1]], { mean: [0], sd: [1], weights: [1] });
    expect(probs.reduce((s, p) => s + p.p, 0)).toBeCloseTo(1, 10);
    expect(probs[0].p).toBeGreaterThan(probs[1].p);
    expect(probs[0].contributions[0]).toBeCloseTo(2);
  });

  it("擬合能找回模擬資料的權重方向與大小", () => {
    const p = fitChoiceModel(simulate(3000, 7));
    // 權重是對標準化後的因素，換算回原尺度比較。
    const raw = p.weights.map((w, k) => w / p.sd[k]);
    expect(raw[0]).toBeGreaterThan(1.2);
    expect(raw[0]).toBeLessThan(1.8);
    expect(raw[1]).toBeLessThan(-0.5);
    expect(Math.abs(raw[2])).toBeLessThan(0.2);
  });

  it("mask 關掉的因素權重為 0；完整模型比只看第一個因素好", () => {
    const train = simulate(2000, 3);
    const p = fitChoiceModel(train);
    const only = fitChoiceModel(train, { mask: [true, false, false] });
    expect(only.weights[1]).toBe(0);
    const e = evaluateChoiceModel(simulate(800, 11), p, only);
    expect(e.logLoss).toBeLessThan(e.baselineLogLoss);
    expect(e.top5).toBeGreaterThan(e.top1);
    expect(e.calibration.reduce((s, c) => s + c.n, 0)).toBe(800 * 12);
  });
});
