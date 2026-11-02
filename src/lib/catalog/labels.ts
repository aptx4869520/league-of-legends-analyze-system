export const CHAMPION_TAG_LABELS: Record<string, string> = {
  Assassin: "刺客",
  Fighter: "鬥士",
  Mage: "法師",
  Marksman: "射手",
  Support: "輔助",
  Tank: "坦克",
};

export const CHAMPION_STAT_LABELS: Array<[string, string]> = [
  ["hp", "生命"],
  ["hpperlevel", "每級生命"],
  ["mp", "魔力"],
  ["attackdamage", "攻擊力"],
  ["attackdamageperlevel", "每級攻擊力"],
  ["attackspeed", "攻擊速度"],
  ["armor", "物理防禦"],
  ["spellblock", "魔法防禦"],
  ["movespeed", "移動速度"],
  ["attackrange", "攻擊距離"],
  ["hpregen", "生命回復"],
];

export const ITEM_STAT_LABELS: Record<string, string> = {
  FlatPhysicalDamageMod: "攻擊力",
  FlatMagicDamageMod: "魔法攻擊",
  FlatHPPoolMod: "生命",
  FlatMPPoolMod: "魔力",
  FlatArmorMod: "物理防禦",
  FlatSpellBlockMod: "魔法防禦",
  FlatMovementSpeed: "移動速度",
  PercentMovementSpeedMod: "移動速度 %",
  PercentAttackSpeedMod: "攻擊速度",
  FlatCritChanceMod: "暴擊率",
  PercentLifeStealMod: "生命竊取",
};

export const ITEM_TAG_LABELS: Record<string, string> = {
  Boots: "鞋子",
  Damage: "攻擊",
  AttackSpeed: "攻速",
  CriticalStrike: "暴擊",
  Health: "生命",
  Lane: "對線",
  SpellDamage: "法術",
  Armor: "物理防禦",
  SpellBlock: "魔法防禦",
};

/** 百分比型數值（0.25）顯示為 25%。 */
export function formatItemStat(key: string, value: number): string {
  const isPercent = key.startsWith("Percent") || key === "FlatCritChanceMod";
  return isPercent ? `${Math.round(value * 100)}%` : String(value);
}
