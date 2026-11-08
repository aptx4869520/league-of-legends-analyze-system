/**
 * 英雄頁的 Wiki 資料處理（F-06，ADR-022）與等級屬性計算。純函式。
 * - 技能分級數值：只有冷卻與消耗都和 Data Dragon 一致的技能才採用（被動沒有可比對的欄位，一律不顯示）。
 * - 等級屬性：Riot 成長公式 stat = base + growth × (n−1) × (0.7025 + 0.0175 × (n−1))。
 */
import type { Ability, WikiAbility, WikiChampion, WikiLeveling } from "@/lib/domain/catalog";
import type { Role } from "@/lib/domain/esports";
import type { TextRun } from "./item-text";
import { inferTone } from "./wiki-text";

/** "55/65/75/85/95" → [55, 65, 75, 85, 95]；"7" → [7]；空值或非數字 → null。 */
export function expandRanks(burn: string | null): number[] | null {
  if (!burn) return null;
  const values = burn.split("/").map((v) => Number(v.trim()));
  return values.some((v) => Number.isNaN(v)) ? null : values;
}

/** 0 或全為 0 視為「沒有」，兩邊表示法不同（Data Dragon "0"、Meraki null）。 */
function meaningful(values: number[] | null): number[] | null {
  return values && values.some((v) => v !== 0) ? values : null;
}

function sameRanks(dd: number[] | null, wiki: number[] | null): boolean {
  const a = meaningful(dd);
  const b = meaningful(wiki);
  if (!a || !b) return !a && !b;
  // Data Dragon 各級相同時只寫一個數字。
  const expanded = a.length === 1 ? b.map(() => a[0]) : a;
  return expanded.length === b.length && expanded.every((v, i) => Math.abs(v - b[i]) < 0.01);
}

/**
 * Wiki 技能數值是否可採用：冷卻與消耗都要和目前 Data Dragon 相同，且至少有一項可比對。
 * 2026-11-03 實測 Meraki（2025-08-01 版）對 16.21.1：531／684 個技能通過。
 * 注意：只改傷害、冷卻與消耗不變的調整無法偵測，UI 須標示資料日期。
 */
export function abilityConsistent(dd: Ability, wiki: WikiAbility): boolean {
  if (dd.key === "P") return false;
  const ddCd = expandRanks(dd.cooldown);
  const ddCost = expandRanks(dd.cost);
  if (!meaningful(ddCd) && !meaningful(ddCost)) return false;
  return sameRanks(ddCd, wiki.cooldown) && sameRanks(ddCost, wiki.cost);
}

function formatNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function formatValues(values: number[]): string {
  const all = values.every((v) => v === values[0]) ? [values[0]] : values;
  return all.map(formatNumber).join("/");
}

/** 常見數值名稱的中文（2026-11-03 統計前段）；其餘保留英文。 */
const LEVELING_LABELS: Record<string, string> = {
  "Magic Damage": "魔法傷害",
  "Physical Damage": "物理傷害",
  "True Damage": "真實傷害",
  Slow: "緩速",
  "Total Magic Damage": "總魔法傷害",
  "Total Physical Damage": "總物理傷害",
  "Bonus Movement Speed": "額外跑速",
  "Bonus Attack Speed": "額外攻速",
  "Shield Strength": "護盾量",
  "Bonus Magic Damage": "額外魔法傷害",
  "Bonus Physical Damage": "額外物理傷害",
  "Magic Damage Per Tick": "每跳魔法傷害",
  "Magic Damage per Tick": "每跳魔法傷害",
  Heal: "治療量",
  "Maximum Magic Damage": "最大魔法傷害",
  "Minimum Magic Damage": "最小魔法傷害",
  "Maximum Physical Damage": "最大物理傷害",
  "Minimum Physical Damage": "最小物理傷害",
  "Reduced Damage": "降低傷害",
  "Increased Damage": "提高傷害",
  "Root Duration": "定身時間",
  "Stun Duration": "暈眩時間",
  "Disable Duration": "控制時間",
  "Bonus Attack Damage": "額外攻擊力",
  "Minion Damage": "對小兵傷害",
  "Damage Per Pass": "單程傷害",
  "Total Mixed Damage": "總混合傷害",
};

export function levelingLabel(attribute: string): { text: string; english: boolean } {
  const zh = LEVELING_LABELS[attribute];
  return zh ? { text: zh, english: false } : { text: attribute, english: true };
}

