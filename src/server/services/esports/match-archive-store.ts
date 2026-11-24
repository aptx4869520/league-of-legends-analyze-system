/**
 * 賽後存檔（ADR-072）：即時分析頁的資料（各局走勢、物件、局勢分析、選手數據）、盤口、B 站預測與虎撲評分，
 * 比賽結束後存到 `data/archive/matches/<eventId>.json`，讓系列賽頁之後仍能查看；即時資料源掉出時間窗後
 * 即時分析頁與 `/api/v1/live/[eventId]` 也改讀這份存檔。只負責讀寫，收集在 `match-archive.ts`。
 * 存在 data/archive（不是 data/cache）：這是賽事紀錄，不是可重抓的快取。
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { LiveGameView, LiveScheduleItem } from "@/lib/live/live-game";
import type { LiveBilibiliGuess } from "@/server/services/predict/bilibili-guess-service";
import type { LiveBookmakerOdds } from "@/server/services/predict/bookmaker-odds-service";
import type { LiveHupuScores } from "@/server/services/predict/hupu-score-service";
import type { LiveKalshiOdds } from "@/server/services/predict/kalshi-service";
import type { LiveMarketOdds } from "@/server/services/predict/market-service";
import type { LiveGameSummary } from "./live-game-service";

export interface MatchArchive {
  version: 1;
  eventId: string;
  localSeriesId: string | null;
  /** 第一次與最後一次存檔時間。 */
  createdAt: string;
  savedAt: string;
  item: LiveScheduleItem;
  /** 局數 → 該局最後的資料（只存已打完的局）。 */
  games: Record<string, LiveGameView>;
  summaries: LiveGameSummary[];
  market: LiveMarketOdds | null;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
  hupu: LiveHupuScores | null;
}

export const archiveDir = (base = path.join(process.cwd(), "data", "archive", "matches")) => base;

const safe = (id: string) => /^\d{1,30}$/.test(id);

export function readArchive(eventId: string, dir = archiveDir()): MatchArchive | null {
  if (!safe(eventId)) return null;
  const file = path.join(dir, `${eventId}.json`);
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  try {
    return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as MatchArchive;
  } catch {
    return null;
  }
}

/** 本機系列賽 → 存檔（掃描目錄；存檔數量少，不另建索引）。 */
export function archiveForSeries(seriesId: string, dir = archiveDir()): MatchArchive | null {
  if (!existsSync(/*turbopackIgnore: true*/ dir)) return null;
  for (const f of readdirSync(/*turbopackIgnore: true*/ dir)) {
    if (!f.endsWith(".json")) continue;
    const a = readArchive(f.slice(0, -5), dir);
    if (a?.localSeriesId === seriesId) return a;
  }
  return null;
}

export function writeArchive(archive: MatchArchive, dir = archiveDir()) {
  if (!safe(archive.eventId)) throw new Error("賽事 ID 格式不符");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${archive.eventId}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(archive));
  renameSync(`${file}.tmp`, file);
}

/**
 * 合併新舊存檔：新的取不到（null）時保留舊的（例如盤口在比賽結束後下架、虎撲暫時連不上）；
 * 各局以新資料為準，舊存檔有、新的沒有的局保留。
 */
export function mergeArchive(prev: MatchArchive | null, next: MatchArchive): MatchArchive {
  if (!prev) return next;
  const keep = <K extends "market" | "kalshi" | "bookmaker" | "bilibili" | "hupu">(k: K) =>
    next[k] ?? prev[k];
  return {
    ...next,
    createdAt: prev.createdAt,
    localSeriesId: next.localSeriesId ?? prev.localSeriesId,
    games: { ...prev.games, ...next.games },
    summaries: next.summaries.length >= prev.summaries.length ? next.summaries : prev.summaries,
    market: keep("market"),
    kalshi: keep("kalshi"),
    bookmaker: keep("bookmaker"),
    bilibili: keep("bilibili"),
    hupu: keep("hupu"),
  };
}
