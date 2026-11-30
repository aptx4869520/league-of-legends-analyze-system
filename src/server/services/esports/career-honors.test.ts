import { describe, expect, it } from "vitest";
import {
  CAREER_K,
  CAREER_STREAK,
  careerScore,
  countedDomesticPages,
  recordPoints,
  scoreCareer,
  type CareerRecord,
} from "./career-honors";

const rec = (over: Partial<CareerRecord>): CareerRecord => ({
  playerId: "p1",
  competitionId: "lck",
  kind: "domestic",
  edition: "2020",
  year: 2020,
  split: "Spring",
  place: "1",
  placement: 1,
  ...over,
});

describe("recordPoints", () => {
  it("國際賽沿用名次分數，未列名次給參賽分", () => {
    expect(recordPoints(rec({ kind: "intl", competitionId: "worlds", placement: 1 }))).toBe(10);
    expect(recordPoints(rec({ kind: "intl", competitionId: "worlds", placement: null }))).toBe(1);
    expect(recordPoints(rec({ kind: "intl", competitionId: "msi", placement: 9 }))).toBe(1);
  });

  it("國內冠亞軍乘固定賽區權重，LCK 最高", () => {
    expect(recordPoints(rec({ competitionId: "lck" }))).toBe(3);
    expect(recordPoints(rec({ competitionId: "lpl" }))).toBeCloseTo(2.55);
    expect(recordPoints(rec({ competitionId: "lec", placement: 2 }))).toBeCloseTo(0.4);
    expect(recordPoints(rec({ competitionId: "cblol" }))).toBeCloseTo(0.6);
  });
});

describe("countedDomesticPages", () => {
  const row = (page: string, dateStart: string, isPlayoffs: boolean, competitionId = "lec") => ({
    competitionId,
    page,
    dateStart,
    isPlayoffs,
  });

  it("一年三個以上季後賽只算最後一個", () => {
    const m = countedDomesticPages([
      row("LEC/2024/Winter Playoffs", "2024-02-01", true),
      row("LEC/2024/Season Finals", "2024-08-20", true),
      row("LEC/2024/Spring Playoffs", "2024-04-01", true),
      row("LEC/2024/Summer Playoffs", "2024-07-20", true),
    ]);
    expect(m.get("lec|2024")?.map((x) => x.page)).toEqual(["LEC/2024/Season Finals"]);
  });

  it("兩個以下全算；LCK Cup 視為季後賽（使用者 2026-11-25）", () => {
    const m = countedDomesticPages([
      row("LCK/2019/Summer Playoffs", "2019-08-01", true, "lck"),
      row("LCK/2019/Spring Playoffs", "2019-04-01", true, "lck"),
      row("LCK/2026/Cup", "2026-01-10", false, "lck"),
      row("LCK/2026/Season Playoffs", "2026-08-01", true, "lck"),
    ]);
    expect(m.get("lck|2019")?.map((x) => x.page)).toEqual([
      "LCK/2019/Spring Playoffs",
      "LCK/2019/Summer Playoffs",
    ]);
    expect(m.get("lck|2026")?.map((x) => x.page)).toEqual([
      "LCK/2026/Cup",
      "LCK/2026/Season Playoffs",
    ]);
    const lcs = countedDomesticPages([
      row("LCS/2026 Season/Lock-In", "2026-01-20", false, "lcs"),
      row("LCS/2026 Season/Spring Playoffs", "2026-05-01", true, "lcs"),
    ]);
    expect(lcs.get("lcs|2026")).toHaveLength(2);
  });

  it("那年沒有季後賽標記時改看全部決勝賽事", () => {
    const m = countedDomesticPages([
      row("Champions/2014/Spring", "2014-03-01", false, "lck"),
      row("Champions/2014/Summer", "2014-06-01", false, "lck"),
    ]);
    expect(m.get("lck|2014")).toHaveLength(2);
  });
});

