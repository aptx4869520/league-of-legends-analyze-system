/**
 * 博彩公司賠率（ADR-051）：經 OddsPapi 取 Pinnacle 的系列賽勝負盤，唯讀參考、不納入模型。
 * - 需要使用者自行申請的 `ODDSPAPI_KEY`（`.env.local`），並與其他盤口共用 `MARKET_ODDS=on`；缺一不連線。
 * - 免費方案每月 250 次請求：賽程 12 小時查一次、單場賠率 60 分鐘查一次，且只在開賽前 7 天到開賽後 8 小時查；
 *   每月用量記在 `data/cache/oddspapi/usage.json`，達到 MONTHLY_BUDGET 後只用快照。
 * - 賽程與賠率都存快照，連不上或額度用完時沿用（ADR-043）。
 * - 勝率：十進位賠率取倒數後正規化（扣除莊家抽成）；賠率倍數直接用十進位賠率。
 * - 對應：開賽時間 3 小時內且兩隊對上（簡稱、全名或全名前綴，例如「Lyon Gaming」↔「LYON」）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  fetchFixtures,
  fetchMatchWinner,
  type FetchLike,
  type MatchWinnerOdds,
  type OddsFixture,
} from "@/server/providers/oddspapi/client";

const BOOKMAKER = "pinnacle";
const FIXTURES_TTL = 12 * 3_600_000;
const ODDS_TTL = 60 * 60_000;
const ERROR_BACKOFF = 5 * 60_000;
const MATCH_WINDOW = 3 * 3_600_000;
/** 只在這段時間內查單場賠率。 */
const ODDS_BEFORE = 7 * 24 * 3_600_000;
const ODDS_AFTER = 8 * 3_600_000;
/** 每月請求上限（免費 250 次，留 50 次給手動測試）。 */
export const MONTHLY_BUDGET = 200;

export interface LiveBookmakerOdds {
  source: "oddspapi";
  bookmaker: string;
  /** 依傳入的隊伍順序：正規化勝率（相加為 1）與十進位賠率。 */
  probabilities: [number, number];
  payouts: [number, number];
  /** 莊家抽成（兩邊賠率倒數相加減 1）。 */
  margin: number;
  /** 博彩公司這場的頁面。 */
  url: string | null;
  /** 博彩公司最後更新時間與本機取得時間。 */
  changedAt: string | null;
  fetchedAt: string;
  /** 沿用的是較早取得的資料（連不上、額度用完或已過查詢時段）。 */
  stale: boolean;
}

interface FixturesFile {
  fetchedAt: string;
  fixtures: OddsFixture[];
}
interface OddsFile {
  fetchedAt: string;
  odds: MatchWinnerOdds | null;
}
interface UsageFile {
  /** YYYY-MM（UTC）。 */
  month: string;
  requests: number;
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 代號／簡稱或全名相同即算對上；全名再允許前綴相符（至少 3 個字元）。 */
function teamIs(t: { code: string; name: string }, o: { name: string; abbr: string | null }) {
  const code = nameKey(t.code);
  const name = nameKey(t.name);
  const oName = nameKey(o.name);
  const oAbbr = o.abbr ? nameKey(o.abbr) : "";
  return (
    (!!oAbbr && oAbbr === code) ||
    oName === name ||
    oName === code ||
    (Math.min(oName.length, name.length) >= 3 && (oName.startsWith(name) || name.startsWith(oName)))
  );
}

export class BookmakerOddsService {
  private fixtures: { at: number; data: FixturesFile | null } | null = null;
  private odds = new Map<string, { at: number; data: OddsFile | null }>();
  /** 進行中的請求：同時多個頁面請求只發一次（額度有限）。 */
  private inflight = new Map<string, Promise<unknown>>();

  private once<T>(key: string, run: () => Promise<T>): Promise<T> {
    let p = this.inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = run().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      env?: Readonly<Record<string, string | undefined>>;
      cacheDir?: string;
      log?: (m: string) => void;
    } = {},
  ) {}

  private env() {
    return this.options.env ?? process.env;
  }

  private key() {
    return this.env().ODDSPAPI_KEY?.trim() || null;
  }

