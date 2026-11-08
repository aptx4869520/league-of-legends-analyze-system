/**
 * LoL Wiki（Meraki）資料的本機快取檔（F-06，ADR-022）：不改資料庫 schema。
 * 檔案內含來源、取得時間、來源更新時間與使用依據（AGENTS 第 5 條）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { WikiItemsMeta } from "@/lib/domain/catalog";

export interface WikiCacheFile<T> {
  meta: WikiItemsMeta & { basis: "personal-noncommercial" };
  items: T[];
}

export function wikiCachePath(name: "items" | "champions"): string {
  return path.join(process.cwd(), "data", "cache", "meraki", `${name}.json`);
}

export function writeWikiCache<T>(
  file: string,
  items: T[],
  source: { sourceUrl: string; lastModified: string | null; fetchedAt: Date },
): WikiCacheFile<T>["meta"] {
  const meta: WikiCacheFile<T>["meta"] = {
    sourceUrl: source.sourceUrl,
    fetchedAt: source.fetchedAt.toISOString(),
    lastModified: source.lastModified,
    basis: "personal-noncommercial",
  };
  mkdirSync(path.dirname(file), { recursive: true });
  // 先寫暫存檔再改名，避免頁面讀到寫一半的檔案。
  writeFileSync(`${file}.tmp`, JSON.stringify({ meta, items } satisfies WikiCacheFile<T>));
  renameSync(`${file}.tmp`, file);
  return meta;
}

const cache = new Map<string, { mtimeMs: number; data: unknown }>();

/** 讀快取檔；檔案沒變就用記憶體中的版本。尚未同步回傳 null。 */
export function readWikiCache<T>(file: string): WikiCacheFile<T> | null {
  if (!existsSync(file)) return null;
  const mtimeMs = statSync(file).mtimeMs;
  const hit = cache.get(file);
  if (hit?.mtimeMs === mtimeMs) return hit.data as WikiCacheFile<T>;
  const data = JSON.parse(readFileSync(file, "utf8")) as WikiCacheFile<T>;
  cache.set(file, { mtimeMs, data });
  return data;
}