describe("scoreCareer", () => {
  const editions = new Map([["lck", ["2020-04|a", "2020-08|b", "2021-04|c"]]]);

  it("同一項目連續兩屆奪冠，第二座起 ×1.25；中斷後重新計", () => {
    const m = scoreCareer(
      [
        rec({ edition: "2020-04|a" }),
        rec({ edition: "2020-08|b" }),
        rec({ edition: "2021-04|c", year: 2021, placement: 2, place: "2" }),
      ],
      editions,
    );
    const h = m.get("p1")!;
    expect(h.raw).toBeCloseTo(3 + 3 * CAREER_STREAK + 1, 1);
    expect(h.items.filter((i) => i.streak)).toHaveLength(1);
    expect(h.titles).toEqual([{ competitionId: "lck", kind: "domestic", count: 2 }]);
  });

  it("冠軍數國際賽在前，國內依賽區權重排序", () => {
    const m = scoreCareer(
      [
        rec({ competitionId: "lec", edition: "x" }),
        rec({ competitionId: "lck" }),
        rec({ kind: "intl", competitionId: "msi", edition: "2020" }),
        rec({ kind: "intl", competitionId: "worlds", edition: "2020" }),
      ],
      new Map(),
    );
    expect(m.get("p1")!.titles.map((t) => t.competitionId)).toEqual([
      "worlds",
      "msi",
      "lck",
      "lec",
    ]);
  });
});

describe("careerScore", () => {
  it("飽和換算不會到 100，且隨原始分遞增", () => {
    expect(careerScore(0)).toBe(0);
    expect(careerScore(10_000)).toBeLessThanOrEqual(100);
    expect(careerScore(149)).toBeGreaterThan(92);
    expect(careerScore(149)).toBeLessThan(94);
    expect(careerScore(80)).toBeLessThan(careerScore(81));
    expect(CAREER_K).toBeGreaterThan(0);
  });

  it("頂尖選手的四捨五入分數不是 100", () => {
    const m = scoreCareer(
      Array.from({ length: 8 }, (_, i) =>
        rec({ kind: "intl", competitionId: "worlds", edition: String(2014 + i) }),
      ),
      new Map([["worlds", Array.from({ length: 8 }, (_, i) => String(2014 + i))]]),
    );
    expect(m.get("p1")!.score).toBeLessThan(100);
  });
});

describe("splitLabel", () => {
  it("用賽事頁最後一段：去掉 Playoffs 字尾，Season Playoffs 保留全名", async () => {
    const { splitLabel } = await import("./career-honors");
    expect(splitLabel("LCK/2019 Season/Summer Playoffs", "Summer")).toBe("Summer");
    expect(splitLabel("LCK/2025 Season/Road to MSI", "Rounds 1-2")).toBe("Road to MSI");
    expect(splitLabel("LCK/2025 Season/Season Playoffs", "Rounds 3-5")).toBe("Season Playoffs");
    expect(splitLabel("LEC/2024 Season/Season Finals", "Summer")).toBe("Season Finals");
    expect(splitLabel("Champions/2014 Season", "Spring")).toBe("Spring");
  });
});

describe("countedDomesticPages：MSI 資格賽", () => {
  it("Road to MSI 不算、LCK Cup 算（整個賽事一頁、標記不是季後賽）", async () => {
    const { countedDomesticPages } = await import("./career-honors");
    const row = (page: string, dateStart: string, isPlayoffs = true) => ({
      competitionId: "lck",
      page,
      dateStart,
      isPlayoffs,
    });
    const out = countedDomesticPages([
      row("LCK/2025 Season/Cup", "2025-01-15", false),
      row("LCK/2025 Season/Road to MSI", "2025-06-07"),
      row("LCK/2025 Season/Season Playoffs", "2025-09-10"),
    ]);
    expect(out.get("lck|2025")?.map((x) => x.page)).toEqual([
      "LCK/2025 Season/Cup",
      "LCK/2025 Season/Season Playoffs",
    ]);
  });
});
