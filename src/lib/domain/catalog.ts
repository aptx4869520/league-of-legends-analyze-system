/** 英雄／道具的正規化型別（與資料來源格式無關，ADR-003）。 */
export interface Ability {
  /** 技能鍵：P（被動）、Q、W、E、R。 */
  key: "P" | "Q" | "W" | "E" | "R";
  name: string;
  description: string;
  cooldown: string | null;
  cost: string | null;
  image: string;
}

export interface Champion {
  /** 穩定 ID：Data Dragon 數字 key（例如 "103"）。 */
  id: string;
  /** 網址用代稱（例如 "Ahri"）。 */
  slug: string;
  version: string;
  locale: string;
  name: string;
  /** 官方全名，只在英雄個人頁顯示；`name` 是站內用的短名。 */
  fullName?: string;
  title: string;
  tags: string[];
  stats: Record<string, number>;
  abilities: Ability[];
  image: string;
}

export interface Item {
  /** 穩定 ID：Data Dragon 道具 ID（例如 "3031"）。 */
  id: string;
  version: string;
  locale: string;
  name: string;
  /** Data Dragon 原始說明（含 <stats>、<passive> 等語意標記；舊資料可能是純文字）。用 parseItemText 解析。 */
  description: string;
  plaintext: string;
  gold: { base: number; total: number; sell: number; purchasable: boolean };
  stats: Record<string, number>;
  tags: string[];
  from: string[];
  into: string[];
  maps: string[];
  image: string;
}

export interface PatchInfo {
  version: string;
  locale: string;
  fetchedAt: string;
  isActive: boolean;
}

/**
 * LoL Wiki 裝備效果（經 Meraki Analytics 的英文 JSON，F-06）：補 Data Dragon 繁中說明缺少的係數。
 * 資料可能落後目前版本，只在價格與屬性都與 Data Dragon 一致時顯示（見 lib/catalog/wiki-text.ts）。
 */
export interface WikiItem {
  id: string;
  name: string;
  priceTotal: number;
  /** Meraki 屬性：每項有 flat／percent（攻速、暴擊率為 percent，例如 25 代表 25%）。 */
  stats: Record<string, { flat: number; percent: number }>;
  /** 效果原文（含 Wiki 模板，例如 {{as|40% AD}}）；被動在前、主動在後，各自維持原順序。 */
  effects: Array<{ kind: "passive" | "active"; name: string; text: string }>;
}

export interface WikiItemsMeta {
  sourceUrl: string;
  /** 本機下載時間（ISO）。 */
  fetchedAt: string;
  /** 來源檔案的 Last-Modified（ISO），代表資料新舊。 */
  lastModified: string | null;
}

/** Wiki 技能分級數值的一項（例如 Magic Damage：40/65/90/115/140 ＋ 50% AP）。 */
export interface WikiLeveling {
  attribute: string;
  modifiers: Array<{ values: number[]; unit: string }>;
}

export interface WikiAbility {
  name: string;
  /** 各等級冷卻／消耗；沒有則為 null。 */
  cooldown: number[] | null;
  cost: number[] | null;
  leveling: WikiLeveling[];
}

/**
 * LoL Wiki 英雄資料（經 Meraki，F-06）。資料可能落後目前版本：
 * 靜態欄位（上市日期、子職業）直接顯示並標來源；技能數值只在冷卻與消耗都與 Data Dragon 一致時顯示。
 */
export interface WikiChampion {
  /** Data Dragon 數字 key（例如 "103"）。 */
  id: string;
  key: string;
  roles: string[];
  positions: string[];
  resource: string;
  attackType: string;
  adaptiveType: string;
  releaseDate: string | null;
  price: { blueEssence: number; rp: number } | null;
  ratings: {
    damage: number;
    toughness: number;
    control: number;
    mobility: number;
    utility: number;
    difficulty: number;
  } | null;
  /** 攻擊力每級成長（Data Dragon 16.x 起此欄全為 0，以此補）。 */
  attackDamagePerLevel: number | null;
  /** 只取各技能的第一種形態（變身英雄的第二形態不列）。 */
  abilities: Partial<Record<"P" | "Q" | "W" | "E" | "R", WikiAbility>>;
}
