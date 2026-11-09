/**
 * Polymarket 盤口（ADR-017、ADR-036）：唯讀參考，與模型並列、不混算。
 * - 預設關閉；環境變數 `MARKET_ODDS=on` 才會對外連線。
 * - 對應：開賽時間相差 3 小時內且兩隊都對上才自動對應；`data/market-links.json` 可指定或排除。
 * - 進行中市場記憶體快取 60 秒；已結束市場的賽前價格由 `npm run sync:markets` 存成快取檔。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SeriesView, Team } from "@/lib/domain/esports";
import {
  fetchLolEvents,
  fetchPriceHistory,
  priceBefore,
  type FetchLike,
  type MarketEvent,
} from "@/server/providers/polymarket/client";
import { teamMatchesName } from "@/server/services/esports/live-score-service";

const TTL = 60_000;
/** 失敗後隔多久再試：DNS 偶發失敗常幾十秒就恢復，不要讓頁面空太久。 */
const ERROR_BACKOFF = 30_000;
const MATCH_WINDOW = 3 * 3_600_000;
/** 交易量（美元）低於此值標示參考價值有限。 */
export const LOW_VOLUME = 10_000;
/** 走勢圖的價格歷史：每 10 分鐘一點，快取 2 分鐘。 */
const HISTORY_FIDELITY = 10;
const HISTORY_TTL = 2 * 60_000;

export function marketOddsEnabled(env: Readonly<Record<string, string | undefined>> = process.env) {
  return env.MARKET_ODDS?.trim().toLowerCase() === "on";
}

export interface SeriesMarket {
  source: "polymarket";
  title: string;
  /** 依本機 team1／team2 排列的盤口勝率（相加為 1）。 */
  team1Probability: number;
  team2Probability: number;
  volume: number;
  spread: number | null;
  lowVolume: boolean;
  closed: boolean;
  /** 已結束市場顯示賽前（開賽前最後一筆）價格。 */
  priceKind: "current" | "pre-match";
  updatedAt: string | null;
  fetchedAt: string;
  method: "auto" | "manual";
}

/** 即時分析標頭下方的市場勝率（依 lolesports 隊伍順序）。 */
export interface LiveMarketOdds {
  source: "polymarket";
  slug: string;
  probabilities: [number, number];
  /** 賠率倍數（1 ÷ 原始價格），與 probabilities 同順序；價格為 0 時為 null。 */
  payouts: [number | null, number | null];
  volume: number;
  lowVolume: boolean;
  updatedAt: string | null;
  fetchedAt: string;
  /** 目前連不上、顯示的是較早取得的資料。 */
  stale: boolean;
  /** 走勢圖：[時間（毫秒）, 第一隊勝率]，依時間排序；取不到時為 null。 */
  history: Array<[number, number]> | null;
  /** 市場已結算、不在進行中清單：顯示的是最後看到的價格（ADR-277）。 */
  closed?: boolean;
}

/**
 * 即時查不到 Polymarket 時，改用比賽存檔保留的最後一筆（ADR-277，AGENTS 第 10 條）：
 * 比賽已結束標成已收盤；還在進行（逾時、連不上）標成舊資料。存檔沒有就是 null。
 */
export function marketFallback(
  saved: LiveMarketOdds | null | undefined,
  completed: boolean,
): LiveMarketOdds | null {
  if (!saved) return null;
  return completed ? { ...saved, stale: false, closed: true } : { ...saved, stale: true };
}

/** 隊名比對用：只留小寫英數。 */
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 已結束市場的快取紀錄（賽前價格與結果）。 */
export interface ClosedMarket {
  slug: string;
  title: string;
  stage: string | null;
  bestOf: number | null;
  startTime: string;
  outcomes: [string, string];
  /** 開賽前最後一筆，outcomes[0] 的價格；沒有歷史價格為 null。 */
  preMatch: number | null;
  /** 結算結果：outcomes 的哪一個贏；尚未結算為 null。 */
  winner: 0 | 1 | null;
  volume: number;
}

interface ClosedCache {
  meta: { source: "polymarket"; fetchedAt: string; basis: "personal-noncommercial" };
  markets: ClosedMarket[];
}

