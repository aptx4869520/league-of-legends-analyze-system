/**
 * 選手頁用的評分與轉會資訊（使用者 2026-11-24：選手頁加 Rating 區塊、合約區加轉會狀態）。
 * 評分、名次、成就與 POM 來自轉會評分服務（`transfer-score.ts`、ADR-514），和轉會頁同一套數字；
 * 轉會狀態、來自／去向、在隊期間來自轉會看板的懸停卡資料（`transfer-insights.ts`）。
 */
import { pomTallies } from "./match-mvps";
import { readTransferNews } from "./transfer-news-service";
import { SEGMENT_WEIGHTS, transferScores, type Segment } from "./transfer-score";
import { INTL_NAMES, transferInsights, type TransferPlayerCard } from "./transfer-insights";
import { TRANSFER_LEAGUES, getTransfersService } from "./transfers-service";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";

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
  /** 選手評分（0～100）。 */
  base: number;
  /** 同位置名次（全部支援賽區、出賽 20 局以上）；場數不足為 null。 */
  roleRank: { rank: number; of: number } | null;
  /** 各賽段的表現分（同評分刻度，平均約 50），依權重高到低；沒打的賽段 score 為 null。 */
  segments: Array<{ key: Segment; label: string; weight: number; score: number | null }>;
  /** 成就加分（折舊後）與各賽事。 */
  intl: number;
  /**
   * 成就換算成滿分 100（使用者 2026-11-24：選手頁用 100 分制）：以同一年成就最高的選手為 100，按比例換算。
   * 原始加分（intl）仍是轉會頁戰隊評分用的數字。
   */
  honorsScore: number;
  honors: Array<{
    event: string;
    logo: string | null;
    year: number;
    place: string | null;
    points: number;
  }>;
  /** 這一年的 POM 次數（Leaguepedia）。 */
  pom: number;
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
    base: round1(me.base),
    roleRank: me.roleRank,
    segments,
    intl: round1(me.intl),
    honorsScore: (() => {
      const top = Math.max(0, ...[...board.players.values()].map((p) => p.intl));
      return top > 0 ? Math.round((me.intl / top) * 100) : 0;
    })(),
    honors: me.intlEvents
      .filter((e) => e.points * e.weight >= 1)
      .slice(0, 3)
      .map((e) => ({
        event: INTL_NAMES[e.competitionId] ?? e.competitionId,
        logo: competitionLogoSrc(e.competitionId),
        year: e.year,
        place: e.place,
        points: round1(e.points * e.weight),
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
function cachedInsights(board: Parameters<typeof transferInsights>[0]) {
  const newsAt = readTransferNews()?.fetchedAt ?? null;
  const hit = insightCache.get(board);
  if (hit && hit.newsAt === newsAt) return hit.value;
  const value = transferInsights(board);
  insightCache.set(board, { newsAt, value });
  return value;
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
