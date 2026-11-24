/**
 * 裝備詳細頁的使用統計（職業賽與單排共用，參考 ko.lol 裝備頁）。純函式。
 * 「持有」以最終出裝判斷；購買順位與完成時間需要時間軸（只有單排）。
 * 勝率差一律以英雄自己的勝率為基準，避免「強勢英雄本來就常買」造成的偏差。
 */
import { completedOrder } from "./champion-builds";
import type { TierInfo } from "./champion-insights";

export interface ItemUseRow {
  championId: string;
  role: string | null;
  win: boolean;
  /** 最終出裝。 */
  items: string[];
  /** 時間軸購買紀錄（單排才有）。 */
  purchases: Array<[string, number]> | null;
  /** 對局時長（秒）；未知為 null 或省略。 */
  durationS?: number | null;
}

export interface BuyerStat {
  championId: string;
  role: string | null;
  games: number;
  wins: number;
  /** 這隻英雄（同位置）有幾成的對局持有此裝備。 */
  buyRate: number;
  /** 持有時勝率減該英雄（同位置）整體勝率，百分點。 */
  delta: number;
}

export interface ItemUsage {
  /** 篩選範圍內有出裝資料的總人次。 */
  total: number;
  games: number;
  wins: number;
  /** 持有者勝率減其英雄平均勝率（依持有者分布加權），百分點。 */
  impact: number | null;
  buyers: BuyerStat[];
  /** 持有此裝備時同場出現的其他完成裝：場次、比例、同時持有時的勝場。 */
  together: Array<{ itemId: string; games: number; wins: number; share: number }>;
  slots: SlotUsage | null;
  /** 持有者在各時長區段的勝率（25 分鐘內、25–30、30–35、35 分鐘以上）。 */
  byDuration: Array<{ label: string; games: number; wins: number }>;
  /** 持有者的位置分布。 */
  roles: Array<{ role: string; games: number; share: number }>;
}

export interface SlotUsage {
  /** 有時間軸且持有此裝備的人次。 */
  games: number;
  /** 第 1–6 件的比例。 */
  distribution: Array<{ slot: number; share: number }>;
  typicalSlot: number;
  /** 完成時間（秒）中位數與四分位距。 */
  medianSec: number;
  q1Sec: number;
  q3Sec: number;
  /** 典型順位中選這件的比例、勝率差（對同順位平均，百分點）。 */
  slotPickRate: number;
  slotDelta: number;
  /** 同順位的其他選項。 */
  alternatives: Array<{ itemId: string; pickRate: number; delta: number; games: number }>;
}

const key = (r: ItemUseRow) => `${r.championId}|${r.role ?? ""}`;

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function itemUsage(
  itemId: string,
  rows: ItemUseRow[],
  isCompleted: (id: string) => boolean,
): ItemUsage {
  const base = new Map<string, { games: number; wins: number }>();
  for (const r of rows) {
    const b = base.get(key(r)) ?? { games: 0, wins: 0 };
    b.games++;
    if (r.win) b.wins++;
    base.set(key(r), b);
  }
  const holders = rows.filter((r) => r.items.includes(itemId));
  const wins = holders.filter((r) => r.win).length;

  const groups = new Map<
    string,
    { championId: string; role: string | null; games: number; wins: number }
  >();
  for (const r of holders) {
    const g = groups.get(key(r)) ?? { championId: r.championId, role: r.role, games: 0, wins: 0 };
    g.games++;
    if (r.win) g.wins++;
    groups.set(key(r), g);
  }
  const buyers = [...groups.entries()]
    .map(([k, g]) => {
      const b = base.get(k)!;
      return {
        ...g,
        buyRate: g.games / b.games,
        delta: (g.wins / g.games - b.wins / b.games) * 100,
      };
    })
    .sort((a, b) => b.games - a.games);
  const expected = holders.reduce((sum, r) => {
    const b = base.get(key(r))!;
    return sum + b.wins / b.games;
  }, 0);
  const impact = holders.length > 0 ? ((wins - expected) / holders.length) * 100 : null;

  const co = new Map<string, { games: number; wins: number }>();
  for (const r of holders)
    for (const id of new Set(r.items))
      if (id !== itemId && isCompleted(id)) {
        const c = co.get(id) ?? { games: 0, wins: 0 };
        c.games++;
        if (r.win) c.wins++;
        co.set(id, c);
      }
  const together = [...co.entries()]
    .map(([id, c]) => ({ itemId: id, ...c, share: c.games / holders.length }))
    .sort((a, b) => b.games - a.games || a.itemId.localeCompare(b.itemId))
    .slice(0, 8);

  const buckets: Array<[string, number, number]> = [
    ["<25", 0, 25],
    ["25–30", 25, 30],
    ["30–35", 30, 35],
    ["35+", 35, Infinity],
  ];
  const byDuration = buckets.map(([label, lo, hi]) => {
    const inBucket = holders.filter(
      (r) => r.durationS != null && r.durationS >= lo * 60 && r.durationS < hi * 60,
    );
    return { label, games: inBucket.length, wins: inBucket.filter((r) => r.win).length };
  });
  const roleCount = new Map<string, number>();
  for (const r of holders) if (r.role) roleCount.set(r.role, (roleCount.get(r.role) ?? 0) + 1);
  const roles = [...roleCount.entries()]
    .map(([role, games]) => ({ role, games, share: games / holders.length }))
    .sort((a, b) => b.games - a.games);

  return {
    total: rows.length,
    games: holders.length,
    byDuration,
    roles,
    wins,
    impact,
    buyers,
    together,
    slots: slotUsage(itemId, rows, isCompleted),
  };
}

