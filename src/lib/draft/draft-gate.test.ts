import { describe, expect, it } from "vitest";
import { CLOSED_DRAFT_GATE, DRAFT_GATE, nextDraftGate, type DraftGate } from "./draft-gate";

const run = (frames: Array<{ bar?: boolean; sure?: string[] }>, from = CLOSED_DRAFT_GATE) =>
  frames.reduce<DraftGate>(
    (gate, f) => nextDraftGate(gate, { bar: f.bar ?? false, sure: f.sure ?? [] }),
    from,
  );
const three = ["a=1", "b=2", "c=3"];

describe("nextDraftGate", () => {
  it("賽前單格誤判不會開門", () => {
    const gate = run(Array.from({ length: 30 }, () => ({ sure: ["red-pick-3=24"] })));
    expect(gate.open).toBe(false);
  });

  it("計時條連續出現才開門，一閃而過不算", () => {
    expect(run([{ bar: true }]).open).toBe(false);
    expect(run([{ bar: true }, {}, { bar: true }]).open).toBe(false);
    expect(run([{ bar: true }, { bar: true }]).open).toBe(true);
  });

  it("沒有計時條時，多格高信心結果連續不變也會開門", () => {
    const frames = Array.from({ length: DRAFT_GATE.sureTicks }, () => ({ sure: three }));
    expect(run(frames.slice(1)).open).toBe(false);
    expect(run(frames).open).toBe(true);
  });

  it("多格結果一直在變就不算穩定", () => {
    const gate = run(Array.from({ length: 12 }, (_, i) => ({ sure: ["a=1", "b=2", `c=${i}`] })));
    expect(gate.open).toBe(false);
  });

  it("開門後維持開啟", () => {
    const open = run([{ bar: true }, { bar: true }]);
    expect(run([{}, {}, {}], open).open).toBe(true);
  });
});
