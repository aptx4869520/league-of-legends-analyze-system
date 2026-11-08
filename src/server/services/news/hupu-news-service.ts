/**
 * 中文新聞（ADR-074）：虎撲英雄聯盟新聞。來源一次只給最新 35 則，所以每次取得都和快照合併、保留最近 1,000 則，
 * 時間越久累積越多（`data/cache/hupu/news.json`）。全站共用一份清單，10 分鐘更新一次；有舊資料時先回舊的、
 * 背景更新；連不上時沿用並標示，30 秒後才再試（ADR-043）。
 * 比對：標題提到隊名、代號、中文隊名或選手 ID。英文字要整個詞比對，但標題常是「Chovy操刀岩雀」這種
 * 英文名緊貼中文字，所以邊界只看英數字。
 * 補抓（ADR-077）：最新 35 則接不上快照（中間有缺口）或從沒補過歷史時，在背景從論壇「最新发布」
 * （`forum.ts`）往回翻頁補齊，最多 20 頁（約一天）。新聞介面與論壇是同一批帖子，以帖子編號去重。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FetchLike } from "@/server/providers/hupu/client";
import { fetchHupuForumPage, HUPU_FORUM_MAX_PAGES } from "@/server/providers/hupu/forum";
import { fetchHupuLolNews, type HupuNewsItem } from "@/server/providers/hupu/news";

const TTL = 10 * 60_000;
const ERROR_BACKOFF = 30_000;
const KEEP = 1000;
/** 每頁最多 12 則，與英文新聞相同（TeamNewsService）。 */
const LIMIT = 12;
/** 論壇補抓每頁之間的間隔。 */
const PAGE_DELAY = 500;
export const HUPU_NEWS_SOURCE = "虎撲";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ChineseNews {
  items: HupuNewsItem[];
  source: typeof HUPU_NEWS_SOURCE;
  fetchedAt: string;
  stale: boolean;
  /** 快照最早一則的時間：累積範圍（畫面說明用）。 */
  since: string | null;
}

