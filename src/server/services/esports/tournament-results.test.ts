import { describe, expect, it } from "vitest";
import { latestChampionRow, type StoredResult } from "./tournament-results";

const row = (over: Partial<StoredResult>): StoredResult => ({
  page: "LCK/2026 Season/Cup",
  team: "Gen.G",
  teamPage: "Gen.G",
  competitionId: "lck",
  league: "LCK",
  split: "Cup",
  isPlayoffs: true,
  dateStart: "2026-01-14",
  dateEnd: "2026-03-01",
  place: "1",
  placeNumber: 1,
  decisive: true,
  ...over,
});

describe("latestChampionRow", () => {
  it("取該賽事最晚結束的最終冠軍", () => {
    const rows = [
      row({ team: "Gen.G", dateEnd: "2026-03-01" }),
      row({ team: "T1", dateEnd: "2026-09-13" }),
      row({ team: "KT", dateEnd: "2025-09-13" }),
    ];
    expect(latestChampionRow(rows, "lck")?.team).toBe("T1");
  });

  it("略過其他賽事、非第一名與非最終名次（例行賽第一不算冠軍）", () => {
    const rows = [
      row({ team: "Gen.G", dateEnd: "2026-03-01" }),
      row({ team: "BLG", competitionId: "lpl", dateEnd: "2026-10-01" }),
      row({ team: "T1", placeNumber: 2, place: "2", dateEnd: "2026-10-01" }),
      row({ team: "HLE", decisive: false, dateEnd: "2026-10-01" }),
    ];
    expect(latestChampionRow(rows, "lck")?.team).toBe("Gen.G");
  });

  it("沒有結束日時用開始日比較；沒有資料回傳 null", () => {
    const rows = [
      row({ team: "Gen.G", dateEnd: "2026-03-01" }),
      row({ team: "T1", dateEnd: null, dateStart: "2026-06-01" }),
    ];
    expect(latestChampionRow(rows, "lck")?.team).toBe("T1");
    expect(latestChampionRow(rows, "lpl")).toBeNull();
  });
});
