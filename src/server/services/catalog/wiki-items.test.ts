import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Item } from "@/lib/domain/catalog";
import { normalizeMerakiItems } from "@/server/providers/meraki/client";
import { consistentWikiItems, syncWikiItems } from "./wiki-items";

const stat = (flat: number, percent = 0) => ({ flat, percent });
const raw = {
  "6698": {
    id: 6698,
    name: "Profane Hydra",
    passives: [{ name: "Cleave", effects: "deal {{as|40% AD}}" }],
    active: [{ name: "Heretical Cleave", effects: "deal {{as|80% AD}}" }],
    stats: { attackDamage: stat(55) },
    shop: { prices: { total: 2850 } },
  },
  "3031": {
    id: 3031,
    name: "Infinity Edge",
    passives: [{ name: null, effects: null }],
    active: [],
    stats: { attackDamage: stat(70) },
    shop: { prices: { total: 3450 } },
  },
};
const item = (id: string, total: number, ad: number): Item => ({
  id,
  version: "16.21.1",
  locale: "zh_TW",
  name: id,
  description: "",
  plaintext: "",
  gold: { base: 0, total, sell: 0, purchasable: true },
  stats: { FlatPhysicalDamageMod: ad },
  tags: [],
  from: [],
  into: [],
  maps: ["11"],
  image: `${id}.png`,
});

let dir: string | null = null;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("Meraki wiki items", () => {
  it("normalizes passives before actives and drops empty effects", () => {
    const items = normalizeMerakiItems(raw);
    expect(items.find((i) => i.id === "6698")?.effects.map((e) => [e.kind, e.name])).toEqual([
      ["passive", "Cleave"],
      ["active", "Heretical Cleave"],
    ]);
    expect(items.find((i) => i.id === "3031")?.effects).toEqual([]);
  });

  it("caches with provenance and keeps only items consistent with Data Dragon", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "wiki-"));
    const file = path.join(dir, "items.json");
    const fetchImpl = (async () =>
      new Response(JSON.stringify(raw), {
        headers: { "last-modified": "Wed, 11 Feb 2026 08:31:01 GMT" },
      })) as typeof fetch;
    const { count, meta } = await syncWikiItems({
      fetchImpl,
      file,
      now: () => new Date("2026-11-03T07:00:00Z"),
    });
    expect(count).toBe(2);
    expect(meta.lastModified).toBe("2026-02-11T08:31:01.000Z");
    expect(JSON.parse(readFileSync(file, "utf8")).meta.basis).toBe("personal-noncommercial");

    // 無盡之刃攻擊力 65 ≠ Wiki 70（改版過）→ 排除。
    const result = consistentWikiItems([item("6698", 2850, 55), item("3031", 3450, 65)], file);
    expect(Object.keys(result?.byId ?? {})).toEqual(["6698"]);
    expect(result?.meta.fetchedAt).toBe("2026-11-03T07:00:00.000Z");
  });

  it("returns null before the first sync", () => {
    expect(consistentWikiItems([item("6698", 2850, 55)], "/nonexistent/items.json")).toBeNull();
  });
});
