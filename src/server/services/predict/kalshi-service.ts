/**
 * Kalshi 單場勝負盤（ADR-050）：唯讀參考，與模型並列、不混算。
 * - 只查開放中的市場；結算後市場會從清單消失，所以每場最後看到的價格依場次累積存成快照
 *   （`data/cache/kalshi/games.json`），之後仍可顯示「已收盤」的最後價格。
 * - 清單快取 60 秒；失敗時沿用快照，30 秒後再試，有資料時不等連線（ADR-043）。
 * - 對應：開賽時間相差 3 小時內且兩隊都對上（代號、全名或前綴，例如「Gen.G」↔「Gen.G Esports」）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fetchLolGames, type FetchLike, type KalshiGame } from "@/server/providers/kalshi/client";

const TTL = 60_000;
const ERROR_BACKOFF = 30_000;
const MATCH_WINDOW = 3 * 3_600_000;
/** 快照只保留最近 30 天開賽的場次。 */
const KEEP = 30 * 24 * 3_600_000;
/** 成交量（合約數）低於此值標示參考價值有限。 */
export const KALSHI_LOW_VOLUME = 10_000;

export interface LiveKalshiOdds {
  source: "kalshi";
  ticker: string;
  title: string;
  /** 依傳入的隊伍順序：正規化勝率（相加為 1）與賠率倍數（1 ÷ 價格）。 */
  probabilities: [number, number];
  payouts: [number, number];
  /** 兩邊合約的總成交量。 */
  volume: number;
  lowVolume: boolean;
  /** 已從開放清單消失（多半是已結算），顯示的是最後一次看到的價格。 */
  closed: boolean;
  /** 目前連不上 Kalshi，顯示的是較早取得的資料。 */
  stale: boolean;
  fetchedAt: string;
}

interface Entry {
  game: KalshiGame;
  seenAt: string;
}

interface Snapshot {
  meta: { source: "kalshi"; fetchedAt: string; basis: "personal-noncommercial" };
  games: Record<string, Entry>;
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 代號或全名相同即算對上；全名再允許前綴相符（市場「Gen.G」對「GEN.G ESPORTS」）。 */
function teamIs(t: { code: string; name: string }, outcome: string) {
  const o = nameKey(outcome);
  const name = nameKey(t.name);
  return (
    nameKey(t.code) === o ||
    name === o ||
    (Math.min(o.length, name.length) >= 3 && (name.startsWith(o) || o.startsWith(name)))
  );
}

export class KalshiService {
  private snapshot: Snapshot | null = null;
  private at = Number.NEGATIVE_INFINITY;
  private okAt: number | null = null;
  private refreshing: Promise<void> | null = null;

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      env?: Readonly<Record<string, string | undefined>>;
      cacheDir?: string;
      log?: (m: string) => void;
    } = {},
  ) {}

  /** 與 Polymarket 共用開關：`MARKET_ODDS=on` 才對外連線。 */
  enabled() {
    return (this.options.env ?? process.env).MARKET_ODDS?.trim().toLowerCase() === "on";
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private file() {
    return this.options.cacheDir ? path.join(this.options.cacheDir, "games.json") : null;
  }

  private load(): Snapshot | null {
    const file = this.file();
    if (!file || !existsSync(file)) return null;
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as Snapshot;
      return v && typeof v.games === "object" ? v : null;
    } catch {
      return null;
    }
  }

  private save(s: Snapshot) {
    const file = this.file();
    if (!file) return;
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(s));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  private async refresh(now: Date) {
    const t = now.getTime();
    try {
      const games = await fetchLolGames(this.options.fetchImpl);
      const fetchedAt = now.toISOString();
      const kept: Record<string, Entry> = {};
      for (const [k, e] of Object.entries(this.snapshot?.games ?? {})) {
        const start = e.game.startTime ? Date.parse(e.game.startTime) : Date.parse(e.seenAt);
        if (t - start < KEEP) kept[k] = e;
      }
      for (const g of games) kept[g.ticker] = { game: g, seenAt: fetchedAt };
      this.snapshot = {
        meta: { source: "kalshi", fetchedAt, basis: "personal-noncommercial" },
        games: kept,
      };
      this.okAt = t;
      this.at = t;
      this.save(this.snapshot);
    } catch (e) {
      (this.options.log ?? console.warn)(`Kalshi 盤口取得失敗：${(e as Error).message}`);
      // 沿用快照（不設期限，ADR-043），30 秒後再試。
      this.at = t - TTL + ERROR_BACKOFF;
    }
  }

  private async entries() {
    const now = this.now();
    this.snapshot ??= this.load();
    if (now.getTime() - this.at < TTL) return this.snapshot;
    this.refreshing ??= this.refresh(now).finally(() => {
      this.refreshing = null;
    });
    if (this.snapshot) return this.snapshot;
    await this.refreshing;
    return this.snapshot;
  }

  /** 即時分析用：依開賽時間與兩隊找 Kalshi 單場盤；功能關閉或對不到時回傳 null。 */
  async forLiveEvent(input: {
    startTime: string;
    teams: ReadonlyArray<{ code: string; name: string }>;
  }): Promise<LiveKalshiOdds | null> {
    if (!this.enabled() || input.teams.length !== 2) return null;
    const snap = await this.entries();
    if (!snap) return null;
    const [a, b] = input.teams;
    const at = Date.parse(input.startTime);
    let best: { entry: Entry; flipped: boolean; gap: number } | null = null;
    for (const entry of Object.values(snap.games)) {
      const g = entry.game;
      if (!g.startTime) continue;
      const gap = Math.abs(Date.parse(g.startTime) - at);
      if (!(gap <= MATCH_WINDOW)) continue;
      const [o0, o1] = g.outcomes;
      const flipped =
        teamIs(a, o0.team) && teamIs(b, o1.team)
          ? false
          : teamIs(a, o1.team) && teamIs(b, o0.team)
            ? true
            : null;
      if (flipped === null) continue;
      if (!best || gap < best.gap) best = { entry, flipped, gap };
    }
    if (!best) return null;
    const { game, seenAt } = best.entry;
    const [x, y] = best.flipped ? [game.outcomes[1], game.outcomes[0]] : game.outcomes;
    const total = x.price + y.price;
    const volume = x.volume + y.volume;
    const t = this.now().getTime();
    return {
      source: "kalshi",
      ticker: game.ticker,
      title: game.title,
      probabilities: [x.price / total, y.price / total],
      payouts: [1 / x.price, 1 / y.price],
      volume,
      lowVolume: volume < KALSHI_LOW_VOLUME,
      closed: seenAt !== snap.meta.fetchedAt,
      stale: this.okAt === null || t - this.okAt > 2 * TTL,
      fetchedAt: seenAt,
    };
  }
}

let shared: KalshiService | null = null;

export function getKalshiService(): KalshiService {
  shared ??= new KalshiService({ cacheDir: path.join(process.cwd(), "data", "cache", "kalshi") });
  return shared;
}
