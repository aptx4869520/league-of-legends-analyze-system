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
