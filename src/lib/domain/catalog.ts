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
  /** 已移除標記的純文字說明。 */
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