export const marketCacheDir = () => path.join(process.cwd(), "data", "cache", "polymarket");
const closedFile = (dir: string) => path.join(dir, "closed.json");
const activeFile = (dir: string) => path.join(dir, "active.json");
const historyFile = (dir: string, slug: string) => path.join(dir, "history", `${slug}.json`);
const linksFile = () => path.join(process.cwd(), "data", "market-links.json");

export function readClosedMarkets(dir = marketCacheDir()): ClosedCache | null {
  const file = closedFile(dir);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as ClosedCache;
  } catch {
    return null;
  }
}

/** 手動對照：本機系列賽 ID → Polymarket 事件代稱；null 代表排除。 */
function readLinks(file = linksFile()): Record<string, string | null> {
  if (!existsSync(file)) return {};
  try {
    const v = JSON.parse(readFileSync(file, "utf8"));
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/**
 * 即時分析嵌入的市場代稱：依序以 lolesports 賽事 ID、本機系列賽 ID 查手動對照檔
 * （`data/market-links.json`，不提交）；沒有對照或值為 null 回傳 null。代稱無法由隊名或日期推算
 * （例如 `lol-tes-ig1-2026-11-06`），所以只用手動對照，本機不向 Polymarket 查詢。
 */
export function marketSlugFor(
  keys: ReadonlyArray<string | null | undefined>,
  file = linksFile(),
): string | null {
  const links = readLinks(file);
  for (const k of keys) {
    const v = k ? links[k] : undefined;
    if (typeof v === "string" && /^[a-z0-9-]+$/.test(v)) return v;
  }
  return null;
}

type Matchable = Pick<MarketEvent, "slug" | "startTime" | "outcomes">;

/** 找本機系列賽對應的市場與方向（flipped：outcomes[0] 是本機 team2）。 */
export function findMarket<T extends Matchable>(
  s: Pick<SeriesView, "id" | "scheduledAt"> & { team1: Team | null; team2: Team | null },
  markets: T[],
  links: Record<string, string | null> = {},
): { market: T; flipped: boolean; method: "auto" | "manual" } | null {
  const orient = (m: T) => {
    if (teamMatchesName(s.team1, m.outcomes[0]) && teamMatchesName(s.team2, m.outcomes[1]))
      return false;
    if (teamMatchesName(s.team1, m.outcomes[1]) && teamMatchesName(s.team2, m.outcomes[0]))
      return true;
    return null;
  };
  if (s.id in links) {
    const slug = links[s.id];
    const m = slug ? markets.find((x) => x.slug === slug) : undefined;
    if (!m) return null;
    // 手動指定時，隊名對不上就依市場順序。
    return { market: m, flipped: orient(m) ?? false, method: "manual" };
  }
  const at = Date.parse(s.scheduledAt);
  let best: { market: T; flipped: boolean; gap: number } | null = null;
  for (const m of markets) {
    const gap = Math.abs(Date.parse(m.startTime) - at);
    if (!(gap <= MATCH_WINDOW)) continue;
    const flipped = orient(m);
    if (flipped === null) continue;
    if (!best || gap < best.gap) best = { market: m, flipped, gap };
  }
  return best && { market: best.market, flipped: best.flipped, method: "auto" };
}

export class MarketService {
  private active: {
    at: number;
    events: MarketEvent[] | null;
    fetchedAt: string;
    /** 上次成功取得的時間；沒有成功過為 null。 */
    okAt: number | null;
  } | null = null;

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      env?: Readonly<Record<string, string | undefined>>;
      cacheDir?: string;
      links?: Record<string, string | null>;
      log?: (m: string) => void;
    } = {},
  ) {}

  enabled() {
    return marketOddsEnabled(this.options.env);
  }

  /** 正在進行的更新；同時多個請求只發一次。 */
  private refreshing: Promise<void> | null = null;

  /** 上一筆成功資料存到快取檔（只有指定 cacheDir 時），重啟或熱重載後仍可沿用。 */
  private loadSnapshot() {
    const dir = this.options.cacheDir;
    if (!dir || !existsSync(activeFile(dir))) return null;
    try {
      const v = JSON.parse(readFileSync(activeFile(dir), "utf8")) as {
        fetchedAt: string;
        events: MarketEvent[];
      };
      const okAt = Date.parse(v.fetchedAt);
      if (!Array.isArray(v.events) || !Number.isFinite(okAt)) return null;
      return { at: 0, events: v.events, fetchedAt: v.fetchedAt, okAt };
    } catch {
      return null;
    }
  }

  private saveSnapshot(fetchedAt: string, events: MarketEvent[]) {
    const dir = this.options.cacheDir;
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      const file = activeFile(dir);
      writeFileSync(`${file}.tmp`, JSON.stringify({ fetchedAt, events }));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用，不影響這次結果。
    }
  }

  private async refresh(now: Date) {
    const t = now.getTime();
    try {
      const events = await fetchLolEvents({ closed: false, fetchImpl: this.options.fetchImpl });
      this.active = { at: t, events, fetchedAt: now.toISOString(), okAt: t };
      this.saveSnapshot(now.toISOString(), events);
    } catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      const cause = err.cause?.code ? `（${err.cause.code}）` : "";
      (this.options.log ?? console.warn)(`Polymarket 盤口取得失敗：${err.message}${cause}`);
      // 失敗時沿用上一筆成功資料（不設期限，ADR-043），30 秒後再試。
      const prev = this.active;
      this.active = prev?.events
        ? { ...prev, at: t - TTL + ERROR_BACKOFF }
        : { at: t, events: null, fetchedAt: now.toISOString(), okAt: null };
    }
  }

  /** 價格歷史（依市場代稱）：與進行中市場相同，失敗時沿用上一筆並存快照（ADR-043）。 */
  private histories = new Map<
    string,
    { at: number; points: Array<{ t: number; p: number }> | null }
  >();
  private historyRefreshing = new Map<string, Promise<void>>();

  private async refreshHistory(slug: string, tokenId: string, t: number) {
    try {
      const points = await fetchPriceHistory(tokenId, this.options.fetchImpl, HISTORY_FIDELITY);
      this.histories.set(slug, { at: t, points });
      const dir = this.options.cacheDir;
      if (dir) {
        try {
          const file = historyFile(dir, slug);
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(`${file}.tmp`, JSON.stringify({ tokenId, points }));
          renameSync(`${file}.tmp`, file);
        } catch {
          // 寫不進去只影響重啟後的沿用。
        }
      }
    } catch (e) {
      (this.options.log ?? console.warn)(`Polymarket 價格歷史取得失敗：${(e as Error).message}`);
      const prev = this.histories.get(slug);
      this.histories.set(
        slug,
        prev?.points ? { ...prev, at: t - HISTORY_TTL + ERROR_BACKOFF } : { at: t, points: null },
      );
    }
  }

  private async priceHistory(slug: string, tokenId: string) {
    const t = (this.options.now?.() ?? new Date()).getTime();
    if (!this.histories.has(slug) && this.options.cacheDir) {
      try {
        const v = JSON.parse(readFileSync(historyFile(this.options.cacheDir, slug), "utf8")) as {
          tokenId: string;
          points: Array<{ t: number; p: number }>;
        };
        if (v.tokenId === tokenId && Array.isArray(v.points))
          this.histories.set(slug, { at: 0, points: v.points });
      } catch {
        // 沒有快照。
      }
    }
    const h = this.histories.get(slug);
    if (h && t - h.at < (h.points ? HISTORY_TTL : ERROR_BACKOFF)) return h.points;
    if (!this.historyRefreshing.has(slug))
      this.historyRefreshing.set(
        slug,
        this.refreshHistory(slug, tokenId, t).finally(() => this.historyRefreshing.delete(slug)),
      );
    if (h?.points) return h.points;
    await this.historyRefreshing.get(slug);
    return this.histories.get(slug)?.points ?? null;
  }

  /**
   * 進行中市場：快取過期時，有可用的舊資料就先回傳舊資料、背景更新（連不上時頁面不用等逾時）；
   * 沒有任何資料才等這次更新。
   */
  private async activeEvents() {
    const now = this.options.now?.() ?? new Date();
    const t = now.getTime();
    this.active ??= this.loadSnapshot();
    const a = this.active;
    if (a && t - a.at < (a.events ? TTL : ERROR_BACKOFF)) return a;
    this.refreshing ??= this.refresh(now).finally(() => {
      this.refreshing = null;
    });
    if (a?.events) return a;
    await this.refreshing;
    return this.active!;
  }

  /**
   * 即時分析用：依 lolesports 賽事找進行中的市場。有手動代稱（market-links.json）時直接用，
   * 否則以開賽時間（3 小時內）與兩隊名稱（代碼或全名）自動對應。勝率依傳入的隊伍順序排列。
   */
  async forLiveEvent(input: {
    slug: string | null;
    startTime: string;
    teams: ReadonlyArray<{ code: string; name: string }>;
  }): Promise<LiveMarketOdds | null> {
    if (!this.enabled() || input.teams.length !== 2) return null;
    const active = await this.activeEvents();
    if (!active.events) return null;
    const t = (this.options.now?.() ?? new Date()).getTime();
    const [a, b] = input.teams;
    // 代號或全名相同即算對上；全名再允許前綴相符（例如市場「Gen.G」對「GEN.G ESPORTS」）。
    const is = (t: { code: string; name: string }, outcome: string) => {
      const o = nameKey(outcome);
      const name = nameKey(t.name);
      return (
        nameKey(t.code) === o ||
        name === o ||
        (Math.min(o.length, name.length) >= 3 && (name.startsWith(o) || o.startsWith(name)))
      );
    };
    const orient = (m: MarketEvent) =>
      is(a, m.outcomes[0]) && is(b, m.outcomes[1])
        ? false
        : is(a, m.outcomes[1]) && is(b, m.outcomes[0])
          ? true
          : null;
    let market: MarketEvent | undefined;
    if (input.slug) market = active.events.find((m) => m.slug === input.slug);
    else {
      const at = Date.parse(input.startTime);
      market = active.events
        .filter((m) => Math.abs(Date.parse(m.startTime) - at) <= MATCH_WINDOW && orient(m) !== null)
        .sort(
          (x, y) => Math.abs(Date.parse(x.startTime) - at) - Math.abs(Date.parse(y.startTime) - at),
        )[0];
    }
    if (!market) return null;
    // 手動指定時隊名對不上就依市場順序。
    const flipped = orient(market) ?? false;
    const [p0, p1] = market.probabilities;
    const payout = (price: number) => (price > 0 ? 1 / price : null);
    const [x0, x1] = market.prices.map(payout);
    // 走勢以 outcomes[0] 的 token 為準；第一隊是 outcomes[1] 時取 1 − 價格。
    const points = market.tokenIds
      ? await this.priceHistory(market.slug, market.tokenIds[0])
      : null;
    const history = points
      ? points.map(({ t: s, p }): [number, number] => [s * 1000, flipped ? 1 - p : p])
      : null;
    return {
      source: "polymarket",
      slug: market.slug,
      probabilities: flipped ? [p1, p0] : [p0, p1],
      payouts: flipped ? [x1, x0] : [x0, x1],
      volume: market.volume,
      lowVolume: market.volume < LOW_VOLUME,
      updatedAt: market.updatedAt,
      fetchedAt: active.fetchedAt,
      stale: active.okAt !== null && t - active.okAt > 2 * TTL,
      history,
    };
  }

  /** 系列賽的盤口；功能關閉、對不上或取不到時回傳 null。 */
  async forSeries(s: SeriesView): Promise<SeriesMarket | null> {
    if (!this.enabled() || !s.team1 || !s.team2) return null;
    const links = this.options.links ?? readLinks();
    if (s.status === "completed") {
      const closed = readClosedMarkets(this.options.cacheDir)?.markets ?? [];
      const hit = findMarket(s, closed, links);
      if (!hit || hit.market.preMatch === null) return null;
      const p0 = hit.market.preMatch;
      return {
        source: "polymarket",
        title: hit.market.title,
        team1Probability: hit.flipped ? 1 - p0 : p0,
        team2Probability: hit.flipped ? p0 : 1 - p0,
        volume: hit.market.volume,
        spread: null,
        lowVolume: hit.market.volume < LOW_VOLUME,
        closed: true,
        priceKind: "pre-match",
        updatedAt: hit.market.startTime,
        fetchedAt: readClosedMarkets(this.options.cacheDir)!.meta.fetchedAt,
        method: hit.method,
      };
    }
    const active = await this.activeEvents();
    if (!active.events) return null;
    const hit = findMarket(s, active.events, links);
    if (!hit) return null;
    const [a, b] = hit.market.probabilities;
    return {
      source: "polymarket",
      title: hit.market.title,
      team1Probability: hit.flipped ? b : a,
      team2Probability: hit.flipped ? a : b,
      volume: hit.market.volume,
      spread: hit.market.spread,
      lowVolume: hit.market.volume < LOW_VOLUME,
      closed: hit.market.closed,
      priceKind: "current",
      updatedAt: hit.market.updatedAt,
      fetchedAt: active.fetchedAt,
      method: hit.method,
    };
  }
}