/**
 * 分級數值 → 上色片段：第一組為基礎值，其餘為加成（括號內）。
 * 例：40/65/90/115/140 (+50% AP)；顏色依名稱與單位推斷（AP 紫、AD 橘、生命綠…）。
 */
export function formatLeveling(l: WikiLeveling): TextRun[] {
  const runs: TextRun[] = [];
  l.modifiers.forEach((m, i) => {
    const unit = m.unit.replace(/\s+/g, " ");
    const text = `${formatValues(m.values)}${unit}`;
    const tone = inferTone(`${l.attribute} ${unit}`, unit.includes("AP") ? "ap" : undefined);
    if (i === 0) runs.push({ text, tone: unit ? tone : inferTone(l.attribute) });
    else {
      runs.push({ text: " (+", tone: null });
      runs.push({ text, tone });
      runs.push({ text: ")", tone: null });
    }
  });
  return runs;
}

/** 等級成長倍率（Riot 公式）。 */
export function growthFactor(level: number): number {
  return (level - 1) * (0.7025 + 0.0175 * (level - 1));
}

export function statAtLevel(base: number, growth: number, level: number): number {
  return base + growth * growthFactor(level);
}

/** 攻速成長是百分比：AS = 基礎 × (1 + 成長% × 倍率)。 */
export function attackSpeedAtLevel(base: number, growthPercent: number, level: number): number {
  return base * (1 + (growthPercent / 100) * growthFactor(level));
}

/**
 * 英雄等級上限：26.1 起上路完成角色任務可把上限提高到 20 級（官方 26.1 更新說明；LoL Wiki 數值表也列到 20 級）。
 * 一般情況仍是 18 級（NORMAL_MAX_LEVEL），畫面要標示 19–20 級的條件。
 */
export const MAX_LEVEL = 20;
export const NORMAL_MAX_LEVEL = 18;

/**
 * Data Dragon 16.x 起所有英雄的 attackdamageperlevel 都是 0（2026-11-03 實測：16.1.1 阿璃為 3、16.10.1 起為 0），
 * 此時改用 Wiki 的成長值；回傳是否有補。
 */
export function patchAdGrowth(
  stats: Record<string, number>,
  wiki: WikiChampion | undefined,
): { stats: Record<string, number>; patched: boolean } {
  const growth = wiki?.attackDamagePerLevel;
  if ((stats.attackdamageperlevel ?? 0) !== 0 || !growth) return { stats, patched: false };
  return { stats: { ...stats, attackdamageperlevel: growth }, patched: true };
}

/** Meraki 子職業（Riot 官方分類）→ 中文。 */
export const CHAMPION_ROLE_LABELS: Record<string, string> = {
  ASSASSIN: "刺客",
  BURST: "爆發法師",
  BATTLEMAGE: "戰鬥法師",
  ARTILLERY: "砲擊法師",
  MAGE: "法師",
  MARKSMAN: "射手",
  FIGHTER: "鬥士",
  DIVER: "突進鬥士",
  JUGGERNAUT: "重裝鬥士",
  SKIRMISHER: "遊擊鬥士",
  TANK: "坦克",
  VANGUARD: "先鋒坦克",
  WARDEN: "守衛坦克",
  SUPPORT: "輔助",
  ENCHANTER: "增益輔助",
  CATCHER: "控場輔助",
  SPECIALIST: "特殊",
};

export const RESOURCE_LABELS: Record<string, string> = {
  MANA: "魔力",
  ENERGY: "能量",
  NONE: "無",
  FURY: "怒氣",
  HEALTH: "生命",
  RAGE: "狂怒",
  FLOW: "氣流",
  BLOOD_WELL: "血池",
  HEAT: "熱能",
  COURAGE: "勇氣",
  FEROCITY: "凶暴",
  SHIELD: "護盾",
  GRIT: "堅毅",
};

export const ATTACK_TYPE_LABELS: Record<string, string> = { MELEE: "近戰", RANGED: "遠程" };
export const ADAPTIVE_TYPE_LABELS: Record<string, string> = {
  PHYSICAL_DAMAGE: "物理",
  MAGIC_DAMAGE: "魔法",
};

/** Meraki 位置 → 專案路線代碼（RoleIcon 使用）。 */
export const POSITION_ROLES: Record<string, Role> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  BOTTOM: "bot",
  SUPPORT: "support",
};
