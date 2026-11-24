import { z } from "zod";

/**
 * 賽事匯入檔格式（D-01）。所有參照都用來源檔內的 externalId，
 * 匯入時才經 external_identity 映射成內部 ID（ADR-003）。
 */
const id = z.string().trim().min(1).max(100);
const isoDateTime = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();
const role = z.enum(["top", "jungle", "mid", "bot", "support"]);

const count = z.number().int().min(0).max(100_000).nullish();
const diff = z.number().min(-100_000).max(100_000).nullish();
const flag = z.boolean().nullish();

/** 選手賽後數據（H-10），全部可省略；省略代表未知。 */
const participantStatsSchema = z.object({
  kills: count,
  deaths: count,
  assists: count,
  cs: count,
  gold: count,
  damage: z.number().int().min(0).max(1_000_000).nullish(),
  visionScore: count,
  goldDiff15: diff,
  csDiff15: diff,
  xpDiff15: diff,
});

/** 隊伍賽後數據（H-10）；`bans` 為英雄 id。 */
const teamStatsSchema = z.object({
  team: id,
  kills: count,
  towers: count,
  inhibitors: count,
  dragons: count,
  barons: count,
  heralds: count,
  grubs: count,
  gold: count,
  goldDiff15: diff,
  firstBlood: flag,
  firstDragon: flag,
  firstHerald: flag,
  firstBaron: flag,
  firstTower: flag,
  bans: z.array(z.string().min(1).max(40)).max(10).default([]),
});

export const importBundleSchema = z.object({
  dataMode: z.enum(["manual", "simulated", "historical"]),
  competitions: z
    .array(
      z.object({
        externalId: id,
        name: z.string().min(1),
        code: z.string().min(1).max(12),
        kind: z.enum(["league", "international"]),
        region: z.string().nullish(),
        season: z.string().nullish(),
      }),
    )
    .default([]),
  teams: z
    .array(
      z.object({
        externalId: id,
        name: z.string().min(1),
        code: z.string().min(1).max(8),
        aliases: z.array(z.string()).default([]),
        logoRef: z.string().nullish(),
      }),
    )
    .default([]),
  players: z
    .array(
      z.object({
        externalId: id,
        handle: z.string().min(1),
        realName: z.string().nullish(),
        nationality: z.string().nullish(),
        aliases: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  rosters: z
    .array(
      z.object({
        team: id,
        player: id,
        role: z.enum(["top", "jungle", "mid", "bot", "support", "sub", "coach"]),
        startDate: isoDate,
        endDate: isoDate.nullish(),
      }),
    )
    .default([]),
  series: z
    .array(
      z.object({
        externalId: id,
        competition: id,
        stage: z.string().nullish(),
        scheduledAt: isoDateTime,
        bestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]),
        team1: id.nullish(),
        team2: id.nullish(),
        team1Score: z.number().int().min(0).nullish(),
        team2Score: z.number().int().min(0).nullish(),
        status: z.enum(["scheduled", "in_progress", "completed", "cancelled"]),
        games: z
          .array(
            z.object({
              ordinal: z.number().int().min(1).max(5),
              patch: z.string().nullish(),
              status: z.enum(["scheduled", "in_progress", "completed"]),
              blue: id.nullish(),
              red: id.nullish(),
              winner: id.nullish(),
              startedAt: isoDateTime.nullish(),
              endedAt: isoDateTime.nullish(),
              participants: z
                .array(
                  z.object({
                    player: id,
                    team: id,
                    role,
                    champion: z.string().nullish(),
                    stats: participantStatsSchema.nullish(),
                    /** 最終出裝的 Data Dragon 裝備 ID（不含飾品）；省略代表未知。 */
                    items: z.array(z.string().regex(/^\d+$/)).max(7).nullish(),
                    /** 召喚師技能的 Data Dragon 數字 key；省略代表未知。 */
                    spells: z.array(z.string().regex(/^\d+$/)).max(2).nullish(),
                  }),
                )
                .default([]),
              teamStats: z.array(teamStatsSchema).optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

export type ImportBundle = z.infer<typeof importBundleSchema>;