/** 只同步本專案支援賽事的市場，避免為業餘聯賽發出大量歷史價格請求。 */
const SUPPORTED_TITLE =
  /\b(Worlds|MSI|Mid-Season Invitational|First Stand|LCK|LPL|LEC|LCS|LCP|LTA|CBLOL|Esports World Cup|EWC)\b/i;

/**
 * 下載已結束市場的賽前價格（`npm run sync:markets`）。已在快取中的市場不重抓；
 * 每次請求間隔 delayMs，控制頻率。回傳新增筆數。
 */
export async function syncClosedMarkets(options: {
  fetchImpl?: FetchLike;
  dir?: string;
  maxEvents?: number;
  delayMs?: number;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ added: number; total: number; skipped: number }> {
  const dir = options.dir ?? marketCacheDir();
  const log = options.log ?? (() => {});
  const delay = options.delayMs ?? 300;
  const previous = readClosedMarkets(dir)?.markets ?? [];
  const known = new Map(previous.map((m) => [m.slug, m]));
  const maxEvents = options.maxEvents ?? 1000;
  let added = 0;
  let skipped = 0;
  for (let offset = 0; offset < maxEvents; offset += 100) {
    const page = await fetchLolEvents({ closed: true, offset, fetchImpl: options.fetchImpl });
    if (page.length === 0) break;
    for (const e of page) {
      if (known.has(e.slug) && known.get(e.slug)!.winner !== null) continue;
      if (!SUPPORTED_TITLE.test(e.title) || !e.tokenIds) {
        skipped++;
        continue;
      }
      let pre: number | null = null;
      try {
        pre = priceBefore(await fetchPriceHistory(e.tokenIds[0], options.fetchImpl), e.startTime);
      } catch (err) {
        log(`歷史價格失敗：${e.slug}（${(err as Error).message}）`);
      }
      const [p0, p1] = e.probabilities;
      known.set(e.slug, {
        slug: e.slug,
        title: e.title,
        stage: e.stage,
        bestOf: e.bestOf,
        startTime: e.startTime,
        outcomes: e.outcomes,
        preMatch: pre,
        winner: p0 > 0.99 ? 0 : p1 > 0.99 ? 1 : null,
        volume: e.volume,
      });
      added++;
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    }
    log(`已讀 ${offset + page.length} 個已結束事件，新增 ${added}`);
    if (page.length < 100) break;
  }
  const data: ClosedCache = {
    meta: {
      source: "polymarket",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
    },
    markets: [...known.values()].sort((a, b) => b.startTime.localeCompare(a.startTime)),
  };
  mkdirSync(dir, { recursive: true });
  const file = closedFile(dir);
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return { added, total: data.markets.length, skipped };
}

let shared: MarketService | null = null;

export function getMarketService(): MarketService {
  shared ??= new MarketService({ cacheDir: marketCacheDir() });
  return shared;
}
