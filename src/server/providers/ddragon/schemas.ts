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
      name: z.string().min(1),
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
      image,
    }),
  ),
});

export const versionsSchema = z.array(z.string().regex(/^\d+\.\d+\.\d+$/)).min(1);

export type ChampionFullResponse = z.infer<typeof championFullSchema>;
export type ItemResponse = z.infer<typeof itemSchema>;
