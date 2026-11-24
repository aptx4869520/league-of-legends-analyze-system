import { describe, expect, it } from "vitest";
import type { Ability, WikiAbility } from "@/lib/domain/catalog";
import {
  abilityConsistent,
  attackSpeedAtLevel,
  expandRanks,
  formatLeveling,
  statAtLevel,
} from "./champion-wiki";

const ability = (over: Partial<Ability>): Ability => ({
  key: "Q",
  name: "幻玉",
  description: "",
  cooldown: "7",
  cost: "55/65/75/85/95",
  image: "AhriQ.png",
  ...over,
});
const wiki = (over: Partial<WikiAbility>): WikiAbility => ({
  name: "Orb of Deception",
  cooldown: [7, 7, 7, 7, 7],
  cost: [55, 65, 75, 85, 95],
  leveling: [],
  ...over,
});

describe("expandRanks", () => {
  it("parses Data Dragon burn strings", () => {
    expect(expandRanks("55/65/75/85/95")).toEqual([55, 65, 75, 85, 95]);
    expect(expandRanks("7")).toEqual([7]);
    expect(expandRanks(null)).toBeNull();
    expect(expandRanks("無")).toBeNull();
  });
});

describe("abilityConsistent", () => {
  it("accepts equal cooldown and cost (single Data Dragon value expands to all ranks)", () => {
    expect(abilityConsistent(ability({}), wiki({}))).toBe(true);
  });
  it("rejects changed values, passives and abilities with nothing to compare", () => {
    expect(abilityConsistent(ability({ cooldown: "8" }), wiki({}))).toBe(false);
    expect(abilityConsistent(ability({ key: "P" }), wiki({}))).toBe(false);
    expect(
      abilityConsistent(
        ability({ cooldown: null, cost: "0" }),
        wiki({ cooldown: null, cost: null }),
      ),
    ).toBe(false);
  });
  it("treats Data Dragon cost 0 and Wiki null as the same", () => {
    expect(abilityConsistent(ability({ cost: "0" }), wiki({ cost: null }))).toBe(true);
  });
});

describe("formatLeveling", () => {
  it("formats base values with coloured scaling (Ahri Q)", () => {
    const runs = formatLeveling({
      attribute: "Damage Per Pass",
      modifiers: [
        { values: [40, 65, 90, 115, 140], unit: "" },
        { values: [50, 50, 50, 50, 50], unit: "% AP" },
      ],
    });
    expect(runs.map((r) => r.text).join("")).toBe("40/65/90/115/140 (+50% AP)");
    expect(runs.find((r) => r.text === "50% AP")?.tone).toBe("magic");
  });
});

describe("statAtLevel", () => {
  it("follows Riot growth formula (Ahri HP; Wiki shows 590 – 2635.16 for levels 1–20)", () => {
    expect(statAtLevel(590, 104, 1)).toBe(590);
    expect(statAtLevel(590, 104, 18)).toBeCloseTo(2358);
    expect(statAtLevel(590, 104, 20)).toBeCloseTo(2635.16);
    expect(attackSpeedAtLevel(0.668, 2.2, 1)).toBeCloseTo(0.668);
    expect(attackSpeedAtLevel(0.668, 2.2, 18)).toBeCloseTo(
      0.668 * (1 + 0.022 * 17 * (0.7025 + 0.0175 * 17)),
    );
  });
});
