import { describe, expect, it } from "vitest";
import {
  moreFilterCount,
  NO_PRO_FILTERS,
  parseProFilters,
  patchGroups,
  proFilterParams,
  stageLabels,
  stageMenu,
} from "./pro-filters";

describe("parseProFilters", () => {
  it("讀出合法的條件，且能寫回網址參數", () => {
    const sp = {
      stage: "Cup",
      patch: "16.21",
      role: "mid",
      from: "2026-01-01",
      to: "2026-02-01",
      min: "5",
      champ: "61",
      player: "p1",
    };
    const f = parseProFilters(sp);
    expect(f).toEqual({
      stage: "Cup",
      patch: "16.21",
      role: "mid",
      from: "2026-01-01",
      to: "2026-02-01",
      min: 5,
      champion: "61",
      player: "p1",
    });
    expect(proFilterParams(f)).toEqual(sp);
  });

  it("不合法的值當作沒有設定", () => {
    expect(
      parseProFilters({
        patch: "abc",
        role: "adc",
        from: "2026/01/01",
        to: "2026-99-99",
        min: "-3",
        champ: "  ",
      }),
    ).toEqual(NO_PRO_FILTERS);
    expect(parseProFilters({ min: "1.5" }).min).toBeNull();
    expect(parseProFilters({ stage: ["a", "b"] }).stage).toBeNull();
  });
});

describe("篩選選項", () => {
  it("聯賽的階段取賽段名稱", () => {
    const league = { international: false, year: 2026 };
    expect(stageLabels("Split 1 Playoffs · Round 2", league)).toEqual(["Split 1 Playoffs"]);
    expect(stageLabels("Cup · Finals", league)).toEqual(["Cup"]);
  });

  it("世界賽依賽制分類：入圍賽、瑞士輪、淘汰賽", () => {
    const worlds = { international: true, year: 2026 };
    expect(stageLabels("Play-In · Round 1", worlds)).toEqual(["Play-In"]);
    expect(stageLabels("Main Event · Round 3", worlds)).toEqual(["Swiss"]);
    expect(stageLabels("Main Event · Quarterfinals", worlds)).toEqual([
      "Knockout",
      "Quarterfinals",
    ]);
    expect(stageLabels("Main Event · Semifinals", worlds)).toEqual(["Knockout", "Semifinals"]);
    expect(stageLabels("Main Event · Finals", worlds)).toEqual(["Knockout", "Finals"]);
  });

  it("2023 年以前的世界賽 Main Event 是小組賽", () => {
    expect(stageLabels("Main Event · Round 2", { international: true, year: 2022 })).toEqual([
      "Groups",
    ]);
  });

  it("其他國際賽的寫法也分得出來", () => {
    const msi = { international: true, year: 2026 };
    expect(stageLabels("Play-In Day 2", msi)).toEqual(["Play-In"]);
    expect(stageLabels("Bracket Round 3", msi)).toEqual(["Knockout"]);
    expect(stageLabels("Groups Day 4", msi)).toEqual(["Groups"]);
    expect(stageLabels("Third-Place Match", msi)).toEqual(["Knockout"]);
    expect(stageLabels("Group Stage", msi)).toEqual(["Groups"]);
  });

  it("選單把賽制排在前面，其他照原順序且不重複", () => {
    expect(stageMenu(["Cup", "Finals", "Swiss", "Cup", "Play-In", "Split 1"])).toEqual([
      "Play-In",
      "Swiss",
      "Finals",
      "Cup",
      "Split 1",
    ]);
  });

  it("版本取前兩段，依數字由新到舊，16.9 排在 16.10 後面", () => {
    expect(patchGroups(["16.9", "16.10.1", "16.10", null, "bad", "15.24"])).toEqual([
      "16.10",
      "16.9",
      "15.24",
    ]);
  });

  it("只計算收在展開選單裡的條件", () => {
    expect(moreFilterCount({ ...NO_PRO_FILTERS, stage: "Cup", role: "mid" })).toBe(0);
    expect(moreFilterCount({ ...NO_PRO_FILTERS, min: 3, player: "p" })).toBe(2);
  });
});
