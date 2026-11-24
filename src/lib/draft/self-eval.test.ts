import { describe, expect, it } from "vitest";
import {
  logLossOf,
  mergeSides,
  rollingSelfEval,
  selfEvalRates,
  skillOf,
  type SelfEvalPoint,
} from "./self-eval";

const point = (at: string, banHit: number, pickHit: number): SelfEvalPoint => ({
  at,
  ban: { hit: banHit, total: 10 },
  pick: { hit: pickHit, total: 10 },
});

describe("selfEvalRates", () => {
  it("用手數加總，手數少的局不佔一樣的份量", () => {
    const r = selfEvalRates([
      { at: "a", ban: { hit: 1, total: 1 }, pick: { hit: 0, total: 0 } },
      { at: "b", ban: { hit: 0, total: 9 }, pick: { hit: 0, total: 0 } },
    ]);
    expect(r.ban).toBeCloseTo(0.1);
    expect(r.pick).toBeNull();
    expect(r.all).toBeCloseTo(0.1);
    expect(r.games).toBe(2);
  });

  it("沒有資料時都是 null", () => {
    expect(selfEvalRates([])).toEqual({
      ban: null,
      pick: null,
      all: null,
      games: 0,
      skill: null,
    });
  });
});

describe("rollingSelfEval", () => {
  it("依時間排序，局數不足時不列", () => {
    const rows = rollingSelfEval(
      [point("2026-03", 8, 8), point("2026-01", 0, 0), point("2026-02", 4, 4)],
      2,
    );
    expect(rows.map((r) => r.at)).toEqual(["2026-02", "2026-03"]);
    expect(rows[0].ban).toBeCloseTo(0.2);
    expect(rows[1].ban).toBeCloseTo(0.6);
  });

  it("總局數比窗口少時回傳空陣列", () => {
    expect(rollingSelfEval([point("a", 1, 1)], 5)).toEqual([]);
  });
});

describe("mergeSides", () => {
  it("雙方相加", () => {
    expect(
      mergeSides(
        { ban: { hit: 1, total: 5 }, pick: { hit: 2, total: 5 } },
        { ban: { hit: 3, total: 4 }, pick: { hit: 0, total: 5 } },
      ),
    ).toEqual({ ban: { hit: 4, total: 9 }, pick: { hit: 2, total: 10 } });
  });
});

describe("Skill vs Meta", () => {
  it("模型給實際結果較高機率時為正值", () => {
    const ll = logLossOf([
      { probability: 0.4, meta: 0.1 },
      { probability: 0.2, meta: 0.1 },
    ]);
    expect(ll.n).toBe(2);
    expect(skillOf(ll)!).toBeGreaterThan(0);
  });
  it("缺機率的手不算；全都缺時為 null", () => {
    expect(logLossOf([{ probability: null, meta: 0.1 }]).n).toBe(0);
    expect(skillOf(logLossOf([]))).toBeNull();
  });
  it("跨局用合計算，不是每局平均", () => {
    const at = "2026-11-01";
    const hit = { hit: 0, total: 0 };
    const r = selfEvalRates([
      { at, ban: hit, pick: hit, ll: { model: 1, meta: 2, n: 1 } },
      { at, ban: hit, pick: hit, ll: { model: 3, meta: 2, n: 1 } },
    ]);
    expect(r.skill).toBeCloseTo(0, 10);
  });
  it("mergeSides 有每手紀錄時算 log loss，沒有時不加", () => {
    const c = { hit: 1, total: 1 };
    expect(mergeSides({ ban: c, pick: c }, { ban: c, pick: c }).ll).toBeUndefined();
    expect(
      mergeSides(
        { ban: c, pick: c, steps: [{ probability: 0.5, meta: 0.25 }] },
        { ban: c, pick: c, steps: [] },
      ).ll?.n,
    ).toBe(1);
  });
});
