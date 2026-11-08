/**
 * 陣容預測的純邏輯：列舉候選陣容、挑三組互相不同的、把新一輪結果對齊到畫面上的格子。
 * 一組陣容的分數是各路線分數相加，再加上五隻之間的搭配；機率一樣用條件邏輯斯迴歸（`choice-model.ts`）。
 */
import type { Role } from "@/lib/domain/esports";
import type { PhaseParams } from "./choice-model";
import { ROLES } from "./next-pick";

/** 前 4 個是每條路線一個值、相加而成；後 3 個要五隻到齊才算得出來。 */
export const COMP_FEATURES = [
  "pool",
  "habit",
  "meta",
  "roleFit",
  "synergy",
  "combo",
  "response",
] as const;
export const SLOT_FEATURE_COUNT = 4;

export type CompRoles = Record<Role, string>;

export interface SlotCandidate {
  championId: string;
  /** 長度 SLOT_FEATURE_COUNT 的因素分數。 */
  x: readonly number[];
}

export interface CompCandidate {
  roles: CompRoles;
  /** 五隻英雄排序後的識別：同樣五隻只留一種路線分配。 */
  key: string;
  /** 只看路線分數的效用（用來篩候選）。 */
  utility: number;
  slotSum: number[];
}

export const compKey = (champions: readonly string[]) => [...champions].sort().join(",");

const slotUtility = (x: readonly number[], p: PhaseParams) => {
  let u = 0;
  for (let k = 0; k < SLOT_FEATURE_COUNT; k++) u += (x[k] * p.weights[k]) / (p.sd[k] || 1);
  return u;
};

/**
 * 列舉候選：已選英雄先找最可能的幾種路線分配（彈性英雄不會被綁死在一條路），
 * 其餘路線各取前 `perRole` 名展開，依路線效用留前 `beam` 組。
 */
export function enumerateComps(
  slots: Readonly<Record<Role, ReadonlyMap<string, SlotCandidate>>>,
  locked: readonly string[],
  params: PhaseParams,
  options: { perRole?: number; beam?: number; assignments?: number } = {},
): CompCandidate[] {
  const { perRole = 8, beam = 400, assignments = 6 } = options;
  const lockedSet = new Set(locked);
  const assigned: Array<{ cur: Partial<CompRoles>; u: number }> = [];
  const walkLocked = (i: number, cur: Partial<CompRoles>, u: number) => {
    if (i === locked.length) {
      assigned.push({ cur: { ...cur }, u });
      return;
    }
    for (const role of ROLES) {
      if (cur[role]) continue;
      const slot = slots[role].get(locked[i]);
      if (!slot) continue;
      cur[role] = locked[i];
      walkLocked(i + 1, cur, u + slotUtility(slot.x, params));
      delete cur[role];
    }
  };
  walkLocked(0, {}, 0);
  assigned.sort((a, b) => b.u - a.u);

  const top = Object.fromEntries(
    ROLES.map((role) => [
      role,
      [...slots[role].values()]
        .filter((c) => !lockedSet.has(c.championId))
        .map((c) => ({ c, u: slotUtility(c.x, params) }))
        .sort((a, b) => b.u - a.u || a.c.championId.localeCompare(b.c.championId))
        .slice(0, perRole),
    ]),
  ) as Record<Role, Array<{ c: SlotCandidate; u: number }>>;

  const best = new Map<string, CompCandidate>();
  for (const { cur, u } of assigned.slice(0, assignments)) {
    const open = ROLES.filter((r) => !cur[r]);
    const walk = (i: number, roles: Partial<CompRoles>, used: Set<string>, sum: number) => {
      if (i === open.length) {
        const key = compKey(Object.values(roles) as string[]);
        const had = best.get(key);
        if (!had || had.utility < sum) {
          const full = { ...roles } as CompRoles;
          const slotSum = new Array<number>(SLOT_FEATURE_COUNT).fill(0);
          for (const role of ROLES) {
            const x = slots[role].get(full[role])!.x;
            for (let k = 0; k < SLOT_FEATURE_COUNT; k++) slotSum[k] += x[k];
          }
          best.set(key, { roles: full, key, utility: sum, slotSum });
        }
        return;
      }
      const role = open[i];
      for (const { c, u: v } of top[role]) {
        if (used.has(c.championId)) continue;
        roles[role] = c.championId;
        used.add(c.championId);
        walk(i + 1, roles, used, sum + v);
        used.delete(c.championId);
        delete roles[role];
      }
    };
    walk(0, { ...cur }, new Set(locked), u);
  }
  return [...best.values()]
    .sort((a, b) => b.utility - a.utility || a.key.localeCompare(b.key))
    .slice(0, beam);
}

/**
 * 依序挑互相夠不同的陣容：機率最高的幾組常常只差一隻，一猜錯就一起錯。
 * 至少差 2 隻；只剩 1 隻沒選時差 1 隻就算不同。
 */
export function diversifyComps<T extends { key: string }>(
  ranked: readonly T[],
  lockedCount: number,
  limit = 3,
): T[] {
  const need = Math.min(2, 5 - lockedCount);
  const out: T[] = [];
  for (const c of ranked) {
    const ids = c.key.split(",");
    if (
      out.every((o) => {
        const other = new Set(o.key.split(","));
        return ids.filter((id) => !other.has(id)).length >= need;
      })
    )
      out.push(c);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * 這一輪要顯示的陣容：還有可能的照原順序留著（往上遞補），空位依序補下一名，維持三組。
 * 補上的也要和留下的夠不同；真的湊不滿才放寬。
 */
export function reconcileComps<T extends { key: string }>(
  kept: readonly T[],
  ranked: readonly T[],
  lockedCount: number,
  limit = 3,
): T[] {
  const need = Math.min(2, 5 - lockedCount);
  const out = [...kept];
  const differs = (c: T) => {
    const ids = c.key.split(",");
    return out.every((o) => {
      const other = new Set(o.key.split(","));
      return ids.filter((id) => !other.has(id)).length >= need;
    });
  };
  for (const c of ranked) {
    if (out.length >= limit) break;
    if (differs(c)) out.push(c);
  }
  for (const c of ranked) {
    if (out.length >= limit) break;
    if (!out.some((o) => o.key === c.key)) out.push(c);
  }
  return out;
}
