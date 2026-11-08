import { describe, expect, it } from "vitest";
import { buildBracket, knockoutColumns, phaseColumns } from "./bracket";

const s = (id: string, stage: string | null, at: string) => ({ id, stage, scheduledAt: at });

describe("buildBracket", () => {
  it("orders stages by first match and links 2→1 columns", () => {
    const cols = buildBracket([
      s("f", "Final", "2026-11-09"),
      s("q2", "QF", "2026-11-02"),
      s("s1", "SF", "2026-11-05"),
      s("q1", "QF", "2026-11-01"),
      s("q3", "QF", "2026-11-03"),
      s("q4", "QF", "2026-11-04"),
      s("s2", "SF", "2026-11-06"),
      s("x", null, "2026-10-01"),
    ]);
    expect(cols.map((c) => [c.stage, c.matches.map((m) => m.id), c.feedsNext])).toEqual([
      ["QF", ["q1", "q2", "q3", "q4"], true],
      ["SF", ["s1", "s2"], true],
      ["Final", ["f"], false],
    ]);
  });
  it("does not draw links when match counts do not halve", () => {
    const cols = buildBracket([s("a", "Groups", "1"), s("b", "Final", "2")]);
    expect(cols[0].feedsNext).toBe(false);
  });
});

describe("knockoutColumns", () => {
  it("keeps only the trailing 2→1 chain", () => {
    const cols = buildBracket([
      s("r1a", "Swiss · Round 1", "2026-10-01"),
      s("r1b", "Swiss · Round 1", "2026-10-01"),
      s("q1", "QF", "2026-11-01"),
      s("q2", "QF", "2026-11-02"),
      s("q3", "QF", "2026-11-03"),
      s("q4", "QF", "2026-11-04"),
      s("s1", "SF", "2026-11-05"),
      s("s2", "SF", "2026-11-06"),
      s("f", "Final", "2026-11-09"),
    ]);
    expect(knockoutColumns(cols).map((c) => c.stage)).toEqual(["QF", "SF", "Final"]);
  });
  it("returns nothing when no stages are linked", () => {
    expect(knockoutColumns(buildBracket([s("a", "Groups", "1"), s("b", "Final", "2")]))).toEqual(
      [],
    );
  });
});

describe("phaseColumns", () => {
  const m = (id: string, stage: string, day: number) => ({
    id,
    stage,
    scheduledAt: `2026-07-${String(day).padStart(2, "0")}T00:00:00Z`,
  });

  it("單淘汰畫連接線，季軍賽排最後且不接線", () => {
    const cols = phaseColumns([
      m("q1", "Quarterfinals", 1),
      m("q2", "Quarterfinals", 1),
      m("q3", "Quarterfinals", 1),
      m("q4", "Quarterfinals", 1),
      m("s1", "Semifinals", 2),
      m("s2", "Semifinals", 2),
      m("t", "Third-Place Match", 3),
      m("f", "Finals", 4),
    ]);
    expect(cols.map((c) => [c.stage, c.feedsNext])).toEqual([
      ["Quarterfinals", true],
      ["Semifinals", true],
      ["Finals", false],
      ["Third-Place Match", false],
    ]);
  });

  it("雙敗賽制即使場數剛好減半也不畫連接線", () => {
    const cols = phaseColumns([
      m("a", "Bracket Round 1", 1),
      m("b", "Bracket Round 1", 1),
      m("c", "Bracket Round 2", 2),
    ]);
    expect(cols.every((c) => !c.feedsNext)).toBe(true);
  });
});
