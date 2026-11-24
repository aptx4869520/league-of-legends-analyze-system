/**
 * 隊伍新聞（ADR-054）：Sheep Esports 的英雄聯盟文章，經 Google News RSS 以 `site:sheepesports.com "隊名"` 取得。
 * - 過濾：只留來源為 Sheep Esports、不是首頁標題的；排除特戰英雄（VCT／VALORANT）等其他遊戲。
 * - 快取：每隊 90 分鐘；有舊資料時先回舊資料、背景更新（不讓頁面等連線）；連不上時沿用快照並標示，
 *   30 秒後才再試（ADR-043）。快照存 `data/cache/news/<隊伍 ID>.json`，重啟後仍可沿用。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { searchNews, type FetchLike, type NewsItem } from "@/server/providers/google-news/client";

const TTL = 90 * 60_000;
const ERROR_BACKOFF = 30_000;
/** 快照保留的篇數（關鍵字過濾前）與頁面顯示的篇數。 */
const KEEP = 40;
const LIMIT = 12;
export const NEWS_SOURCE = "Sheep Esports";

/** 其他遊戲（Sheep 也報導特戰英雄等）與網站首頁的標題。 */
const OTHER_GAME = /\b(VCT|VALORANT|Valorant|CS2|Counter-Strike|Overwatch|Rainbow Six)\b/;
const NOT_ARTICLE = /Your Top Destination|^Sheep Esports$/i;

export interface TeamNews {
  items: NewsItem[];
  source: typeof NEWS_SOURCE;
  fetchedAt: string;
  /** 目前連不上，顯示的是較早取得的資料。 */
  stale: boolean;
}

interface Snapshot {
  meta: {
    source: "google-news";
    basis: "personal-noncommercial";
    query: string;
    fetchedAt: string;
  };
  items: NewsItem[];
}

/** 只留 Sheep 的英雄聯盟文章，依時間新到舊。 */
export function filterTeamNews(items: readonly NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items
    .filter(
      (i) => i.source === NEWS_SOURCE && !OTHER_GAME.test(i.title) && !NOT_ARTICLE.test(i.title),
    )
    .filter((i) => (seen.has(i.title) ? false : (seen.add(i.title), true)))
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
    .slice(0, KEEP);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 只留標題提到本隊的文章：隊名、代號、別名或現役選手 ID（整個詞比對、不分大小寫）。
 * Sheep 每頁都有積分表等側欄，搜尋「T1」會帶出不相關的世界賽綜合文章，所以以標題再篩一次。
 */
export function aboutTeam(items: readonly NewsItem[], keywords: readonly string[]): NewsItem[] {
  const words = [...new Set(keywords.map((k) => k.trim()).filter((k) => k.length >= 2))];
  if (words.length === 0) return [...items];
  const re = new RegExp(
    `(^|[^\\p{L}\\p{N}])(${words.map(escape).join("|")})(?=$|[^\\p{L}\\p{N}])`,
    "iu",
  );
  return items.filter((i) => re.test(i.title));
}

export function newsQuery(team: { name: string }): string {
  // 不能加 -VALORANT：Sheep 每頁選單都有 VALORANT 字樣，會把結果全部排除（2026-11-04 實測）；其他遊戲改由標題過濾。
  return `site:sheepesports.com "${team.name}" -VCT`;
}

export class TeamNewsService {
  private readonly cache = new Map<string, { snapshot: Snapshot; at: number }>();
  private readonly failedAt = new Map<string, number>();
  private readonly inflight = new Map<string, Promise<void>>();

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      cacheDir?: string;
    } = {},
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private file(teamId: string) {
    const dir = this.options.cacheDir;
    return dir ? path.join(dir, `${teamId.replace(/[^a-z0-9_-]/gi, "_")}.json`) : null;
  }

  private load(teamId: string): Snapshot | null {
    const file = this.file(teamId);
    if (!file || !existsSync(file)) return null;
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as Snapshot;
      return Array.isArray(v?.items) ? v : null;
    } catch {
      return null;
    }
  }

  private save(teamId: string, s: Snapshot) {
    const file = this.file(teamId);
    if (!file) return;
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(s));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  private refresh(team: { id: string; name: string }): Promise<void> {
    const running = this.inflight.get(team.id);
    if (running) return running;
    const job = (async () => {
      const now = this.now();
      const query = newsQuery(team);
      try {
        const items = filterTeamNews(await searchNews(query, this.options.fetchImpl));
        const snapshot: Snapshot = {
          meta: {
            source: "google-news",
            basis: "personal-noncommercial",
            query,
            fetchedAt: now.toISOString(),
          },
          items,
        };
        this.cache.set(team.id, { snapshot, at: now.getTime() });
        this.failedAt.delete(team.id);
        this.save(team.id, snapshot);
      } catch {
        this.failedAt.set(team.id, now.getTime());
      } finally {
        this.inflight.delete(team.id);
      }
    })();
    this.inflight.set(team.id, job);
    return job;
  }

  /** 某隊的新聞；從未取得過且連不上時回傳 null（整塊隱藏）。 */
  /** 某隊的新聞；keywords 為隊名、代號、別名與現役選手 ID，用來篩掉不相關的文章。 */
  async news(
    team: { id: string; name: string },
    keywords: readonly string[] = [team.name],
  ): Promise<TeamNews | null> {
    const t = this.now().getTime();
    let entry = this.cache.get(team.id);
    if (!entry) {
      const snapshot = this.load(team.id);
      if (snapshot) {
        entry = { snapshot, at: Date.parse(snapshot.meta.fetchedAt) || 0 };
        this.cache.set(team.id, entry);
      }
    }
    const failed = this.failedAt.get(team.id);
    const canRetry = failed === undefined || t - failed >= ERROR_BACKOFF;
    if (!entry) {
      if (canRetry) await this.refresh(team);
      entry = this.cache.get(team.id);
    } else if (t - entry.at >= TTL && canRetry) {
      // 有舊資料時不等連線：先回舊的，背景更新。
      void this.refresh(team);
    }
    if (!entry) return null;
    return {
      items: aboutTeam(entry.snapshot.items, keywords).slice(0, LIMIT),
      source: NEWS_SOURCE,
      fetchedAt: entry.snapshot.meta.fetchedAt,
      stale: this.failedAt.has(team.id),
    };
  }
}

let service: TeamNewsService | null = null;

export function getTeamNewsService(): TeamNewsService {
  service ??= new TeamNewsService({ cacheDir: path.join(process.cwd(), "data", "cache", "news") });
  return service;
}
