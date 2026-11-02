import { describe, expect, it } from "vitest";
import { checkNextAction, getRuleset, nextStep, RULESETS, type DraftEntry } from "./rules";

const standard = getRuleset("standard-v1")!;
const fearless = getRuleset("fearless-v1")!;
const entries = (ids: Array<string | null>): DraftEntry[] =>
  ids.map((championId, i) => ({ seq: i + 1, ...standard.steps[i], championId }));

describe("rulesets", () => {
  it("have 20 steps with 10 bans and 10 picks, 5 picks per side", () => {
    for (const r of RULESETS) {
      expect(r.steps).toHaveLength(20);
      expect(r.steps.filter((s) => s.type === "pick" && s.side === "blue")).toHaveLength(5);
      expect(r.steps.filter((s) => s.type === "pick" && s.side === "red")).toHaveLength(5);
    }
  });

  it("follows the pro order for the first pick phase", () => {
    expect(nextStep(standard, entries([null, null, null, null, null, null]))).toMatchObject({
      seq: 7,
      side: "blue",
      type: "pick",
    });
    expect(
      nextStep(
        standard,
        entries(
          Array(20)
            .fill("x")
            .map((_, i) => String(i)),
        ),
      ),
    ).toBeNull();
  });
});

describe("checkNextAction", () => {
  it("allows skipping bans but not picks", () => {
    expect(checkNextAction(standard, [], null, new Set())).toMatchObject({ ok: true, seq: 1 });
    const six = entries(["1", "2", "3", "4", "5", "6"]);
    expect(checkNextAction(standard, six, null, new Set())).toEqual({
      ok: false,
      error: "選角不可略過",
    });
  });

  it("rejects champions already used in this draft", () => {
    expect(checkNextAction(standard, entries(["103"]), "103", new Set())).toMatchObject({
      ok: false,
    });
  });

  it("applies fearless locks to picks only", () => {
    const locked = new Set(["22"]);
    expect(checkNextAction(fearless, [], "22", locked)).toMatchObject({ ok: true }); // 禁用仍可
    const six = entries(["1", "2", "3", "4", "5", "6"]);
    expect(checkNextAction(fearless, six, "22", locked)).toMatchObject({
      ok: false,
      error: expect.stringContaining("Fearless"),
    });
    expect(checkNextAction(standard, six, "22", locked)).toMatchObject({ ok: true });
  });

  it("stops after the final step", () => {
    const full = entries(Array.from({ length: 20 }, (_, i) => String(i + 1)));
    expect(checkNextAction(standard, full, "999", new Set())).toEqual({
      ok: false,
      error: "BP 已完成",
    });
  });
});
