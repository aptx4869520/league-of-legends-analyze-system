/**
 * Polymarket 公開市場資料（ADR-017、ADR-036）：只讀價格，不下單、不登入、不需金鑰。
 * - Gamma API：英雄聯盟分類（series 10311）的事件與市場；
 * - CLOB prices-history：歷史價格（已結束市場取開賽前最後一筆；即時分析畫走勢圖）。
 * 只負責取得與解析，不碰資料庫；對應本機系列賽與快取由 service 處理。2026-11-04 實測。
 */
import { z } from "zod";

export const GAMMA = "https://gamma-api.polymarket.com";
export const CLOB = "https://clob.polymarket.com";
/** Gamma 的 League of Legends 系列（`/sports` 的 lol.series）。 */
export const LOL_SERIES_ID = "10311";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface MarketEvent {
  slug: string;
  title: string;
  /** 例如「Worlds Playoffs」。 */
  stage: string | null;
  bestOf: number | null;
  /** 開賽時間（ISO）。 */
  startTime: string;
  closed: boolean;
  /** 兩個結果（隊名）與正規化後的勝率（相加為 1）。 */
  outcomes: [string, string];
  probabilities: [number, number];
  /** 原始價格（美元，0–1；兩邊相加通常略大於 1），用來算賠率倍數。 */
  prices: [number, number];
  volume: number;
  liquidity: number;
  spread: number | null;
  updatedAt: string | null;
  /** CLOB token（順序同 outcomes），查歷史價格用。 */
  tokenIds: [string, string] | null;
}

const num = z.union([z.number(), z.string()]).transform((v) => Number(v));
const jsonArray = z.string().transform((s, ctx) => {
  try {
    const v = JSON.parse(s);
    if (Array.isArray(v)) return v.map(String);
  } catch {}
  ctx.addIssue({ code: "custom", message: "不是 JSON 陣列" });
  return z.NEVER;
});
const market = z.object({
  question: z.string(),
  sportsMarketType: z.string().nullish(),
  outcomes: jsonArray,
  outcomePrices: jsonArray,
  volume: num.nullish(),
  liquidity: num.nullish(),
  spread: num.nullish(),
  gameStartTime: z.string().nullish(),
  updatedAt: z.string().nullish(),
  clobTokenIds: jsonArray.nullish(),
});
const event = z.object({
  slug: z.string(),
  title: z.string(),
  closed: z.boolean().nullish(),
  markets: z.array(z.unknown()).nullish(),
});

/** 「LoL: A vs B (BO5) - Worlds Playoffs」→ BO 與階段。 */
function parseTitle(title: string): { bestOf: number | null; stage: string | null } {
  const bo = title.match(/\(BO(\d)\)/i);
  const stage = title.split(" - ").slice(1).join(" - ").trim();
  return { bestOf: bo ? Number(bo[1]) : null, stage: stage || null };
}

/** 從事件取系列賽勝負主市場（moneyline）；沒有或格式不符回傳 null。 */
export function parseEvent(raw: unknown): MarketEvent | null {
  const e = event.safeParse(raw);
  if (!e.success) return null;
  for (const m of e.data.markets ?? []) {
    const p = market.safeParse(m);
    if (!p.success || p.data.sportsMarketType !== "moneyline") continue;
    const v = p.data;
    if (v.outcomes.length !== 2 || v.outcomePrices.length !== 2 || !v.gameStartTime) continue;
    const prices = v.outcomePrices.map(Number);
    const total = prices[0] + prices[1];
    if (!(total > 0)) continue;
    const start = new Date(v.gameStartTime.replace(" ", "T").replace(/\+00$/, "Z"));
    if (Number.isNaN(start.getTime())) continue;
    return {
      slug: e.data.slug,
      title: e.data.title,
      ...parseTitle(e.data.title),
      startTime: start.toISOString(),
      closed: !!e.data.closed,
      outcomes: [v.outcomes[0], v.outcomes[1]],
      probabilities: [prices[0] / total, prices[1] / total],
      prices: [prices[0], prices[1]],
      volume: v.volume ?? 0,
      liquidity: v.liquidity ?? 0,
      spread: v.spread ?? null,
      updatedAt: v.updatedAt ?? null,
      tokenIds: v.clobTokenIds?.length === 2 ? [v.clobTokenIds[0], v.clobTokenIds[1]] : null,
    };
  }
  return null;
}

async function getJson(url: string, fetchImpl: FetchLike): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Polymarket HTTP ${res.status}`);
  return res.json();
}

/** 英雄聯盟事件（只保留有主市場者）。closed 時依結束時間由新到舊。 */
export async function fetchLolEvents(options: {
  closed: boolean;
  limit?: number;
  offset?: number;
  fetchImpl?: FetchLike;
}): Promise<MarketEvent[]> {
  const q = new URLSearchParams({
    series_id: LOL_SERIES_ID,
    closed: String(options.closed),
    limit: String(options.limit ?? 100),
    offset: String(options.offset ?? 0),
    order: options.closed ? "endDate" : "startDate",
    ascending: String(!options.closed),
  });
  const json = await getJson(`${GAMMA}/events?${q}`, options.fetchImpl ?? fetch);
  if (!Array.isArray(json)) throw new Error("Polymarket 回應格式不符");
  return json.map(parseEvent).filter((e): e is MarketEvent => !!e);
}

const history = z.object({ history: z.array(z.object({ t: z.number(), p: z.number() })) });

/** token 的歷史價格（預設每小時一點，fidelity 為分鐘），時間為秒。 */
export async function fetchPriceHistory(
  tokenId: string,
  fetchImpl: FetchLike = fetch,
  fidelity = 60,
): Promise<Array<{ t: number; p: number }>> {
  const q = new URLSearchParams({ market: tokenId, interval: "max", fidelity: String(fidelity) });
  const parsed = history.safeParse(await getJson(`${CLOB}/prices-history?${q}`, fetchImpl));
  if (!parsed.success) throw new Error("Polymarket 歷史價格格式不符");
  return parsed.data.history;
}

/** 開賽前最後一筆價格；開賽前沒有資料回傳 null。 */
export function priceBefore(points: Array<{ t: number; p: number }>, iso: string): number | null {
  const limit = Date.parse(iso) / 1000;
  let v: number | null = null;
  for (const x of points) if (x.t <= limit) v = x.p;
  return v;
}
