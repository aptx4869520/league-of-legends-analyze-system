import { getDatabase } from "@/server/db/client";
import type { Role } from "@/lib/domain/esports";
import type { PoolChampionCount } from "@/lib/draft/lane-pool-compare";
import { LEAGUE_HOME_PLATFORMS, PLATFORM_SHORT } from "@/lib/domain/pro-soloq";
import { ProSoloqRepository } from "@/server/repositories/pro-soloq-repository";
import { proSoloqEvents } from "./pro-soloq-service";

/**
 * 前瞻頁角色池對比的第三種範圍（使用者 2026-11-14，ADR-456）：比賽伺服器近 14 天的單排積分選用。
 * 比賽伺服器：國際賽用 Pro SoloQ 依對局推定的主辦伺服器（ADR-184），國內聯賽用賽區的本地伺服器。
 * 只算選手本位置的單排積分（佇列 420），補位的場次不算，和 BP 的單排提示同一個標準（ADR-285）。
 */
export const MATCH_SERVER_DAYS = 14;
const DAY = 86_400_000;

const RIOT_POSITION: Record<Role, string> = {
  top: "TOP",
  jungle: "JUNGLE",
  mid: "MIDDLE",
  bot: "BOTTOM",
  support: "UTILITY",
};

const hostCache = new Map<string, { at: number; platforms: string[] }>();

/** 這場比賽的伺服器；推不出來（國際賽資料太少、或沒有對照的賽區）時為空陣列。 */
export function matchServers(
  competition: {
    id: string;
    kind: "league" | "international";
  },
  scheduledAt: string,
): string[] {
  if (competition.kind === "league") return [...(LEAGUE_HOME_PLATFORMS[competition.id] ?? [])];
  const key = `${competition.id}:${scheduledAt.slice(0, 4)}`;
  const hit = hostCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.platforms;
  const repo = new ProSoloqRepository(getDatabase());
  const syncedAt = repo.latestCompleteListedAt();
  const host = syncedAt
    ? (proSoloqEvents(repo, repo.accounts(syncedAt), new Date()).windows.find((w) => w.key === key)
        ?.host ?? null)
    : null;
  const platforms = host ? [host] : [];
  hostCache.set(key, { at: Date.now(), platforms });
  return platforms;
}

/** 伺服器的短名，例如 ["na1"] → "NA"。 */
export function serverLabel(platforms: readonly string[]): string {
  return platforms.map((p) => PLATFORM_SHORT[p] ?? p.toUpperCase()).join("/");
}

/** 選手在這些伺服器、開賽前 14 天、本位置的單排英雄場數與勝場。 */
export function matchServerPool(
  playerId: string,
  role: Role,
  platforms: readonly string[],
  before: number,
): PoolChampionCount[] {
  if (platforms.length === 0) return [];
  const end = Math.min(before, Date.now());
  const rows = getDatabase()
    .prepare(
      `SELECT s.champion_id AS championId, COUNT(*) AS games, SUM(CASE WHEN s.win THEN 1 ELSE 0 END) AS wins
       FROM pro_soloq_game s JOIN pro_soloq_account a ON a.puuid = s.puuid
       WHERE a.player_id = ? AND s.position = ?
         AND s.platform IN (${platforms.map(() => "?").join(",")})
         AND s.game_start >= ? AND s.game_start < ?
       GROUP BY s.champion_id`,
    )
    .all(
      playerId,
      RIOT_POSITION[role],
      ...platforms,
      new Date(end - MATCH_SERVER_DAYS * DAY).toISOString(),
      new Date(end).toISOString(),
    ) as Array<{ championId: string; games: number; wins: number }>;
  return rows.map((r) => ({ championId: String(r.championId), games: r.games, wins: r.wins }));
}
