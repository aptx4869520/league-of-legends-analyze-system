import { describe, expect, it } from "vitest";
import { coachRank, titlesFromChanges } from "./staff-titles";

describe("coachRank", () => {
  it("總教練優先，其次一般教練，沒有職稱的接著，其他職稱最後", () => {
    const list = [
      { name: "strategic", title: "Strategic Coach" },
      { name: "unknown", title: undefined },
      { name: "coach", title: "Coach" },
      { name: "head", title: "Head Coach" },
    ];
    expect(
      [...list].sort((a, b) => coachRank(a.title) - coachRank(b.title)).map((x) => x.name),
    ).toEqual(["head", "coach", "unknown", "strategic"]);
  });
});

describe("titlesFromChanges", () => {
  it("取最新一天的加入職稱；同一天職稱相同的加入與離隊不採用", () => {
    const c = (date: string, player: string, direction: string, role: string) => ({
      date,
      player,
      team: "T1",
      direction,
      role,
    });
    const t = titlesFromChanges([
      c("2024-11-20", "Tom (Im Jae-hyeon)", "join", "Coach"),
      c("2026-03-22", "Tom (Im Jae-hyeon)", "leave", "Coach"),
      c("2026-03-22", "Tom (Im Jae-hyeon)", "join", "Interim Head Coach"),
      c("2026-03-22", "kkOma", "leave", "Head Coach"),
      c("2026-03-22", "kkOma", "join", "Head Coach"),
      c("2026-04-22", "Easyhoon", "join", "Coach"),
      c("2026-01-01", "Mid Laner", "join", "Mid"),
    ]);
    expect(t.get("T1|Tom (Im Jae-hyeon)")).toBe("Interim Head Coach");
    expect(t.has("T1|kkOma")).toBe(false);
    expect(t.get("T1|Easyhoon")).toBe("Coach");
    expect(t.has("T1|Mid Laner")).toBe(false);
    expect(coachRank("Interim Head Coach")).toBe(0);
  });
});
