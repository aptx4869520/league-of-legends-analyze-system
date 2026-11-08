/**
 * LoL Wiki 裝備係數（Meraki，F-06，ADR-022）：頁面只取與目前 Data Dragon 版本一致的裝備。
 */
import { wikiConsistent } from "@/lib/catalog/wiki-text";
import type { Item, WikiItem, WikiItemsMeta } from "@/lib/domain/catalog";
import { fetchMerakiItems, MERAKI_ITEMS_URL } from "@/server/providers/meraki/client";
import { readWikiCache, wikiCachePath, writeWikiCache } from "./wiki-cache";

export async function syncWikiItems(
  options: { fetchImpl?: typeof fetch; file?: string; now?: () => Date } = {},
): Promise<{ count: number; meta: WikiItemsMeta }> {
  const { items, lastModified } = await fetchMerakiItems(options.fetchImpl);
  const meta = writeWikiCache(options.file ?? wikiCachePath("items"), items, {
    sourceUrl: MERAKI_ITEMS_URL,
    lastModified,
    fetchedAt: options.now?.() ?? new Date(),
  });
  return { count: items.length, meta };
}

export interface ConsistentWikiItems {
  meta: WikiItemsMeta;
  /** 只含價格與屬性都和目前版本一致的裝備。 */
  byId: Record<string, WikiItem>;
}

/** 尚未同步或沒有任何一致的裝備時回傳 null（UI 不顯示係數，也不提示假資料）。 */
export function consistentWikiItems(items: Item[], file?: string): ConsistentWikiItems | null {
  const data = readWikiCache<WikiItem>(file ?? wikiCachePath("items"));
  if (!data) return null;
  const wiki = new Map(data.items.map((w) => [w.id, w]));
  const byId: Record<string, WikiItem> = {};
  for (const item of items) {
    const w = wiki.get(item.id);
    if (w && wikiConsistent(item, w)) byId[item.id] = w;
  }
  if (Object.keys(byId).length === 0) return null;
  const { sourceUrl, fetchedAt, lastModified } = data.meta;
  return { meta: { sourceUrl, fetchedAt, lastModified }, byId };
}
