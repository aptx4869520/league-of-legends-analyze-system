/**
 * 官方段位影片的本機快取（ADR-399）：data/cache/ranked-video/{tier}-{promo|wings}.webm，
 * 由 `npm run sync:rank-videos` 產生；缺檔時回 null，路由改導向 CommunityDragon 原檔（AGENTS 第 10 條）。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

export const RANK_VIDEO_TIERS = [
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "grandmaster",
  "challenger",
] as const;

const BASE =
  "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/videos/ranked";

/** 原檔網址；wings 只有 Bronze 以上（Iron 沒有翅膀光效）。 */
export function rankVideoSource(tier: string, kind: "promo" | "wings") {
  return kind === "promo"
    ? `${BASE}/tier-promotion-to-${tier}.webm`
    : `${BASE}/emblem-wings-magic-${tier}.webm`;
}

const NAME = /^([a-z]+)-(promo|wings)\.webm$/;

export function parseRankVideoName(file: string) {
  const m = NAME.exec(file);
  if (!m || !(RANK_VIDEO_TIERS as readonly string[]).includes(m[1])) return null;
  return { tier: m[1], kind: m[2] as "promo" | "wings" };
}

export async function readRankVideo(
  file: string,
  dir = path.join(process.cwd(), "data", "cache", "ranked-video"),
) {
  if (!parseRankVideoName(file)) return null;
  try {
    return await readFile(path.join(dir, file));
  } catch {
    return null;
  }
}
