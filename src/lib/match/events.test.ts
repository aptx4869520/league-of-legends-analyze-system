import { describe, expect, it } from "vitest";
import {
  goldTimeline,
  buildScoreboard,
  describeEvent,
  formatGameClock,
  gameEventPayloadSchema,
  parseGameClock,
  type GameEventPayload,
} from "./events";

const ev = (payload: GameEventPayload, gameTimeMs: number | null = null, voided = false) => ({
  payload,
  gameTimeMs,
  voided,
});

describe("buildScoreboard", () => {
  it("counts objectives per side and ignores voided events", () => {
    const board = buildScoreboard([
      ev({ type: "kill", side: "blue" }, 60_000),
      ev({ type: "kill", side: "blue" }, 70_000),
      ev({ type: "kill", side: "red" }, 80_000, true),
      ev({ type: "dragon", side: "red", dragon: "ocean" }, 300_000),
      ev({ type: "grubs", side: "blue", count: 3 }, 360_000),
      ev({ type: "gold", diff: 1500 }, 600_000),
      ev({ type: "gold", diff: -200 }, 700_000),
    ]);
    expect(board.blue.kills).toBe(2);
    expect(board.red.kills).toBe(0);
    expect(board.red.dragons).toEqual(["ocean"]);
    expect(board.blue.grubs).toBe(3);
    expect(board.goldDiff).toBe(-200);
    expect(board.gameTimeMs).toBe(700_000);
    expect(board.eventCount).toBe(6);
  });

  it("keeps gold diff and time unknown (null) when not recorded", () => {
    const board = buildScoreboard([ev({ type: "tower", side: "red" })]);
    expect(board.goldDiff).toBeNull();
    expect(board.gameTimeMs).toBeNull();
  });

  it("records the winner", () => {
    expect(buildScoreboard([ev({ type: "end", winner: "red" })]).winner).toBe("red");
  });
});

describe("payload validation", () => {
  it("rejects unknown types and missing fields", () => {
    expect(gameEventPayloadSchema.safeParse({ type: "dragon", side: "blue" }).success).toBe(false);
    expect(gameEventPayloadSchema.safeParse({ type: "teleport", side: "blue" }).success).toBe(
      false,
    );
    expect(gameEventPayloadSchema.safeParse({ type: "kill", side: "green" }).success).toBe(false);
  });
});

describe("game clock", () => {
  it("parses and formats mm:ss", () => {
    expect(parseGameClock("12:34")).toBe(754_000);
    expect(parseGameClock(" ")).toBeNull();
    expect(() => parseGameClock("12:60")).toThrow();
    expect(formatGameClock(754_000)).toBe("12:34");
    expect(formatGameClock(null)).toBe("--:--");
  });
});

describe("describeEvent", () => {
  const name = (s: "blue" | "red") => (s === "blue" ? "T1" : "GEN");
  it("describes events with team names", () => {
    expect(describeEvent({ type: "dragon", side: "red", dragon: "infernal" }, name)).toBe(
      "GEN 火龍",
    );
    expect(describeEvent({ type: "gold", diff: -2400 }, name)).toBe("經濟差 GEN +2,400");
    expect(describeEvent({ type: "end", winner: "blue" }, name)).toBe("T1 獲勝");
  });
});

describe("goldTimeline", () => {
  const ev = (t: number | null, diff: number, voided = false) => ({
    gameTimeMs: t,
    voided,
    payload: { type: "gold" as const, diff },
  });

  it("returns nothing when no gold diff was recorded", () => {
    expect(
      goldTimeline([{ gameTimeMs: 1000, voided: false, payload: { type: "kill", side: "blue" } }]),
    ).toEqual([]);
  });

  it("sorts by time, starts at zero, skips voided/untimed and keeps the last value per time", () => {
    expect(
      goldTimeline([
        ev(600000, 1500),
        ev(300000, -200),
        ev(600000, 1800),
        ev(null, 9999),
        ev(900000, 5000, true),
      ]),
    ).toEqual([
      { gameTimeMs: 0, diff: 0 },
      { gameTimeMs: 300000, diff: -200 },
      { gameTimeMs: 600000, diff: 1800 },
    ]);
  });
});
