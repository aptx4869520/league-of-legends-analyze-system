/**
 * 表演賽活動（使用者 2026-11-25：Show 也要有各自的 Logo 與賽事名稱）。
 * 所有表演賽在資料庫都是同一個賽事 showmatch；活動（Red Bull League of Its Own、LPL All-Star…）由 sync:cups
 * 從 Leaguepedia 賽事頁取得名稱與資訊欄圖片，寫進 data/cache/show-events.json（不改資料表）。
 * 系列賽 ID 由 Leaguepedia MatchId 轉成（lp-match-<賽事頁 slug>-<分頁>），所以用 slug 前綴對回活動。
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export interface ShowEvent {
  /** 賽事頁 slug，也是 Logo 的鍵（show:<slug>）與首頁 ?event= 的值。 */
  slug: string;
  page: string;
  name: string;
  /** 開始日期（YYYY-MM-DD）。 */
  start: string;
  /** 有下載到 Logo 時為 show:<slug>，CompetitionMark 用它查本機 Logo。 */
  logoId: string | null;
}

export const showEventsFile = () => path.join(process.cwd(), "data", "cache", "show-events.json");

/** Leaguepedia 頁名 → 系列賽 ID 用的 slug（小寫、非英數字換成連字號）。 */
export const pageSlug = (page: string) =>
  page
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

let cache: { mtimeMs: number; events: ShowEvent[] } | null = null;

export function showEvents(): ShowEvent[] {
  const file = showEventsFile();
  if (!existsSync(file)) return [];
  try {
    const { mtimeMs } = statSync(file);
    if (cache?.mtimeMs === mtimeMs) return cache.events;
    const events = (JSON.parse(readFileSync(file, "utf8")) as { events: ShowEvent[] }).events ?? [];
    cache = { mtimeMs, events };
    return events;
  } catch {
    return [];
  }
}

/**
 * 聯賽、MSI 附帶的表演賽頁（Classic Showmatch、Grand Finals Showmatch）資訊欄放的是聯賽 Logo，
 * 拿來當活動 Logo 會和 LPL、LCK 混淆（使用者 2026-11-25），這些改用星形獎盃。
 */
const ownLogo = (e: ShowEvent) =>
  /(classic|grand-finals)-showmatch/.test(e.slug) ? null : e.logoId;

/** 系列賽所屬的表演賽活動（最長的 slug 前綴）；不是表演賽或找不到時回傳 null。 */
export function showEventOf(seriesId: string): ShowEvent | null {
  if (!seriesId.startsWith("lp-match-")) return null;
  const rest = seriesId.slice("lp-match-".length);
  let best: ShowEvent | null = null;
  for (const e of showEvents())
    if (
      (rest === e.slug || rest.startsWith(`${e.slug}-`)) &&
      (!best || e.slug.length > best.slug.length)
    )
      best = e;
  return best && { ...best, logoId: ownLogo(best) };
}

/**
 * 首頁篩選列與側欄列出的表演賽活動：近一年內開始或還沒開始的，新到舊。
 * finished：開始超過 7 天視為已結束（表演賽多半一兩天打完；不另查每場系列賽）。
 */
export function recentShowEvents(): Array<ShowEvent & { finished: boolean }> {
  const now = Date.now();
  const since = new Date(now - 365 * 86_400_000).toISOString().slice(0, 10);
  const ended = new Date(now - 7 * 86_400_000).toISOString().slice(0, 10);
  return showEvents()
    .filter((e) => e.start >= since)
    .sort((a, b) => b.start.localeCompare(a.start))
    .map((e) => ({ ...e, logoId: ownLogo(e), finished: e.start < ended }));
}

/**
 * 表演賽活動的短名（使用者 2026-11-25：側欄與篩選列用縮寫或主名稱，完整名稱懸停顯示）。
 * 依頁名 slug 對照常見活動，對不到時拿掉名稱裡的年份。
 */
const SHORT_NAMES: Array<[RegExp, string]> = [
  [/^korea-pre-evaluation/, "AG Pre-Eval"],
  [/^lpl-.*grand-finals-showmatch/, "LPL Finals Show"],
  [/^lpl-.*classic-showmatch/, "LPL Classic"],
  [/^lck-.*classic-showmatch/, "LCK Classic"],
  [/mid-season-invitational-classic-showmatch/, "MSI Classic"],
  [/^lol-legends-match/, "Legends Match"],
  [/t1-red-bull-pc-bang/, "T1 Takeover"],
  [/red-bull-league-of-its-own/, "Red Bull LoIO"],
  [/^lpl-all-star/, "LPL All-Star"],
];

export function showEventShortName(e: Pick<ShowEvent, "slug" | "name">): string {
  return (
    SHORT_NAMES.find(([re]) => re.test(e.slug))?.[1] ??
    e.name.replace(/^\d{4}\s+|\s+\d{4}$|^\w+\s+\d{4}:\s*/g, "")
  );
}
