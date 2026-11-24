/**
 * 符文與召喚師技能的名稱與圖示（Data Dragon runesReforged.json、summoner.json，ADR-027）。
 * 第一次使用時下載並快取到 data/cache/ddragon/<版本>/<語系>/；下載失敗回傳 null（畫面不顯示圖示）。
 */
import {
  spellScaling,
  spellUpgrades,
  type SpellScaling,
  type SpellUpgrade,
} from "@/lib/map/spell-upgrades";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DDRAGON_BASE_URL } from "@/server/providers/ddragon/client";
import {
  fetchJunglePetValues,
  fetchSummonerSpellValues,
} from "@/server/providers/cdragon/summoner-spell-values";
import { parseItemText, type TextRun } from "@/lib/catalog/item-text";
import { resolveSpellTooltip, type SpellBinValues } from "@/lib/catalog/spell-tooltip";
import { buildPerkData, type PerkData } from "@/lib/map/perks";

export interface IconRef {
  name: string;
  icon: string;
}

export interface SpellRef extends IconRef {
  /** 說明（去掉 HTML 標籤）。 */
  description: string;
  /** 冷卻秒數。 */
  cooldown: string;
  /** 代入實際數值、依遊戲配色分段的說明（每行一個陣列）；取不到遊戲數值時省略，改用 description。 */
  lines?: TextRun[][];
  /** 有升級階段的技能（重擊）對野怪的真實傷害：基礎、第一次、第二次升級。 */
  tiers?: number[];
  /** 可用的遊戲模式（Data Dragon modes；召喚峽谷為 CLASSIC）。 */
  modes: string[];
  /** Data Dragon 技能 id（SummonerSmite 等）。 */
  id?: string;
  /** 依英雄等級變化的數值（1–18 級）。 */
  scaling?: SpellScaling[];
  /** 升級與變體（重擊、傳送、閃現）。 */
  upgrades?: SpellUpgrade[];
}

export interface RuneCatalog {
  /** 符文系（8000 精密等）與各符文。 */
  runes: Record<number, IconRef>;
  /** 召喚師技能，以數字 key（例如 "4" 閃現）。 */
  spells: Record<string, SpellRef>;
}

/** 屬性碎片不在 runesReforged.json；名稱與圖示路徑依 Data Dragon perk-images/StatMods（2026-11-03）。 */
const SHARDS: Record<number, [string, string]> = {
  5008: ["適性之力", "StatModsAdaptiveForceIcon.png"],
  5005: ["攻擊速度", "StatModsAttackSpeedIcon.png"],
  5007: ["技能急速", "StatModsCDRScalingIcon.png"],
  5010: ["移動速度", "StatModsMovementSpeedIcon.png"],
  5001: ["成長生命", "StatModsHealthScalingIcon.png"],
  5011: ["生命", "StatModsHealthPlusIcon.png"],
  5013: ["韌性與緩速抵抗", "StatModsTenacityIcon.png"],
  5002: ["物理防禦", "StatModsArmorIcon.png"],
  5003: ["魔法防禦", "StatModsMagicResIcon.png"],
};

async function cachedJson(dir: string, file: string, url: string): Promise<unknown | null> {
  const target = path.join(dir, file);
  if (existsSync(target)) return JSON.parse(readFileSync(target, "utf8"));
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const body = await res.json();
    mkdirSync(dir, { recursive: true });
    writeFileSync(target, JSON.stringify(body));
    return body;
  } catch {
    return null;
  }
}

/** 召喚師技能數值（CommunityDragon）；依版本快取在 data/cache/ddragon/<版本>/summoner-values.json。 */
async function summonerValues(version: string): Promise<Record<string, SpellBinValues> | null> {
  const file = path.join(
    process.cwd(),
    "data",
    "cache",
    "ddragon",
    version,
    "summoner-values.json",
  );
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const values = await fetchSummonerSpellValues(version);
  if (values) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(values));
  }
  return values;
}

/** 打野寵物道具數值（CommunityDragon）；依版本快取在 data/cache/ddragon/<版本>/jungle-pet-values.json。 */
async function junglePetValues(version: string): Promise<Record<string, SpellBinValues> | null> {
  const file = path.join(
    process.cwd(),
    "data",
    "cache",
    "ddragon",
    version,
    "jungle-pet-values.json",
  );
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const values = await fetchJunglePetValues(version);
  if (values) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(values));
  }
  return values;
}

