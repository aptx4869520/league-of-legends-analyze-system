/**
 * 虎撲英雄聯盟新聞（ADR-074）：手機版電競頻道「英雄联盟」分頁用的公開介面，不需登入或簽名。
 * 一次回傳最新 35 則（沒有翻頁參數，2026-11-05 實測），每則有中文標題、縮圖、論壇帖連結、發布時間（北京時間）、
 * 亮了數與回覆數。只負責取得與解析；累積與比對在 `HupuNewsService`。
 * 縮圖帶非虎撲的 Referer 會回 403，畫面須用 `referrerPolicy="no-referrer"`。
 */
import { z } from "zod";
import type { FetchLike } from "./client";

export const HUPU_LOL_NEWS =
  "https://games.mobileapi.hupu.com/basketballapi/news/m/newsList?tagCode=lol";
const HEADERS = { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" };

export interface HupuNewsItem {
  /** 新聞 ID；論壇補抓的項目為 `bbs-<帖子編號>`。 */
  id: string;
  /** 論壇帖子編號：新聞介面與論壇補抓（`forum.ts`）的同一則新聞以此去重；沒有時為 null。 */
  tid: string | null;
  title: string;
  /** 縮圖（250px 寬）；沒有時為 null。 */
  image: string | null;
  /** 桌面版論壇帖網址。 */
  link: string;
  /** ISO 時間（由北京時間換算）；格式不符時為 null。 */
  publishedAt: string | null;
  lights: number;
  replies: number;
}

const schema = z.object({
  result: z.object({
    news: z.array(
      z.object({
        nid: z.union([z.string(), z.number()]),
        title: z.string(),
        img: z.string().nullish(),
        tid: z.union([z.string(), z.number()]).nullish(),
        link: z.string().nullish(),
        publishTime: z.string().nullish(),
        lights: z.number().nullish(),
        replies: z.number().nullish(),
      }),
    ),
  }),
});

/** 「2026-11-05 08:28:00」（北京時間）→ ISO。 */
export function beijingToIso(s: string | null | undefined): string | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}+08:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function parseHupuNews(json: unknown): HupuNewsItem[] {
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error("虎撲新聞格式不符");
  return parsed.data.result.news.map((n) => {
    const tid = n.tid ?? n.link?.match(/\/bbs\/(\d+)/)?.[1] ?? null;
    return {
      id: String(n.nid),
      tid: tid === null ? null : String(tid),
      title: n.title.trim(),
      image: n.img ? n.img.replace(/^http:/, "https:") : null,
      link: tid ? `https://bbs.hupu.com/${tid}.html` : (n.link ?? "https://m.hupu.com/gg"),
      publishedAt: beijingToIso(n.publishTime),
      lights: n.lights ?? 0,
      replies: n.replies ?? 0,
    };
  });
}

export async function fetchHupuLolNews(fetchImpl: FetchLike = fetch): Promise<HupuNewsItem[]> {
  const res = await fetchImpl(HUPU_LOL_NEWS, {
    headers: HEADERS,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`虎撲新聞回應 ${res.status}`);
  return parseHupuNews(await res.json());
}