interface Snapshot {
  meta: {
    source: "hupu";
    basis: "personal-noncommercial";
    fetchedAt: string;
    /** 已從論壇補過一次歷史（約一天）；之後只在有缺口時補。 */
    historyBackfilled?: boolean;
  };
  items: HupuNewsItem[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 標題是否提到任一關鍵字：英數關鍵字只看英數邊界，中文關鍵字直接包含。 */
export function mentions(title: string, keywords: readonly string[]): boolean {
  const words = [...new Set(keywords.map((k) => k.trim()).filter((k) => k.length >= 2))];
  const latin = words.filter((w) => /^[\p{Script=Latin}\d .'&-]+$/u.test(w));
  const other = words.filter((w) => !latin.includes(w));
  if (other.some((w) => title.includes(w))) return true;
  if (latin.length === 0) return false;
  return new RegExp(`(^|[^A-Za-z0-9])(${latin.map(escape).join("|")})(?=$|[^A-Za-z0-9])`, "i").test(
    title,
  );
}

/**
 * 不算新聞的帖子：「聯盟股」是虎撲站內的選手股票遊戲（漲跌榜、帶賺／帶虧榜），標題常提到選手 ID，
 * 會被誤判成相關新聞（使用者 2026-11-05）。簡繁都比對。
 */
const OFF_TOPIC = /联盟股|聯盟股/;
export const isOffTopic = (title: string) => OFF_TOPIC.test(title);

/** 去重的鍵：帖子編號（舊快照沒有 `tid` 欄位時從連結取），都沒有時用新聞 ID。 */
const keyOf = (i: HupuNewsItem) =>
  i.tid ?? i.link.match(/bbs\.hupu\.com\/(\d+)\.html/)?.[1] ?? i.id;

/**
 * 合併新舊清單：以帖子編號去重（後來的覆蓋先前的，但有縮圖的新聞介面版本不被論壇版本蓋掉），
 * 依發布時間新到舊，保留 KEEP 則。
 */
export function mergeNews(
  prev: readonly HupuNewsItem[],
  next: readonly HupuNewsItem[],
): HupuNewsItem[] {
  const byKey = new Map<string, HupuNewsItem>();
  for (const i of [...prev, ...next]) {
    const k = keyOf(i);
    const old = byKey.get(k);
    byKey.set(k, old?.image && !i.image ? { ...i, image: old.image, id: old.id } : i);
  }
  const time = (i: HupuNewsItem) => (i.publishedAt ? Date.parse(i.publishedAt) : 0);
  // 同一時間的依帖子編號新到舊（帖子編號遞增）。
  const num = (i: HupuNewsItem) => Number(keyOf(i)) || 0;
  return [...byKey.values()].sort((a, b) => time(b) - time(a) || num(b) - num(a)).slice(0, KEEP);
}

const newest = (items: readonly HupuNewsItem[]) =>
  items.reduce<string | null>(
    (m, i) => (i.publishedAt && (!m || i.publishedAt > m) ? i.publishedAt : m),
    null,
  );
const oldestOf = (items: readonly HupuNewsItem[]) =>
  items.reduce<string | null>(
    (m, i) => (i.publishedAt && (!m || i.publishedAt < m) ? i.publishedAt : m),
    null,
  );

export class HupuNewsService {
  private snapshot: Snapshot | null = null;
  private at = 0;
  private failedAt: number | null = null;
  private inflight: Promise<void> | null = null;
  private backfilling: Promise<void> | null = null;

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      file?: string;
      /** 論壇補抓每頁之間的等待（測試傳 0）。 */
      pageDelay?: number;
    } = {},
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private load(): Snapshot | null {
    const file = this.options.file;
    if (!file || !existsSync(/*turbopackIgnore: true*/ file)) return null;
    try {
      const v = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Snapshot;
      return Array.isArray(v?.items) ? v : null;
    } catch {
      return null;
    }
  }

  private save(s: Snapshot) {
    const file = this.options.file;
    if (!file) return;
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(s));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  private refresh(): Promise<void> {
    this.inflight ??= (async () => {
      const now = this.now();
      try {
        const latest = await fetchHupuLolNews(this.options.fetchImpl);
        const prev = this.snapshot;
        // 快照最新一則早於這次 35 則中最早的一則＝中間可能漏了；從沒補過歷史也補一次。
        const prevNewest = prev ? newest(prev.items) : null;
        const latestOldest = oldestOf(latest);
        const gap = !prevNewest || (latestOldest !== null && prevNewest < latestOldest);
        const history = !prev?.meta.historyBackfilled;
        this.snapshot = {
          meta: {
            source: "hupu",
            basis: "personal-noncommercial",
            fetchedAt: now.toISOString(),
            historyBackfilled: prev?.meta.historyBackfilled,
          },
          items: mergeNews(prev?.items ?? [], latest),
        };
        this.at = now.getTime();
        this.failedAt = null;
        this.save(this.snapshot);
        if (gap || history) void this.backfill(history ? null : prevNewest);
      } catch {
        this.failedAt = now.getTime();
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  /**
   * 從論壇「最新发布」往回補：翻到這頁最早的帖子已早於 `until`（接上快照）為止；`until` 為 null 時翻滿
   * HUPU_FORUM_MAX_PAGES 頁（補歷史）。某頁失敗就停，已補到的照樣存；補完歷史後記在快照。
   */
  backfill(until: string | null): Promise<void> {
    this.backfilling ??= (async () => {
      const found: HupuNewsItem[] = [];
      let complete = false;
      try {
        for (let page = 1; page <= HUPU_FORUM_MAX_PAGES; page++) {
          if (page > 1) await sleep(this.options.pageDelay ?? PAGE_DELAY);
          const { news, oldest } = await fetchHupuForumPage(page, this.options.fetchImpl);
          found.push(...news);
          if (!oldest || (until && oldest <= until)) break;
        }
        complete = true;
      } catch {
        // 論壇連不上或格式改變：保留已補到的部分，下次有缺口再試。
      } finally {
        const s = this.snapshot;
        if (s && found.length > 0) {
          this.snapshot = {
            meta: {
              ...s.meta,
              historyBackfilled: s.meta.historyBackfilled || (complete && !until),
            },
            items: mergeNews(s.items, found),
          };
          this.save(this.snapshot);
        } else if (s && complete && !until) {
          this.snapshot = { ...s, meta: { ...s.meta, historyBackfilled: true } };
          this.save(this.snapshot);
        }
        this.backfilling = null;
      }
    })();
    return this.backfilling;
  }

  /** 標題提到關鍵字的中文新聞；從未取得過且連不上時回傳 null。 */
  async news(keywords: readonly string[]): Promise<ChineseNews | null> {
    const t = this.now().getTime();
    if (!this.snapshot) {
      this.snapshot = this.load();
      this.at = this.snapshot ? Date.parse(this.snapshot.meta.fetchedAt) || 0 : 0;
    }
    const canRetry = this.failedAt === null || t - this.failedAt >= ERROR_BACKOFF;
    if (!this.snapshot) {
      if (canRetry) await this.refresh();
    } else if (t - this.at >= TTL && canRetry) {
      void this.refresh();
    }
    const s = this.snapshot;
    if (!s) return null;
    return {
      items: s.items
        .filter((i) => !isOffTopic(i.title) && mentions(i.title, keywords))
        .slice(0, LIMIT),
      source: HUPU_NEWS_SOURCE,
      fetchedAt: s.meta.fetchedAt,
      stale: this.failedAt !== null,
      since: s.items.at(-1)?.publishedAt ?? null,
    };
  }
}

let service: HupuNewsService | null = null;

export function getHupuNewsService(): HupuNewsService {
  service ??= new HupuNewsService({
    file: path.join(process.cwd(), "data", "cache", "hupu", "news.json"),
  });
  return service;
}