/**
 * 符文配置頁用的官方用戶端符文資料（CommunityDragon perkstyles.json／perks.json 台服文字，ADR-079）；
 * 依版本快取在 data/cache/cdragon/<主版本.次版本>/zh_tw/。取不到時回傳 null。
 */
export async function loadPerkData(version: string): Promise<PerkData | null> {
  const major = version.split(".").slice(0, 2).join(".");
  const dir = path.join(process.cwd(), "data", "cache", "cdragon", major, "zh_tw");
  const base = `https://raw.communitydragon.org/${major}/plugins/rcp-be-lol-game-data/global/zh_tw/v1`;
  const [styles, perks] = await Promise.all([
    cachedJson(dir, "perkstyles.json", `${base}/perkstyles.json`),
    cachedJson(dir, "perks.json", `${base}/perks.json`),
  ]);
  return buildPerkData(styles, perks);
}

export async function loadRuneCatalog(
  version: string,
  locale: string,
): Promise<RuneCatalog | null> {
  const dir = path.join(process.cwd(), "data", "cache", "ddragon", version, locale);
  const base = `${DDRAGON_BASE_URL}/cdn/${version}/data/${locale}`;
  const runesRaw = (await cachedJson(
    dir,
    "runesReforged.json",
    `${base}/runesReforged.json`,
  )) as Array<{
    id: number;
    name: string;
    icon: string;
    slots: Array<{ runes: Array<{ id: number; name: string; icon: string }> }>;
  }> | null;
  const spellsRaw = (await cachedJson(dir, "summoner.json", `${base}/summoner.json`)) as {
    data: Record<
      string,
      {
        id: string;
        key: string;
        name: string;
        description: string;
        tooltip: string;
        cooldownBurn: string;
        modes?: string[];
        image: { full: string };
      }
    >;
  } | null;
  if (!runesRaw || !spellsRaw) return null;
  // 圖示經本機快取路由（ADR-071），路徑與 Data Dragon 相同。
  const img = (p: string) => `/ddragon/cdn/img/${p}`;
  const runes: RuneCatalog["runes"] = {};
  for (const style of runesRaw) {
    runes[style.id] = { name: style.name, icon: img(style.icon) };
    for (const slot of style.slots)
      for (const r of slot.runes) runes[r.id] = { name: r.name, icon: img(r.icon) };
  }
  for (const [id, [name, file]] of Object.entries(SHARDS))
    runes[Number(id)] = { name, icon: img(`perk-images/StatMods/${file}`) };
  const [values, pets] = await Promise.all([summonerValues(version), junglePetValues(version)]);
  const spells: RuneCatalog["spells"] = {};
  for (const s of Object.values(spellsRaw.data))
    spells[s.key] = {
      name: s.name,
      icon: `/ddragon/cdn/${version}/img/spell/${s.image.full}`,
      description: s.description
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<[^>]+>/g, "")
        .trim(),
      cooldown: s.cooldownBurn,
      lines: spellLines(s.tooltip, values?.[s.id]),
      tiers: smiteTiers(values?.[s.id]),
      modes: s.modes ?? [],
      id: s.id,
      scaling: spellScaling(values?.[s.id]),
      upgrades: spellUpgrades(s.id, values?.[s.id], pets),
    };
  return { runes, spells };
}

/** 代入數值後拆成上色片段；變數對不上時回傳 undefined（卡片退回純文字說明）。 */
function spellLines(tooltip: string, values: SpellBinValues | undefined): TextRun[][] | undefined {
  if (!values) return undefined;
  const resolved = resolveSpellTooltip(tooltip, values);
  if (!resolved) return undefined;
  const lines = parseItemText(resolved).effects.flatMap((e) => e.lines);
  return lines.length > 0 ? lines : undefined;
}

/** 重擊的三階野怪傷害（CommunityDragon DataValues，16.21：600／1000／1400）；不是重擊或缺值時回傳 undefined。 */
function smiteTiers(values: SpellBinValues | undefined): number[] | undefined {
  const dv = values?.dataValues;
  const tiers = [dv?.SmiteBaseDamage, dv?.SmiteUpgradedDamage, dv?.Smite2ndUpgradedDamage];
  return tiers.every((t): t is number => typeof t === "number") ? tiers : undefined;
}
