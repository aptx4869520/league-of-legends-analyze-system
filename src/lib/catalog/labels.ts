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
  ["mpperlevel", "每級魔力"],
  ["mpregen", "魔力回復"],
  ["mpregenperlevel", "每級魔力回復"],
  ["attackdamage", "攻擊力"],
  ["attackdamageperlevel", "每級攻擊力"],
  ["attackspeed", "攻擊速度"],
  ["armor", "物理防禦"],
  ["spellblock", "魔法防禦"],
  ["movespeed", "移動速度"],
  ["attackrange", "攻擊距離"],
  ["hpregen", "生命回復"],
  ["hpregenperlevel", "每級生命回復"],
  ["armorperlevel", "每級物理防禦"],
  ["spellblockperlevel", "每級魔法防禦"],
  ["attackspeedperlevel", "每級攻擊速度"],
  ["crit", "暴擊率"],
  ["critperlevel", "每級暴擊率"],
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

/** Data Dragon 識別和實際英文名不同、或不能靠拆大寫得出的英雄。 */
const ENGLISH_NAME_OVERRIDES: Record<string, string> = {
  MonkeyKing: "Wukong",
  KSante: "K'Sante",
  Belveth: "Bel'Veth",
  Chogath: "Cho'Gath",
  Kaisa: "Kai'Sa",
  Khazix: "Kha'Zix",
  KogMaw: "Kog'Maw",
  RekSai: "Rek'Sai",
  Velkoz: "Vel'Koz",
  Leblanc: "LeBlanc",
  DrMundo: "Dr. Mundo",
  JarvanIV: "Jarvan IV",
  Nunu: "Nunu & Willump",
  Renata: "Renata Glasc",
};

/** 英雄英文名：資料庫只存本地語系的名稱，英文名由 Data Dragon 識別還原（AurelionSol → Aurelion Sol）。 */
export function championEnglishName(slug: string): string {
  return ENGLISH_NAME_OVERRIDES[slug] ?? slug.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/**
 * 站內顯示的英雄短名（使用者 2026-11-07）：睿娜妲．格萊斯克 → 睿娜妲，全名只在英雄個人頁顯示。
 * 官方不同版本用過「．」與「‧」兩種分隔。
 */
export const shortChampionName = (name: string): string => name.split(/[．‧・·]/)[0].trim() || name;

/**
 * 比賽版本的顯示寫法（使用者 2026-11-07）：轉播與賽事資料寫 26.20，遊戲內部與直播資料寫 16.20，是同一個版本。
 * 官方 2025 年起的版本名稱是年份（25.x、26.x），內部編號是 15.x、16.x；2024 以前兩者相同。
 */
export function matchPatchLabel(patch: string): string {
  const [major, minor] = patch.split(".");
  const n = Number(major);
  return `${n >= 15 && n < 20 ? n + 10 : major}.${minor}`;
}