function slotUsage(
  itemId: string,
  rows: ItemUseRow[],
  isCompleted: (id: string) => boolean,
): SlotUsage | null {
  const orders = rows
    .filter((r) => r.purchases)
    .map((r) => ({ win: r.win, order: completedOrder(r.purchases!, isCompleted) }));
  const positions = orders.flatMap((o) => {
    const i = o.order.findIndex(([id]) => id === itemId);
    return i >= 0 ? [{ slot: i + 1, sec: o.order[i][1] }] : [];
  });
  if (positions.length === 0) return null;
  const counts = new Map<number, number>();
  for (const p of positions) counts.set(p.slot, (counts.get(p.slot) ?? 0) + 1);
  const typicalSlot = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const times = positions.map((p) => p.sec).sort((a, b) => a - b);

  const atSlot = orders.filter((o) => o.order.length >= typicalSlot);
  const slotRate = atSlot.filter((o) => o.win).length / atSlot.length;
  const options = new Map<string, { games: number; wins: number }>();
  for (const o of atSlot) {
    const id = o.order[typicalSlot - 1][0];
    const g = options.get(id) ?? { games: 0, wins: 0 };
    g.games++;
    if (o.win) g.wins++;
    options.set(id, g);
  }
  const mine = options.get(itemId) ?? { games: 0, wins: 0 };
  return {
    games: positions.length,
    distribution: Array.from({ length: 6 }, (_, i) => ({
      slot: i + 1,
      share: (counts.get(i + 1) ?? 0) / positions.length,
    })).filter((d) => d.share > 0),
    typicalSlot,
    medianSec: quantile(times, 0.5),
    q1Sec: quantile(times, 0.25),
    q3Sec: quantile(times, 0.75),
    slotPickRate: mine.games / atSlot.length,
    slotDelta: mine.games > 0 ? (mine.wins / mine.games - slotRate) * 100 : 0,
    alternatives: [...options.entries()]
      .filter(([id]) => id !== itemId)
      .map(([id, g]) => ({
        itemId: id,
        games: g.games,
        pickRate: g.games / atSlot.length,
        delta: (g.wins / g.games - slotRate) * 100,
      }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 8),
  };
}

/**
 * 裝備 Tier 與名次（使用者 2026-11-12：道具也要和英雄頁一樣的 Tier 分級）：
 * 只比較同等級（sameTier 為真）且持有場次達 minGames 的裝備，分數＝調整後勝率（向 50% 收斂：
 * (勝 + 5)／(場 + 10)）與出裝率各自的百分位平均；分級門檻與英雄頁 championTier 相同
 * （S ≥ 90、A ≥ 70、B ≥ 40、C ≥ 15，其餘 D）。裝備沒有位置，role 為空字串。
 */
export function itemTierRank(
  itemId: string,
  rows: readonly ItemUseRow[],
  sameTier: (id: string) => boolean,
  minGames = 10,
): TierInfo | null {
  const stats = new Map<string, { games: number; wins: number }>();
  for (const r of rows) {
    for (const id of new Set(r.items)) {
      if (!sameTier(id)) continue;
      const s = stats.get(id) ?? { games: 0, wins: 0 };
      s.games++;
      if (r.win) s.wins++;
      stats.set(id, s);
    }
  }
  const peers = [...stats].filter(([, s]) => s.games >= minGames);
  if (!peers.some(([id]) => id === itemId)) return null;
  const adj = (s: { games: number; wins: number }) => (s.wins + 5) / (s.games + 10);
  const percentile = (value: number, all: number[]) =>
    all.length <= 1 ? 1 : all.filter((v) => v < value).length / (all.length - 1);
  const adjs = peers.map(([, s]) => adj(s));
  const builds = peers.map(([, s]) => s.games);
  const scores = peers
    .map(([id, s]) => ({ id, score: (percentile(adj(s), adjs) + percentile(s.games, builds)) / 2 }))
    .sort((a, b) => b.score - a.score);
  const score = Math.round(scores.find((s) => s.id === itemId)!.score * 100);
  const tier = score >= 90 ? "S" : score >= 70 ? "A" : score >= 40 ? "B" : score >= 15 ? "C" : "D";
  return {
    tier,
    score,
    rank: scores.findIndex((s) => s.id === itemId) + 1,
    of: scores.length,
    role: "",
  };
}
