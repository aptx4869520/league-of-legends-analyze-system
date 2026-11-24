/**
 * 選手頁總覽下方的分析（使用者 2026-11-05「都做」）：由選手每局資料計算，純函式、不碰資料庫。
 * - 隊伍生涯：依時間把連續替同一隊出賽的局合成一段；
 * - 年度趨勢：每年局數、勝率、KDA、分均傷害、分均補刀；
 * - 對戰隊伍、對位選手：交手局數、勝率與雙方數據；
 * - 比賽型態：藍紅方勝率、時長分布、決勝局（BO3 第 3 局、BO5 第 5 局）。
 */
import type { ParticipantStats } from "@/lib/domain/esports";
import { kdaRatio } from "@/lib/stats/kda";

export interface InsightGame {
  gameId: string;
  teamId: string;
  opponentId: string | null;
  won: boolean | null;
  scheduledAt: string;
  startedAt: string | null;
  endedAt: string | null;
  stats: ParticipantStats | null;
  side: "blue" | "red" | null;
  bestOf: number;
  ordinal: number;
}

export interface Tally {
  games: number;
  wins: number;
  rate: number | null;
}

const tally = (list: readonly InsightGame[]): Tally => {
  const decided = list.filter((g) => g.won !== null);
  const wins = decided.filter((g) => g.won).length;
  return { games: list.length, wins, rate: decided.length > 0 ? wins / decided.length : null };
};

export const gameMinutes = (g: Pick<InsightGame, "startedAt" | "endedAt">): number | null => {
  if (!g.startedAt || !g.endedAt) return null;
  const m = (Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 60_000;
  return Number.isFinite(m) && m > 5 && m < 90 ? m : null;
};

/** 一組局的 KDA 比率；沒有 K/D/A 的局不計入。 */
export function kdaOf(stats: ReadonlyArray<ParticipantStats | null>): number | "perfect" | null {
  const known = stats.filter(
    (s): s is ParticipantStats =>
      !!s && s.kills !== null && s.deaths !== null && s.assists !== null,
  );
  if (known.length === 0) return null;
  const sum = (k: "kills" | "deaths" | "assists") => known.reduce((n, s) => n + (s[k] ?? 0), 0);
  return kdaRatio(sum("kills"), sum("deaths"), sum("assists"));
}

/** 每分鐘平均（例如分均傷害）；沒有數值或時長的局不計入。 */
function perMinute(
  list: readonly InsightGame[],
  pick: (s: ParticipantStats) => number | null,
  statsOf: (g: InsightGame) => ParticipantStats | null = (g) => g.stats,
): number | null {
  const values = list
    .map((g) => {
      const s = statsOf(g);
      const v = s ? pick(s) : null;
      const m = gameMinutes(g);
      return v === null || m === null ? null : v / m;
    })
    .filter((v): v is number => v !== null);
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export interface CareerStint extends Tally {
  teamId: string;
  from: string;
  to: string;
}

/** 隊伍生涯（新到舊）：依時間順序，連續替同一隊出賽的局合成一段；回到舊隊會是新的一段。 */
export function careerTimeline(games: readonly InsightGame[]): CareerStint[] {
  const sorted = [...games].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const stints: Array<{ teamId: string; list: InsightGame[] }> = [];
  for (const g of sorted) {
    const last = stints.at(-1);
    if (last && last.teamId === g.teamId) last.list.push(g);
    else stints.push({ teamId: g.teamId, list: [g] });
  }
  return stints
    .map((s) => ({
      teamId: s.teamId,
      from: s.list[0].scheduledAt.slice(0, 10),
      to: s.list.at(-1)!.scheduledAt.slice(0, 10),
      ...tally(s.list),
    }))
    .reverse();
}

export interface YearTrend extends Tally {
  year: number;
  kda: number | "perfect" | null;
  dpm: number | null;
  cspm: number | null;
}

/** 年度趨勢（舊到新，畫折線用）。 */
export function yearTrend(games: readonly InsightGame[]): YearTrend[] {
  const byYear = new Map<number, InsightGame[]>();
  for (const g of games) {
    const y = Number(g.scheduledAt.slice(0, 4));
    byYear.set(y, [...(byYear.get(y) ?? []), g]);
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]) => ({
      year,
      ...tally(list),
      kda: kdaOf(list.map((g) => g.stats)),
      dpm: perMinute(list, (s) => s.damage),
      cspm: perMinute(list, (s) => s.cs),
    }));
}

