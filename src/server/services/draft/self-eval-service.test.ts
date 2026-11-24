import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CaptureStore } from "./capture-store";
import { SELF_EVAL_WINDOW, selfEvalReport } from "./self-eval-service";

const SIDE = { ban: { hit: 2, total: 5 }, pick: { hit: 3, total: 5 } };

describe("selfEvalReport", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "self-eval-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const report = (backtestFile = path.join(root, "none.json")) =>
    selfEvalReport({ captures: new CaptureStore(path.join(root, "c")), backtestFile, fits: [] });

  it("沒有回測檔也沒有比賽紀錄時不會壞", () => {
    const r = report();
    expect(r.backtest).toBeNull();
    expect(r.live.overall.games).toBe(0);
  });

  it("回測檔壞掉時當作沒有", () => {
    const f = path.join(root, "bad.json");
    writeFileSync(f, "not json");
    expect(report(f).backtest).toBeNull();
  });

  it("比賽紀錄從 summary.json 讀，雙方合併，壞掉或沒有自評的略過", () => {
    const store = new CaptureStore(path.join(root, "c"));
    store.saveSummary(
      "g1",
      JSON.stringify({
        game: 1,
        names: { blue: "KC", red: "T1" },
        hits: { blue: SIDE, red: SIDE },
      }),
    );
    store.saveSummary("g2", JSON.stringify({ game: 2 }));
    mkdirSync(path.join(root, "c", "g3"));
    writeFileSync(path.join(root, "c", "g3", "summary.json"), "not json");
    const r = report();
    expect(r.live.games).toHaveLength(1);
    expect(r.live.games[0].label).toBe("KC vs T1 G1");
    expect(r.live.games[0].ban).toEqual({ hit: 4, total: 10 });
    expect(r.live.overall.all).toBeCloseTo(0.5);
  });

  it("回測走勢依窗口計算", () => {
    const f = path.join(root, "bt.json");
    const points = Array.from({ length: SELF_EVAL_WINDOW + 4 }, (_, i) => ({
      at: `2026-10-${String(i + 1).padStart(2, "0")}`,
      ban: { hit: 1, total: 10 },
      pick: { hit: 2, total: 10 },
    }));
    writeFileSync(
      f,
      JSON.stringify({ generatedAt: "x", modelVersion: "v", testFrom: "2026-09-01", points }),
    );
    const r = report(f);
    expect(r.backtest?.series).toHaveLength(5);
    expect(r.backtest?.recent.games).toBe(SELF_EVAL_WINDOW);
    expect(r.backtest?.overall.pick).toBeCloseTo(0.2);
  });
});
