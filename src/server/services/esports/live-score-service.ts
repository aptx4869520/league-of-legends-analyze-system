/**
 * 進行中系列賽的延遲比分（ADR-034）：用 LoL Esports 網站的公開查詢覆蓋顯示，不寫入資料庫。
 * 只在有系列賽接近開賽或進行中時查詢；結果快取 60 秒並寫快照到 data/cache/lolesports；
 * 失敗時沿用上一筆成功資料直到下次成功，30 秒後再試（ADR-043）。
 * 本機已結束的系列賽不覆蓋（賽果以 Leaguepedia 同步為準）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { displayState } from "@/lib/live/live-game";
import { localImage } from "@/lib/media/lolesports-image";
import { lolesportsImage } from "@/server/services/media/lolesports-image-cache";
import {
  discoverQueryHash,
  fetchEvents,
  LolesportsLiveError,
  type FetchLike,
  type LolesportsEvent,
} from "@/server/providers/lolesports-live/client";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TTL = MINUTE;
const ERROR_BACKOFF = 30_000;
const DISCOVERY_INTERVAL = 6 * HOUR;
/** 開賽前 30 分鐘到開賽後 8 小時視為「可能進行中」。 */
const BEFORE = 30 * MINUTE;
const AFTER = 8 * HOUR;
/** 資料庫還沒更新的已開賽比賽，往回查這麼久的官方賽事補比分（使用者 2026-11-06：昨天的比賽沒更新）。 */
const RECENT = 7 * 24 * HOUR;

/** 名稱比對鍵：去掉變音符號與符號（LØS → los）。 */
const key = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/ø/gi, "o")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** 本機隊伍的代碼、名稱或別名（正規化後）是否與任一個外部名稱相同。 */
export function teamMatchesName(team: Team | null, ...names: string[]): boolean {
  if (!team) return false;
  const local = new Set([team.code, team.name, ...team.aliases].map(key).filter(Boolean));
  return names.some((n) => local.has(key(n)));
}

function sameTeam(team: Team | null, et: LolesportsEvent["teams"][number]): boolean {
  return teamMatchesName(team, et.code, et.name);
}

export interface LiveMatch {
  event: LolesportsEvent;
  /** lolesports 的第一隊是本機的 team2。 */
  flipped: boolean;
}

/**
 * 把 lolesports 賽事對到本機系列賽：開賽時間相差 3 小時內，且至少一隊的代碼、名稱或別名相同；
 * 只對上一隊時，時間要在 1 小時內（代碼可能不同，例如 TL／TLAW）。
 */
export function matchEvents(
  series: SeriesView[],
  events: LolesportsEvent[],
): Map<string, LiveMatch> {
  const out = new Map<string, LiveMatch>();
  const used = new Set<string>();
  for (const s of series) {
    const at = Date.parse(s.scheduledAt);
    let best: (LiveMatch & { score: number; gap: number }) | null = null;
    for (const event of events) {
      if (used.has(event.id)) continue;
      const gap = Math.abs(Date.parse(event.startTime) - at);
      if (!(gap <= 3 * HOUR)) continue;
      const [a, b] = event.teams;
      const straight = Number(sameTeam(s.team1, a)) + Number(sameTeam(s.team2, b));
      const crossed = Number(sameTeam(s.team1, b)) + Number(sameTeam(s.team2, a));
      const score = Math.max(straight, crossed);
      if (score === 0 || (score === 1 && gap > HOUR)) continue;
      if (!best || score > best.score || (score === best.score && gap < best.gap))
        best = { event, flipped: crossed > straight, score, gap };
    }
    if (best) {
      used.add(best.event.id);
      out.set(s.id, { event: best.event, flipped: best.flipped });
    }
  }
  return out;
}

