import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import {
  ageOn,
  playerBirthdates,
  playerBios,
  playerContracts,
  syncPlayerBirthdates,
} from "./player-birthdates";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("ageOn", () => {
  it("生日當天才加一歲", () => {
    expect(ageOn("2007-11-24", "2026-11-23")).toBe(18);
    expect(ageOn("2007-11-24", "2026-11-24")).toBe(19);
    expect(ageOn("2000-07-22", "2026-11-03")).toBe(26);
  });
});

describe("syncPlayerBirthdates", () => {
  it("只寫入有 Leaguepedia 對應且生日格式正確的選手", async () => {
    const db = openDatabase(":memory:");
    db.prepare(
      "INSERT INTO source_provider (id, name, kind, license_status) VALUES ('leaguepedia', 'Leaguepedia', 'third_party', 'review-required') ON CONFLICT DO NOTHING",
    ).run();
    const link = db.prepare(
      "INSERT INTO external_identity (provider_id, entity_type, external_id, internal_id) VALUES ('leaguepedia', 'player', ?, ?)",
    );
    link.run("lp:player:Siwoo", "p-siwoo");
    link.run("lp:player:Secret", "p-secret");
    const client = {
      query: async () => [
        {
          OverviewPage: "Siwoo",
          Birthdate: "2007-11-24",
          Contract: "2027-11-30",
          Team: "Dplus KIA",
          Name: "Jeon Si-woo",
          Country: "South Korea",
        },
        { OverviewPage: "Secret", Birthdate: "" },
        { OverviewPage: "Unknown", Birthdate: "1999-01-01" },
      ],
    } as unknown as LeaguepediaClient;
    const dir = mkdtempSync(path.join(os.tmpdir(), "bd-"));
    dirs.push(dir);
    const file = path.join(dir, "birthdates.json");
    const r = await syncPlayerBirthdates({ db, client, file });
    expect(r).toEqual({ players: 2, found: 1, contracts: 1 });
    expect(playerBirthdates(file)).toEqual({ "p-siwoo": "2007-11-24" });
    expect(playerBirthdates(path.join(dir, "missing.json"))).toEqual({});
    expect(playerContracts(file)).toEqual({
      "p-siwoo": { until: "2027-11-30", team: "Dplus KIA" },
    });
    expect(playerBios(file)).toEqual({
      "p-siwoo": { name: "Jeon Si-woo", country: "South Korea" },
    });
  });
});
