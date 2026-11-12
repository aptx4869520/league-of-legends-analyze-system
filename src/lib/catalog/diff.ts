import type { Champion } from "@/lib/domain/catalog";
import { CHAMPION_STAT_LABELS } from "./labels";

/** 兩個 Data Dragon 版本之間的英雄差異（I-05）。只比對 Data Dragon 有的欄位。 */
export interface StatChange {
  key: string;
  label: string;
  from: number | null;
  to: number | null;
}

export interface AbilityChange {
  key: string;
  name: string;
  fields: Array<{ field: "冷卻" | "消耗" | "名稱"; from: string | null; to: string | null }>;
  descriptionChanged: boolean;
}

export interface ChampionDiff {
  stats: StatChange[];
  abilities: AbilityChange[];
}

const LABELS = new Map(CHAMPION_STAT_LABELS);

export function diffChampion(prev: Champion, curr: Champion): ChampionDiff {
  const keys = [...new Set([...Object.keys(prev.stats), ...Object.keys(curr.stats)])];
  const stats = keys
    .filter((k) => prev.stats[k] !== curr.stats[k])
    .map((k) => ({
      key: k,
      label: LABELS.get(k) ?? k,
      from: prev.stats[k] ?? null,
      to: curr.stats[k] ?? null,
    }))
    .sort((a, b) => {
      const order = (k: string) => {
        const i = CHAMPION_STAT_LABELS.findIndex(([x]) => x === k);
        return i < 0 ? 999 : i;
      };
      return order(a.key) - order(b.key);
    });

  const abilities: AbilityChange[] = [];
  for (const a of curr.abilities) {
    const before = prev.abilities.find((x) => x.key === a.key);
    if (!before) continue;
    const fields: AbilityChange["fields"] = [];
    if (before.name !== a.name) fields.push({ field: "名稱", from: before.name, to: a.name });
    if (before.cooldown !== a.cooldown)
      fields.push({ field: "冷卻", from: before.cooldown, to: a.cooldown });
    if (before.cost !== a.cost) fields.push({ field: "消耗", from: before.cost, to: a.cost });
    const descriptionChanged = before.description !== a.description;
    if (fields.length > 0 || descriptionChanged)
      abilities.push({ key: a.key, name: a.name, fields, descriptionChanged });
  }
  return { stats, abilities };
}

export const isEmptyDiff = (d: ChampionDiff) => d.stats.length === 0 && d.abilities.length === 0;

/** 兩個版本之間的裝備差異（使用者 2026-11-12：裝備頁比照英雄頁加改版差異）。只比對 Data Dragon 有的欄位。 */
export interface ItemDiff {
  /** 總價（含合成費）有變才有值。 */
  gold: { from: number; to: number } | null;
  /** 屬性行（例如「45 物理攻擊」）依名稱比對數值；新增或移除的屬性一側為 null。 */
  stats: Array<{ label: string; from: string | null; to: string | null }>;
  recipeChanged: boolean;
  /** 效果說明文字有變（不含屬性行）。 */
  effectsChanged: boolean;
}

/** 「45 物理攻擊」「40% 攻擊速度」→ [名稱, 數值字串]。 */
function splitStat(line: string): [string, string] {
  const m = line.trim().match(/^([+-]?\d+(?:\.\d+)?%?)\s*(.+)$/);
  return m ? [m[2]!.trim(), m[1]!] : [line.trim(), ""];
}

export function diffItem(
  prev: { gold: { total: number }; from: string[]; stats: string[]; effects: string },
  curr: { gold: { total: number }; from: string[]; stats: string[]; effects: string },
): ItemDiff {
  const before = new Map(prev.stats.map(splitStat));
  const after = new Map(curr.stats.map(splitStat));
  const labels = [...new Set([...after.keys(), ...before.keys()])];
  const stats = labels
    .filter((l) => before.get(l) !== after.get(l))
    .map((l) => ({ label: l, from: before.get(l) ?? null, to: after.get(l) ?? null }));
  return {
    gold:
      prev.gold.total !== curr.gold.total ? { from: prev.gold.total, to: curr.gold.total } : null,
    stats,
    recipeChanged: [...prev.from].sort().join() !== [...curr.from].sort().join(),
    effectsChanged: prev.effects !== curr.effects,
  };
}

export const isEmptyItemDiff = (d: ItemDiff) =>
  !d.gold && d.stats.length === 0 && !d.recipeChanged && !d.effectsChanged;
