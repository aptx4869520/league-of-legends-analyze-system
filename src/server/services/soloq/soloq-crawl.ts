/**
 * 單排爬取（ADR-026、ADR-027）：菁英／宗師／大師榜玩家 → 時間範圍內的單排對局 ID →
 * 逐場抓取對局與時間軸寫入。puuid 只在記憶體中使用、不存檔；已存且細節完整的對局不重抓（可中斷後續爬），
 * 舊版（細節版本 1）的對局會重抓升級。
 */
import type Database from "better-sqlite3";
import type { RiotPlatform } from "@/lib/config/riot";
import type { SourceProvider } from "@/lib/domain/provenance";
import { RiotApiClient, RiotApiError, type RiotTier } from "@/server/providers/riot/client";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { SoloqRepository } from "@/server/repositories/soloq-repository";

// 14d 由使用者 2026-11-12 要求加入（背景爬 14 天、頁面補 14D）。
export const SOLOQ_WINDOWS = ["yesterday", "3d", "7d", "14d"] as const;
export type SoloqWindow = (typeof SOLOQ_WINDOWS)[number];

export const SOLOQ_WINDOW_LABELS: Record<SoloqWindow, string> = {
  yesterday: "昨天",
  "3d": "3 天",
  "7d": "7 天",
  "14d": "14 天",
};
/**
 * 選單按鈕的英文標籤（UI_DESIGN 第 36 條，使用者 2026-11-06）；句子裡的範圍說明仍用中文。
 * 改簡寫 1D／3D／7D（使用者 2026-11-12）；1D 仍是台北時間前一個日曆日（windowRange）。
 */
export const SOLOQ_WINDOW_LABELS_EN: Record<SoloqWindow, string> = {
  yesterday: "1D",
  "3d": "3D",
  "7d": "7D",
  "14d": "14D",
};

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 時間範圍：昨天＝台北時間前一個日曆日（台灣無日光節約）；3d／7d＝現在往回推。 */
export function windowRange(window: SoloqWindow, now: Date): { start: Date; end: Date } {
  if (window === "yesterday") {
    const taipeiMidnight =
      Math.floor((now.getTime() + TAIPEI_OFFSET_MS) / DAY_MS) * DAY_MS - TAIPEI_OFFSET_MS;
    return { start: new Date(taipeiMidnight - DAY_MS), end: new Date(taipeiMidnight) };
  }
  const days = window === "3d" ? 3 : window === "7d" ? 7 : 14;
  return { start: new Date(now.getTime() - days * DAY_MS), end: now };
}

export const RIOT_PROVIDER: SourceProvider = {
  id: "riot-api",
  name: "Riot Games API（個人金鑰，ADR-015）",
  kind: "official",
  licenseStatus: "approved",
  termsUrl: "https://developer.riotgames.com/policies/general",
  checkedAt: null,
};

export interface CrawlResult {
  players: number;
  matchIds: number;
  skipped: number;
  saved: number;
  failed: number;
  requests: number;
}

export async function crawlSoloq(options: {
  db: Database.Database;
  client: RiotApiClient;
  platform: RiotPlatform;
  /** 依序查詢的分段（預設菁英、宗師、大師）。 */
  tiers: readonly RiotTier[];
  window: SoloqWindow;
  /** 最多查幾位玩家的對局清單（大師以上數千人，可先設上限試跑）。 */
  maxPlayers?: number;
  /** 這次最多抓幾場新對局（控制時間與請求量）。 */
  maxMatches?: number;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<CrawlResult> {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => {});
  const repo = new SoloqRepository(options.db);
  const provenance = new ProvenanceRepository(options.db, now);
  provenance.upsertProvider(RIOT_PROVIDER);
  // 先前被中斷、仍停在 running 的同步紀錄標為失敗，避免狀態誤導。
  options.db
    .prepare(
      `UPDATE sync_run SET status = 'failed', finished_at = ?, error = '中斷'
       WHERE provider_id = ? AND status = 'running'`,
    )
    .run(now().toISOString(), RIOT_PROVIDER.id);
  const runId = provenance.startSyncRun(
    RIOT_PROVIDER.id,
    `soloq:${options.platform}:${options.tiers.join("+")}:${options.window}`,
  );
  const range = windowRange(options.window, now());
  const result: CrawlResult = {
    players: 0,
    matchIds: 0,
    skipped: 0,
    saved: 0,
    failed: 0,
    requests: 0,
  };
  try {
    const all: string[] = [];
    for (const tier of options.tiers) {
      const list = await options.client.leaguePuuids(options.platform, tier);
      log(`${options.platform.toUpperCase()} ${tier}：${list.length} 位玩家`);
      all.push(...list);
    }
    const puuids = [...new Set(all)].slice(0, options.maxPlayers ?? Infinity);
    result.players = puuids.length;
    const ids = new Set<string>();
    for (const [i, puuid] of puuids.entries()) {
      for (const id of await options.client.matchIds(options.platform, puuid, range)) ids.add(id);
      if ((i + 1) % 50 === 0) log(`已查 ${i + 1}／${puuids.length} 位玩家，累計 ${ids.size} 場`);
    }
    result.matchIds = ids.size;
    const todo = [...ids].filter((id) => {
      if (repo.isComplete(id)) {
        result.skipped++;
        return false;
      }
      return true;
    });
    const limit = options.maxMatches ?? todo.length;
    log(`共 ${ids.size} 場，已存在 ${result.skipped}，這次抓 ${Math.min(limit, todo.length)} 場`);
    for (const id of todo.slice(0, limit)) {
      try {
        const match = await options.client.matchWithTimeline(options.platform, id);
        if (match.queueId === 420) {
          repo.saveMatch(match, now().toISOString());
          result.saved++;
        }
      } catch (e) {
        if (e instanceof RiotApiError && (e.status === 401 || e.status === 403)) throw e;
        result.failed++;
        log(`略過 ${id}：${(e as Error).message}`);
      }
      if (result.saved > 0 && result.saved % 100 === 0) log(`已寫入 ${result.saved} 場`);
    }
    result.requests = options.client.requests;
    provenance.finishSyncRun(runId, { status: "succeeded", itemsWritten: result.saved });
    return result;
  } catch (e) {
    provenance.finishSyncRun(runId, { status: "failed", error: (e as Error).message });
    throw e;
  }
}
