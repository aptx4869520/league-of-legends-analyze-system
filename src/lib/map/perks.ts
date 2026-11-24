/**
 * 遊戲用戶端的符文資料（CommunityDragon perkstyles.json／perks.json，ADR-079）轉成符文配置頁用的結構。
 * 比 Data Dragon runesReforged.json 多了：每層的正式名稱（基石／勇氣／傳奇／戰鬥…）、屬性碎片、
 * 可搭配的副系、定位說明。副系加成（subStyleBonus）目前數值皆為 0，不使用。
 */
import { runeTextLines } from "./rune-text";

export interface PerkView {
  id: number;
  name: string;
  /** 圖示（經本機 Data Dragon 快取路由）。 */
  icon: string;
  /** 簡短說明（分行純文字）。 */
  short: string[];
  /** 完整說明（分行純文字，不含背景故事引言）。 */
  long: string[];
}

export interface PerkSlot {
  /** 用戶端的層名稱，例如「勇氣」；基石沒有名稱時為「基石」。 */
  label: string;
  perks: number[];
}

export interface PerkStyle {
  id: number;
  name: string;
  /** 定位說明，例如「強化攻擊、持續性傷害」。 */
  tooltip: string;
  /** 標語，例如「成為傳奇」（用戶端 trans-perks.json 的 short_desc_1）。 */
  slogan: string;
  icon: string;
  /** 可搭配的副系。 */
  subStyles: number[];
  keystones: PerkSlot;
  /** 基石以外的三層（主系各選一個；當副系時從其中兩層各選一個）。 */
  rows: PerkSlot[];
  /** 用戶端預設配置（基石、三層、副系兩格、碎片三格）與預設副系。 */
  defaults: { perks: number[]; subStyle: number };
}

export interface PerkData {
  styles: PerkStyle[];
  /** 屬性碎片三排（攻擊／彈性／防禦），各符文系相同。 */
  shards: PerkSlot[];
  perks: Record<number, PerkView>;
}

interface RawSlot {
  type: string;
  slotLabel?: string;
  perks: number[];
}
interface RawStyle {
  id: number;
  name: string;
  tooltip?: string;
  iconPath: string;
  allowedSubStyles?: number[];
  slots: RawSlot[];
  defaultPerks?: number[];
  defaultSubStyle?: number;
}
interface RawPerk {
  id: number;
  name: string;
  shortDesc?: string;
  longDesc?: string;
  iconPath: string;
}

/** 用戶端的符文系順序：精準、征服、巫術、意志、啟示。 */
export const STYLE_ORDER = [8000, 8100, 8200, 8400, 8300];

/** `/lol-game-data/assets/v1/perk-images/…` → 本機 Data Dragon 快取路徑（Data Dragon 的 img/ 之下路徑相同）。 */
export const perkIcon = (iconPath: string) =>
  `/ddragon/cdn/img/${iconPath.replace(/^.*?\/v1\//, "")}`;

export function buildPerkData(perkstyles: unknown, perks: unknown): PerkData | null {
  const styles = (perkstyles as { styles?: RawStyle[] })?.styles;
  if (!Array.isArray(styles) || !Array.isArray(perks)) return null;
  const byId = new Map((perks as RawPerk[]).map((p) => [p.id, p]));
  const used = new Set<number>();
  const slot = (s: RawSlot, fallback: string): PerkSlot => {
    s.perks.forEach((id) => used.add(id));
    return { label: s.slotLabel || fallback, perks: [...s.perks] };
  };
  let shards: PerkSlot[] = [];
  const out: PerkStyle[] = styles
    .filter((s) => STYLE_ORDER.includes(s.id))
    .sort((a, b) => STYLE_ORDER.indexOf(a.id) - STYLE_ORDER.indexOf(b.id))
    .map((s) => {
      const key = s.slots.find((x) => x.type === "kKeyStone");
      const rows = s.slots.filter((x) => x.type === "kMixedRegularSplashable");
      if (shards.length === 0)
        shards = s.slots.filter((x) => x.type === "kStatMod").map((x) => slot(x, "屬性"));
      return {
        id: s.id,
        name: s.name,
        tooltip: s.tooltip ?? "",
        slogan: STYLE_SLOGANS[s.id] ?? "",
        icon: perkIcon(s.iconPath),
        subStyles: (s.allowedSubStyles ?? STYLE_ORDER.filter((id) => id !== s.id)).filter((id) =>
          STYLE_ORDER.includes(id),
        ),
        keystones: key ? slot(key, "基石") : { label: "基石", perks: [] },
        rows: rows.map((r, i) => slot(r, `第 ${i + 1} 層`)),
        defaults: { perks: s.defaultPerks ?? [], subStyle: s.defaultSubStyle ?? 0 },
      };
    });
  const views: PerkData["perks"] = {};
  for (const id of used) {
    const p = byId.get(id);
    if (!p) continue;
    views[id] = {
      id,
      name: p.name,
      icon: perkIcon(p.iconPath),
      short: runeTextLines(p.shortDesc ?? ""),
      long: runeTextLines(p.longDesc ?? ""),
    };
  }
  return out.length > 0 ? { styles: out, shards, perks: views } : null;
}

