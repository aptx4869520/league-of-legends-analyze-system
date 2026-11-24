/**
 * LoL Wiki 英雄資料（Meraki，F-06，ADR-022）：子職業、定位、上市日期、價格、能力評分與技能分級數值。
 * 技能數值是否可信由 lib/catalog/champion-wiki.ts 逐技能比對冷卻與消耗決定。
 */
import type { WikiChampion, WikiItemsMeta } from "@/lib/domain/catalog";
import { fetchMerakiChampions, MERAKI_CHAMPIONS_URL } from "@/server/providers/meraki/client";
import { readWikiCache, wikiCachePath, writeWikiCache } from "./wiki-cache";

export async function syncWikiChampions(
  options: { fetchImpl?: typeof fetch; file?: string; now?: () => Date } = {},
): Promise<{ count: number; meta: WikiItemsMeta }> {
  const { items, lastModified } = await fetchMerakiChampions(options.fetchImpl);
  const meta = writeWikiCache(options.file ?? wikiCachePath("champions"), items, {
    sourceUrl: MERAKI_CHAMPIONS_URL,
    lastModified,
    fetchedAt: options.now?.() ?? new Date(),
  });
  return { count: items.length, meta };
}

export interface WikiChampions {
  meta: WikiItemsMeta;
  /** 依 Data Dragon 數字 key。 */
  byId: Record<string, WikiChampion>;
}

/** 尚未同步時回傳 null。 */
export function loadWikiChampions(file?: string): WikiChampions | null {
  const data = readWikiCache<WikiChampion>(file ?? wikiCachePath("champions"));
  if (!data) return null;
  const { sourceUrl, fetchedAt, lastModified } = data.meta;
  return {
    meta: { sourceUrl, fetchedAt, lastModified },
    byId: Object.fromEntries(data.items.map((c) => [c.id, c])),
  };
}
