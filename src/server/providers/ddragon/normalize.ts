import type { Ability, Champion, Item } from "@/lib/domain/catalog";
import type { ChampionFullResponse, ItemResponse } from "./schemas";

const SPELL_KEYS = ["Q", "W", "E", "R"] as const;

/** 把 Data Dragon 的 HTML 風格標記轉為純文字（保留換行）。 */
export function stripMarkup(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeChampions(res: ChampionFullResponse, locale: string): Champion[] {
  return Object.values(res.data)
    .map((c): Champion => {
      const abilities: Ability[] = [
        {
          key: "P",
          name: c.passive.name,
          description: stripMarkup(c.passive.description),
          cooldown: null,
          cost: null,
          image: c.passive.image.full,
        },
        ...c.spells.map((s, i) => ({
          key: SPELL_KEYS[i],
          name: s.name,
          description: stripMarkup(s.description),
          cooldown: s.cooldownBurn && s.cooldownBurn !== "0" ? s.cooldownBurn : null,
          cost: s.costBurn && s.costBurn !== "0" ? s.costBurn : null,
          image: s.image.full,
        })),
      ];
      return {
        id: c.key,
        slug: c.id,
        version: res.version,
        locale,
        name: c.name,
        title: c.title,
        tags: c.tags,
        stats: c.stats,
        abilities,
        image: c.image.full,
      };
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

export function normalizeItems(res: ItemResponse, locale: string): Item[] {
  return (
    Object.entries(res.data)
      // hideFromAll：不出現在任何商店的轉換物品（例如 2421 破碎的護腕，2026-11-03 實測），不收錄。
      .filter(([, it]) => it.name.trim() !== "" && !it.hideFromAll)
      .map(([id, it]): Item => ({
        id,
        version: res.version,
        locale,
        name: it.name,
        // 保留原始語意標記，顯示時由 parseItemText 拆解上色（I-20）。
        description: it.description,
        plaintext: it.plaintext ?? "",
        gold: it.gold,
        stats: it.stats ?? {},
        tags: it.tags ?? [],
        from: it.from ?? [],
        into: it.into ?? [],
        maps: Object.entries(it.maps ?? {})
          .filter(([, enabled]) => enabled)
          .map(([map]) => map),
        image: it.image.full,
      }))
      .sort((a, b) => Number(a.id) - Number(b.id))
  );
}