/** 依對應結果覆蓋狀態與比分；未開始的賽事不覆蓋。 */
export function applyLive<T extends SeriesView>(s: T, m: LiveMatch, fetchedAt: string): T {
  const { event, flipped } = m;
  // 轉播開始但還沒到開賽時間、也沒有局開打：當作未開始，倒數照常（使用者 2026-11-08）。
  if (displayState(event) === "unstarted") return s;
  const [a, b] = event.teams.map((t) => t.gameWins);
  const current = event.games.find((g) => g.state === "inProgress")?.number ?? null;
  const done = event.state === "completed";
  return {
    ...s,
    status: done ? "completed" : "in_progress",
    team1Score: flipped ? b : a,
    team2Score: flipped ? a : b,
    // 打完的比分是最終結果，不再是延遲資料（使用者 2026-11-08：已結束的比賽還標 Delayed）。
    dataMode: done ? "historical" : "delayed",
    live: {
      source: "lolesports-web",
      fetchedAt,
      currentGame: event.state === "inProgress" ? current : null,
    },
  };
}

export class LiveScoreService {
  /**
   * near：比分覆蓋用（前後 12 小時）；wide：即時分析頁的賽程（前 3 天到後 10 天，ADR-307：原本前 1 後 4 天，
   * 世界賽四強打完、決賽還在 4 天外時 LIVE 頁整頁空白）。
   */
  private cache = new Map<
    "near" | "wide" | "recent",
    { at: number; events: LolesportsEvent[] | null; fetchedAt: string }
  >();
  private hash: string | undefined;
  private lastDiscovery = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      log?: (message: string) => void;
      /** 指定時把上一筆成功資料存成快照檔。 */
      cacheDir?: string;
    } = {},
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  /** 正在進行的更新（依查詢範圍）；同時多個請求只發一次。 */
  private refreshing = new Map<"near" | "wide" | "recent", Promise<void>>();

  private snapshotFile(slot: "near" | "wide" | "recent") {
    return this.options.cacheDir ? path.join(this.options.cacheDir, `events-${slot}.json`) : null;
  }

  /** 上一筆成功資料的快照（只有指定 cacheDir 時）；重啟或熱重載後仍可沿用。 */
  private loadSnapshot(slot: "near" | "wide" | "recent") {
    const file = this.snapshotFile(slot);
    if (!file || !existsSync(file)) return undefined;
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as {
        fetchedAt: string;
        events: LolesportsEvent[];
      };
      if (!Array.isArray(v.events) || !Number.isFinite(Date.parse(v.fetchedAt))) return undefined;
      return { at: 0, events: v.events, fetchedAt: v.fetchedAt };
    } catch {
      return undefined;
    }
  }

  private saveSnapshot(
    slot: "near" | "wide" | "recent",
    fetchedAt: string,
    events: LolesportsEvent[],
  ) {
    const file = this.snapshotFile(slot);
    if (!file) return;
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify({ fetchedAt, events }));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  private async refresh(slot: "near" | "wide" | "recent", now: Date) {
    const t = now.getTime();
    const range =
      slot === "near"
        ? { from: new Date(t - 12 * HOUR), to: new Date(t + 12 * HOUR) }
        : slot === "wide"
          ? { from: new Date(t - 72 * HOUR), to: new Date(t + 240 * HOUR) }
          : { from: new Date(t - RECENT), to: new Date(t) };
    const fetchImpl = this.options.fetchImpl;
    try {
      let events: LolesportsEvent[];
      try {
        events = await fetchEvents({ ...range, hash: this.hash, fetchImpl });
      } catch (err) {
        if (
          !(err instanceof LolesportsLiveError && err.code === "query_not_found") ||
          t - this.lastDiscovery < DISCOVERY_INTERVAL
        )
          throw err;
        // 網站改版、查詢 ID 失效：從前端程式找新的 ID 再試一次。
        this.lastDiscovery = t;
        const found = await discoverQueryHash(fetchImpl);
        if (!found) throw err;
        this.hash = found;
        events = await fetchEvents({ ...range, hash: found, fetchImpl });
      }
      const fetchedAt = now.toISOString();
      this.cache.set(slot, { at: t, events, fetchedAt });
      prewarmTeamImages(events);
      this.saveSnapshot(slot, fetchedAt, events);
    } catch (err) {
      (this.options.log ?? console.warn)(`LoL Esports 延遲比分取得失敗：${(err as Error).message}`);
      // 沿用上一筆成功資料（不設期限，ADR-043），30 秒後再試；fetchedAt 保留原本的取得時間。
      const prev = this.cache.get(slot);
      this.cache.set(
        slot,
        prev?.events
          ? { ...prev, at: t - TTL + ERROR_BACKOFF }
          : { at: t, events: null, fetchedAt: now.toISOString() },
      );
    }
  }

  /**
   * 快取過期時：有上一筆成功資料就先回傳、背景更新（連不上時頁面不用等逾時）；沒有才等這次更新。
   */
  private async events(
    slot: "near" | "wide" | "recent" = "near",
  ): Promise<{ events: LolesportsEvent[]; fetchedAt: string } | null> {
    const now = this.now();
    const t = now.getTime();
    if (!this.cache.has(slot)) {
      const snap = this.loadSnapshot(slot);
      if (snap) this.cache.set(slot, snap);
    }
    const cached = this.cache.get(slot);
    const result = () => {
      const c = this.cache.get(slot);
      return c?.events ? { events: c.events, fetchedAt: c.fetchedAt } : null;
    };
    if (cached && t - cached.at < (cached.events ? TTL : ERROR_BACKOFF)) return result();
    if (!this.refreshing.has(slot))
      this.refreshing.set(
        slot,
        this.refresh(slot, now).finally(() => this.refreshing.delete(slot)),
      );
    if (cached?.events) return result();
    await this.refreshing.get(slot);
    return result();
  }

  /** 即時分析頁的賽程：前 3 天到後 10 天的 lolesports 賽事（快取 60 秒）；取不到時回傳 null。 */
  schedule(): Promise<{ events: LolesportsEvent[]; fetchedAt: string } | null> {
    return this.events("wide");
  }

  /** 回傳同順序的系列賽；接近開賽或進行中、且對得到 lolesports 賽事者覆蓋比分。 */
  async overlay<T extends SeriesView>(series: T[]): Promise<T[]> {
    const t = this.now().getTime();
    const open = series.filter((s) => s.status === "scheduled" || s.status === "in_progress");
    const at = (s: T) => Date.parse(s.scheduledAt);
    const candidates = open.filter((s) => at(s) - BEFORE <= t && t <= at(s) + AFTER);
    const past = open.filter((s) => t > at(s) + AFTER && t <= at(s) + RECENT);
    if (candidates.length === 0 && past.length === 0) return series;
    const [near, recent] = await Promise.all([
      candidates.length ? this.events() : null,
      past.length ? this.events("recent") : null,
    ]);
    const matches = new Map([
      ...(near ? matchEvents(candidates, near.events) : []),
      ...(recent ? matchEvents(past, recent.events) : []),
    ]);
    return series.map((s) => {
      const m = matches.get(s.id);
      if (!m) return s;
      return applyLive(s, m, (past.includes(s) ? recent : near)!.fetchedAt);
    });
  }
}

let shared: LiveScoreService | null = null;

/** 共用一個實例，讓快取跨請求有效。 */
export function getLiveScoreService(): LiveScoreService {
  shared ??= new LiveScoreService({
    cacheDir: path.join(process.cwd(), "data", "cache", "lolesports"),
  });
  return shared;
}

/**
 * 預先下載賽程裡各隊的 Logo 到本機快取（AGENTS 第 11 條：BP／LIVE 頁能預先下載的都做）：
 * 第一次打開 LIVE 頁時 Logo 已在本機，不必等 lolesports 官方網站（實測每張 0.7–1.8 秒）。
 * 背景執行、失敗不影響比分；已存在的檔案只做存在檢查。
 */
function prewarmTeamImages(events: LolesportsEvent[]) {
  const paths = new Set<string>();
  for (const e of events)
    for (const t of e.teams) {
      const url = localImage(t.image);
      if (url?.startsWith("/lolesports-img/"))
        paths.add(decodeURIComponent(url.slice("/lolesports-img/".length)));
    }
  for (const p of paths) void lolesportsImage(p).catch(() => null);
}
