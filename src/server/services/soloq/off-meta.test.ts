import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/domain/catalog";
import { openDatabase } from "@/server/db/client";
import { computeOffMeta, readOffMeta, writeOffMeta } from "./off-meta";

const item = (id: string, stats: Record<string, number>): [string, Item] => [
  id,
  {
    id,
    version: "1",
    locale: "zh_TW",
    name: id,
    description: "",
    plaintext: "",
    gold: { base: 0, total: 3000, sell: 0, purchasable: true },
    stats,
    tags: [],
    from: ["x"],
    into: [],
    maps: [],
    image: "",
  },
];
const items = new Map([
  item("1", { FlatPhysicalDamageMod: 50 }),
  item("2", { FlatPhysicalDamageMod: 50 }),
  item("3", { FlatMagicDamageMod: 80 }),
  item("4", { FlatMagicDamageMod: 80 }),
]);

function seed(ad: number, ap: number) {
  const db = openDatabase(":memory:");
  db.pragma("foreign_keys = OFF");
  const cols = (t: string) =>
    db.prepare(`PRAGMA table_info(${t})`).all() as Array<{
      name: string;
      notnull: number;
      type: string;
      dflt_value: unknown;
    }>;
  const insert = (t: string, v: Record<string, unknown>) => {
    const row: Record<string, unknown> = { ...v };
    for (const c of cols(t))
      if (c.notnull && c.dflt_value === null && !(c.name in row))
        row[c.name] = /INT|REAL/i.test(c.type) ? 0 : "x";
    const keys = Object.keys(row);
    db.prepare(
      `INSERT INTO ${t} (${keys.join(",")}) VALUES (${keys.map((k) => `@${k}`).join(",")})`,
    ).run(row);
  };
  for (let i = 0; i < ad + ap; i++) {
    const ids = i < ad ? ["1", "2"] : ["3", "4"];
    insert("soloq_match", { id: `M${i}`, game_start: "2026-12-01T00:00:00.000Z", bans_json: "[]" });
    insert("soloq_participant", {
      match_id: `M${i}`,
      champion_id: "5",
      team_id: 100,
      win: i % 2,
      items_json: JSON.stringify(ids),
      purchases_json: JSON.stringify(ids.map((id, n) => [id, n])),
    });
  }
  return db;
}

describe("off-meta snapshot", () => {
  it("lists rare paths with their core build and skips the main path", () => {
    const { snapshot } = computeOffMeta(seed(300, 40), items, { minMatches: 10 });
    expect(snapshot).toMatchObject({
      matches: 340,
      entries: [{ championId: "5", path: "AP", games: 40, wins: 20, core: ["3", "4"] }],
    });
  });

  it("skips paths that are too common or too small", () => {
    const entries = (ad: number, ap: number) =>
      computeOffMeta(seed(ad, ap), items, { minMatches: 10 }).snapshot?.entries;
    expect(entries(100, 40)).toEqual([]);
    expect(entries(300, 29)).toEqual([]);
  });

  it("returns no snapshot when there are too few matches", () => {
    expect(computeOffMeta(seed(5, 0), items)).toEqual({ matches: 5, snapshot: null });
    expect(computeOffMeta(openDatabase(":memory:"), items).snapshot).toBeNull();
  });

  it("round-trips the file and treats a missing or broken file as empty", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "off-meta-"));
    const file = path.join(dir, "s.json");
    expect(readOffMeta(file)).toBeNull();
    const snapshot = { from: "a", to: "b", matches: 1, entries: [] };
    writeOffMeta(snapshot, file);
    expect(readOffMeta(file)).toEqual(snapshot);
    fs.writeFileSync(file, "{");
    expect(readOffMeta(file)).toBeNull();
    fs.rmSync(dir, { recursive: true });
  });
});
