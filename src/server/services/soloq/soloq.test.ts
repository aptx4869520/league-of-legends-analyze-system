import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import {
  normalizeMatch,
  normalizeTimeline,
  type RiotApiClient,
} from "@/server/providers/riot/client";
import { SoloqRepository } from "@/server/repositories/soloq-repository";
import { crawlSoloq, windowRange } from "./soloq-crawl";
import { SoloqStatsService } from "./soloq-stats";

const participant = (
  teamId: number,
  teamPosition: string,
  championId: number,
  win: boolean,
  items: number[] = [],
) => ({
  teamId,
  teamPosition,
  championId,
  win,
  puuid: "secret-puuid",
  riotIdGameName: "Someone",
  kills: 7,
  deaths: 2,
  assists: 5,
  goldEarned: 12000,
  totalDamageDealtToChampions: 25000,
  summoner1Id: 14,
  summoner2Id: 4,
  perks: {
    statPerks: { offense: 5008, flex: 5008, defense: 5011 },
    styles: [
      {
        description: "primaryStyle",
        style: 8100,
        selections: [{ perk: 8112 }, { perk: 8139 }, { perk: 8138 }, { perk: 8106 }],
      },
      { description: "subStyle", style: 8300, selections: [{ perk: 8304 }, { perk: 8347 }] },
    ],
  },
  ...Object.fromEntries(items.map((v, i) => [`item${i}`, v])),
  item6: 3364,
});

const rawMatch = (id: string, start: number) => ({
  metadata: { matchId: id },
  info: {
    gameStartTimestamp: start,
    gameDuration: 1800,
    gameVersion: "16.21.712.1234",
    queueId: 420,
    platformId: "KR",
    teams: [
      { teamId: 100, bans: [{ championId: 157 }, { championId: -1 }] },
      { teamId: 200, bans: [{ championId: 238 }] },
    ],
    participants: [
      participant(100, "MIDDLE", 84, true, [6655, 0, 3020]),
      participant(200, "MIDDLE", 103, false, [3089]),
    ],
  },
});

describe("normalizeMatch", () => {
  it("keeps only stat fields: patch, bans, positions and items without trinket", () => {
    const m = normalizeMatch(rawMatch("KR_1", Date.UTC(2026, 10, 2, 5)));
    expect(m).toMatchObject({ id: "KR_1", platform: "kr", patch: "16.21", bans: ["157", "238"] });
    expect(m.participants[0]).toMatchObject({
      slot: 0,
      teamId: 100,
      position: "MIDDLE",
      championId: "84",
      win: true,
      items: ["6655", "3020"],
      kills: 7,
      deaths: 2,
      assists: 5,
      gold: 12000,
      damage: 25000,
      spells: ["14", "4"],
      runes: {
        primaryStyle: 8100,
        keystone: 8112,
        primary: [8139, 8138, 8106],
        subStyle: 8300,
        sub: [8304, 8347],
        shards: [5008, 5008, 5011],
      },
    });
    expect(JSON.stringify(m)).not.toContain("secret-puuid");
  });
});

describe("normalizeTimeline", () => {
  it("collects purchases minus undos and normal skill level-ups per slot", () => {
    const t = normalizeTimeline({
      info: {
        frames: [
          {
            events: [
              { type: "ITEM_PURCHASED", participantId: 1, itemId: 1056, timestamp: 2000 },
              { type: "ITEM_PURCHASED", participantId: 1, itemId: 2003, timestamp: 2500 },
              { type: "ITEM_UNDO", participantId: 1, beforeId: 2003, afterId: 0, timestamp: 3000 },
              { type: "SKILL_LEVEL_UP", participantId: 1, skillSlot: 1, levelUpType: "NORMAL" },
              { type: "SKILL_LEVEL_UP", participantId: 1, skillSlot: 3, levelUpType: "NORMAL" },
              { type: "SKILL_LEVEL_UP", participantId: 1, skillSlot: 4, levelUpType: "EVOLVE" },
            ],
          },
          {
            events: [{ type: "ITEM_PURCHASED", participantId: 1, itemId: 6655, timestamp: 600000 }],
          },
        ],
      },
    });
    expect(t.get(0)).toEqual({
      purchases: [
        ["1056", 2],
        ["6655", 600],
      ],
      skills: "QE",
    });
  });
});

describe("windowRange", () => {
  it("uses the previous Taipei calendar day for yesterday", () => {
    // 2026-11-03 01:30 台北（= 11-02 17:30 UTC）→ 昨天是 11-02 00:00–24:00 台北。
    const r = windowRange("yesterday", new Date("2026-11-02T17:30:00Z"));
    expect(r.start.toISOString()).toBe("2026-11-01T16:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-11-02T16:00:00.000Z");
    const d3 = windowRange("3d", new Date("2026-11-03T00:00:00Z"));
    expect(d3.start.toISOString()).toBe("2026-10-31T00:00:00.000Z");
  });
});

describe("crawlSoloq and stats", () => {
  const now = () => new Date("2026-11-03T04:00:00Z");
  const start = Date.UTC(2026, 10, 2, 5);

  it("deduplicates match ids, skips stored matches and never stores puuids", async () => {
    const db = openDatabase(":memory:");
    const fetched: string[] = [];
    const client = {
      requests: 0,
      leaguePuuids: async () => ["p1", "p2"],
      matchIds: async (_: string, puuid: string) => (puuid === "p1" ? ["KR_1", "KR_2"] : ["KR_2"]),
      matchWithTimeline: async (_: string, id: string) => {
        fetched.push(id);
        return { ...normalizeMatch(rawMatch(id, start)), detailVersion: 2 };
      },
    } as unknown as RiotApiClient;
    const opts = {
      db,
      client,
      platform: "kr" as const,
      tiers: ["challenger" as const],
      window: "yesterday" as const,
      now,
    };
    const r = await crawlSoloq(opts);
    expect(r).toMatchObject({ players: 2, matchIds: 2, saved: 2, skipped: 0 });
    expect(fetched).toEqual(["KR_1", "KR_2"]);
    const again = await crawlSoloq(opts);
    expect(again).toMatchObject({ saved: 0, skipped: 2 });
    const dump = JSON.stringify(db.prepare("SELECT * FROM soloq_participant").all());
    expect(dump).not.toContain("p1");
    expect(new SoloqRepository(db).countMatches()).toBe(2);

    const stats = new SoloqStatsService(db, now);
    const result = stats.championStats("yesterday");
    expect(result).toMatchObject({ games: 2, gamesWithBans: 2 });
    expect(result.champions.find((c) => c.championId === "84")).toMatchObject({
      picks: 2,
      wins: 2,
      roles: [{ role: "mid", picks: 2 }],
    });
    expect(result.champions.find((c) => c.championId === "157")).toMatchObject({
      bans: 2,
      picks: 0,
    });
    expect(stats.championMatchups("84", "yesterday")).toMatchObject([
      { opponentId: "103", games: 2, wins: 2 },
    ]);
    expect(stats.championItems("84", "yesterday").items[0]).toEqual({
      itemId: "3020",
      games: 2,
      wins: 2,
    });
    expect(stats.championStats("7d").games).toBe(2);
  });
});