  enabled() {
    return this.env().MARKET_ODDS?.trim().toLowerCase() === "on" && !!this.key();
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private read<T>(name: string): T | null {
    const dir = this.options.cacheDir;
    if (!dir || !existsSync(path.join(dir, name))) return null;
    try {
      return JSON.parse(readFileSync(path.join(dir, name), "utf8")) as T;
    } catch {
      return null;
    }
  }

  private write(name: string, value: unknown) {
    const dir = this.options.cacheDir;
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      writeFileSync(`${file}.tmp`, JSON.stringify(value));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  /** 本月用量；沒有快取目錄時只算這次執行期間（測試用）。 */
  private usage: UsageFile | null = null;
  private take(now: Date): boolean {
    const month = now.toISOString().slice(0, 7);
    this.usage ??= this.read<UsageFile>("usage.json");
    if (!this.usage || this.usage.month !== month) this.usage = { month, requests: 0 };
    if (this.usage.requests >= MONTHLY_BUDGET) return false;
    this.usage.requests++;
    this.write("usage.json", this.usage);
    return true;
  }

  private async loadFixtures(now: Date) {
    const t = now.getTime();
    if (!this.fixtures) {
      const snap = this.read<FixturesFile>("fixtures.json");
      this.fixtures = {
        at: snap ? Date.parse(snap.fetchedAt) : Number.NEGATIVE_INFINITY,
        data: snap,
      };
    }
    if (t - this.fixtures.at < (this.fixtures.data ? FIXTURES_TTL : ERROR_BACKOFF))
      return this.fixtures.data;
    if (!this.take(now)) {
      this.fixtures.at = t - FIXTURES_TTL + ERROR_BACKOFF;
      return this.fixtures.data;
    }
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    try {
      const fixtures = await fetchFixtures(
        { from: day(t - 24 * 3_600_000), to: day(t + 7 * 24 * 3_600_000) },
        this.key()!,
        this.options.fetchImpl,
      );
      // 已過的場次保留（之後還要顯示），新場次覆蓋舊的。
      const merged = new Map((this.fixtures.data?.fixtures ?? []).map((f) => [f.fixtureId, f]));
      for (const f of fixtures) merged.set(f.fixtureId, f);
      const data = {
        fetchedAt: now.toISOString(),
        fixtures: [...merged.values()].filter(
          (f) => t - Date.parse(f.startTime) < 30 * 24 * 3_600_000,
        ),
      };
      this.fixtures = { at: t, data };
      this.write("fixtures.json", data);
    } catch (e) {
      (this.options.log ?? console.warn)(`OddsPapi 賽程取得失敗：${(e as Error).message}`);
      this.fixtures.at = t - FIXTURES_TTL + ERROR_BACKOFF;
    }
    return this.fixtures.data;
  }

  private async loadOdds(fixture: OddsFixture, now: Date) {
    const t = now.getTime();
    const name = `odds-${fixture.fixtureId.replace(/[^A-Za-z0-9_-]/g, "")}.json`;
    let cur = this.odds.get(fixture.fixtureId);
    if (!cur) {
      const snap = this.read<OddsFile>(name);
      cur = { at: snap ? Date.parse(snap.fetchedAt) : Number.NEGATIVE_INFINITY, data: snap };
      this.odds.set(fixture.fixtureId, cur);
    }
    const start = Date.parse(fixture.startTime);
    const inWindow = t >= start - ODDS_BEFORE && t <= start + ODDS_AFTER;
    if (!inWindow || t - cur.at < (cur.data ? ODDS_TTL : ERROR_BACKOFF)) return cur;
    if (!this.take(now)) {
      cur.at = t - ODDS_TTL + ERROR_BACKOFF;
      return cur;
    }
    try {
      const odds = await fetchMatchWinner(
        fixture.fixtureId,
        BOOKMAKER,
        this.key()!,
        this.options.fetchImpl,
      );
      // 沒有開盤（null）時保留上一筆有價格的資料。
      const data = odds || !cur.data ? { fetchedAt: now.toISOString(), odds } : cur.data;
      cur = { at: t, data };
      this.odds.set(fixture.fixtureId, cur);
      this.write(name, data);
    } catch (e) {
      (this.options.log ?? console.warn)(`OddsPapi 賠率取得失敗：${(e as Error).message}`);
      cur.at = t - ODDS_TTL + ERROR_BACKOFF;
    }
    return cur;
  }

  /** 即時分析用：依開賽時間與兩隊找 Pinnacle 的系列賽勝負盤；沒有 key、關閉或對不到時回傳 null。 */
  async forLiveEvent(input: {
    startTime: string;
    teams: ReadonlyArray<{ code: string; name: string }>;
  }): Promise<LiveBookmakerOdds | null> {
    if (!this.enabled() || input.teams.length !== 2) return null;
    const now = this.now();
    const data = await this.once("fixtures", () => this.loadFixtures(now));
    if (!data) return null;
    const [a, b] = input.teams;
    const at = Date.parse(input.startTime);
    let best: { fixture: OddsFixture; flipped: boolean; gap: number } | null = null;
    for (const f of data.fixtures) {
      const gap = Math.abs(Date.parse(f.startTime) - at);
      if (!(gap <= MATCH_WINDOW)) continue;
      const flipped =
        teamIs(a, f.teams[0]) && teamIs(b, f.teams[1])
          ? false
          : teamIs(a, f.teams[1]) && teamIs(b, f.teams[0])
            ? true
            : null;
      if (flipped === null) continue;
      if (!best || gap < best.gap) best = { fixture: f, flipped, gap };
    }
    if (!best) return null;
    const fixture = best.fixture;
    const cur = await this.once(`odds:${fixture.fixtureId}`, () => this.loadOdds(fixture, now));
    const odds = cur.data?.odds;
    if (!odds) return null;
    const [p0, p1] = best.flipped ? [odds.prices[1], odds.prices[0]] : odds.prices;
    const inv = [1 / p0, 1 / p1];
    const total = inv[0] + inv[1];
    return {
      source: "oddspapi",
      bookmaker: odds.bookmaker,
      probabilities: [inv[0] / total, inv[1] / total],
      payouts: [p0, p1],
      margin: total - 1,
      url: odds.url,
      changedAt: odds.changedAt,
      fetchedAt: cur.data!.fetchedAt,
      stale: now.getTime() - Date.parse(cur.data!.fetchedAt) > 2 * ODDS_TTL,
    };
  }
}

let shared: BookmakerOddsService | null = null;

export function getBookmakerOddsService(): BookmakerOddsService {
  shared ??= new BookmakerOddsService({
    cacheDir: path.join(process.cwd(), "data", "cache", "oddspapi"),
  });
  return shared;
}
