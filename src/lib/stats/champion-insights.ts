/**
 * 英雄頁的進階數據（職業賽與單排共用，ADR-027）。純函式：輸入每一場的整理後資料。
 * 百分比都附場次；參團率、傷害佔比、經濟佔比只計資料完整的場次。
 */
import { rateWithInterval, type RateWithInterval } from "./rates";

export interface ChampionGameRow {
  win: boolean;
  side: "blue" | "red";
  role: string | null;
  kills: number | null;
  assists: number | null;
  gold: number | null;
  damage: number | null;
  teamKills: number | null;
  teamGold: number | null;
  teamDamage: number | null;
  durationS: number | null;
  /** 版本（同一來源內可比較的字串，例如 "26.20" 或 "16.21"）。 */
  patch: string | null;
  /** 對局時間（ISO），依時間切分趨勢用。 */
  at?: string | null;
}

export interface ShareStat {
  /** 平均比例（0–1）。 */
  value: number | null;
  games: number;
}

export interface ChampionInsights {
  blue: RateWithInterval;
  red: RateWithInterval;
  killParticipation: ShareStat;
  damageShare: ShareStat;
  goldShare: ShareStat;
  /** 25 分鐘內、25–35 分鐘、35 分鐘以上。 */
  duration: Array<{ key: "early" | "mid" | "late"; label: string; winRate: RateWithInterval }>;
  roles: Array<{ role: string; winRate: RateWithInterval }>;
}

const wins = (rows: ChampionGameRow[]) => rows.filter((r) => r.win).length;
const rate = (rows: ChampionGameRow[]) => rateWithInterval(wins(rows), rows.length);

function share(
  rows: ChampionGameRow[],
  part: (r: ChampionGameRow) => number | null,
  total: (r: ChampionGameRow) => number | null,
): ShareStat {
  const values = rows.flatMap((r) => {
    const p = part(r);
    const t = total(r);
    return p !== null && t !== null && t > 0 ? [Math.min(1, p / t)] : [];
  });
  return {
    value: values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null,
    games: values.length,
  };
}

export function championInsights(rows: ChampionGameRow[]): ChampionInsights {
  const bucket = (min: number, max: number) =>
    rows.filter((r) => r.durationS !== null && r.durationS >= min && r.durationS < max);
  const roles = new Map<string, ChampionGameRow[]>();
  for (const r of rows) if (r.role) roles.set(r.role, [...(roles.get(r.role) ?? []), r]);
  return {
    blue: rate(rows.filter((r) => r.side === "blue")),
    red: rate(rows.filter((r) => r.side === "red")),
    killParticipation: share(
      rows,
      (r) => (r.kills === null || r.assists === null ? null : r.kills + r.assists),
      (r) => r.teamKills,
    ),
    damageShare: share(
      rows,
      (r) => r.damage,
      (r) => r.teamDamage,
    ),
    goldShare: share(
      rows,
      (r) => r.gold,
      (r) => r.teamGold,
    ),
    duration: [
      { key: "early", label: "25 分鐘內", winRate: rate(bucket(0, 25 * 60)) },
      { key: "mid", label: "25–35 分鐘", winRate: rate(bucket(25 * 60, 35 * 60)) },
      { key: "late", label: "35 分鐘以上", winRate: rate(bucket(35 * 60, Infinity)) },
    ],
    roles: [...roles.entries()]
      .map(([role, list]) => ({ role, winRate: rate(list) }))
      .sort((a, b) => b.winRate.n - a.winRate.n),
  };
}

export interface WinRateTrend {
  /** 現在減先前（百分點，例如 +2.3）。 */
  delta: number;
  current: RateWithInterval;
  previous: RateWithInterval;
  /** 比較的說明，例如「26.20 對比 26.19」。 */
  label: string;
}

/** 勝率趨勢：兩段都至少 minGames 場才回傳，否則 null（樣本不足不畫三角形）。 */
export function winRateTrend(
  current: ChampionGameRow[],
  previous: ChampionGameRow[],
  label: string,
  minGames = 10,
): WinRateTrend | null {
  if (current.length < minGames || previous.length < minGames) return null;
  const c = rate(current);
  const p = rate(previous);
  return { delta: ((c.rate ?? 0) - (p.rate ?? 0)) * 100, current: c, previous: p, label };
}

/**
 * 依時間切分：最近 recentShare（預設 40%）的場次對比其餘場次。版本資料不連續或太少時用
 * （2026-11-03 實測：常看賽事最新版本 26.20 只有 73 局，沒有英雄在最新兩版各達 10 場）。
 */
