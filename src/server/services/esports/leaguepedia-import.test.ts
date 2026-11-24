import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { syncCatalog } from "@/server/services/catalog/catalog-sync";
import type { Item } from "@/lib/domain/catalog";
import { applyLeaguepediaPreview, itemResolver, previewLeaguepedia } from "./leaguepedia-import";
import { CompetitionService } from "./competition-service";

// 自製假資料（欄位名稱同 Leaguepedia；隊伍、選手虛構）。英雄名用 fixture 目錄內的英雄。
const tables = {
  schedule: [
    {
      MatchId: "X_1",
      DateTime_UTC: "2026-10-20 06:00:00",
      BestOf: "1",
      Team1: "Alpha Esports",
      Team2: "Beta Gaming",
      Team1Score: "1",
      Team2Score: "0",
      Winner: "1",
      Round: "Round 1",
      Tab: null,
    },
  ],
  games: [
    {
      MatchId: "X_1",
      GameId: "X_1_1",
      N_GameInMatch: "1",
      DateTime_UTC: "2026-10-20 06:05:00",
      Gamelength_Number: "30",
      Team1: "Alpha Esports",
      Team2: "Beta Gaming",
      Winner: "1",
      Patch: "26.20",
      Team1Kills: "15",
      Team2Kills: "6",
    },
  ],
  players: [
    {
      GameId: "X_1_1",
      Name: "Cometa",
      Link: "Cometa",
      Team: "Alpha Esports",
      Role: "Mid",
      Champion: "Ahri",
      Kills: "6",
      Deaths: "0",
      Assists: "5",
      SummonerSpells: "Flash,Teleport",
    },
  ],
  teams: [{ Name: "Alpha Esports", Short: "ALP" }],
};

let db: Database.Database;
beforeEach(async () => {
  db = openDatabase(":memory:");
  await syncCatalog({ db, source: "fixture", locale: "zh_TW" });
});

describe("Leaguepedia import", () => {
  it("previews, writes, and is idempotent on re-import", () => {
    const first = previewLeaguepedia(db, tables, { competitionId: "worlds", season: "2026" });
    expect(first.preview.ok).toBe(true);
    expect(first.preview.counts.series.create).toBe(1);
    expect(first.convert.warnings).toEqual([]);
    applyLeaguepediaPreview(db, first.preview);

    const again = previewLeaguepedia(db, tables, { competitionId: "worlds", season: "2026" });
    expect(again.preview.counts.series).toEqual({ create: 0, update: 0, unchanged: 1 });

    const d = new CompetitionService(db, () => new Date("2026-11-01T00:00:00Z"), "zh_TW").detail(
      "worlds",
    )!;
    expect(d.results).toHaveLength(1);
    expect(d.players.find((p) => p.handle === "Cometa")?.kda.kills).toBe(6);
    // ADR-041：召喚師技能寫入並讀回。
    const row = db.prepare("SELECT spells_json FROM game_participant").get() as {
      spells_json: string | null;
    };
    expect(JSON.parse(row.spells_json!)).toEqual(["4", "12"]);
  });

  it("rejects unsupported competitions", () => {
    expect(() =>
      previewLeaguepedia(db, tables, { competitionId: "lfl", season: "2026" }),
    ).toThrow();
  });
});

describe("itemResolver", () => {
  const item = (id: string, name: string) => ({ id, name }) as Item;
  it("matches English names loosely and prefers the Summoner's Rift id", () => {
    const resolve = itemResolver([
      item("323003", "Archangel's Staff"),
      item("3003", "Archangel's Staff"),
      item("3157", "Zhonya's Hourglass"),
      item("6655", "Luden's Echo"),
    ]);
    expect(resolve("Luden's Companion")).toBe("6655");
    expect(resolve("Archangel's Staff")).toBe("3003");
    expect(resolve("zhonyas hourglass")).toBe("3157");
    expect(resolve("Mystery Relic")).toBeNull();
  });
});
