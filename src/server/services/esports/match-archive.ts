/**
 * 賽後存檔的收集（ADR-072）：把即時分析頁看得到的資料整理成一份存檔（`match-archive-store.ts`）。
 * - 賽事還在即時賽程裡：直接用；已掉出時間窗：依本機系列賽的開賽時間向 LoL Esports 網站查回當天賽事，
 *   登記給即時對局服務後補抓各局（即時資料源仍保留已結束的局）。
 * - 盤口、B 站預測、虎撲評分取不到時保留舊存檔的內容（`mergeArchive`）。
 * - 即時分析頁看比賽時在背景自動存（同一場 10 分鐘內只存一次）；`npm run archive:match` 手動補存。
 */
import type { LiveGameView, LiveScheduleItem } from "@/lib/live/live-game";
import { getDatabase } from "@/server/db/client";
import { fetchEvents, type LolesportsEvent } from "@/server/providers/lolesports-live/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { getBilibiliGuessService } from "@/server/services/predict/bilibili-guess-service";
import { getBookmakerOddsService } from "@/server/services/predict/bookmaker-odds-service";
import { getHupuScoreService } from "@/server/services/predict/hupu-score-service";
import { getKalshiService } from "@/server/services/predict/kalshi-service";
import { getMarketService, marketSlugFor } from "@/server/services/predict/market-service";
import { getLiveGameService } from "./live-game-service";
import { matchEvents } from "./live-score-service";
import { mergeArchive, readArchive, writeArchive, type MatchArchive } from "./match-archive-store";

const HOUR = 3_600_000;
const SOURCE_WAIT_MS = 15_000;

const withTimeout = <T>(p: Promise<T>, ms = SOURCE_WAIT_MS): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

function toItem(e: LolesportsEvent, localSeriesId: string | null): LiveScheduleItem {
  return {
    eventId: e.id,
    startTime: e.startTime,
    state: e.state,
    leagueSlug: e.leagueSlug,
    blockName: e.blockName,
    bestOf: e.bestOf,
    teams: e.teams,
    games: e.games.map((g) => ({ number: g.number, state: g.state, hasId: !!g.id })),
    localSeriesId,
  };
}

/** 找賽事：先看即時賽程，再依本機系列賽的開賽時間向 LoL Esports 網站查（前後 12 小時）。 */
async function findEvent(input: {
  eventId?: string;
  seriesId?: string;
}): Promise<LiveScheduleItem | null> {
  const live = getLiveGameService();
  const schedule = await live.schedule();
  const hit = schedule?.items.find(
    (i) =>
      (input.eventId && i.eventId === input.eventId) ||
      (input.seriesId && i.localSeriesId === input.seriesId),
  );
  if (hit) return hit;
  if (!input.seriesId) return readArchive(input.eventId ?? "")?.item ?? null;
  const repo = new EsportsRepository(getDatabase());
  const series = repo.series(input.seriesId);
  if (!series) return null;
  const at = Date.parse(series.scheduledAt);
  const events = await fetchEvents({
    from: new Date(at - 12 * HOUR),
    to: new Date(at + 12 * HOUR),
  });
  const local = repo.listSeries({
    from: new Date(at - 12 * HOUR).toISOString(),
    to: new Date(at + 12 * HOUR).toISOString(),
  });
  const match = matchEvents(local, events).get(input.seriesId);
  if (!match) return null;
  live.registerEvent(match.event);
  return toItem(match.event, input.seriesId);
}

/** 收集並寫入存檔；找不到賽事時回傳 null。 */
export async function saveMatchArchive(input: {
  eventId?: string;
  seriesId?: string;
}): Promise<MatchArchive | null> {
  const item = await findEvent(input);
  if (!item) return null;
  const live = getLiveGameService();
  const now = new Date().toISOString();

  const games: Record<string, LiveGameView> = {};
  for (const g of item.games) {
    if (g.state !== "completed" || !g.hasId) continue;
    const view = await withTimeout(live.game(item.eventId, g.number), 60_000);
    if (view && view.state === "finished") games[g.number] = view;
  }
  const summaries = (await withTimeout(live.gameSummaries(item.eventId), 60_000)) ?? [];
  const slug = marketSlugFor([item.eventId, item.localSeriesId]);
  const base = { startTime: item.startTime, teams: item.teams };
  const [market, kalshi, bookmaker, bilibili, hupu] = await Promise.all([
    withTimeout(getMarketService().forLiveEvent({ slug, ...base })),
    withTimeout(getKalshiService().forLiveEvent(base)),
    withTimeout(getBookmakerOddsService().forLiveEvent(base)),
    withTimeout(getBilibiliGuessService().forLiveEvent(base)),
    withTimeout(getHupuScoreService().forLiveEvent(base)),
  ]);

  const prev = readArchive(item.eventId);
  const next = mergeArchive(prev, {
    version: 1,
    eventId: item.eventId,
    localSeriesId: item.localSeriesId,
    createdAt: now,
    savedAt: now,
    item,
    games,
    summaries,
    market,
    kalshi,
    bookmaker,
    bilibili,
    hupu,
  });
  writeArchive(next);
  return next;
}

const lastRun = new Map<string, number>();

/**
 * 背景存檔（即時分析頁用）：有已打完的局才存，同一場 10 分鐘內只存一次；不等結果、失敗不影響頁面。
 */
export function archiveInBackground(item: LiveScheduleItem) {
  if (!item.games.some((g) => g.state === "completed")) return;
  const t = Date.now();
  if (t - (lastRun.get(item.eventId) ?? 0) < 10 * 60_000) return;
  lastRun.set(item.eventId, t);
  void saveMatchArchive({ eventId: item.eventId }).catch((e) =>
    console.warn(`賽後存檔失敗（${item.eventId}）：${(e as Error).message}`),
  );
}

const hupuLastTry = new Map<string, number>();

/**
 * 賽後才補齊的虎撲評分（使用者 2026-11-06：存檔只留 3 路）：賽後不久很多選手還沒人評分，存檔之後又不再更新。
 * 打開系列賽頁時，存檔不完整（不足 10 位，或有人缺局）就重抓；有變完整才寫回。最多等 2.5 秒，來不及下次打開再看。
 */
export async function refreshArchiveHupu(archive: MatchArchive): Promise<MatchArchive> {
  const games = Math.max(archive.summaries.length, 1);
  const players = archive.hupu?.players ?? [];
  const total = (list: typeof players) => list.reduce((n, p) => n + p.games.length, 0);
  if (!archive.hupu || total(players) >= 10 * games) return archive;
  const t = Date.now();
  if (t - (hupuLastTry.get(archive.eventId) ?? 0) < 30_000) return archive;
  hupuLastTry.set(archive.eventId, t);
  const fetched = await withTimeout(
    getHupuScoreService().forLiveEvent({
      startTime: archive.item.startTime,
      teams: archive.item.teams,
    }),
    2_500,
  ).catch(() => null);
  if (!fetched || total(fetched.players) <= total(players)) return archive;
  const next = { ...archive, hupu: fetched };
  writeArchive(next);
  return next;
}
