/**
 * Google News RSS 搜尋（ADR-054，ADR-020 個人非商用）：`news.google.com/rss/search?q=…`，不需登入或金鑰。
 * Google 的條款限「個人、非商業的閱讀器用途」，與本專案定位相符；公開部署前須重新評估。
 * 用 `site:sheepesports.com` 限定 Sheep Esports 的文章（Sheep 本站有 Cloudflare 人機驗證，不直接抓，2026-11-04 實測）。
 * 只負責取得與解析；過濾、快取由 service 處理。
 */

export const GOOGLE_NEWS_RSS = "https://news.google.com/rss/search";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface NewsItem {
  /** 文章標題（已去掉結尾的「 - 來源名」）。 */
  title: string;
  /** Google News 轉址連結（點擊後導向原文）。 */
  link: string;
  /** 發布時間（ISO）；解析不到為 null。 */
  publishedAt: string | null;
  /** 來源名稱，例如「Sheep Esports」。 */
  source: string | null;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .trim();
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : null;
};

/** 解析 RSS 的 `<item>`（Google News 的格式固定、簡單，不引入 XML 套件）。 */
export function parseNewsRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const body = m[1];
    const rawTitle = tag(body, "title");
    const link = tag(body, "link");
    if (!rawTitle || !link) continue;
    const source = tag(body, "source");
    const title =
      source && rawTitle.endsWith(` - ${source}`)
        ? rawTitle.slice(0, -` - ${source}`.length)
        : rawTitle;
    const date = tag(body, "pubDate");
    const t = date ? Date.parse(date) : Number.NaN;
    items.push({
      title,
      link,
      publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null,
      source,
    });
  }
  return items;
}

/** 搜尋新聞（英文版 Google News）。 */
export async function searchNews(query: string, fetchImpl: FetchLike = fetch): Promise<NewsItem[]> {
  const url = `${GOOGLE_NEWS_RSS}?${new URLSearchParams({ q: query, hl: "en-US", gl: "US", ceid: "US:en" })}`;
  const res = await fetchImpl(url, {
    headers: { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Google News 回應 ${res.status}`);
  return parseNewsRss(await res.text());
}
