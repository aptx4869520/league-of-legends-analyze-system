/**
 * 單排的出裝順序、符文、召喚師技能與技能加點統計（ADR-027）。純函式。
 * 完成裝（傳說裝或鞋子）的判斷由呼叫端傳入，與目錄資料解耦。
 */
import type { SoloqRunes } from "@/lib/domain/soloq";

export interface BuildRow {
  win: boolean;
  runes: SoloqRunes | null;
  spells: string[] | null;
  purchases: Array<[string, number]> | null;
  skills: string | null;
}

export interface Usage<T> {
  value: T;
  games: number;
  wins: number;
  /** 在有此資料的場次中的比例。 */
  pickRate: number;
}

function top<T>(
  rows: BuildRow[],
  keyOf: (r: BuildRow) => { key: string; value: T } | null,
  n: number,
) {
  const groups = new Map<string, { value: T; games: number; wins: number }>();
  let total = 0;
  for (const r of rows) {
    const k = keyOf(r);
    if (!k) continue;
    total++;
    const g = groups.get(k.key) ?? { value: k.value, games: 0, wins: 0 };
    g.games++;
    if (r.win) g.wins++;
    groups.set(k.key, g);
  }
  return {
    total,
    items: [...groups.values()]
      .sort((a, b) => b.games - a.games)
      .slice(0, n)
      .map((g): Usage<T> => ({ ...g, pickRate: total > 0 ? g.games / total : 0 })),
  };
}

export function runePages(rows: BuildRow[], n = 3) {
  return top(
    rows,
    (r) =>
      r.runes
        ? {
            key: JSON.stringify([
              r.runes.keystone,
              r.runes.primary,
              r.runes.subStyle,
              [...r.runes.sub].sort(),
              r.runes.shards,
            ]),
            value: r.runes,
          }
        : null,
    n,
  );
}

export function spellPairs(rows: BuildRow[], n = 3) {
  return top(
    rows,
    (r) => (r.spells?.length === 2 ? { key: r.spells.join(","), value: r.spells } : null),
    n,
  );
}

/** 依購買順序取完成裝（同一件只記第一次），回傳 [裝備 ID, 秒]。 */
export function completedOrder(
  purchases: Array<[string, number]>,
  isCompleted: (itemId: string) => boolean,
): Array<[string, number]> {
  const seen = new Set<string>();
  return purchases.filter(([id]) => {
    if (!isCompleted(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** 核心出裝：前 size 件完成裝的順序（至少要有 size 件才計入）。 */
export function coreBuilds(
  rows: BuildRow[],
  isCompleted: (itemId: string) => boolean,
  size = 3,
  n = 3,
) {
  return top(
    rows,
    (r) => {
      const order = r.purchases ? completedOrder(r.purchases, isCompleted).slice(0, size) : [];
      return order.length === size
        ? { key: order.map(([id]) => id).join(">"), value: order.map(([id]) => id) }
        : null;
    },
    n,
  );
}

export interface SlotOption {
  itemId: string;
  games: number;
  wins: number;
  pickRate: number;
  /** 該選項勝率減該位置平均勝率（百分點）。 */
  delta: number;
  /** 購買時間中位數（秒）。 */
  medianSec: number;
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 第 1–slots 件完成裝的選擇比較。 */
export function itemSlots(
  rows: BuildRow[],
  isCompleted: (itemId: string) => boolean,
  slots = 4,
  perSlot = 6,
): Array<{ slot: number; games: number; options: SlotOption[] }> {
  const orders = rows.map((r) => ({
    win: r.win,
    order: r.purchases ? completedOrder(r.purchases, isCompleted) : [],
  }));
  return Array.from({ length: slots }, (_, i) => {
    const at = orders.filter((o) => o.order.length > i);
    const slotRate = at.length > 0 ? at.filter((o) => o.win).length / at.length : 0;
    const groups = new Map<string, { games: number; wins: number; times: number[] }>();
    for (const o of at) {
      const [id, sec] = o.order[i];
      const g = groups.get(id) ?? { games: 0, wins: 0, times: [] };
      g.games++;
      if (o.win) g.wins++;
      g.times.push(sec);
      groups.set(id, g);
    }
    return {
      slot: i + 1,
      games: at.length,
      options: [...groups.entries()]
        .map(([itemId, g]) => ({
          itemId,
          games: g.games,
          wins: g.wins,
          pickRate: g.games / at.length,
          delta: (g.wins / g.games - slotRate) * 100,
          medianSec: median(g.times),
        }))
        .sort((a, b) => b.games - a.games)
        .slice(0, perSlot),
    };
  });
}

/** 技能主升順序：Q／W／E 依先升滿 5 級排序（例如 "QEW"）；不足 5 級者依點數排後。 */
export function maxOrder(skills: string): string | null {
  const count: Record<string, number> = { Q: 0, W: 0, E: 0 };
  const done: string[] = [];
  for (const k of skills) {
    if (!(k in count)) continue;
    count[k]++;
    if (count[k] === 5) done.push(k);
  }
  if (done.length === 0) return null;
  const rest = (["Q", "W", "E"] as const)
    .filter((k) => !done.includes(k))
    .sort((a, b) => count[b] - count[a]);
  return [...done, ...rest].join("");
}

export function skillOrders(rows: BuildRow[], n = 2) {
  return top(
    rows,
    (r) => {
      const order = r.skills ? maxOrder(r.skills) : null;
      return order ? { key: order, value: { order, first: r.skills!.slice(0, 3) } } : null;
    },
    n,
  );
}
