import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
/**
 * 選手頁用的評分與轉會資訊（使用者 2026-11-24：選手頁加 Rating 區塊、合約區加轉會狀態）。
 * 評分、名次、成就與 POM 來自轉會評分服務（`transfer-score.ts`、ADR-514），和轉會頁同一套數字；
 * 轉會狀態、來自／去向、在隊期間來自轉會看板的懸停卡資料（`transfer-insights.ts`）。
 */
import { pomTallies } from "./match-mvps";
import { readTransferNews } from "./transfer-news-service";
import { SEGMENT_WEIGHTS, transferScores, type Segment } from "./transfer-score";
import {
  INTL_NAMES,
  transferInsights,
  type RosterMember,
  type TransferPlayerCard,
} from "./transfer-insights";
import { TRANSFER_LEAGUES, getTransfersService } from "./transfers-service";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { careerHonors, seasonResults, type CareerHonors } from "./career-honors";
import { getDatabase } from "@/server/db/client";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 賽段名稱（英文標籤，UI 原則 36）。 */
const SEGMENT_LABELS: Record<Segment, string> = {
  S1: "Split 1",
  F: "First Stand",
  S2: "Split 2",
  M: "MSI",
  S3: "Split 3",
  W: "Worlds",
};

export interface PlayerRating {
  year: number;
  role: string;
  games: number;
  wins: number;
  /** 選手評分（0～100）。 */
  base: number;
  /** 同位置名次（全部支援賽區、出賽 20 局以上）；場數不足為 null。 */
  roleRank: { rank: number; of: number } | null;
  /** 各賽段的表現分（同評分刻度，平均約 50），依權重高到低；沒打的賽段 score 為 null。 */
  segments: Array<{ key: Segment; label: string; weight: number; score: number | null }>;
  /**
   * 生涯成就（使用者 2026-11-25，`career-honors.ts`）：和轉會頁的近期成就加分分開，國際賽不折舊、
   * 含國內冠亞軍（固定賽區權重、年度分攤）、連冠加成，飽和換算成 0～100（不會滿分）。沒有任何成績為 null。
   */
  career: {
    score: number;
    raw: number;
    /**
     * 生涯成就分的名次（使用者 2026-11-28：分數和冠軍數中間加 World／賽區名次）：選手和選手比、教練和教練比。
     * 賽區＝國內加分最多的聯賽（沒有國內成績時為 null）。
     */
    ranks: {
      world: { rank: number; of: number };
      region: { code: string; logo: string | null; rank: number; of: number } | null;
    } | null;
    titles: Array<{ event: string; logo: string | null; count: number; intl: boolean }>;
    /** 全部有加分的成績（依賽事類別、新到舊）；卡片下方逐項列出（使用者 2026-11-25：下面太空）。 */
    top: Array<{
      event: string;
      logo: string | null;
      year: number;
      place: string | null;
      points: number;
      streak: boolean;
    }>;
  } | null;
  /** 轉會頁用的近期成就加分（近三屆國際賽折舊，transfer-score 的 intl），卡片上懸停說明。 */
  recentHonors: number;
  /** 歷年盃賽名次（KeSPA Cup 等，2023 年起）：經歷分頁列出、不計分（使用者 2026-11-25）。 */
  cups: Array<{
    event: string;
    logo: string | null;
    year: number;
    place: string;
    placement: number | null;
  }>;
  /** 當年各賽事成績（使用者 2026-11-25 選 C：卡片下方的清單跟著年份）：國際賽在前，國內新到舊。 */
  season: Array<{
    competitionId: string;
    event: string;
    logo: string | null;
    place: string;
    placement: number | null;
    /** 盃賽：只列出、不計分（使用者 2026-11-25）。 */
    cup: boolean;
  }>;
  /** 這一年的 POM 次數（Leaguepedia）。 */
  pom: number;
}

export const eventName = (id: string) =>
  INTL_NAMES[id] ?? SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id.toUpperCase();

/** 生涯成就轉成顯示用資料（選手頁、教練頁共用）。 */
/** 國內加分最多的聯賽（同分取較近的年份）；沒有國內成績為 null。 */
function homeLeague(h: CareerHonors): string | null {
  const sum = new Map<string, { points: number; year: number }>();
  for (const i of h.items) {
    if (i.kind !== "domestic") continue;
    const cur = sum.get(i.competitionId) ?? { points: 0, year: 0 };
    sum.set(i.competitionId, { points: cur.points + i.points, year: Math.max(cur.year, i.year) });
  }
  let best: string | null = null;
  for (const [id, v] of sum) {
    const b = best ? sum.get(best)! : null;
    if (!b || v.points > b.points || (v.points === b.points && v.year > b.year)) best = id;
  }
  return best;
}

/** 名次：原始分比較（換算後的整數分數同分很多），同原始分同名次。 */
function rankIn(pool: CareerHonors[], me: CareerHonors) {
  return { rank: pool.filter((x) => x.raw > me.raw).length + 1, of: pool.length };
}

