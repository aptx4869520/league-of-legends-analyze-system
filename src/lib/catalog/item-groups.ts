/**
 * 裝備頁的分組與說明拆解（參考 LoL Wiki 的品質等級與懸停資訊卡）。純函式，不碰資料庫。
 * Data Dragon 沒有「等級」欄位，以合成關係推定：無材料且可再合成＝基礎、有材料且可再合成＝史詩、
 * 有材料且不能再合成＝傳說；鞋子、消耗品、飾品優先依標籤歸類。
 */
import type { Item } from "@/lib/domain/catalog";

/** 召喚峽谷的地圖編號（Data Dragon maps）。 */
export const SUMMONERS_RIFT = "11";
/**
 * 16.x 新出現、未列在 map.json 的地圖代碼，實際的峽谷商店物品都有它（2026-11-03 實測 16.21.1：418 件）。
 * ARAM 專屬物品（保衛者系列、帽帽果汁）被誤標成 11，但沒有 453；15.x／16.1 的資料沒有這個代碼。
 */
export const RIFT_SHOP_MAP = "453";

/** 這批資料判斷峽谷商店需要的地圖：有任何物品標 453 時要求 11＋453，否則只要求 11（舊版本相容）。 */
export function riftShopMaps(items: readonly Item[]): string[] {
  return items.some((i) => i.maps.includes(RIFT_SHOP_MAP))
    ? [SUMMONERS_RIFT, RIFT_SHOP_MAP]
    : [SUMMONERS_RIFT];
}

/**
 * 召喚峽谷可購買的正規裝備。編號超過 4 位數的是其他模式的變體（例如 32xxxx、66xxxx 競技場裝備），
 * Data Dragon 仍把它們標成召喚峽谷，需排除（2026-11-03 實測）。maps 由 riftShopMaps 決定。
 */
export function isRiftItem(item: Item, maps: readonly string[] = [SUMMONERS_RIFT]): boolean {
  return (
    item.gold.purchasable &&
    maps.every((m) => item.maps.includes(m)) &&
    item.name.trim() !== "" &&
    item.id.length <= 4
  );
}

/** 峽谷商店的裝備清單（同名只留一件）；ARAM、競技場等其他模式的物品不載入。 */
export function riftShopItems(items: readonly Item[]): Item[] {
  const maps = riftShopMaps(items);
  return uniqueByName(items.filter((i) => isRiftItem(i, maps)));
}

/**
 * 同名裝備只留一件：Data Dragon 會為其他模式另列帶前綴的編號（例如 3003 與 323003「大天使之杖」，
 * 2026-11-03 實測），兩者都標了召喚峽谷。保留編號最短、數值最小的那件。
 */
export function uniqueByName(items: readonly Item[]): Item[] {
  const best = new Map<string, Item>();
  for (const item of items) {
    const current = best.get(item.name);
    const better =
      !current ||
      item.id.length < current.id.length ||
      (item.id.length === current.id.length && Number(item.id) < Number(current.id));
    if (better) best.set(item.name, item);
  }
  return items.filter((i) => best.get(i.name) === i);
}

export const ITEM_TIERS = [
  "starter",
  "basic",
  "epic",
  "legendary",
  "boots",
  "consumable",
  "trinket",
] as const;
export type ItemTier = (typeof ITEM_TIERS)[number];

export const ITEM_TIER_LABELS: Record<ItemTier, string> = {
  starter: "起始",
  basic: "基礎",
  epic: "史詩",
  legendary: "傳說",
  boots: "鞋子",
  consumable: "消耗品",
  trinket: "飾品",
};

/**
 * 裝備等級的分級顏色（使用者 2026-11-12）：沿用站內關鍵字色，接近遊戲稀有度配色——
 * 傳說金、史詩紫、基礎灰；鞋子跑速色、起始治療綠、消耗品魔力藍、飾品關鍵字色。
 */
export const ITEM_TIER_TONE: Record<ItemTier, string> = {
  legendary: "text-kw-gold",
  epic: "text-kw-magic",
  basic: "text-muted",
  boots: "text-kw-speed",
  starter: "text-kw-heal",
  consumable: "text-kw-mana",
  trinket: "text-kw-keyword",
};