export interface VsTeam extends Tally {
  teamId: string;
  kda: number | "perfect" | null;
}

/** 對戰隊伍：依交手局數排序，取前 limit 隊。 */
export function vsTeams(games: readonly InsightGame[], limit = 5): VsTeam[] {
  const byTeam = new Map<string, InsightGame[]>();
  for (const g of games)
    if (g.opponentId) byTeam.set(g.opponentId, [...(byTeam.get(g.opponentId) ?? []), g]);
  return [...byTeam.entries()]
    .map(([teamId, list]) => ({ teamId, ...tally(list), kda: kdaOf(list.map((g) => g.stats)) }))
    .sort((a, b) => b.games - a.games || (b.rate ?? 0) - (a.rate ?? 0))
    .slice(0, limit);
}

export interface LaneOpponent {
  gameId: string;
  playerId: string;
  handle: string;
  teamId: string;
  stats: ParticipantStats | null;
}

export interface LaneMatchup extends Tally {
  playerId: string;
  handle: string;
  teamId: string;
  /** 本人與對手在這些局的 KDA、分均傷害。 */
  mine: { kda: number | "perfect" | null; dpm: number | null };
  theirs: { kda: number | "perfect" | null; dpm: number | null };
}

/** 對位紀錄：同一局同位置的對手，依交手局數排序，取前 limit 位。 */
export function laneMatchups(
  games: readonly InsightGame[],
  opponents: readonly LaneOpponent[],
  limit = 5,
): LaneMatchup[] {
  const oppByGame = new Map(opponents.map((o) => [o.gameId, o]));
  const byPlayer = new Map<string, Array<{ g: InsightGame; o: LaneOpponent }>>();
  for (const g of games) {
    const o = oppByGame.get(g.gameId);
    if (o) byPlayer.set(o.playerId, [...(byPlayer.get(o.playerId) ?? []), { g, o }]);
  }
  return [...byPlayer.entries()]
    .map(([playerId, list]) => {
      const latest = list.reduce((a, b) => (a.g.scheduledAt > b.g.scheduledAt ? a : b));
      const theirStats = new Map(list.map(({ g, o }) => [g.gameId, o.stats]));
      return {
        playerId,
        handle: latest.o.handle,
        teamId: latest.o.teamId,
        ...tally(list.map((x) => x.g)),
        mine: {
          kda: kdaOf(list.map((x) => x.g.stats)),
          dpm: perMinute(
            list.map((x) => x.g),
            (s) => s.damage,
          ),
        },
        theirs: {
          kda: kdaOf(list.map((x) => x.o.stats)),
          dpm: perMinute(
            list.map((x) => x.g),
            (s) => s.damage,
            (g) => theirStats.get(g.gameId) ?? null,
          ),
        },
      };
    })
    .sort((a, b) => b.games - a.games || (b.rate ?? 0) - (a.rate ?? 0))
    .slice(0, limit);
}

/** 比賽時長分段（分鐘）。 */
export const LENGTH_BUCKETS = [
  { label: "<25", max: 25 },
  { label: "25–30", max: 30 },
  { label: "30–35", max: 35 },
  { label: "35–40", max: 40 },
  { label: "40+", max: Infinity },
] as const;

export interface MatchStyle {
  blue: Tally;
  red: Tally;
  /** 平均時長（分鐘）與樣本數。 */
  avgMinutes: { value: number | null; games: number };
  lengths: Array<{ label: string } & Tally>;
  /** 決勝局：BO3 第 3 局、BO5 第 5 局。 */
  decisive: Tally;
}

export function matchStyle(games: readonly InsightGame[]): MatchStyle {
  const timed = games
    .map((g) => ({ g, m: gameMinutes(g) }))
    .filter((x): x is { g: InsightGame; m: number } => x.m !== null);
  let lower = 0;
  const lengths = LENGTH_BUCKETS.map((b) => {
    const list = timed.filter((x) => x.m >= lower && x.m < b.max).map((x) => x.g);
    lower = b.max;
    return { label: b.label, ...tally(list) };
  });
  return {
    blue: tally(games.filter((g) => g.side === "blue")),
    red: tally(games.filter((g) => g.side === "red")),
    avgMinutes: {
      value: timed.length > 0 ? timed.reduce((n, x) => n + x.m, 0) / timed.length : null,
      games: timed.length,
    },
    lengths,
    decisive: tally(games.filter((g) => g.bestOf > 1 && g.ordinal === g.bestOf)),
  };
}