const rankPools = new WeakMap<
  Map<string, CareerHonors>,
  { all: CareerHonors[]; byLeague: Map<string, CareerHonors[]> }
>();

function honorRanks(
  h: CareerHonors,
  pool: Map<string, CareerHonors>,
): NonNullable<PlayerRating["career"]>["ranks"] {
  let cached = rankPools.get(pool);
  if (!cached) {
    const all = [...pool.values()].filter((x) => x.raw > 0);
    const byLeague = new Map<string, CareerHonors[]>();
    for (const x of all) {
      const l = homeLeague(x);
      if (l) byLeague.set(l, [...(byLeague.get(l) ?? []), x]);
    }
    cached = { all, byLeague };
    rankPools.set(pool, cached);
  }
  const league = homeLeague(h);
  return {
    world: rankIn(cached.all, h),
    region: league
      ? {
          code: eventName(league),
          logo: competitionLogoSrc(league),
          ...rankIn(cached.byLeague.get(league) ?? [h], h),
        }
      : null,
  };
}

/** pool：同類的人（選手 careerHonors()、教練 coachCareerHonors()），用來排名次；省略時不算名次。 */
export function careerView(
  h: CareerHonors | undefined,
  pool?: Map<string, CareerHonors>,
): PlayerRating["career"] {
  if (!h || h.raw <= 0) return null;
  return {
    score: h.score,
    raw: h.raw,
    ranks: pool ? honorRanks(h, pool) : null,
    titles: h.titles.map((t) => ({
      event: eventName(t.competitionId),
      logo: competitionLogoSrc(t.competitionId),
      count: t.count,
      intl: t.kind === "intl",
    })),
    // 依賽事類別排（使用者 2026-11-25：不要依加分排）：照冠軍數那一行的順序（國際賽在前、國內依賽區權重），
    // 沒拿過冠軍的賽事接在後面（國際賽先），同一項賽事新到舊、同年後面的賽段在前、再依名次。
    top: [...h.items]
      .sort((a, b) => {
        const order = (i: (typeof h.items)[number]) => {
          const k = h.titles.findIndex((t) => t.competitionId === i.competitionId);
          return k >= 0 ? k : h.titles.length + (i.kind === "intl" ? 0 : 1);
        };
        return (
          order(a) - order(b) ||
          a.competitionId.localeCompare(b.competitionId) ||
          b.year - a.year ||
          // 同年多個賽段：後面的賽段在前（Summer 在 Spring 前），edition 是「開賽日期|賽事頁」。
          b.edition.localeCompare(a.edition) ||
          (parseInt(a.place ?? "99") || 99) - (parseInt(b.place ?? "99") || 99)
        );
      })
      .map((i) => ({
        event:
          i.split && i.kind === "domestic"
            ? `${eventName(i.competitionId)} ${i.split}`
            : eventName(i.competitionId),
        logo: competitionLogoSrc(i.competitionId),
        year: i.year,
        place: i.place,
        points: Math.round(i.points * 10) / 10,
        streak: i.streak,
      })),
  };
}

/** 某位選手某一年的評分；沒有資料（當年沒出賽、沒收錄的聯賽）為 null。 */
export function playerRating(playerId: string, year: number): PlayerRating | null {
  const board = transferScores(year);
  const me = board.players.get(playerId);
  if (!me) return null;
  const segments = (Object.keys(SEGMENT_WEIGHTS) as Segment[])
    .map((key) => ({
      key,
      label: SEGMENT_LABELS[key],
      weight: SEGMENT_WEIGHTS[key],
      score: me.segments[key] == null ? null : Math.round(me.segments[key]!),
    }))
    .sort((a, b) => b.weight - a.weight);
  return {
    year,
    role: me.role,
    games: me.games,
    wins: me.wins,
    base: round1(me.base),
    roleRank: me.roleRank,
    segments,
    career: careerView(careerHonors().get(playerId), careerHonors()),
    recentHonors: round1(me.intl),
    cups: Array.from({ length: Math.max(0, year - 2022) }, (_, i) => year - i).flatMap((y) =>
      (seasonResults(y).get(playerId) ?? [])
        .filter((r) => r.kind === "cup")
        .map((r) => ({
          event: eventName(r.competitionId),
          logo: competitionLogoSrc(r.competitionId),
          year: y,
          place: r.place,
          placement: r.placement,
        })),
    ),
    season: (seasonResults(year).get(playerId) ?? []).map((r) => ({
      competitionId: r.competitionId,
      event: r.split ? `${eventName(r.competitionId)} ${r.split}` : eventName(r.competitionId),
      logo: competitionLogoSrc(r.competitionId),
      place: r.place,
      placement: r.placement,
      cup: r.kind === "cup",
    })),
    pom: pomTallies().get(playerId)?.byYear[String(year)] ?? 0,
  };
}

