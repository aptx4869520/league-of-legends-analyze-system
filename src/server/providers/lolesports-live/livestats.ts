/**
 * LoL Esports 單局逐筆資料（`feed.lolesports.com/livestats/v1`，ADR-035）。
 * 非公開文件化、不需金鑰；每筆約 1 秒、回應快取約 60 秒，只能當延遲資料。2026-11-04 實測：
 * - window：兩隊經濟、擊殺、推塔、兵營、巴龍、小龍種類，選手等級／KDA／補刀／經濟／血量；
 * - details：選手出裝、參團率、隊內傷害佔比、插眼／排眼、攻防屬性、符文、技能升級順序；
 *   沒有禁用、選角順序與擊殺事件（只能由前後兩筆的差推算物件時間）。
 * - `startingTime`（10 秒的倍數）取該時間點附近的 10 筆；超過比賽結束時間時回傳最後幾筆。
 */
import { z } from "zod";
import type { FetchLike } from "./client";

export const LIVESTATS = "https://feed.lolesports.com/livestats/v1";

const team = z.object({
  totalGold: z.number(),
  inhibitors: z.number(),
  towers: z.number(),
  barons: z.number(),
  totalKills: z.number(),
  dragons: z.array(z.string()),
  participants: z.array(
    z.object({
      participantId: z.number(),
      totalGold: z.number(),
      level: z.number(),
      kills: z.number(),
      deaths: z.number(),
      assists: z.number(),
      creepScore: z.number(),
      currentHealth: z.number(),
      maxHealth: z.number(),
    }),
  ),
});
const participantMeta = z.object({
  participantId: z.number(),
  esportsPlayerId: z.string().nullish(),
  summonerName: z.string(),
  championId: z.string(),
  role: z.string(),
});
const teamMeta = z.object({
  esportsTeamId: z.string().nullish(),
  participantMetadata: z.array(participantMeta),
});
const windowSchema = z.object({
  esportsGameId: z.string(),
  gameMetadata: z.object({
    patchVersion: z.string().nullish(),
    blueTeamMetadata: teamMeta,
    redTeamMetadata: teamMeta,
  }),
  frames: z.array(
    z.object({
      rfc460Timestamp: z.string(),
      gameState: z.string(),
      blueTeam: team,
      redTeam: team,
    }),
  ),
});
const detailsSchema = z.object({
  frames: z.array(
    z.object({
      rfc460Timestamp: z.string(),
      participants: z.array(
        z.object({
          participantId: z.number(),
          items: z.array(z.number()),
          killParticipation: z.number().nullish(),
          championDamageShare: z.number().nullish(),
          wardsPlaced: z.number().nullish(),
          wardsDestroyed: z.number().nullish(),
          attackDamage: z.number().nullish(),
          abilityPower: z.number().nullish(),
          criticalChance: z.number().nullish(),
          attackSpeed: z.number().nullish(),
          lifeSteal: z.number().nullish(),
          armor: z.number().nullish(),
          magicResistance: z.number().nullish(),
          tenacity: z.number().nullish(),
          perkMetadata: z
            .object({
              styleId: z.number(),
              subStyleId: z.number(),
              perks: z.array(z.number()),
            })
            .nullish(),
          abilities: z.array(z.string()).nullish(),
        }),
      ),
    }),
  ),
});

export type LiveWindow = z.infer<typeof windowSchema>;
export type LiveWindowFrame = LiveWindow["frames"][number];
export type LiveDetailsFrame = z.infer<typeof detailsSchema>["frames"][number];

/** 10 秒的倍數（來源要求），ISO 格式。 */
export function startingTime(at: Date): string {
  return new Date(Math.floor(at.getTime() / 10_000) * 10_000).toISOString();
}

async function get(url: string, fetchImpl: FetchLike): Promise<unknown | null> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  // 尚未開始的對局沒有資料（204 或 404）。
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`livestats HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const query = (at?: Date) => (at ? `?startingTime=${startingTime(at)}` : "");

/** 單局概況；at 省略時取比賽最開頭。尚未開始回傳 null。 */
export async function fetchWindow(
  gameId: string,
  at?: Date,
  fetchImpl: FetchLike = fetch,
): Promise<LiveWindow | null> {
  const json = await get(`${LIVESTATS}/window/${gameId}${query(at)}`, fetchImpl);
  if (json === null) return null;
  const parsed = windowSchema.safeParse(json);
  if (!parsed.success) throw new Error("livestats window 格式不符");
  return parsed.data.frames.length ? parsed.data : null;
}

/** 選手細節（出裝等）的最後一筆；沒有資料時回傳 null。 */
export async function fetchDetails(
  gameId: string,
  at?: Date,
  fetchImpl: FetchLike = fetch,
): Promise<LiveDetailsFrame | null> {
  const json = await get(`${LIVESTATS}/details/${gameId}${query(at)}`, fetchImpl);
  if (json === null) return null;
  const parsed = detailsSchema.safeParse(json);
  if (!parsed.success) throw new Error("livestats details 格式不符");
  return parsed.data.frames.at(-1) ?? null;
}
