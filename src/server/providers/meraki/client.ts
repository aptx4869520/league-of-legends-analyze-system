/**
 * Meraki Analytics 裝備資料（LoL Wiki 內容的英文 JSON，F-06，ADR-020 個人非商用）。
 * 只負責取得、驗證與正規化，不寫資料庫或檔案（A-02）；快取由 service 處理。
 * 2026-11-03 實測：檔案 Last-Modified 為 2026-02-11，落後目前版本，呼叫端必須做一致性檢查。
 */
import { z } from "zod";
import type { WikiAbility, WikiChampion, WikiItem } from "@/lib/domain/catalog";

export const MERAKI_ITEMS_URL =
  "https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/items.json";
/** 英雄資料約 13 MB（含背景故事與造型），正規化後只保留需要的欄位。2026-11-03 實測 Last-Modified 2025-08-01。 */
export const MERAKI_CHAMPIONS_URL =
  "https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/champions.json";

const stat = z.object({ flat: z.number(), percent: z.number() });
const effect = z.object({ name: z.string().nullable(), effects: z.string().nullable() });
const itemSchema = z.object({
  id: z.number(),
  name: z.string(),
  passives: z.array(effect),
  active: z.array(effect),
  stats: z.record(z.string(), stat),
  shop: z.object({ prices: z.object({ total: z.number() }) }),
});
const itemsSchema = z.record(z.string(), itemSchema);

export class MerakiError extends Error {}

export function normalizeMerakiItems(raw: unknown): WikiItem[] {
  const parsed = itemsSchema.safeParse(raw);
  if (!parsed.success) throw new MerakiError(`格式不符：${parsed.error.issues[0]?.message}`);
  return Object.values(parsed.data).map((it) => ({
    id: String(it.id),
    name: it.name,
    priceTotal: it.shop.prices.total,
    stats: Object.fromEntries(
      Object.entries(it.stats).map(([k, v]) => [k, { flat: v.flat, percent: v.percent }]),
    ),
    effects: [
      ...it.passives.map((e) => ({
        kind: "passive" as const,
        name: e.name ?? "",
        text: e.effects ?? "",
      })),
      ...it.active.map((e) => ({
        kind: "active" as const,
        name: e.name ?? "",
        text: e.effects ?? "",
      })),
    ].filter((e) => e.text.trim() !== ""),
  }));
}

/** 下載並正規化；回傳來源檔案的 Last-Modified（ISO），代表資料新舊。 */
async function fetchMeraki<T>(
  url: string,
  normalize: (raw: unknown) => T[],
  fetchImpl: typeof fetch,
): Promise<{ items: T[]; lastModified: string | null }> {
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
  } catch (error) {
    throw new MerakiError(`連線失敗：${error instanceof Error ? error.message : String(error)}`);
  }
  if (!res.ok) throw new MerakiError(`HTTP ${res.status}`);
  const header = res.headers.get("last-modified");
  const lastModified =
    header && !Number.isNaN(Date.parse(header)) ? new Date(header).toISOString() : null;
  return { items: normalize(await res.json()), lastModified };
}

export function fetchMerakiItems(fetchImpl: typeof fetch = fetch) {
  return fetchMeraki(MERAKI_ITEMS_URL, normalizeMerakiItems, fetchImpl);
}

export function fetchMerakiChampions(fetchImpl: typeof fetch = fetch) {
  return fetchMeraki(MERAKI_CHAMPIONS_URL, normalizeMerakiChampions, fetchImpl);
}

const modifier = z.object({ values: z.array(z.number()), units: z.array(z.string()) });
const valueBlock = z
  .object({ modifiers: z.array(modifier) })
  .nullable()
  .optional();
const abilitySchema = z.object({
  name: z.string(),
  cooldown: valueBlock,
  cost: valueBlock,
  effects: z.array(
    z.object({
      leveling: z.array(z.object({ attribute: z.string(), modifiers: z.array(modifier) })),
    }),
  ),
});
const championSchema = z.object({
  id: z.number(),
  key: z.string(),
  roles: z.array(z.string()),
  positions: z.array(z.string()),
  resource: z.string(),
  attackType: z.string(),
  adaptiveType: z.string(),
  releaseDate: z.string().nullable().optional(),
  price: z.object({ blueEssence: z.number(), rp: z.number() }).nullable().optional(),
  attributeRatings: z
    .object({
      damage: z.number(),
      toughness: z.number(),
      control: z.number(),
      mobility: z.number(),
      utility: z.number(),
      difficulty: z.number(),
    })
    .nullable()
    .optional(),
  stats: z.object({ attackDamage: z.object({ perLevel: z.number() }) }),
  abilities: z.record(z.string(), z.array(abilitySchema)),
});
const championsSchema = z.record(z.string(), championSchema);

/** 冷卻／消耗只取第一組 modifier 的數值（其餘為額外條件，例如每層消耗）。 */
function firstValues(block: z.infer<typeof valueBlock>): number[] | null {
  const values = block?.modifiers[0]?.values;
  return values && values.length > 0 ? values : null;
}

export function normalizeMerakiChampions(raw: unknown): WikiChampion[] {
  const parsed = championsSchema.safeParse(raw);
  if (!parsed.success) throw new MerakiError(`格式不符：${parsed.error.issues[0]?.message}`);
  return Object.values(parsed.data).map((c) => {
    const abilities: WikiChampion["abilities"] = {};
    for (const key of ["P", "Q", "W", "E", "R"] as const) {
      const first = c.abilities[key]?.[0];
      if (!first) continue;
      const ability: WikiAbility = {
        name: first.name,
        cooldown: firstValues(first.cooldown),
        cost: firstValues(first.cost),
        leveling: first.effects.flatMap((e) =>
          e.leveling.map((l) => ({
            attribute: l.attribute,
            modifiers: l.modifiers.map((m) => ({ values: m.values, unit: m.units[0] ?? "" })),
          })),
        ),
      };
      abilities[key] = ability;
    }
    return {
      id: String(c.id),
      key: c.key,
      roles: c.roles,
      positions: c.positions,
      resource: c.resource,
      attackType: c.attackType,
      adaptiveType: c.adaptiveType,
      releaseDate: c.releaseDate ?? null,
      price: c.price ? { blueEssence: c.price.blueEssence, rp: c.price.rp } : null,
      ratings: c.attributeRatings ?? null,
      attackDamagePerLevel: c.stats.attackDamage.perLevel,
      abilities,
    };
  });
}