/**
 * 這位選手在本季轉會期的狀態（續留、新加入、可能轉會、合約到期、離隊…）、來自／去向與在隊期間。
 * 依序找各賽區的轉會看板，新賽季那一筆優先（目前的狀態），沒有再用上季那一筆。
 */
/**
 * 各賽區轉會看板的懸停卡資料快取：看板物件不變（轉會資料沒更新）且消息檔取得時間相同就沿用，
 * 選手頁不必每次重算（重算一個賽區約 0.3～1 秒）。
 */
const insightCache = new WeakMap<
  object,
  { newsAt: string | null; value: ReturnType<typeof transferInsights> }
>();
export function cachedInsights(board: Parameters<typeof transferInsights>[0]) {
  const newsAt = readTransferNews()?.fetchedAt ?? null;
  const hit = insightCache.get(board);
  if (hit && hit.newsAt === newsAt) return hit.value;
  const value = transferInsights(board);
  insightCache.set(board, { newsAt, value });
  return value;
}

/**
 * 隊伍頁用的戰隊評分與陣容資料（使用者 2026-11-25：隊伍頁加戰隊評分區、選手卡補評分、主教練補勝率與名次）：
 * 沿用轉會看板已算好的數字（今年＝看板的 prevYear）。找不到這隊（沒收錄的聯賽）時為 null。
 * season＝"next"（使用者 2026-11-26：休賽季隊伍頁預設看 2027）：看板右欄的下季陣容評分，
 * 名次與平均也改和各隊的下季陣容比（還沒補齊的隊伍沿用今年的分數，同轉會頁點圖）。
 */
export function teamRosterInsight(
  teamId: string,
  season: "prev" | "next" = "prev",
): {
  year: number;
  score: number | null;
  rank: { rank: number; of: number } | null;
  avg: number | null;
  leagueCode: string;
  leagueLogo: string | null;
  field: Array<{ teamId: string; code: string; score: number }>;
  members: RosterMember[];
} | null {
  const svc = getTransfersService();
  for (const league of TRANSFER_LEAGUES) {
    const board = svc.board(league);
    if (!board || board.historical) continue;
    const insights = cachedInsights(board);
    const card = insights.rosterCards[teamId];
    if (!card) continue;
    const next = season === "next";
    const score =
      (next ? insights.teams[teamId]?.rosterNext : insights.teams[teamId]?.rosterPrev) ?? null;
    const field = card.field.flatMap((f) => {
      const v = next ? f.next : f.prev;
      return v === null ? [] : [{ teamId: f.teamId, code: f.code, score: v }];
    });
    const rank =
      score === null
        ? null
        : { rank: field.filter((f) => f.score > score).length + 1, of: field.length };
    return {
      year: next ? card.nextYear : card.prevYear,
      score,
      rank,
      avg: next
        ? field.length > 0
          ? field.reduce((s, f) => s + f.score, 0) / field.length
          : null
        : card.rosterAvg,
      leagueCode: card.leagueCode,
      leagueLogo: card.leagueLogo,
      field,
      members: next ? card.next : card.prev,
    };
  }
  return null;
}

export function playerTransferCard(
  playerId: string,
  handle: string,
): (TransferPlayerCard & { teamName: string }) | null {
  const svc = getTransfersService();
  const name = handle.toLowerCase();
  // 新賽季名單上的人常常沒有選手 ID（名單異動只有名字），所以也用名字比對。
  const same = (p: { name: string; playerId: string | null } | null) =>
    !!p && (p.playerId === playerId || p.name.toLowerCase() === name);
  for (const league of TRANSFER_LEAGUES) {
    const board = svc.board(league);
    if (!board || board.historical) continue;
    const hit = board.teams.find((t) => t.rows.some((r) => same(r.prev) || same(r.next)));
    if (!hit) continue;
    const insights = cachedInsights(board);
    const entries = Object.entries(insights.cards).filter(
      ([, c]) => c.playerId === playerId || c.name.toLowerCase() === name,
    );
    const pick = entries.find(([k]) => k.endsWith("|next")) ?? entries[0];
    if (!pick) return null;
    const teamId = pick[0].split("|")[0];
    const team = board.teams.find((t) => t.team.id === teamId)?.team.name ?? hit.team.name;
    return { ...pick[1], teamName: team };
  }
  return null;
}

/**
 * 選手生涯的綜合勝率（使用者 2026-11-28：Career Honors 卡加綜合勝率）：本站收錄的所有已完成對局，
 * 依出賽隊伍是否獲勝計算；教練改用任期內執教隊伍的國內＋國際合計（coach-profile）。
 */
export function playerCareerRecord(playerId: string): { wins: number; games: number } {
  const row = getDatabase()
    .prepare(
      `SELECT COUNT(*) AS games, SUM(CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END) AS wins
         FROM game_participant gp JOIN game g ON g.id = gp.game_id
        WHERE gp.player_id = ? AND g.status = 'completed' AND g.winner_team_id IS NOT NULL`,
    )
    .get(playerId) as { games: number; wins: number | null };
  return { wins: row.wins ?? 0, games: row.games };
}
