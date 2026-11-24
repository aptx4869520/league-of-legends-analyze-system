import { describe, expect, it } from "vitest";
import type { Item, WikiItem } from "@/lib/domain/catalog";
import type { ItemEffect } from "./item-text";
import { inferTone, matchWikiEffects, wikiConsistent, wikiToRuns } from "./wiki-text";

const text = (s: string) =>
  wikiToRuns(s)
    .map((r) => r.text)
    .join("");

describe("wikiToRuns", () => {
  it("resolves nested templates, links and melee/ranged values (Profane Hydra, Meraki)", () => {
    const runs = wikiToRuns(
      "Damaging basic attacks deal {{as|{{rd|40% AD|20% AD}}|ad}} {{as|physical damage}} to other enemies in a {{tip|cr|icononly=true}} 350 radius around the [[target]].",
    );
    expect(runs.map((r) => r.text).join("")).toBe(
      "Damaging basic attacks deal 40% AD (melee) / 20% AD (ranged) physical damage to other enemies in a 350 radius around the target.",
    );
    expect(runs.find((r) => r.text === "40% AD")?.tone).toBe("physical");
    expect(runs.find((r) => r.text === "physical damage")?.tone).toBe("physical");
  });

  it("handles tip labels, bold markers, gold and per-turret values", () => {
    expect(text("Put yourself in {{tip|stasis (buff)|stasis}} for {{fd|2.5}} seconds.")).toBe(
      "Put yourself in stasis for 2.5 seconds.",
    );
    expect(text("Gain {{as|20 '''bonus''' movement speed}}.")).toBe(
      "Gain 20 bonus movement speed.",
    );
    expect(wikiToRuns("grants {{g|350}}")).toContainEqual({ text: "350 gold", tone: "gold" });
    expect(text("deal {{pp|key=%|14;11;8|Outer;Inner;Base}} damage")).toBe(
      "deal 14% / 11% / 8% damage",
    );
  });
});

describe("inferTone", () => {
  it("prefers damage types and explicit hints", () => {
    expect(inferTone("1% of the target's maximum health magic damage")).toBe("magic");
    expect(inferTone("6% armor reduction")).toBe("armor");
    expect(inferTone("40", "AP")).toBe("magic");
    expect(inferTone("1 mana")).toBe("mana");
  });
});

const item = (over: Partial<Item>): Item => ({
  id: "3031",
  version: "16.21.1",
  locale: "zh_TW",
  name: "無盡之刃",
  description: "",
  plaintext: "",
  gold: { base: 0, total: 3450, sell: 0, purchasable: true },
  stats: { FlatPhysicalDamageMod: 65, FlatCritChanceMod: 0.25 },
  tags: [],
  from: [],
  into: [],
  maps: ["11"],
  image: "3031.png",
  ...over,
});
const wiki = (over: Partial<WikiItem>): WikiItem => ({
  id: "3031",
  name: "Infinity Edge",
  priceTotal: 3450,
  stats: { attackDamage: { flat: 65, percent: 0 }, criticalStrikeChance: { flat: 0, percent: 25 } },
  effects: [],
  ...over,
});

describe("wikiConsistent", () => {
  it("requires equal price and stats", () => {
    expect(wikiConsistent(item({}), wiki({}))).toBe(true);
    expect(wikiConsistent(item({}), wiki({ priceTotal: 3400 }))).toBe(false);
    expect(
      wikiConsistent(item({}), wiki({ stats: { attackDamage: { flat: 60, percent: 0 } } })),
    ).toBe(false);
  });
});

describe("matchWikiEffects", () => {
  const eff = (kind: ItemEffect["kind"]): ItemEffect => ({ kind, title: "", lines: [] });
  it("matches passives and actives by order when counts agree", () => {
    const w = wiki({
      effects: [
        { kind: "passive", name: "Cleave", text: "a" },
        { kind: "active", name: "Heretical Cleave", text: "b" },
      ],
    });
    expect(
      matchWikiEffects([eff("passive"), eff(null), eff("active")], w)?.map((m) => m?.name),
    ).toEqual(["Cleave", undefined, "Heretical Cleave"]);
    expect(matchWikiEffects([eff("passive")], w)).toBeNull();
  });
});
