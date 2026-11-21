import { describe, expect, it } from "vitest";
import { displayName, nextRoster, slotStatus, transferRole } from "./transfers";

describe("transferRole", () => {
  it("maps the five positions and three kinds of coaches", () => {
    expect(
      [
        "Top",
        "ADC",
        "Support",
        "Head Coach",
        "Interim Head Coach",
        "Strategic Coach",
        "Assistant Coach/Strategic Coach",
        "Coach",
        "Assistant Coach",
        "Analyst",
      ].map(transferRole),
    ).toEqual([
      "top",
      "bot",
      "support",
      "coach",
      "coach",
      "strategic",
      "strategic",
      "staff",
      "staff",
      null,
    ]);
  });
});

describe("nextRoster", () => {
  const changes = [
    // 續約：同一天先離隊再加入（資料順序相反也要正確）。
    {
      date: "2026-10-08",
      player: "PerfecT (Lee Seung-min)",
      direction: "join" as const,
      role: "Top",
    },
    {
      date: "2026-10-08",
      player: "PerfecT (Lee Seung-min)",
      direction: "leave" as const,
      role: "Top",
    },
    // 離隊、換人。
    { date: "2026-10-10", player: "Cuzz", direction: "leave" as const, role: "Jungle" },
    { date: "2026-10-20", player: "Raptor", direction: "join" as const, role: "Jungle" },
    // 只離隊、還沒補人。
    { date: "2026-10-11", player: "Effort", direction: "leave" as const, role: "Support" },
    // 非五個位置的職位不列入。
    { date: "2026-10-12", player: "Someone", direction: "join" as const, role: "Analyst" },
  ];
  const r = nextRoster(changes);

  it("treats same-day leave + join as a renewal", () => {
    expect(r.slots.top[0]).toMatchObject({ player: "PerfecT (Lee Seung-min)", renewed: true });
    expect(slotStatus("PerfecT", r.slots.top[0], r)).toBe("renewed");
  });

  it("marks replacements, departures and unknown slots", () => {
    expect(slotStatus("Cuzz", r.slots.jungle[0], r)).toBe("new");
    expect(slotStatus("Effort", r.slots.support[0] ?? null, r)).toBe("left");
    expect(slotStatus("Bdd", r.slots.mid[0] ?? null, r)).toBe("unknown");
  });

  it("strips disambiguation from page names", () => {
    expect(displayName("PerfecT (Lee Seung-min)")).toBe("PerfecT");
  });
});
