import { describe, expect, it } from "vitest";
import type { LivePlayerState, LivePostGameExtra } from "./live-game";
import { availableModes, STAT_MODES, type StatContext } from "./stat-modes";

const player = (
  side: "blue" | "red",
  champion: string,
  o: Partial<LivePlayerState> = {},
): LivePlayerState =>
  ({
    side,
    champion,
    kills: 2,
    deaths: 4,
    assists: 6,
    cs: 300,
    gold: 15000,
    damageShare: 0.25,
    ...o,
  }) as unknown as LivePlayerState;

const side = (x: Partial<LivePostGameExtra["blue"]>) =>
  ({ damageByChampion: {}, ...x }) as unknown as LivePostGameExtra["blue"];

const players = [
  player("blue", "Ornn", { gold: 10000 }),
  player("blue", "Mel"),
  player("red", "Rumble"),
];
const mode = (col: keyof typeof STAT_MODES, id: string) =>
  STAT_MODES[col].find((m) => m.id === id)!;

describe("STAT_MODES", () => {
  const ctx: StatContext = {
    players,
    extra: {
      blue: side({
        damageByChampion: { Ornn: 12000, Mel: 30000 },
        dtpmByChampion: { Ornn: 900, Mel: 300 },
        visionByChampion: { Ornn: 45 },
      }),
      red: side({ damageByChampion: { Rumble: 20000 } }),
    } as LivePostGameExtra,
    minutes: 30,
  };

  it("分均用局內分鐘數，佔全隊只算同隊", () => {
    expect(mode("cs", "csm").value(players[1], ctx)).toBe(10);
    expect(mode("gold", "gpm").text(500, players[1], ctx)).toBe("500");
    expect(mode("gold", "gold-share").value(players[0], ctx)).toBeCloseTo(0.4);
    expect(mode("dmg", "dpm").value(players[1], ctx)).toBe(1000);
    expect(mode("taken", "dt-share").value(players[0], ctx)).toBeCloseTo(0.75);
    expect(mode("taken", "dt").text(27000, players[0], ctx)).toBe("27.0k");
    expect(mode("vision", "vspm").value(players[0], ctx)).toBe(1.5);
  });

  it("KDA 兩種寫法用同一個值上色", () => {
    expect(mode("kda", "kda").text(2, players[0], ctx)).toBe("2/4/6");
    expect(mode("kda", "ratio").text(2, players[0], ctx)).toBe("2.0");
  });

  it("資料不足的算法略過：比賽中 DMG 只剩佔比、沒有分鐘數就沒有分均", () => {
    const live: StatContext = { players, extra: null, minutes: null };
    expect(availableModes("dmg", live).map((m) => m.id)).toEqual(["dmg-share"]);
    expect(availableModes("cs", live).map((m) => m.id)).toEqual(["cs"]);
    expect(availableModes("taken", live)).toEqual([]);
    expect(availableModes("dmg", ctx).map((m) => m.id)).toEqual(["dmg", "dpm", "dmg-share"]);
  });
});
