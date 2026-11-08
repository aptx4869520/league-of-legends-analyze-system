import { z } from "zod";

/** Data Dragon 回應的最小驗證 schema；只要求本專案使用的欄位，其餘忽略。 */
const image = z.object({ full: z.string().min(1) });

const spell = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  cooldownBurn: z.string().optional(),
  costBurn: z.string().optional(),
  image,
});

export const championFullSchema = z.object({
  version: z.string(),
  data: z.record(
    z.string(),
    z.object({
      id: z.string().min(1),
      key: z.string().regex(/^\d+$/),
      name: z.string().min(1),
      title: z.string(),
      tags: z.array(z.string()),
      image,
      stats: z.record(z.string(), z.number()),
      passive: z.object({ name: z.string(), description: z.string(), image }),
      spells: z.array(spell).length(4),
    }),
  ),
});

export const itemSchema = z.object({
  version: z.string(),
  data: z.record(
    z.string().regex(/^\d+$/),
    z.object({
      // 實測有名稱為空字串的佔位道具（例如 772140）；正規化時略過，不在此擋整份資料。
      name: z.string(),
      description: z.string(),
      plaintext: z.string().optional(),
      gold: z.object({
        base: z.number(),
        total: z.number(),
        sell: z.number(),
        purchasable: z.boolean(),
      }),
      tags: z.array(z.string()).optional(),
      stats: z.record(z.string(), z.number()).optional(),
      from: z.array(z.string()).optional(),
      into: z.array(z.string()).optional(),
      maps: z.record(z.string(), z.boolean()).optional(),
      hideFromAll: z.boolean().optional(),
      image,
    }),
  ),
});

/**
 * 版本清單：尾端含舊格式項目（例如 "lolpatch_7.20"，2026-11-03 實測 502 筆中有 98 筆），
 * 先過濾只留「數字.數字.數字」，至少要剩一筆；整份格式不對時仍會失敗。
 */
export const versionsSchema = z
  .array(z.string())
  .transform((list) => list.filter((v) => /^\d+\.\d+\.\d+$/.test(v)))
  .pipe(z.array(z.string()).min(1));

export type ChampionFullResponse = z.infer<typeof championFullSchema>;
export type ItemResponse = z.infer<typeof itemSchema>;
