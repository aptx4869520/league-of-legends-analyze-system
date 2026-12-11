/**
 * 單排統計實際使用的時間範圍（ADR-519）：預設是現在往回推；近期沒有整天的資料時，
 * 改用最近一段有資料的期間，頁面標出日期，不留空白。
 * 補抓進行中新寫入的對局先不算，整批抓完才切換（否則會從數萬場突然掉到幾百場）。
 */
import type Database from "better-sqlite3";
import { RIOT_PROVIDER, windowRange, type SoloqWindow } from "./soloq-crawl";

/** 一天至少幾場才算有整天的資料（KR 大師以上平常一天約 6,000 場；爬到一半的當天只有數百場）。 */
export const FULL_DAY_MATCHES = 1000;
/** 停在 running 超過這麼久視為已中斷。 */
const RUN_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface SoloqRange {
  start: Date;
  end: Date;
  /** true＝近期沒有資料，這是較早的一段。 */
  older: boolean;
}

const taipeiMidnight = (ms: number) =>
  Math.floor((ms + TAIPEI_OFFSET_MS) / DAY_MS) * DAY_MS - TAIPEI_OFFSET_MS;

/** 進行中的爬取何時開始；沒有時為 null。之後已有其他爬取成功的，代表它其實已中斷。 */
function activeCrawlStart(db: Database.Database, now: Date): string | null {
  const row = db
    .prepare(
      `SELECT MIN(r.started_at) AS at FROM sync_run r
       WHERE r.provider_id = @provider AND r.resource LIKE 'soloq:%' AND r.status = 'running'
         AND r.started_at > @oldest
         AND NOT EXISTS (
           SELECT 1 FROM sync_run d WHERE d.provider_id = r.provider_id
             AND d.resource LIKE 'soloq:%' AND d.status = 'succeeded' AND d.finished_at > r.started_at
         )`,
    )
    .get({
      provider: RIOT_PROVIDER.id,
      oldest: new Date(now.getTime() - RUN_MAX_MS).toISOString(),
    }) as { at: string | null };
  return row.at;
}

export function resolveSoloqRange(
  db: Database.Database,
  window: SoloqWindow,
  now: Date,
  minPerDay = FULL_DAY_MATCHES,
): SoloqRange {
  const current = windowRange(window, now);
  const span = db
    .prepare("SELECT MIN(game_start) AS lo, MAX(game_start) AS hi FROM soloq_match")
    .get() as { lo: string | null; hi: string | null };
  if (!span.lo || !span.hi) return { ...current, older: false };
  const before = activeCrawlStart(db, now) ?? "9999";
  const count = db.prepare(
    "SELECT COUNT(*) AS n FROM soloq_match WHERE game_start >= ? AND game_start < ? AND fetched_at < ?",
  );
  const first = taipeiMidnight(Date.parse(span.lo));
  let day = taipeiMidnight(Math.min(Date.parse(span.hi), now.getTime()));
  // 從最近的一天往回找第一個有整天資料的日子。
  for (; day >= first; day -= DAY_MS) {
    const { n } = count.get(
      new Date(day).toISOString(),
      new Date(day + DAY_MS).toISOString(),
      before,
    ) as { n: number };
    if (n >= minPerDay) break;
  }
  if (day < first || day + DAY_MS > current.start.getTime()) return { ...current, older: false };
  return { ...windowRange(window, new Date(day + DAY_MS)), older: true };
}

const monthDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Taipei",
  month: "numeric",
  day: "numeric",
});

/** 較早的期間顯示成「11/1–11/14」；用的是近期資料時為 null（不必標）。 */
export function olderRangeLabel(range: SoloqRange): string | null {
  if (!range.older) return null;
  const from = monthDay.format(range.start);
  const to = monthDay.format(new Date(range.end.getTime() - 1));
  return from === to ? from : `${from}–${to}`;
}
