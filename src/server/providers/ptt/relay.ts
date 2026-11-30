/**
 * PTT 中轉（雲端部署，使用者 2026-11-30 選「B：Mac 抓、經 R2 交給主機」）。
 * PTT 用 Cloudflare 對機房 IP 顯示人機驗證頁（不破解），雲端主機直接抓會 403；住家網路的 Mac 可以。
 *
 * - Mac：`npm run ptt:relay` 每小時抓看板列表、轉會候選文章、主機要的頁面，存成 `pages/<雜湊>.json` 上傳 R2。
 * - 主機：`.env.local` 設 `PTT_RELAY=1`，PTT 請求改讀 `data/cache/ptt-relay/pages/`（`npm run ptt:pull` 每小時拉下來）；
 *   沒有的頁面回 503（呼叫端當作連不上，沿用上一份，AGENTS 第 10 條）並記進 `wanted.json`，太舊的照回但也記下，
 *   `ptt:pull` 把 wanted.json 上傳 R2，下一輪由 Mac 補抓。
 * 頁面存原始 HTML，解析仍由 client.ts 負責，兩邊結果一致。
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { FetchLike } from "./client";

export interface RelayPage {
  url: string;
  fetchedAt: string;
  status: number;
  body: string;
}

/** url → 主機第一次要這頁（或發現太舊）的時間。 */
export type Wanted = Record<string, string>;

export const relayDir = (root = process.cwd()) => path.join(root, "data", "cache", "ptt-relay");
export const pagesDir = (dir: string) => path.join(dir, "pages");
const wantedFile = (dir: string) => path.join(dir, "wanted.json");

export const pageName = (url: string) =>
  `${createHash("sha1").update(url).digest("hex").slice(0, 32)}.json`;

const HOUR = 60 * 60_000;

/** 頁面多舊要請 Mac 重抓：文章內文不變（不重抓）、站內搜尋 3 小時（同 ptt-search-service）、看板列表 1 小時。 */
export function maxAgeMs(url: string): number {
  if (/\/M\.\d+\.[^/]*\.html$/.test(url)) return Number.POSITIVE_INFINITY;
  if (/\/search\?/.test(url)) return 3 * HOUR;
  return HOUR;
}

export function readPage(dir: string, url: string): RelayPage | null {
  const file = path.join(pagesDir(dir), pageName(url));
  if (!existsSync(file)) return null;
  try {
    const p = JSON.parse(readFileSync(file, "utf8")) as RelayPage;
    return p.url === url ? p : null;
  } catch {
    return null;
  }
}

export function writePage(dir: string, page: RelayPage) {
  mkdirSync(pagesDir(dir), { recursive: true });
  const file = path.join(pagesDir(dir), pageName(page.url));
  writeFileSync(`${file}.tmp`, JSON.stringify(page));
  renameSync(`${file}.tmp`, file);
}

export function listPages(dir: string): RelayPage[] {
  if (!existsSync(pagesDir(dir))) return [];
  return readdirSync(pagesDir(dir))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(path.join(pagesDir(dir), f), "utf8")) as RelayPage];
      } catch {
        return [];
      }
    });
}

export function readWanted(dir: string): Wanted {
  try {
    return JSON.parse(readFileSync(wantedFile(dir), "utf8")) as Wanted;
  } catch {
    return {};
  }
}

export function writeWanted(dir: string, wanted: Wanted) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${wantedFile(dir)}.tmp`, `${JSON.stringify(wanted, null, 1)}\n`);
  renameSync(`${wantedFile(dir)}.tmp`, wantedFile(dir));
}

function addWanted(dir: string, url: string, now: Date) {
  const wanted = readWanted(dir);
  if (wanted[url]) return;
  wanted[url] = now.toISOString();
  writeWanted(dir, wanted);
}

/** 拉下新頁面後：已經有（且抓取時間晚於要求時間）的從清單移除；回傳剩下幾筆。 */
export function settleWanted(dir: string): number {
  const wanted = readWanted(dir);
  for (const [url, at] of Object.entries(wanted)) {
    const p = readPage(dir, url);
    if (p && p.fetchedAt >= at) delete wanted[url];
  }
  writeWanted(dir, wanted);
  return Object.keys(wanted).length;
}

/** 主機用的 fetch：讀中轉頁面；沒有回 503 並記下，太舊照回並記下。 */
export function relayFetch(dir = relayDir(), now: () => Date = () => new Date()): FetchLike {
  return async (url: string) => {
    const page = readPage(dir, url);
    const t = now();
    if (!page) {
      addWanted(dir, url, t);
      return new Response("", { status: 503, statusText: "PTT relay miss" });
    }
    if (t.getTime() - Date.parse(page.fetchedAt) > maxAgeMs(url)) addWanted(dir, url, t);
    return new Response(page.body, { status: page.status });
  };
}

/** PTT 請求要用的 fetch：主機（`PTT_RELAY=1`）讀中轉，其他直接連 PTT。 */
export function pttFetch(env: NodeJS.ProcessEnv = process.env): FetchLike {
  return env.PTT_RELAY === "1" ? relayFetch() : (url, init) => fetch(url, init);
}
