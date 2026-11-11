/**
 * 各伺服器段位分布（ADR-394）：OP.GG 段位統計頁，每個伺服器一個請求、間隔 2 秒，
 * 存 data/cache/rank-distribution.json；某伺服器失敗（被擋、限流、改版）時沿用上一筆並記錄各自的取得時間（AGENTS 第 10 條）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import type { DivisionCount } from "@/lib/ranked/distribution";
import { fetchTierDistribution } from "@/server/providers/opgg/tier-distribution";

/** 我們的 Riot 平台 → OP.GG 的 region 參數。 */
export const OPGG_TIER_REGION: Record<RiotPlatform, string> = {
  tw2: "tw",
  kr: "kr",
  jp1: "jp",
  na1: "na",
  euw1: "euw",
  vn2: "vn",
  br1: "br",
};

export interface RegionDistribution {
  platform: RiotPlatform;
  fetchedAt: string;
  rows: DivisionCount[];
}

export interface RankDistributionFile {
  source: "opgg-statistics-tiers";
  basis: "personal-noncommercial";
  dataMode: "delayed";
  regions: RegionDistribution[];
}

const defaultFile = () => path.join(process.cwd(), "data", "cache", "rank-distribution.json");

export function readRankDistribution(file = defaultFile()): RankDistributionFile | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as RankDistributionFile;
  } catch {
    return null;
  }
}

export async function syncRankDistribution({
  platforms = RIOT_PLATFORMS.map((p) => p.id),
  file = defaultFile(),
  fetchRegion = (region: string) => fetchTierDistribution(region),
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  now = () => new Date(),
}: {
  platforms?: readonly RiotPlatform[];
  file?: string;
  fetchRegion?: (region: string) => Promise<DivisionCount[]>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
} = {}): Promise<{
  data: RankDistributionFile;
  failed: Array<{ platform: RiotPlatform; error: string }>;
}> {
  const previous = new Map((readRankDistribution(file)?.regions ?? []).map((r) => [r.platform, r]));
  const failed: Array<{ platform: RiotPlatform; error: string }> = [];
  for (const [i, platform] of platforms.entries()) {
    if (i > 0) await sleep(2000);
    try {
      const rows = await fetchRegion(OPGG_TIER_REGION[platform]);
      previous.set(platform, { platform, fetchedAt: now().toISOString(), rows });
    } catch (e) {
      failed.push({ platform, error: e instanceof Error ? e.message : String(e) });
    }
  }
  const order = RIOT_PLATFORMS.map((p) => p.id as RiotPlatform);
  const data: RankDistributionFile = {
    source: "opgg-statistics-tiers",
    basis: "personal-noncommercial",
    dataMode: "delayed",
    regions: [...previous.values()].sort(
      (a, b) => order.indexOf(a.platform) - order.indexOf(b.platform),
    ),
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return { data, failed };
}
