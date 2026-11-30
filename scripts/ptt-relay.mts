/**
 * Mac 端 PTT 中轉（使用者 2026-11-30 選「Mac 抓、經 R2 交給主機」；說明見 src/server/providers/ptt/relay.ts）。
 * 由 launchd 每小時執行（npm run autostart -- install ptt-relay）。
 *
 *   npm run ptt:relay                       # 預設看板往回 3 天、最多補抓 120 頁主機要的頁面
 *   npm run ptt:relay -- --days 30          # 第一次或很久沒跑時，看板往回多抓幾天
 *
 * 1. 下載主機的待抓清單（R2 `ptt/wanted.json`）。
 * 2. 抓 LoL 板列表（往回 days 天）與標題像轉會消息的文章內文（已有的不重抓）。
 * 3. 抓待抓清單裡的頁面；站內搜尋第 1 頁有「上頁」時一起抓第 2 頁（ptt-search-service 一次看兩頁）。
 * 4. 刪掉 45 天前抓的頁面，`aws s3 sync --delete` 上傳到 R2 `ptt/pages/`。
 * 每次請求間隔 800ms（和直接抓時相同）；PTT 回錯誤時不覆蓋舊頁面。
 */
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import nextEnv from "@next/env";
import { parseIndex, PTT_BASE, PTT_HEADERS, pttTime } from "@/server/providers/ptt/client";
import {
  listPages,
  maxAgeMs,
  pageName,
  pagesDir,
  readPage,
  relayDir,
  writePage,
  type Wanted,
} from "@/server/providers/ptt/relay";
import { pttCandidate } from "@/server/services/esports/transfer-news-service";
import { aws, bucketFromEnv, PTT_PREFIX } from "./lib/cloud-sync";

nextEnv.loadEnvConfig(process.cwd());
const { values } = parseArgs({
  options: { days: { type: "string" }, max: { type: "string" } },
});
const days = Number(values.days ?? 3);
const maxWanted = Number(values.max ?? 120);
const bucket = bucketFromEnv();
if (!bucket) {
  console.error("沒有設定 LOLAS_S3_BUCKET（.env.local）");
  process.exit(1);
}
const dir = relayDir();
const now = () => new Date();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
let failures = 0;

/** 抓一頁存起來；PTT 回 200 或 404（搜尋超過最後一頁）才存。 */
async function grab(url: string): Promise<string | null> {
  if (requests > 0) await sleep(800);
  requests++;
  try {
    const res = await fetch(url, { headers: PTT_HEADERS, signal: AbortSignal.timeout(20_000) });
    const body = await res.text();
    if (res.status !== 200 && res.status !== 404) {
      failures++;
      console.warn(`PTT ${res.status}：${url}`);
      return null;
    }
    writePage(dir, { url, fetchedAt: now().toISOString(), status: res.status, body });
    return res.status === 200 ? body : null;
  } catch (e) {
    failures++;
    console.warn(`PTT 連線失敗：${url}（${(e as Error).message}）`);
    return null;
  }
}

const fresh = (url: string) => {
  const p = readPage(dir, url);
  return !!p && Date.now() - Date.parse(p.fetchedAt) <= maxAgeMs(url);
};

// 1. 主機的待抓清單
const wantedTmp = path.join(dir, "wanted-from-host.json");
let wanted: Wanted = {};
const got = aws([
  "s3",
  "cp",
  `s3://${bucket}/${PTT_PREFIX}wanted.json`,
  wantedTmp,
  "--only-show-errors",
]);
if (got.ok && existsSync(wantedTmp)) {
  wanted = JSON.parse(readFileSync(wantedTmp, "utf8")) as Wanted;
  rmSync(wantedTmp, { force: true });
}

// 2. 看板列表與轉會候選文章
const since = new Date(Date.now() - days * 86_400_000).toISOString();
let url: string | null = `${PTT_BASE}/bbs/LoL/index.html`;
let listPagesFetched = 0;
let articles = 0;
for (let page = 0; url && page < 200; page++) {
  const html = await grab(url);
  if (!html) break;
  listPagesFetched++;
  const { items, prev } = parseIndex(html);
  for (const a of items) {
    if (a.at < since || !pttCandidate(a.title) || readPage(dir, a.url)) continue;
    if (await grab(a.url)) articles++;
  }
  if (items.length > 0 && items.every((i) => i.at < since)) break;
  url = prev;
}

// 3. 主機要的頁面（舊的先）
let served = 0;
const queue = Object.entries(wanted)
  .sort((a, b) => a[1].localeCompare(b[1]))
  .map(([u]) => u)
  .filter((u) => u.startsWith(`${PTT_BASE}/`) && !fresh(u));
for (const u of queue.slice(0, maxWanted)) {
  const html = await grab(u);
  if (html === null) continue;
  served++;
  const m = /^(.*\/search\?.*[?&]page=)1$/.exec(u);
  if (m && parseIndex(html).prev && !fresh(`${m[1]}2`)) await grab(`${m[1]}2`);
}

// 4. 清掉 45 天前的頁面並上傳
const cutoff = Date.now() - 45 * 86_400_000;
let pruned = 0;
for (const p of listPages(dir)) {
  const at = pttTime(/\/(M\.[^/]+)\.html$/.exec(p.url)?.[1] ?? "") ?? p.fetchedAt;
  if (Date.parse(p.fetchedAt) < cutoff && Date.parse(at) < cutoff) {
    rmSync(path.join(pagesDir(dir), pageName(p.url)), { force: true });
    pruned++;
  }
}
const up = aws([
  "s3",
  "sync",
  pagesDir(dir),
  `s3://${bucket}/${PTT_PREFIX}pages/`,
  "--delete",
  "--only-show-errors",
]);
if (!up.ok) {
  console.error(`上傳失敗：${up.stderr}`);
  process.exit(1);
}
console.log(
  `完成：看板 ${listPagesFetched} 頁、新文章 ${articles} 篇、主機要的 ${served}／${queue.length} 頁（清單共 ${Object.keys(wanted).length}）、清掉 ${pruned} 頁、PTT 請求 ${requests} 次（失敗 ${failures}）`,
);
if (listPagesFetched === 0) process.exit(1);
