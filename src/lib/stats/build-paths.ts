/**
 * 出裝流派（ADR-518）：依終局的大件裝備把每一場歸成 AD／AP／Tank／Utility／Hybrid，
 * 讓被主流擠掉的玩法（例如 AP 趙信）也看得到。純函式，裝備資料由呼叫端傳入。
 */
import type { Item } from "@/lib/domain/catalog";
import { completedOrder, type BuildRow, type Usage } from "./champion-builds";

export const BUILD_PATHS = ["AD", "AP", "Tank", "Utility", "Hybrid"] as const;
export type BuildPath = (typeof BUILD_PATHS)[number];

/** 大件裝備的最低總價；低於此價的裝備不足以代表流派。 */
export const PATH_ITEM_MIN_GOLD = 2200;
/** 至少要有幾件大件裝備才判斷流派。 */
export const PATH_MIN_ITEMS = 2;
/** 同一類裝備至少占多少才算該流派，否則算 Hybrid。 */
const PATH_MAJORITY = 2 / 3;
/** 英雄頁：少於這個場數的流派不列。 */
export const PATH_MIN_GAMES = 10;
/** 少於這個場數時勝率僅供參考（灰色＋提醒）。 */
export const PATH_LOW_SAMPLE = 100;
/** 第三件裝備至少要有幾場才列出，避免拿一兩場當成核心出裝。 */
const CORE_THIRD_MIN_GAMES = 5;
/** 探索圖：使用率上限與最低場數。 */
export const OFF_META_MAX_SHARE = 0.15;
export const OFF_META_MIN_GAMES = 30;

/** 屬性看起來是坦裝、實際用途是保護隊友的裝備（錫柯、騎士誓願、日輪、班德爾笛子、警覺視石、均等法衣）。 */
const TEAM_UTILITY_ITEMS = new Set(["3050", "3109", "3190", "2524", "4643", "3001"]);
/** 加治療與護盾效果的裝備（月石、熾灼魔器等）：說明的屬性段有這一項。 */
const HEAL_SHIELD = /治療[及和與]護盾|Heal and Shield Power/;

/** 單件裝備的類型；不是大件裝備時為 null。 */
export function itemPath(item: Item | undefined): Exclude<BuildPath, "Hybrid"> | null {
  if (!item || item.gold.total < PATH_ITEM_MIN_GOLD || item.tags.includes("Boots")) return null;
  if (TEAM_UTILITY_ITEMS.has(item.id)) return "Utility";
  if (HEAL_SHIELD.test(item.description.split("</stats>")[0])) return "Utility";
  // 同時有魔攻與物攻的裝備（史提克彈簧刀、科技槍刃）算 AP：主流 AD 不會出，最能代表 AP 玩法。
  if (item.stats.FlatMagicDamageMod) return "AP";
  if (
    item.stats.FlatPhysicalDamageMod ||
    item.stats.PercentAttackSpeedMod ||
    item.stats.FlatCritChanceMod
  )
    return "AD";
  return "Tank";
}

/** 一場的流派；大件裝備不足時為 null。 */
export function buildPath(
  itemIds: readonly string[],
  pathOf: (itemId: string) => Exclude<BuildPath, "Hybrid"> | null,
): BuildPath | null {
  const counts = new Map<BuildPath, number>();
  let total = 0;
  for (const id of itemIds) {
    const p = pathOf(id);
    if (!p) continue;
    total++;
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  if (total < PATH_MIN_ITEMS) return null;
  for (const [p, n] of counts) if (n / total >= PATH_MAJORITY) return p;
  return "Hybrid";
}

export interface PathRow extends BuildRow {
  items: string[];
  role: string | null;
}

export interface PathGroup<T> {
  path: BuildPath;
  rows: T[];
  /** 在可判斷流派的場次中的比例。 */
  share: number;
}

/** 依流派分組，場數多的在前；share 的分母是全部可判斷的場次（含被濾掉的小組）。 */
export function splitPaths<T extends { items: string[] }>(
  rows: T[],
  pathOf: (itemId: string) => Exclude<BuildPath, "Hybrid"> | null,
  minGames = PATH_MIN_GAMES,
): PathGroup<T>[] {
  const groups = new Map<BuildPath, T[]>();
  let total = 0;
  for (const r of rows) {
    const p = buildPath(r.items, pathOf);
    if (!p) continue;
    total++;
    const list = groups.get(p);
    if (list) list.push(r);
    else groups.set(p, [r]);
  }
  return [...groups]
    .filter(([, list]) => list.length >= minGames)
    .map(([path, list]) => ({ path, rows: list, share: list.length / total }))
    .sort((a, b) => b.rows.length - a.rows.length);
}

/**
 * 流派的核心出裝：先取最常見的前兩件，再從這些場次找最常見的第三件。
 * 直接取最常見的三件組合，在場數少時會選到只出現幾場、跟主要打法無關的順序。
 */
export function pathCore(
  rows: Array<Pick<BuildRow, "win" | "purchases">>,
  isCompleted: (itemId: string) => boolean,
): { total: number; items: Usage<string[]>[] } {
  const orders = rows.flatMap((r) => {
    const ids = r.purchases ? completedOrder(r.purchases, isCompleted).map(([id]) => id) : [];
    return ids.length >= 2 ? [{ win: r.win, ids }] : [];
  });
  const most = (list: typeof orders, size: number) => {
    const groups = new Map<string, { value: string[]; games: number; wins: number }>();
    for (const o of list) {
      if (o.ids.length < size) continue;
      const value = o.ids.slice(0, size);
      const key = value.join(">");
      const g = groups.get(key) ?? { value, games: 0, wins: 0 };
      g.games++;
      if (o.win) g.wins++;
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.games - a.games)[0];
  };
  const pair = most(orders, 2);
  if (!pair) return { total: 0, items: [] };
  const third = most(
    orders.filter((o) => o.ids[0] === pair.value[0] && o.ids[1] === pair.value[1]),
    3,
  );
  const best = third && third.games >= CORE_THIRD_MIN_GAMES ? third : pair;
  return { total: orders.length, items: [{ ...best, pickRate: best.games / orders.length }] };
}

/** 路線占比，多的在前。 */
export function roleShares(rows: Array<{ role: string | null }>): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const r of rows) if (r.role) counts.set(r.role, (counts.get(r.role) ?? 0) + 1);
  const total = [...counts.values()].reduce((s, n) => s + n, 0);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([role, n]): [string, number] => [role, n / total]);
}

/** 每件裝備出現的場數與勝場（同一場同一件只算一次），多的在前。 */
export function itemCounts(
  rows: Array<{ win: boolean; items: string[] }>,
): Array<{ itemId: string; games: number; wins: number }> {
  const usage = new Map<string, { games: number; wins: number }>();
  for (const r of rows)
    for (const id of new Set(r.items)) {
      const u = usage.get(id) ?? { games: 0, wins: 0 };
      u.games++;
      if (r.win) u.wins++;
      usage.set(id, u);
    }
  return [...usage]
    .map(([itemId, u]) => ({ itemId, ...u }))
    .sort((a, b) => b.games - a.games || a.itemId.localeCompare(b.itemId));
}

/** 全英雄冷門流派快照（由腳本先算好）。 */
export interface OffMetaEntry {
  championId: string;
  path: BuildPath;
  games: number;
  wins: number;
  share: number;
  core: string[];
}

export interface OffMetaSnapshot {
  /** 區間內最早與最晚一場的開始時間（ISO）。 */
  from: string;
  to: string;
  matches: number;
  entries: OffMetaEntry[];
}
