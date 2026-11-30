/**
 * 選手評分排行（使用者 2026-11-25：排行頁 Players 分頁，依選手評分排序）。
 * 評分沿用轉會評分的 base（跨賽區可比的 0～100）＋成就加分 intl，和選手頁 Rating 卡、隊伍頁選手卡同一份資料；
 * 只列出賽 20 局以上的人（同 roleRank 的門檻），名次依目前篩選（路線、賽區）重新排。
 */
import type { Role, Team } from "@/lib/domain/esports";
import { memoByStamp } from "@/server/db/change-stamp";
import { getDatabase } from "@/server/db/client";
import { getCompetitionService } from "./competition-service";
import type { KdaSummary } from "./team-service";
import {
  RANK_MIN_GAMES,
  SEGMENT_WEIGHTS,
  transferScores,
  type PlayerTransferScore,
  type Segment,
} from "./transfer-score";

export interface PlayerRankingRow {
  rank: number;
  playerId: string;
  handle: string;
  role: Role;
  team: Team | null;
  league: string | null;
  base: number;
  intl: number;
  games: number;
  wins: number;
  /** 各賽段表現分（同評分刻度，沒打的賽段沒有）：評分由這些依權重組成（使用者 2026-11-25：列出影響分數的數據）。 */
  segments: Partial<Record<Segment, number>>;
}

/** GPR 的賽區代號（lck、cblol-brazil…）對到本站聯賽 ID（lck、cblol…）。 */
const leagueMatches = (league: string | null, slug: string) =>
  !!league && (slug === league || slug.startsWith(`${league}-`));

export function playerRankings(
  year: number,
  filter: { role?: Role | null; leagueSlug?: string | null } = {},
): PlayerRankingRow[] {
  const board = transferScores(year);
  return [...board.players.values()]
    .filter(
      (p) =>
        p.games >= RANK_MIN_GAMES &&
        (!filter.role || p.role === filter.role) &&
        (!filter.leagueSlug || leagueMatches(p.league, filter.leagueSlug)),
    )
    .sort((a, b) => b.base - a.base)
    .map((p, i) => ({
      rank: i + 1,
      playerId: p.playerId,
      handle: p.handle,
      role: p.role,
      team: p.team,
      league: p.league,
      base: Math.round(p.base * 10) / 10,
      intl: Math.round(p.intl * 10) / 10,
      games: p.games,
      wins: p.wins,
      segments: Object.fromEntries(
        Object.entries(p.segments).map(([k, v]) => [k, Math.round((v ?? 0) * 10) / 10]),
      ) as Partial<Record<Segment, number>>,
    }));
}

/** 只算聯賽賽段（S1／S2／S3）的評分：各賽段評分依權重平均（不含國際賽與成就加分）。 */
const LEAGUE_SEGMENTS: Segment[] = ["S1", "S2", "S3"];
function leagueOnlyScore(p: PlayerTransferScore): number | null {
  let sum = 0;
  let w = 0;
  for (const s of LEAGUE_SEGMENTS) {
    const v = p.segments[s];
    if (v == null) continue;
    sum += SEGMENT_WEIGHTS[s] * v;
    w += SEGMENT_WEIGHTS[s];
  }
  return w > 0 ? sum / w : null;
}

/** 某聯賽某年各選手的 KDA（只算該聯賽的比賽）；依資料庫變更戳記快取。 */
function leagueKda(league: string, year: number): Map<string, KdaSummary["ratio"]> {
  return memoByStamp(getDatabase(), `leagueKda:v1:${league}:${year}`, () => {
    const d = getCompetitionService().detail(league, year);
    return new Map((d?.players ?? []).map((p) => [p.playerId, p.kda.ratio]));
  });
}

/**
 * 某位選手「只算聯賽內」的數字（使用者 2026-11-25：隊伍頁選手卡切換到聯賽時，名次、評分、KDA 都換成聯賽內）：
 * 評分＝聯賽賽段的評分平均，名次＝同聯賽、同路線依這個評分排（門檻同全球名次：出賽 20 局以上），
 * KDA＝只算這個聯賽當年的比賽。場數不足或沒有聯賽時為 null。
 */
export function leagueRoleRank(
  playerId: string,
  year: number,
): {
  rank: number;
  of: number;
  league: string;
  score: number | null;
  kda: KdaSummary["ratio"];
} | null {
  const board = transferScores(year);
  const me = board.players.get(playerId);
  if (!me?.league || me.games < RANK_MIN_GAMES) return null;
  const peers = [...board.players.values()]
    .filter((p) => p.role === me.role && p.league === me.league && p.games >= RANK_MIN_GAMES)
    .map((p) => ({ id: p.playerId, v: leagueOnlyScore(p) ?? -1 }))
    .sort((a, b) => b.v - a.v);
  const score = leagueOnlyScore(me);
  return {
    rank: peers.findIndex((p) => p.id === playerId) + 1,
    of: peers.length,
    league: me.league,
    score: score === null ? null : Math.round(score * 10) / 10,
    kda: leagueKda(me.league, year).get(playerId) ?? null,
  };
}
