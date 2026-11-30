/**
 * PTT 網頁版（www.ptt.cc，ADR-512，ADR-020 個人非商用）：LoL 板的轉會討論是中文轉會消息的主要來源
 * （韓網、微博爆料多在這裡整理成中文）。公開頁面，需帶 over18 cookie（看板滿 18 歲確認），不需登入。
 * 文章 ID `M.<Unix 秒>.A.xxx` 本身就是發文時間。只負責取得與解析；篩選、快取由 service 處理。
 */

import { pttFetch } from "./relay";

export const PTT_BASE = "https://www.ptt.cc";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PttListItem {
  /** 文章 ID，例如 `M.1795346540.A.C61`。 */
  id: string;
  title: string;
  url: string;
  /** 由文章 ID 算出的發文時間（ISO）。 */
  at: string;
}

export const PTT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (personal non-commercial reader)",
  Cookie: "over18=1",
};

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

/** 文章 ID → 發文時間；格式不符回 null。 */
export function pttTime(id: string): string | null {
  const m = /^M\.(\d{9,11})\./.exec(id);
  return m ? new Date(Number(m[1]) * 1000).toISOString() : null;
}

/** 解析看板列表頁：文章（已刪除的略過）與「上頁」連結。 */
export function parseIndex(html: string): { items: PttListItem[]; prev: string | null } {
  const items: PttListItem[] = [];
  for (const m of html.matchAll(/<div class="title">\s*<a href="([^"]+)">([^<]+)<\/a>/g)) {
    const url = PTT_BASE + m[1];
    const id = /\/(M\.[^/]+)\.html$/.exec(m[1])?.[1];
    const at = id ? pttTime(id) : null;
    if (id && at) items.push({ id, title: decode(m[2]).trim(), url, at });
  }
  // 列表頁最下面的置底文（公告）在分隔線之後，不是新文章。
  const cut = html.indexOf('<div class="r-list-sep">');
  const kept = cut >= 0 ? items.filter((i) => html.indexOf(i.id) < cut) : items;
  const prev = /<a class="btn wide" href="([^"]+)">[^<]*上頁<\/a>/.exec(html)?.[1] ?? null;
  return { items: kept, prev: prev ? PTT_BASE + prev : null };
}

/** 解析文章內文：去掉標頭（作者、標題、時間）、推文與簽名檔，回傳純文字。 */
export function parseArticle(html: string): string {
  const main =
    /<div id="main-content"[^>]*>([\s\S]*?)<\/div>\s*<div id="article-polling"/.exec(html)?.[1] ??
    "";
  const body = main
    .replace(/<div class="article-metaline(?:-right)?">[\s\S]*?<\/div>/g, "")
    .replace(/<div class="push">[\s\S]*?<\/div>/g, "")
    .replace(/<span class="f2">※[\s\S]*?<\/span>/g, "")
    .replace(/<[^>]+>/g, "");
  const text = decode(body).split(/\n--\n/)[0];
  // 只留文字：去掉單獨一行的圖片與網址連結。
  return text
    .split("\n")
    .filter((l) => !/^\s*https?:\/\/\S+\s*$/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 從看板最新一頁往回翻，直到文章早於 since（ISO）或翻滿 maxPages；每次請求間隔 delayMs（禮貌抓取）。
 */
export async function fetchBoardSince(
  board: string,
  since: string,
  opts: { maxPages?: number; delayMs?: number; fetch?: FetchLike } = {},
): Promise<PttListItem[]> {
  const { maxPages = 80, delayMs = 800, fetch: f = pttFetch() } = opts;
  let url: string | null = `${PTT_BASE}/bbs/${board}/index.html`;
  const out: PttListItem[] = [];
  for (let page = 0; url && page < maxPages; page++) {
    const res = await f(url, { headers: PTT_HEADERS });
    if (!res.ok) throw new Error(`PTT ${res.status}：${url}`);
    const { items, prev } = parseIndex(await res.text());
    out.push(...items.filter((i) => i.at >= since));
    if (items.length > 0 && items.every((i) => i.at < since)) break;
    url = prev;
    if (url) await sleep(delayMs);
  }
  return out;
}

export async function fetchArticle(url: string, f: FetchLike = pttFetch()): Promise<string> {
  const res = await f(url, { headers: PTT_HEADERS });
  if (!res.ok) throw new Error(`PTT ${res.status}：${url}`);
  return parseArticle(await res.text());
}

/**
 * 看板站內搜尋（使用者 2026-11-25：選手頁、隊伍頁的 PTT 分頁不再只看轉會消息，改用名字搜尋）：
 * `/bbs/<看板>/search?q=<關鍵字>&page=<n>`，每頁約 20 篇、新到舊，格式和列表頁相同。抓 pages 頁、每頁間隔 delayMs。
 */
export async function searchBoard(
  board: string,
  query: string,
  opts: { pages?: number; delayMs?: number; fetch?: FetchLike } = {},
): Promise<PttListItem[]> {
  const { pages = 2, delayMs = 800, fetch: f = pttFetch() } = opts;
  const out: PttListItem[] = [];
  for (let page = 1; page <= pages; page++) {
    const url = `${PTT_BASE}/bbs/${board}/search?q=${encodeURIComponent(query)}&page=${page}`;
    const res = await f(url, { headers: PTT_HEADERS });
    // 搜尋超過最後一頁會回 404：當作沒有更多結果。
    if (res.status === 404 && page > 1) break;
    if (!res.ok) throw new Error(`PTT ${res.status}：${url}`);
    const { items, prev } = parseIndex(await res.text());
    out.push(...items);
    if (!prev || items.length === 0) break;
    if (page < pages) await sleep(delayMs);
  }
  return out;
}
