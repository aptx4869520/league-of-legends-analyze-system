/**
 * 各伺服器單雙排的頂尖段位門檻（ADR-390）：Riot league-v4 菁英／宗師／大師榜，
 * 每個伺服器 3 個請求，取各榜最低 LP 當門檻、人數當目前名額。存 data/cache/apex-cutoffs.json；
 * 某個伺服器這次抓失敗時沿用上一筆（AGENTS 第 10 條），頁面標示各自的取得時間。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import type { RiotTier } from "@/server/providers/riot/client";

export interface ApexLadder {
  /** 榜上人數。 */
  players: number;
  /** 榜上最低 LP（＝實際門檻）；沒人時為 null。 */
  minLp: number | null;
  maxLp: number | null;
}

export interface ApexCutoffs {
  platform: RiotPlatform;
  fetchedAt: string;
  challenger: ApexLadder;
  grandmaster: ApexLadder;
  master: ApexLadder;
}

export interface ApexCutoffsFile {
  source: "riot-league-v4";
  basis: "personal-noncommercial";
  dataMode: "delayed";
  platforms: ApexCutoffs[];
}

interface LadderClient {
  leagueLp(platform: RiotPlatform, tier: RiotTier): Promise<number[]>;
}

const defaultFile = () => path.join(process.cwd(), "data", "cache", "apex-cutoffs.json");

export function summarizeLadder(lps: readonly number[]): ApexLadder {
  if (lps.length === 0) return { players: 0, minLp: null, maxLp: null };
  return { players: lps.length, minLp: Math.min(...lps), maxLp: Math.max(...lps) };
}

export function readApexCutoffs(file = defaultFile()): ApexCutoffsFile | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as ApexCutoffsFile;
  } catch {
    return null;
  }
}

/** 逐一抓各伺服器；失敗的伺服器保留舊資料並回報在 failed。 */
export async function syncApexCutoffs(
  client: LadderClient,
  {
    platforms = RIOT_PLATFORMS.map((p) => p.id),
    file = defaultFile(),
    now = () => new Date(),
  }: { platforms?: readonly RiotPlatform[]; file?: string; now?: () => Date } = {},
): Promise<{ data: ApexCutoffsFile; failed: Array<{ platform: RiotPlatform; error: string }> }> {
  const previous = new Map((readApexCutoffs(file)?.platforms ?? []).map((p) => [p.platform, p]));
  const failed: Array<{ platform: RiotPlatform; error: string }> = [];
  for (const platform of platforms) {
    try {
      const [challenger, grandmaster, master] = [
        await client.leagueLp(platform, "challenger"),
        await client.leagueLp(platform, "grandmaster"),
        await client.leagueLp(platform, "master"),
      ];
      previous.set(platform, {
        platform,
        fetchedAt: now().toISOString(),
        challenger: summarizeLadder(challenger),
        grandmaster: summarizeLadder(grandmaster),
        master: summarizeLadder(master),
      });
    } catch (e) {
      failed.push({ platform, error: e instanceof Error ? e.message : String(e) });
    }
  }
  const order = RIOT_PLATFORMS.map((p) => p.id as RiotPlatform);
  const data: ApexCutoffsFile = {
    source: "riot-league-v4",
    basis: "personal-noncommercial",
    dataMode: "delayed",
    platforms: [...previous.values()].sort(
      (a, b) => order.indexOf(a.platform) - order.indexOf(b.platform),
    ),
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return { data, failed };
}
