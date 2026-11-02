import { z } from "zod";

/** Tier 表（UI_DESIGN §5.3、ARCHITECTURE TierList）。使用者資料，dataMode 為 manual。 */
export const TIER_COLORS = [
  "#f0565c",
  "#f0a742",
  "#e8d44d",
  "#3ecf8e",
  "#4a8cff",
  "#a78bfa",
  "#8b8b93",
] as const;

export const tierSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(12),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  championIds: z.array(z.string().regex(/^\d+$/)),
});

export const tierListSchema = z
  .object({
    id: z.string().min(1).max(60),
    name: z.string().trim().min(1).max(40),
    filters: z.object({ version: z.string().nullable() }),
    tiers: z.array(tierSchema).min(1).max(20),
    updatedAt: z.string(),
  })
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    list.tiers.forEach((t, i) =>
      t.championIds.forEach((c, j) => {
        if (seen.has(c)) {
          ctx.addIssue({
            code: "custom",
            path: ["tiers", i, "championIds", j],
            message: `英雄 ${c} 重複出現`,
          });
        }
        seen.add(c);
      }),
    );
    if (new Set(list.tiers.map((t) => t.id)).size !== list.tiers.length) {
      ctx.addIssue({ code: "custom", path: ["tiers"], message: "Tier id 重複" });
    }
  });

export type Tier = z.infer<typeof tierSchema>;
export type TierList = z.infer<typeof tierListSchema>;

/** 匯出／匯入檔格式（帶版本以便日後變更）。 */
export const tierListFileSchema = z.object({
  format: z.literal("lol-analyze/tier-list"),
  formatVersion: z.literal(1),
  tierList: tierListSchema,
});

const DEFAULT_TIERS: Array<[string, string]> = [
  ["S", TIER_COLORS[0]],
  ["A", TIER_COLORS[1]],
  ["B", TIER_COLORS[2]],
  ["C", TIER_COLORS[3]],
  ["D", TIER_COLORS[4]],
];

export function createTierList(
  id: string,
  name: string,
  version: string | null,
  now: string,
): TierList {
  return {
    id,
    name,
    filters: { version },
    tiers: DEFAULT_TIERS.map(([label, color], i) => ({
      id: `t${i + 1}`,
      label,
      color,
      championIds: [],
    })),
    updatedAt: now,
  };
}

const touch = (list: TierList, tiers: Tier[]): TierList => ({ ...list, tiers });

/** 回傳英雄所在的 tier id；在英雄池時為 null。 */
export function tierOf(list: TierList, championId: string): string | null {
  return list.tiers.find((t) => t.championIds.includes(championId))?.id ?? null;
}

/**
 * 移動英雄到指定 tier（null＝放回英雄池），可指定插入位置。
 * 同一位英雄在整張表中只會出現一次。
 */
export function moveChampion(
  list: TierList,
  championId: string,
  toTierId: string | null,
  index?: number,
): TierList {
  if (toTierId !== null && !list.tiers.some((t) => t.id === toTierId)) return list;
  const tiers = list.tiers.map((t) => ({
    ...t,
    championIds: t.championIds.filter((c) => c !== championId),
  }));
  if (toTierId !== null) {
    const target = tiers.find((t) => t.id === toTierId)!;
    const at =
      index === undefined
        ? target.championIds.length
        : Math.max(0, Math.min(index, target.championIds.length));
    target.championIds.splice(at, 0, championId);
  }
  return touch(list, tiers);
}

export function nextTierId(list: TierList): string {
  const max = Math.max(0, ...list.tiers.map((t) => Number(t.id.replace(/\D/g, "")) || 0));
  return `t${max + 1}`;
}

export function addTier(list: TierList, label = "新 Tier"): TierList {
  if (list.tiers.length >= 20) return list;
  const color = TIER_COLORS[list.tiers.length % TIER_COLORS.length];
  return touch(list, [...list.tiers, { id: nextTierId(list), label, color, championIds: [] }]);
}

/** 刪除 tier；其中英雄回到英雄池。至少保留一個 tier。 */
export function removeTier(list: TierList, tierId: string): TierList {
  if (list.tiers.length <= 1) return list;
  return touch(
    list,
    list.tiers.filter((t) => t.id !== tierId),
  );
}

export function updateTier(
  list: TierList,
  tierId: string,
  patch: Partial<Pick<Tier, "label" | "color">>,
): TierList {
  return touch(
    list,
    list.tiers.map((t) => (t.id === tierId ? { ...t, ...patch } : t)),
  );
}

export function moveTier(list: TierList, tierId: string, delta: -1 | 1): TierList {
  const i = list.tiers.findIndex((t) => t.id === tierId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.tiers.length) return list;
  const tiers = [...list.tiers];
  [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
  return touch(list, tiers);
}

/** 移除目前資料版本中不存在的英雄（例如匯入舊檔）。 */
export function pruneUnknown(
  list: TierList,
  known: Set<string>,
): { list: TierList; removed: string[] } {
  const removed: string[] = [];
  const tiers = list.tiers.map((t) => ({
    ...t,
    championIds: t.championIds.filter((c) => (known.has(c) ? true : (removed.push(c), false))),
  }));
  return { list: touch(list, tiers), removed };
}