/**
 * 符文系標語：perkstyles.json 沒有這個欄位，取自用戶端翻譯檔
 * CommunityDragon 16.21 `plugins/rcp-fe-lol-collections/global/zh_tw/trans-perks.json`
 * 的 `perks_<系>_short_desc_1`（2026-11-05 確認）。改版換字時更新這裡。
 */
export const STYLE_SLOGANS: Record<number, string> = {
  8000: "成為傳奇",
  8100: "狩獵並消滅獵物",
  8200: "釋放破壞",
  8300: "欺騙你的對手",
  8400: "永續生存",
};

/* ---------------- 配置（主系、副系、碎片）與網址 ---------------- */

export interface RunePage {
  primary: number | null;
  keystone: number | null;
  /** 主系三層各選一個（未選為 null）。 */
  rows: Array<number | null>;
  secondary: number | null;
  /** 副系最多兩個，必須來自不同層；依選取先後排列（選第三個時換掉最早的）。 */
  secondaryPicks: number[];
  shards: Array<number | null>;
}

export const EMPTY_PAGE: RunePage = {
  primary: null,
  keystone: null,
  rows: [null, null, null],
  secondary: null,
  secondaryPicks: [],
  shards: [null, null, null],
};

/** 副系選符文：同一層換掉原本的；已有兩個不同層時，換掉最早選的。再點一次已選的則取消。 */
export function pickSecondary(page: RunePage, style: PerkStyle, perk: number): RunePage {
  const rowOf = (id: number) => style.rows.findIndex((r) => r.perks.includes(id));
  const row = rowOf(perk);
  if (row < 0) return page;
  if (page.secondaryPicks.includes(perk))
    return { ...page, secondaryPicks: page.secondaryPicks.filter((p) => p !== perk) };
  let picks = page.secondaryPicks.filter((p) => rowOf(p) !== row);
  if (picks.length >= 2) picks = picks.slice(1);
  return { ...page, secondaryPicks: [...picks, perk] };
}

/** 配置 → 網址參數（`p=主系.基石.三層.副系.副系兩格.碎片三格`，未選為 0）。 */
export function encodePage(page: RunePage): string {
  if (!page.primary) return "";
  const n = (v: number | null | undefined) => String(v ?? 0);
  return [
    page.primary,
    page.keystone,
    ...page.rows,
    page.secondary,
    page.secondaryPicks[0],
    page.secondaryPicks[1],
    ...page.shards,
  ]
    .map(n)
    .join(".");
}

/** 網址參數 → 配置；不屬於該符文系的符文或不合法的值一律捨棄。 */
export function decodePage(value: string | null | undefined, data: PerkData): RunePage {
  const parts = (value ?? "").split(".").map((v) => Number(v) || 0);
  const primary = data.styles.find((s) => s.id === parts[0]);
  if (!primary) return EMPTY_PAGE;
  const inRow = (slot: PerkSlot | undefined, id: number) =>
    slot && slot.perks.includes(id) ? id : null;
  const secondary = data.styles.find((s) => s.id === parts[5] && primary.subStyles.includes(s.id));
  let page: RunePage = {
    primary: primary.id,
    keystone: inRow(primary.keystones, parts[1]),
    rows: primary.rows.map((r, i) => inRow(r, parts[2 + i])),
    secondary: secondary?.id ?? null,
    secondaryPicks: [],
    shards: data.shards.map((s, i) => inRow(s, parts[8 + i])),
  };
  if (secondary)
    for (const id of [parts[6], parts[7]])
      if (id && secondary.rows.some((r) => r.perks.includes(id)))
        page = pickSecondary(page, secondary, id);
  return page;
}
