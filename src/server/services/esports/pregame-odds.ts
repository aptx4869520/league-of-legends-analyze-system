/**
 * 每局賽前的盤口快照（使用者 2026-11-09，ADR-280）：Kalshi、Pinnacle、B 站只有一筆最後的快照，
 * 選某一局時對不上「該局開打前」。這裡在系列賽開始前與局與局之間，持續把這三個來源當下的資料
 * 記成「下一局的賽前」；那一局一開打（官方在 BP 開始時就標成進行中）就不再更新，最後一筆就是賽前價格。
 *
 * - 不另外發請求：只讀三個服務本來就會取得的資料（Pinnacle 受每月額度限制，值最舊可能約 1 小時前）。
 * - 觸發：即時分析頁打開、頁面每 15 秒的輪詢 API；同一場每分鐘最多一次。沒人在看就不會記錄。
 * - 存在 `data/archive/pregame/<eventId>.json`（賽事紀錄，不提交），與賽後存檔分開，互不覆蓋。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LiveScheduleItem } from "@/lib/live/live-game";
import {
  getBilibiliGuessService,
  type LiveBilibiliGuess,
} from "@/server/services/predict/bilibili-guess-service";
import {
  getBookmakerOddsService,
  type LiveBookmakerOdds,
} from "@/server/services/predict/bookmaker-odds-service";
import { getKalshiService, type LiveKalshiOdds } from "@/server/services/predict/kalshi-service";

export interface PreGameOdds {
  /** 最後一次記錄的時間（＝該局開打前最後看到的時間）。 */
  at: string;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
}

export interface PreGameFile {
  eventId: string;
  /** 局數 → 該局開打前最後的快照。 */
  games: Record<string, PreGameOdds>;
}

export const preGameDir = (base = path.join(process.cwd(), "data", "archive", "pregame")) => base;
const safe = (id: string) => /^\d{1,30}$/.test(id);

export function readPreGame(eventId: string, dir = preGameDir()): PreGameFile | null {
  if (!safe(eventId)) return null;
  const file = path.join(dir, `${eventId}.json`);
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  try {
    return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as PreGameFile;
  } catch {
    return null;
  }
}

function writePreGame(data: PreGameFile, dir = preGameDir()) {
  if (!safe(data.eventId)) throw new Error("賽事 ID 格式不符");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${data.eventId}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
}

/**
 * 現在該記錄哪一局的賽前：系列賽已結束或有局正在進行 → null；
 * 否則是第一個還沒開始的局（系列賽未開始就是第 1 局）。來源沒列出各局時，未開始的系列賽視為第 1 局。
 */
export function nextGameToCapture(item: Pick<LiveScheduleItem, "state" | "games">): number | null {
  if (item.state === "completed") return null;
  if (item.games.some((g) => g.state === "inProgress")) return null;
  const next = item.games
    .filter((g) => g.state === "unstarted")
    .sort((a, b) => a.number - b.number)[0];
  if (next) return next.number;
  return item.state === "unstarted" && item.games.length === 0 ? 1 : null;
}

/** 合併一筆快照：三個來源有任一取得才寫；取不到的來源保留這一局上一次的值。 */
export function mergePreGame(
  prev: PreGameFile | null,
  eventId: string,
  game: number,
  snap: PreGameOdds,
): PreGameFile | null {
  if (!snap.kalshi && !snap.bookmaker && !snap.bilibili) return null;
  const old = prev?.games[game];
  return {
    eventId,
    games: {
      ...(prev?.games ?? {}),
      [game]: {
        at: snap.at,
        kalshi: snap.kalshi ?? old?.kalshi ?? null,
        bookmaker: snap.bookmaker ?? old?.bookmaker ?? null,
        bilibili: snap.bilibili ?? old?.bilibili ?? null,
      },
    },
  };
}

const SOURCE_WAIT_MS = 8_000;
const withTimeout = <T>(p: Promise<T>): Promise<T | null> =>
  Promise.race([
    p.catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), SOURCE_WAIT_MS)),
  ]);

/** 記錄一次（需要時）；回傳寫入的局數，沒寫回傳 null。 */
export async function capturePreGame(
  item: LiveScheduleItem,
  now = new Date(),
): Promise<number | null> {
  const game = nextGameToCapture(item);
  if (game === null) return null;
  const base = { startTime: item.startTime, teams: item.teams };
  const [kalshi, bookmaker, bilibili] = await Promise.all([
    withTimeout(getKalshiService().forLiveEvent(base)),
    withTimeout(getBookmakerOddsService().forLiveEvent(base)),
    withTimeout(getBilibiliGuessService().forLiveEvent(base)),
  ]);
  const next = mergePreGame(readPreGame(item.eventId), item.eventId, game, {
    at: now.toISOString(),
    kalshi,
    bookmaker,
    bilibili,
  });
  if (!next) return null;
  writePreGame(next);
  return game;
}

const lastRun = new Map<string, number>();
const INTERVAL_MS = 60_000;

/** 背景記錄（頁面與輪詢 API 用）：同一場每分鐘最多一次，不等結果、失敗不影響頁面。 */
export function capturePreGameInBackground(item: LiveScheduleItem) {
  if (nextGameToCapture(item) === null) return;
  const t = Date.now();
  if (t - (lastRun.get(item.eventId) ?? 0) < INTERVAL_MS) return;
  lastRun.set(item.eventId, t);
  void capturePreGame(item).catch((e) =>
    console.warn(`每局賽前盤口記錄失敗（${item.eventId}）：${(e as Error).message}`),
  );
}
