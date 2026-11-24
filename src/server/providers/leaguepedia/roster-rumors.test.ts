import { describe, expect, it } from "vitest";
import { fetchRosterRumors, rumorRole } from "./roster-rumors";

describe("roster rumors", () => {
  it("排除已作罷或已結束的傳言，欄位轉成本站格式", async () => {
    const client = {
      query: async () => [
        {
          RumorDate: "2026-11-02 00:00:00",
          PlayerName: "Cuzz",
          FromTeam: "KT Rolster",
          ToTeam: "DN SOOPers",
          ToRole: "Jungle",
          Site: "X",
          IsDone: "0",
          IsDead: "0",
        },
        {
          RumorDate: "2026-11-01",
          PlayerName: "A",
          FromTeam: "T1",
          ToTeam: "G2",
          ToRole: "Mid",
          Site: "X",
          IsDone: "1",
          IsDead: "0",
        },
        {
          RumorDate: "2026-11-01",
          PlayerName: "B",
          FromTeam: "T1",
          ToTeam: "G2",
          ToRole: "Mid",
          Site: "X",
          IsDone: "0",
          IsDead: "1",
        },
      ],
    };
    const rumors = await fetchRosterRumors(client, "2026-10-01");
    expect(rumors).toEqual([
      {
        date: "2026-11-02",
        player: "Cuzz",
        from: "KT Rolster",
        to: "DN SOOPers",
        role: "Jungle",
        site: "X",
      },
    ]);
  });

  it("通用的 Coach 傳言，來源網址寫 head coach 時改記為 Head Coach", () => {
    const sheep =
      "https://www.sheepesports.com/en/articles/roach-reportedly-set-to-rejoin-t1-as-head-coach-ahead-of-2027-lck-season/en";
    expect(rumorRole("Coach", sheep)).toBe("Head Coach");
    expect(rumorRole("Coach", "https://x.com/caelophos/status/2122569186677268586")).toBe("Coach");
    expect(rumorRole("Strategic Coach", sheep)).toBe("Strategic Coach");
  });
});
