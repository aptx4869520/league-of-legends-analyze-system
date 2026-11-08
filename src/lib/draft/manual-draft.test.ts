import { describe, expect, it } from "vitest";
import { stateAfter, validateManualDraft, type ManualDraft } from "./manual-draft";
import { proSteps } from "./next-pick";

/** 依賽制順序產生一份合法的 20 手紀錄（英雄用 C1…C20）。 */
function draft(first: "blue" | "red"): ManualDraft {
  return {
    seriesId: "s1",
    game: 1,
    blue: "GEN",
    red: "LYON",
    first,
    fearless: true,
    actions: proSteps(first).map((s, i) => ({ side: s.side, type: s.type, champion: `C${i + 1}` })),
    source: "user",
    recordedAt: "2026-11-05",
  };
}

describe("manual draft", () => {
  it("合法的紅方先手紀錄通過", () => {
    expect(validateManualDraft(draft("red"))).toEqual([]);
  });

  it("順序錯、英雄重複、手數不足都會報錯", () => {
    const d = draft("red");
    d.actions[0] = { ...d.actions[0], side: "blue" };
    d.actions[5] = { ...d.actions[5], champion: "C2" };
    const errors = validateManualDraft(d);
    expect(errors.some((e) => e.includes("第 1 手"))).toBe(true);
    expect(errors.some((e) => e.includes("C2 出現兩次"))).toBe(true);
    expect(
      validateManualDraft({ ...draft("blue"), actions: draft("blue").actions.slice(0, 19) }),
    ).not.toEqual([]);
  });

  it("stateAfter 依順序分到雙方禁選", () => {
    const s = stateAfter(draft("red"), 7);
    expect(s.first).toBe("red");
    expect(s.red.bans).toEqual(["C1", "C3", "C5"]);
    expect(s.blue.bans).toEqual(["C2", "C4", "C6"]);
    expect(s.red.picks).toEqual(["C7"]);
  });
});