/** 篩選列等級小標的英文標籤（官方 Wiki 與 Riot 改版說明的等級用語，使用者 2026-11-06）；物品頁標頭等閱讀內容仍用 ITEM_TIER_LABELS。 */
export const ITEM_TIER_LABELS_EN: Record<ItemTier, string> = {
  starter: "Starter",
  basic: "Basic",
  epic: "Epic",
  legendary: "Legendary",
  boots: "Boots",
  consumable: "Consumable",
  trinket: "Trinket",
};

export function itemTier(item: Item): ItemTier {
  if (item.tags.includes("Trinket")) return "trinket";
  if (item.tags.includes("Consumable")) return "consumable";
  if (item.tags.includes("Boots")) return "boots";
  const hasFrom = item.from.length > 0;
  const hasInto = item.into.length > 0;
  if (!hasFrom && !hasInto) return "starter";
  if (!hasFrom) return "basic";
  if (hasInto) return "epic";
  return "legendary";
}

/** 屬性分類：一個分類可對應多個 Data Dragon 標籤（同義或舊名）。 */
/**
 * label：要閱讀的中文名稱；en：篩選列按鈕的英文標籤（UI_DESIGN 第 36 條，使用者 2026-11-06）。
 * en 依官方用語不自譯：Data Dragon en_US language.json 的標籤名（Damage、Movement 等）；
 * 語系檔沒有的用英文物品資料的屬性名（Ability Haste）與官方 Wiki 的商店分類（Vision & Trinkets）。
 */
export const ITEM_CATEGORIES = [
  { key: "damage", label: "攻擊力", en: "Damage", tags: ["Damage"] },
  { key: "crit", label: "暴擊", en: "Critical Strike", tags: ["CriticalStrike"] },
  { key: "attackSpeed", label: "攻擊速度", en: "Attack Speed", tags: ["AttackSpeed"] },
  { key: "armorPen", label: "物理穿透", en: "Armor Penetration", tags: ["ArmorPenetration"] },
  { key: "ap", label: "法術強度", en: "Ability Power", tags: ["SpellDamage"] },
  { key: "magicPen", label: "魔法穿透", en: "Magic Penetration", tags: ["MagicPenetration"] },
  {
    key: "haste",
    label: "技能急速",
    en: "Ability Haste",
    tags: ["AbilityHaste", "CooldownReduction"],
  },
  { key: "mana", label: "魔力", en: "Mana", tags: ["Mana", "ManaRegen"] },
  { key: "health", label: "生命", en: "Health", tags: ["Health", "HealthRegen"] },
  { key: "armor", label: "物理防禦", en: "Armor", tags: ["Armor"] },
  { key: "mr", label: "魔法防禦", en: "Magic Resist", tags: ["SpellBlock", "MagicResist"] },
  { key: "lifesteal", label: "吸血", en: "Life Steal", tags: ["LifeSteal", "SpellVamp"] },
  { key: "movement", label: "移動速度", en: "Movement", tags: ["NonbootsMovement", "Boots"] },
  { key: "vision", label: "視野", en: "Vision & Trinkets", tags: ["Vision", "Trinket"] },
] as const;
export type ItemCategoryKey = (typeof ITEM_CATEGORIES)[number]["key"];

export function inCategory(item: Item, key: ItemCategoryKey): boolean {
  const category = ITEM_CATEGORIES.find((c) => c.key === key);
  return !!category && category.tags.some((t) => item.tags.includes(t));
}

/**
 * 裝備屬性名稱（Data Dragon 中文說明解析出的名稱）→ 英文職業用語（使用者 2026-11-12：改成英文；UI_DESIGN 第 41 條）。
 * 中文全名放懸停；沒收錄的名稱維持中文。
 */
export const ITEM_STAT_EN: Record<string, string> = {
  物理攻擊: "AD",
  魔法攻擊: "AP",
  技能加速: "AH",
  攻擊速度: "AS",
  生命: "HP",
  物理防禦: "Armor",
  魔法防禦: "MR",
  跑速: "MS",
  物理致命: "Lethality",
  物理穿透: "Armor Pen",
  魔法穿透: "Magic Pen",
  韌性: "Tenacity",
  暴擊率: "Crit",
  暴擊傷害: "Crit Dmg",
  魔力: "Mana",
  基礎魔力回復: "Base Mana Regen",
  基礎生命回復: "Base HP Regen",
  治療及護盾強度: "Heal & Shield Power",
  普攻吸血: "Life Steal",
  全能吸血: "Omnivamp",
};
