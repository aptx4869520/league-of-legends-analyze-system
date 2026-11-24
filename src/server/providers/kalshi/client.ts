/**
 * Kalshi 英雄聯盟單場勝負盤（ADR-050，ADR-020 個人非商用）：Kalshi 公開的 Trade API v2 市場資料，
 * 唯讀、不需登入或金鑰（2026-11-04 實測）。Kalshi 是美國 CFTC 監管的預測市場。
 * 系列 `KXLOLGAME`：每場一個 event（例如 KXLOLGAME-26NOV041700LYGEN「LYON vs. Gen.G」），
 * 底下兩個 market（各隊 Yes 合約），價格 0–1 美元。只負責取得與解析；快取與對應由 service 處理。
 */
import { z } from "zod";

export const KALSHI_API = "https://api.elections.kalshi.com/trade-api/v2";
export const LOL_GAME_SERIES = "KXLOLGAME";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface KalshiGame {
  /** event ticker，例如 KXLOLGAME-26NOV041700LYGEN。 */
  ticker: string;
  /** 例如「LYON vs. Gen.G」。 */
  title: string;
  /** 開賽時間（ISO，由 ticker 的美東時間解析）；解析不到為 null。 */
  startTime: string | null;
  /** 兩隊名稱、價格（買賣中價，沒有報價時用成交價）與成交量，順序同 Kalshi。 */
  outcomes: [KalshiOutcome, KalshiOutcome];
}

export interface KalshiOutcome {
  team: string;
  price: number;
  volume: number;
}

const money = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v == null || v === "" ? null : Number(v)));
const market = z.object({
  yes_sub_title: z.string().nullish(),
  status: z.string().nullish(),
  yes_bid_dollars: money,
  yes_ask_dollars: money,
  last_price_dollars: money,
  volume_fp: money,
});
const event = z.object({
  event_ticker: z.string(),
  title: z.string(),
  markets: z.array(market).nullish(),
});
const response = z.object({
  events: z.array(event).nullish(),
  cursor: z.string().nullish(),
});

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 美東時間的牆上時間 → UTC（處理日光節約時間）。 */
function easternToUtc(y: number, mo: number, d: number, h: number, mi: number): Date {
  const guess = Date.UTC(y, mo, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess + (guess - shown));
}

/** 「KXLOLGAME-26NOV041700LYGEN」→ 2026-11-04 17:00 美東時間；格式不符回傳 null。 */
export function parseTickerTime(ticker: string): string | null {
  const m = ticker.match(/-(\d{2})([A-Z]{3})(\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return null;
  return easternToUtc(
    2000 + Number(m[1]),
    month,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
  ).toISOString();
}

/** 解析 events 回應：只留兩隊、都有價格的場次。 */
export function parseGames(raw: unknown): { games: KalshiGame[]; cursor: string | null } {
  const r = response.safeParse(raw);
  if (!r.success) throw new Error("Kalshi 回應格式不符");
  const games: KalshiGame[] = [];
  for (const e of r.data.events ?? []) {
    const ms = (e.markets ?? []).filter((m) => m.yes_sub_title);
    if (ms.length !== 2) continue;
    const outcomes = ms.map((m) => {
      const bid = m.yes_bid_dollars ?? 0;
      const ask = m.yes_ask_dollars ?? 0;
      const price = bid > 0 && ask > 0 ? (bid + ask) / 2 : (m.last_price_dollars ?? 0);
      return { team: m.yes_sub_title!, price, volume: m.volume_fp ?? 0 };
    });
    if (!outcomes.every((o) => o.price > 0)) continue;
    games.push({
      ticker: e.event_ticker,
      title: e.title,
      startTime: parseTickerTime(e.event_ticker),
      outcomes: [outcomes[0], outcomes[1]],
    });
  }
  return { games, cursor: r.data.cursor || null };
}

/** 開放中的英雄聯盟單場勝負盤（最多讀 3 頁）。 */
export async function fetchLolGames(fetchImpl: FetchLike = fetch): Promise<KalshiGame[]> {
  const all: KalshiGame[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 3; page++) {
    const q = new URLSearchParams({
      series_ticker: LOL_GAME_SERIES,
      status: "open",
      limit: "200",
      with_nested_markets: "true",
    });
    if (cursor) q.set("cursor", cursor);
    const res = await fetchImpl(`${KALSHI_API}/events?${q}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Kalshi HTTP ${res.status}`);
    const parsed = parseGames(await res.json());
    all.push(...parsed.games);
    cursor = parsed.cursor;
    if (!cursor) break;
  }
  return all;
}
