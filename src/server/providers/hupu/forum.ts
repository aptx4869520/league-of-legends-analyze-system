/**
 * 虎撲英雄聯盟論壇「最新发布」列表（ADR-077）：`bbs.hupu.com/lol-postdate[-頁數]`，依發文時間排序，
 * 公開頁面、不需登入（2026-11-05 實測）。每頁 50 帖、最多 20 頁（約 1,000 帖，賽事期間約涵蓋一天）。
 * 頁面內嵌的 `"threads":{…"list":[…]}` 有帖子編號、標題、發文時間；新聞是官方帳號「虎扑游戏电竞资讯」
 * 發的 `[流言板]`／`[情报站]` 帖，與新聞介面（`news.ts`）是同一批帖子，但沒有縮圖。
 * 用途：新聞介面一次只給最新 35 則，接不上時從這裡往回補。只負責取得與解析。
 */
import { z } from "zod";
import type { FetchLike } from "./client";
import type { HupuNewsItem } from "./news";

export const HUPU_LOL_FORUM = "https://bbs.hupu.com/lol-postdate";
export const HUPU_FORUM_MAX_PAGES = 20;
const NEWS_AUTHOR = "虎扑游戏电竞资讯";
const NEWS_PREFIX = /^\[(流言板|情报站)\]\s*/;
const HEADERS = { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" };

export const forumPageUrl = (page: number) =>
  page <= 1 ? HUPU_LOL_FORUM : `${HUPU_LOL_FORUM}-${page}`;

const schema = z.object({
  list: z.array(
    z.object({
      tid: z.union([z.string(), z.number()]),
      title: z.string(),
      cover: z.string().nullish(),
      createdAt: z.number(),
      lights: z.number().nullish(),
      replies: z.number().nullish(),
      author: z.object({ puname: z.string().nullish() }).nullish(),
    }),
  ),
});

/** 從 `"threads":` 之後取出完整的 JSON 物件（依括號配對，略過字串內的括號）。 */
function threadsJson(html: string): string | null {
  const start = html.indexOf("{", html.indexOf('"threads":'));
  if (html.indexOf('"threads":') < 0 || start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  return null;
}

export interface ForumPage {
  /** 這頁的新聞帖（已去掉 `[流言板]` 前綴）。 */
  news: HupuNewsItem[];
  /** 這頁所有帖子中最早的發文時間（ISO），判斷是否已補到需要的時間點；沒有帖子時為 null。 */
  oldest: string | null;
}

export function parseHupuForumPage(html: string): ForumPage {
  const raw = threadsJson(html);
  if (!raw) throw new Error("虎撲論壇頁面格式不符（找不到帖子列表）");
  const parsed = schema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("虎撲論壇頁面格式不符");
  const list = parsed.data.list;
  const news = list
    .filter((t) => t.author?.puname === NEWS_AUTHOR || NEWS_PREFIX.test(t.title))
    .map((t) => {
      const tid = String(t.tid);
      return {
        id: `bbs-${tid}`,
        tid,
        title: t.title.replace(NEWS_PREFIX, "").trim(),
        image: t.cover ? t.cover.replace(/^http:/, "https:") : null,
        link: `https://bbs.hupu.com/${tid}.html`,
        publishedAt: new Date(t.createdAt).toISOString(),
        lights: t.lights ?? 0,
        replies: t.replies ?? 0,
      };
    });
  const oldest = list.length
    ? new Date(Math.min(...list.map((t) => t.createdAt))).toISOString()
    : null;
  return { news, oldest };
}

export async function fetchHupuForumPage(
  page: number,
  fetchImpl: FetchLike = fetch,
): Promise<ForumPage> {
  const res = await fetchImpl(forumPageUrl(page), {
    headers: HEADERS,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`虎撲論壇回應 ${res.status}`);
  return parseHupuForumPage(await res.text());
}
