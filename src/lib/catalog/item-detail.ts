/**
 * 裝備詳細頁的目錄衍生資料（參考 LoL Wiki 裝備頁的 Recipe、Cost Analysis、Similar items）。純函式。
 * 屬性價格不寫死：從「只有單一屬性」的基礎裝備自動推算每點價格（同屬性取總價最低者，
 * 例如長劍 350 金／10 物理攻擊＝35 金），版本調整價格時會跟著變。
 */
import type { Item } from "@/lib/domain/catalog";
import { itemTier } from "./item-groups";
import { parseItemText } from "./item-text";

export interface RecipeNode {
  item: Item;
  children: RecipeNode[];
}

/** 合成樹（遞迴展開材料；深度上限防止資料循環）。 */
export function recipeTree(item: Item, catalog: Map<string, Item>, depth = 0): RecipeNode {
  return {
    item,
    children:
      depth >= 5
        ? []
        : item.from
            .map((id) => catalog.get(id))
            .filter((i): i is Item => !!i)
            .map((i) => recipeTree(i, catalog, depth + 1)),
  };
}

/** 屬性行 → 名稱與數值（「45 物理攻擊」「15% 暴擊率」）。無法解析時回傳 null。 */
export function parseStatLine(
  line: string,
): { label: string; amount: number; percent: boolean } | null {
  const m = line.match(/^([+-]?\d+(?:\.\d+)?)(%?)\s*(.+)$/);
  return m ? { label: m[3].trim(), amount: Number(m[1]), percent: m[2] === "%" } : null;
}

export interface StatPrice {
  label: string;
  /** 每點（或每 1%）金幣。 */
  gold: number;
  /** 推算依據的基礎裝備。 */
  source: Item;
}

/** 從單一屬性的基礎裝備推算每點價格；同屬性取總價最低的裝備（最接近「最小單位」）。 */
export function statPrices(items: readonly Item[]): Map<string, StatPrice> {
  const prices = new Map<string, StatPrice>();
  for (const item of items) {
    const tier = itemTier(item);
    if (tier !== "basic" && !(tier === "boots" && item.from.length === 0)) continue;
    const stats = parseItemText(item.description).stats.map(parseStatLine);
    if (stats.length !== 1 || !stats[0] || stats[0].amount <= 0) continue;
    const { label, amount } = stats[0];
    const current = prices.get(label);
    if (!current || item.gold.total < current.source.gold.total)
      prices.set(label, { label, gold: item.gold.total / amount, source: item });
  }
  return prices;
}

export interface GoldValue {
  lines: Array<{ label: string; amount: number; percent: boolean; value: number | null }>;
  /** 可估價屬性的總值。 */
  total: number;
  /** 總值／售價；沒有可估價屬性時為 null。 */
  efficiency: number | null;
  /** 無法估價的屬性名稱（沒有單一屬性的基礎裝備可參考）。 */
  unpriced: string[];
}

export function goldValue(item: Item, prices: Map<string, StatPrice>): GoldValue {
  const lines = parseItemText(item.description)
    .stats.map(parseStatLine)
    .filter((l): l is NonNullable<typeof l> => !!l)
    .map((l) => {
      const p = prices.get(l.label);
      return { ...l, value: p ? p.gold * l.amount : null };
    });
  const priced = lines.filter((l) => l.value !== null);
  const total = priced.reduce((sum, l) => sum + l.value!, 0);
  return {
    lines,
    total,
    efficiency: priced.length > 0 && item.gold.total > 0 ? total / item.gold.total : null,
    unpriced: lines.filter((l) => l.value === null).map((l) => l.label),
  };
}

/**
 * 類似裝備：同等級、屬性種類重疊最多（Jaccard 相似度），同分時價格越接近越前面。
 * Wiki 的 Similar items 為人工挑選，這裡是依屬性自動推算。
 */
export function similarItems(item: Item, items: readonly Item[], n = 6): Item[] {
  const labelsOf = (i: Item) =>
    new Set(
      parseItemText(i.description)
        .stats.map(parseStatLine)
        .filter((l): l is NonNullable<typeof l> => !!l)
        .map((l) => l.label),
    );
  const mine = labelsOf(item);
  if (mine.size === 0) return [];
  const tier = itemTier(item);
  return items
    .filter((i) => i.id !== item.id && itemTier(i) === tier)
    .map((i) => {
      const other = labelsOf(i);
      const shared = [...mine].filter((l) => other.has(l)).length;
      const union = new Set([...mine, ...other]).size;
      return { i, score: union > 0 ? shared / union : 0 };
    })
    .filter((s) => s.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Math.abs(a.i.gold.total - item.gold.total) - Math.abs(b.i.gold.total - item.gold.total),
    )
    .slice(0, n)
    .map((s) => s.i);
}

/** 屬性分類（裝備頁的屬性占比角圖）。順序即角圖頂點順序。 */
export const STAT_CATEGORIES = [
  { key: "physical", label: "物理", match: ["物理攻擊", "物理致命", "物理穿透"] },
  { key: "magic", label: "魔法", match: ["魔法攻擊", "魔法穿透"] },
  { key: "tank", label: "坦度", match: ["生命", "物理防禦", "魔法防禦", "韌性"] },
  { key: "attackSpeed", label: "攻速暴擊", match: ["攻擊速度", "暴擊率", "暴擊傷害"] },
  { key: "haste", label: "急速跑速", match: ["技能加速", "跑速"] },
  {
    key: "sustain",
    label: "續航",
    match: ["魔力", "基礎魔力回復", "基礎生命回復", "治療及護盾強度", "普攻吸血", "全能吸血"],
  },
] as const;

export type StatCategoryKey = (typeof STAT_CATEGORIES)[number]["key"];

/**
 * 各分類占此裝備屬性的比例：以金幣價值加權（可計價時），
 * 完全無法計價時改以屬性行數平均分配。名稱需完全相符，避免「生命」吃到「基礎生命回復」。
 */
export function statCategoryShare(
  value: GoldValue,
): Array<{ key: StatCategoryKey; label: string; share: number; labels: string[] }> {
  const byValue = value.total > 0;
  const sums = STAT_CATEGORIES.map((c) => {
    const lines = value.lines.filter((l) => (c.match as readonly string[]).includes(l.label));
    return {
      key: c.key,
      label: c.label,
      weight: lines.reduce((s, l) => s + (byValue ? (l.value ?? 0) : 1), 0),
      labels: lines.map((l) => l.label),
    };
  });
  const total = sums.reduce((s, c) => s + c.weight, 0);
  return sums.map(({ weight, ...c }) => ({ ...c, share: total > 0 ? weight / total : 0 }));
}
