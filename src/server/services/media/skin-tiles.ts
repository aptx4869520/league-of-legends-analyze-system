/**
 * 英雄造型頭像（ADR-068）：轉播選用格顯示選手實際用的造型原畫，只比預設造型認不出來，
 * 所以把 CommunityDragon 每款造型的頭像裁切圖（`*_splash_tile_*.jpg`，約 2,200 張）縮成 48×48 RGB，
 * 合併成一個檔案放本機，BP 頁的畫面辨識直接讀（約 15MB，比即時下載 110MB 快很多）。
 *   npm run sync:skins（已有的造型沿用，只下載新的；`-- --force` 全部重抓）
 * 輸出：data/cache/media/skins/tiles.bin（每張 48×48×3 位元組，依 tiles.json 順序）與 tiles.json。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { mediaDir } from "./media-service";

export const SKIN_TILE_SIZE = 48;
const CDRAGON =
  "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default";
const HEADERS = { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" };

export interface SkinTileIndex {
  meta: {
    source: "communitydragon";
    fetchedAt: string;
    basis: "personal-noncommercial";
    size: number;
  };
  /** 依 tiles.bin 的順序；championId 是 Data Dragon key（造型 ID ÷ 1000）。 */
  skins: Array<{ championId: string; skinId: number }>;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const dir = (base = mediaDir()) => path.join(base, "skins");

export function readSkinTileIndex(base?: string): SkinTileIndex | null {
  const file = path.join(dir(base), "tiles.json");
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as SkinTileIndex;
}

/** CommunityDragon 的 `/lol-game-data/assets/...` 路徑轉成下載網址（路徑一律小寫）。 */
export const tileUrl = (tilePath: string) =>
  `${CDRAGON}/${tilePath.replace(/^\/lol-game-data\/assets\//i, "").toLowerCase()}`;

export async function syncSkinTiles(options: {
  fetchImpl?: FetchLike;
  base?: string;
  force?: boolean;
  concurrency?: number;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ skins: number; downloaded: number; reused: number; failed: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? (() => {});
  const out = dir(options.base);
  mkdirSync(out, { recursive: true });
  const res = await fetchImpl(`${CDRAGON}/v1/skins.json`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`skins.json 回應 ${res.status}`);
  const list = Object.entries(
    (await res.json()) as Record<string, { tilePath?: string; isBase?: boolean }>,
  )
    .filter(([, v]) => v.tilePath)
    .map(([id, v]) => ({ skinId: Number(id), tilePath: v.tilePath! }))
    .filter((s) => Number.isInteger(s.skinId))
    .sort((a, b) => a.skinId - b.skinId);

  // 沿用上次的檔案：已有的造型不再下載。
  const bytes = SKIN_TILE_SIZE * SKIN_TILE_SIZE * 3;
  const previous = new Map<number, Buffer>();
  const prevIndex = options.force ? null : readSkinTileIndex(options.base);
  if (prevIndex && prevIndex.meta.size === SKIN_TILE_SIZE) {
    const bin = readFileSync(path.join(out, "tiles.bin"));
    prevIndex.skins.forEach((s, i) =>
      previous.set(s.skinId, bin.subarray(i * bytes, (i + 1) * bytes)),
    );
  }

  const tiles = new Map<number, Buffer>();
  let downloaded = 0;
  let failed = 0;
  const queue = list.filter((s) => {
    const p = previous.get(s.skinId);
    if (p) tiles.set(s.skinId, p);
    return !p;
  });
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        const r = await fetchImpl(tileUrl(s.tilePath), {
          headers: HEADERS,
          signal: AbortSignal.timeout(20_000),
        });
        if (!r.ok) throw new Error(String(r.status));
        const raw = await sharp(Buffer.from(await r.arrayBuffer()))
          .resize(SKIN_TILE_SIZE, SKIN_TILE_SIZE, { fit: "cover" })
          .removeAlpha()
          .raw()
          .toBuffer();
        tiles.set(s.skinId, raw);
        if (++downloaded % 200 === 0) log(`已下載 ${downloaded} 張`);
      } catch (e) {
        failed++;
        log(`造型 ${s.skinId} 失敗：${(e as Error).message}`);
      }
    }
  };
  // 同時 6 個請求：CommunityDragon 是社群維護的服務，不要打太快。
  await Promise.all(Array.from({ length: options.concurrency ?? 6 }, worker));

  const kept = list.filter((s) => tiles.has(s.skinId));
  const index: SkinTileIndex = {
    meta: {
      source: "communitydragon",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
      size: SKIN_TILE_SIZE,
    },
    skins: kept.map((s) => ({ championId: String(Math.floor(s.skinId / 1000)), skinId: s.skinId })),
  };
  writeFileSync(
    path.join(out, "tiles.bin.tmp"),
    Buffer.concat(kept.map((s) => tiles.get(s.skinId)!)),
  );
  renameSync(path.join(out, "tiles.bin.tmp"), path.join(out, "tiles.bin"));
  writeFileSync(path.join(out, "tiles.json.tmp"), JSON.stringify(index));
  renameSync(path.join(out, "tiles.json.tmp"), path.join(out, "tiles.json"));
  return { skins: kept.length, downloaded, reused: kept.length - downloaded, failed };
}

/**
 * 英雄的造型編號（Data Dragon splash 檔名的 _N），由頭像索引推出：造型 ID ＝ 英雄 key × 1000 ＋ N。
 * 英雄頁背景輪替用（使用者 2026-11-12）；索引不存在時只回預設造型 0。
 */
export function skinNumsFor(championId: string, base?: string): number[] {
  const index = readSkinTileIndex(base);
  const nums = (index?.skins ?? [])
    .filter((s) => s.championId === championId)
    .map((s) => s.skinId % 1000);
  return [...new Set([0, ...nums])].sort((a, b) => a - b);
}
