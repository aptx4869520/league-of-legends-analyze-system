/**
 * 嗶哩嗶哩賽事預測（ADR-045）：唯讀參考，與模型並列、不混算。
 * - B 站只列出尚未開賽的場次，開賽後就從清單消失；所以每場最後看到的賠率依場次累積存成快照
 *   （`data/cache/bilibili/guesses.json`），開賽後仍可顯示「截止前賠率」。
 * - 清單快取 60 秒；失敗時沿用快照，30 秒後再試，有資料時不等連線（ADR-043）。
 * - 對應：開賽時間相差 3 小時內且兩隊代碼或名稱都對上。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  fetchLolGuesses,
  type BilibiliGuess,
  type FetchLike,
} from "@/server/providers/bilibili/client";

const TTL = 60_000;
const ERROR_BACKOFF = 30_000;
const MATCH_WINDOW = 3 * 3_600_000;
/** 快照只保留最近 30 天開賽的場次。 */
const KEEP = 30 * 24 * 3_600_000;

export interface LiveBilibiliGuess {
  source: "bilibili";
  contestId: number;
  question: string;
  /** 依傳入的隊伍順序排列的賠率倍數與隱含勝率（1 ÷ 賠率後正規化，相加為 1）。 */
  odds: [number, number];
  probabilities: [number, number];
  /** 已從 B 站清單消失（多半是已開賽、預測截止），顯示的是最後一次看到的賠率。 */
  closed: boolean;
  /** 目前連不上 B 站，顯示的是較早取得的資料。 */
  stale: boolean;
  /** 這場賠率最後一次取得的時間。 */
  fetchedAt: string;
}

interface Entry {
  guess: BilibiliGuess;
  /** 最後一次在清單上看到的時間。 */
  seenAt: string;
}

interface Snapshot {
  meta: { source: "bilibili"; fetchedAt: string; basis: "personal-noncommercial" };
  contests: Record<string, Entry>;
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export class BilibiliGuessService {
  private snapshot: Snapshot | null = null;
  /** 上次查詢（成功或失敗）與上次成功的時間。 */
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
    return this.options.cacheDir ? path.join(this.options.cacheDir, "guesses.json") : null;
  }

  private load(): Snapshot | null {
    const file = this.file();
    if (!file || !existsSync(file)) return null;
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as Snapshot;
      return v && typeof v.contests === "object" ? v : null;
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
      const guesses = await fetchLolGuesses(this.options.fetchImpl);
      const fetchedAt = now.toISOString();
      const contests: Record<string, Entry> = {};
      // 舊的場次保留（開賽後從清單消失），太久以前的清掉。
      for (const [id, e] of Object.entries(this.snapshot?.contests ?? {}))
        if (t - Date.parse(e.guess.startTime) < KEEP) contests[id] = e;
      for (const g of guesses) contests[g.contestId] = { guess: g, seenAt: fetchedAt };
      this.snapshot = {
        meta: { source: "bilibili", fetchedAt, basis: "personal-noncommercial" },
        contests,
      };
      this.okAt = t;
      this.at = t;
      this.save(this.snapshot);
    } catch (e) {
      (this.options.log ?? console.warn)(`嗶哩嗶哩預測取得失敗：${(e as Error).message}`);
      // 沿用快照（不設期限，ADR-043），30 秒後再試。
      this.at = t - TTL + ERROR_BACKOFF;
    }
  }

  private async entries() {
    const now = this.now();
    const t = now.getTime();
    this.snapshot ??= this.load();
    if (t - this.at < TTL) return this.snapshot;
    this.refreshing ??= this.refresh(now).finally(() => {
      this.refreshing = null;
    });
    if (this.snapshot) return this.snapshot;
    await this.refreshing;
    return this.snapshot;
  }

  /** 即時分析用：依開賽時間與兩隊找 B 站預測；功能關閉或對不到時回傳 null。 */
  async forLiveEvent(input: {
    startTime: string;
    teams: ReadonlyArray<{ code: string; name: string }>;
  }): Promise<LiveBilibiliGuess | null> {
    if (!this.enabled() || input.teams.length !== 2) return null;
    const snap = await this.entries();
    if (!snap) return null;
    const [a, b] = input.teams;
    const is = (t: { code: string; name: string }, g: BilibiliGuess["teams"][number]) => {
      const code = nameKey(g.code);
      const name = nameKey(g.name);
      return [nameKey(t.code), nameKey(t.name)].some((k) => k && (k === code || k === name));
    };
    const at = Date.parse(input.startTime);
    let best: { entry: Entry; flipped: boolean; gap: number } | null = null;
    for (const entry of Object.values(snap.contests)) {
      const g = entry.guess;
      const gap = Math.abs(Date.parse(g.startTime) - at);
      if (!(gap <= MATCH_WINDOW)) continue;
      const flipped =
        is(a, g.teams[0]) && is(b, g.teams[1])
          ? false
          : is(a, g.teams[1]) && is(b, g.teams[0])
            ? true
            : null;
      if (flipped === null) continue;
      if (!best || gap < best.gap) best = { entry, flipped, gap };
    }
    if (!best) return null;
    const { guess, seenAt } = best.entry;
    const odds: [number, number] = best.flipped
      ? [guess.odds[1], guess.odds[0]]
      : [guess.odds[0], guess.odds[1]];
    const inv = odds.map((o) => 1 / o);
    const total = inv[0] + inv[1];
    const t = this.now().getTime();
    return {
      source: "bilibili",
      contestId: guess.contestId,
      question: guess.question,
      odds,
      probabilities: [inv[0] / total, inv[1] / total],
      closed: seenAt !== snap.meta.fetchedAt,
      stale: this.okAt === null || t - this.okAt > 2 * TTL,
      fetchedAt: seenAt,
    };
  }
}

let shared: BilibiliGuessService | null = null;

export function getBilibiliGuessService(): BilibiliGuessService {
  shared ??= new BilibiliGuessService({
    cacheDir: path.join(process.cwd(), "data", "cache", "bilibili"),
  });
  return shared;
}