export function splitRecent(
  rows: ChampionGameRow[],
  recentShare = 0.4,
): { current: ChampionGameRow[]; previous: ChampionGameRow[]; label: string } {
  const sorted = [...rows].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  const cut = sorted.length - Math.round(sorted.length * recentShare);
  const current = sorted.slice(cut);
  const previous = sorted.slice(0, cut);
  return { current, previous, label: `近 ${current.length} 場對比前 ${previous.length} 場` };
}

/**
 * 勝率趨勢的比較方式：版本（最新兩版各達 minGames）優先，否則依時間切分。
 * extraPrevious：另外提供的前一段資料（單排的前一段等長時間），有足夠場次時優先使用。
 */
export function championTrend(
  rows: ChampionGameRow[],
  options: {
    byPatch: boolean;
    previousPeriod?: ChampionGameRow[];
    periodLabel?: string;
    minGames?: number;
  },
): WinRateTrend | null {
  const min = options.minGames ?? 10;
  if (options.previousPeriod && options.previousPeriod.length >= min && rows.length >= min)
    return winRateTrend(rows, options.previousPeriod, options.periodLabel ?? "對比前一段", min);
  if (options.byPatch) {
    const split = splitByLatestPatch(rows);
    if (split && split.current.length >= min && split.previous.length >= min)
      return winRateTrend(split.current, split.previous, split.label, min);
  }
  const recent = splitRecent(rows);
  return winRateTrend(recent.current, recent.previous, recent.label, min);
}

/** 依版本切出最新與前一版（版本字串以數字比較，例如 26.9 < 26.10）。 */
export function splitByLatestPatch(
  rows: ChampionGameRow[],
): { current: ChampionGameRow[]; previous: ChampionGameRow[]; label: string } | null {
  const patches = [...new Set(rows.map((r) => r.patch).filter((p): p is string => !!p))].sort(
    (a, b) => b.localeCompare(a, undefined, { numeric: true }),
  );
  if (patches.length < 2) return null;
  const [latest, prev] = patches;
  return {
    current: rows.filter((r) => r.patch === latest),
    previous: rows.filter((r) => r.patch === prev),
    label: `${latest} 對比 ${prev}`,
  };
}

export interface TierInfo {
  tier: "S" | "A" | "B" | "C" | "D";
  /** 0–100，該位置中的百分位分數。 */
  score: number;
  /** 該位置的排名（1 起算）與該位置計入的英雄數。 */
  rank: number;
  of: number;
  role: string;
}

/**
 * Tier 與位置排名：只比較主要位置相同、且選用場次達 minPicks 的英雄。
 * 分數＝調整後勝率（向 50% 收斂：(勝 + 5)／(場 + 10)）與 BP%各自在該位置的百分位平均。
 * S ≥ 90、A ≥ 70、B ≥ 40、C ≥ 15，其餘 D。
 */
export function championTier(
  championId: string,
  champions: Array<{
    championId: string;
    picks: number;
    wins: number;
    presence: number;
    roles: Array<{ role: string; picks: number }>;
  }>,
  minPicks: number,
): TierInfo | null {
  const me = champions.find((c) => c.championId === championId);
  const role = me?.roles[0]?.role;
  if (!me || !role || me.picks < minPicks) return null;
  const peers = champions.filter((c) => c.roles[0]?.role === role && c.picks >= minPicks);
  const adj = (c: (typeof peers)[number]) => (c.wins + 5) / (c.picks + 10);
  const percentile = (value: number, all: number[]) =>
    all.length <= 1 ? 1 : all.filter((v) => v < value).length / (all.length - 1);
  const scoreOf = (c: (typeof peers)[number]) =>
    (percentile(
      adj(c),
      peers.map((p) => adj(p)),
    ) +
      percentile(
        c.presence,
        peers.map((p) => p.presence),
      )) /
    2;
  const scores = peers
    .map((c) => ({ id: c.championId, score: scoreOf(c) }))
    .sort((a, b) => b.score - a.score);
  const mine = scores.find((s) => s.id === championId)!;
  const score = Math.round(mine.score * 100);
  const tier = score >= 90 ? "S" : score >= 70 ? "A" : score >= 40 ? "B" : score >= 15 ? "C" : "D";
  return {
    tier,
    score,
    rank: scores.findIndex((s) => s.id === championId) + 1,
    of: scores.length,
    role,
  };
}
