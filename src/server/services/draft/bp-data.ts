/**
 * BP 介面（BP 頁、LIVE 頁的 BP 區）共用的資料準備：英雄清單（含直式原畫、Wiki 位置）與近一年出賽的隊伍（含 Logo）。
 */
import { championImageUrl, championCardArt } from "@/lib/catalog/images";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { loadWikiChampions } from "@/server/services/catalog/wiki-champions";
import { activeTeams } from "@/server/services/draft/draft-predictor";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { getStatsService } from "@/server/services/stats/stats-service";

/** 英雄資料版本；沒有同步目錄時為 null。 */
export function bpVersion(): string | null {
  return getCatalogService().resolveVersion().version;
}

/** 比賽版本：最近一場已結束對局；資料庫沒有比賽時退回英雄資料版本。 */
export function bpPlayedPatch(version: string | null): string | null {
  return getStatsService().latestPlayedPatch() ?? version;
}

/** 選角列顯示的今年職業賽數據（使用者 2026-11-06）；今年沒出場也沒被禁的英雄沒有這筆。 */
export interface BpChampionStats {
  /** 禁選率（0–1）。 */
  presence: number;
  /** 第一輪（前 12 手）被禁、被選的比例；沒有禁選順序資料時為 null。 */
  firstBan: number | null;
  firstPick: number | null;
  picks: number;
  bans: number;
  wins: number;
  /** 勝率（0–1）；樣本不足時為 null，只顯示勝敗場（AI_ANALYSIS §2.4）。 */
  winRate: number | null;
}

/** 查詢要 20–60ms，BP 與 LIVE 頁每次請求都會用到，快取 10 分鐘（ADR-069）；每日匯入後自然更新。 */
const STATS_TTL_MS = 10 * 60 * 1000;
let statsCache: { at: number; year: number; byId: Map<string, BpChampionStats> } | null = null;

function championStatsById(now = new Date()): Map<string, BpChampionStats> {
  const year = now.getFullYear();
  if (statsCache && statsCache.year === year && now.getTime() - statsCache.at < STATS_TTL_MS) {
    return statsCache.byId;
  }
  const stats = getStatsService();
  const p1 = stats.championPhaseOne({ year });
  const byId = new Map(
    stats.championStats({ year }).champions.map((c) => [
      c.championId,
      {
        presence: c.presence,
        firstBan: p1.games > 0 ? (p1.bans.get(c.championId) ?? 0) : null,
        firstPick: p1.games > 0 ? (p1.picks.get(c.championId) ?? 0) : null,
        picks: c.picks,
        bans: c.bans,
        wins: c.wins,
        winRate: c.winRate.sufficient ? c.winRate.rate : null,
      },
    ]),
  );
  statsCache = { at: now.getTime(), year, byId };
  return byId;
}

/** BP 介面用的英雄清單（依中文名稱排序）；位置篩選用 LoL Wiki 的位置資料，沒同步時為空陣列。 */
export function bpChampions(version: string) {
  const wiki = loadWikiChampions();
  const stats = championStatsById();
  return getCatalogService()
    .champions(version)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      image: championImageUrl(version, c.image),
      // 選用卡片原畫：置中版優先，沒有時退回直式原畫（ADR-256）。
      ...(() => {
        const art = championCardArt(c.image);
        return { loading: art.src, loadingPosition: art.position, loadingZoom: art.zoom };
      })(),
      positions: wiki?.byId[c.id]?.positions ?? [],
      stats: stats.get(c.id) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
}

/** 隊名對應用的隊伍清單（近一年有出賽），附本機快取的 Logo。 */
export function bpTeams() {
  return activeTeams().map((t) => ({ ...t, logo: teamLogoSrc(t.id) }));
}
