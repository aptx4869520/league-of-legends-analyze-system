/**
 * 盃賽（使用者 2026-11-25）：KeSPA Cup、德瑪西亞盃、亞運、LCK Season Opening 等一線隊伍參加、有冠軍的盃賽。
 * 只匯入賽程與系列賽比分（不讀單局、選手數據），名次另存 data/cache/cup-results.json（readResults 會合併），
 * 不算進任何統計（countsForStats）。賽事頁依 competitions.ts 的 leaguepediaPages 從 Leaguepedia 找，只收正賽。
 *   npm run sync:cups -- --from 2023            # 預覽
 *   npm run sync:cups -- --from 2023 --confirm
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { CUP_COMPETITIONS, SHOWMATCH_COMPETITIONS } from "@/lib/config/competitions";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { fetchPageResults } from "@/server/providers/leaguepedia/results";
import {
  applyLeaguepediaPreview,
  fetchLeaguepediaTables,
  previewLeaguepedia,
} from "./leaguepedia-import";
import { saveCompetitionLogo } from "@/server/services/media/competition-logos";
import { cupResultsFile, type StoredResult } from "./tournament-results";
import { pageSlug, showEventsFile, type ShowEvent } from "./show-events";

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 名稱關鍵字：先用 LIKE 把候選頁抓回來，再用各盃賽的 leaguepediaPages 正規式精確比對。 */
const NAME_HINTS = [
  "%KeSPA Cup%",
  "%Demacia Cup%",
  "%Asian Games%",
  "%Season Opening%",
  // 表演賽（使用者 2026-11-25）。
  "%All-Star%",
  "%Showmatch%",
  "%Red Bull%",
  "%Legends Match%",
];
/** 盃賽與表演賽都由這裡找頁面；名次與 Logo 只處理盃賽。 */
const EVENT_COMPETITIONS = [...CUP_COMPETITIONS, ...SHOWMATCH_COMPETITIONS];
const isCup = (id: string) => CUP_COMPETITIONS.some((c) => c.id === id);

export async function discoverCupPages(
  client: Pick<LeaguepediaClient, "query">,
  fromYear: number,
): Promise<
  Array<{ competitionId: string; page: string; year: string; name: string; start: string }>
> {
  const rows = await client.query({
    tables: "Tournaments=T",
    fields: "T.OverviewPage=Page,T.DateStart=Start,T.Name=Name",
    where: `T.DateStart >= '${fromYear}-01-01' AND (${NAME_HINTS.map((h) => `T.OverviewPage LIKE ${quote(h)}`).join(" OR ")})`,
    orderBy: "T.DateStart",
  });
  const out: Array<{
    competitionId: string;
    page: string;
    year: string;
    name: string;
    start: string;
  }> = [];
  for (const r of rows) {
    const page = (r.Page ?? "").trim();
    const cup = EVENT_COMPETITIONS.find((c) => c.leaguepediaPages?.test(page));
    if (!cup || out.some((o) => o.page === page)) continue;
    out.push({
      competitionId: cup.id,
      page,
      year: (r.Start ?? "").slice(0, 4),
      name: (r.Name ?? "").trim() || page,
      start: (r.Start ?? "").slice(0, 10),
    });
  }
  return out;
}

export async function syncCups(options: {
  db: Database.Database;
  client: LeaguepediaClient;
  fromYear: number;
  confirm: boolean;
  log?: (m: string) => void;
}): Promise<{ pages: number; series: number; results: number }> {
  const log = options.log ?? (() => {});
  const pages = await discoverCupPages(options.client, options.fromYear);
  log(`找到 ${pages.length} 個盃賽頁：${pages.map((p) => p.page).join("、")}`);
  let series = 0;
  for (const p of pages) {
    const tables = await fetchLeaguepediaTables(options.client, p.page, ["Qualifier"], {
      scheduleOnly: true,
    });
    const { convert, preview } = previewLeaguepedia(options.db, tables, {
      competitionId: p.competitionId,
      season: p.year,
      page: p.page,
    });
    series += convert.stats.series;
    log(`${p.page}：${convert.stats.series} 個系列賽、${convert.stats.teams} 隊`);
    for (const w of convert.warnings) log(`  注意：${w}`);
    if (!preview.ok) {
      log(`  有 ${preview.errors.length} 個問題，略過：${preview.errors[0]?.message ?? ""}`);
      continue;
    }
    if (options.confirm) applyLeaguepediaPreview(options.db, preview);
  }
  // Logo：每個盃賽取最近一屆賽事頁資訊欄的圖（使用者 2026-11-25：KeSPA Cup 等找得到 Logo）。
  if (options.confirm)
    for (const cup of new Set(pages.map((p) => p.competitionId).filter(isCup))) {
      // 優先用一般屆次的頁面（德瑪西亞盃不用 Global Invitational 的圖）。
      const mine = [...pages].reverse().filter((p) => p.competitionId === cup);
      const latest = mine.find((p) => !/Global Invitational/i.test(p.page)) ?? mine[0];
      if (!latest) continue;
      const saved = await downloadInfoboxLogo(options.client, latest.page, cup);
      log(`${cup} Logo：${saved ?? "沒有圖片，略過"}`);
    }
  // 表演賽活動（使用者 2026-11-25：Show 也要有各自的 Logo 與名稱）：每個活動頁取名稱與資訊欄圖片。
  if (options.confirm) {
    const events: ShowEvent[] = [];
    for (const p of pages.filter((x) => !isCup(x.competitionId))) {
      const slug = pageSlug(p.page);
      const logoId = `show:${slug}`;
      const saved = await downloadInfoboxLogo(options.client, p.page, logoId);
      events.push({
        slug,
        page: p.page,
        name: p.name,
        start: p.start,
        logoId: saved ? logoId : null,
      });
    }
    log(`表演賽活動 ${events.length} 個，有 Logo ${events.filter((e) => e.logoId).length} 個`);
    mkdirSync(path.dirname(showEventsFile()), { recursive: true });
    writeFileSync(
      showEventsFile(),
      `${JSON.stringify({ source: "leaguepedia", fetchedAt: new Date().toISOString(), events })}\n`,
    );
  }
  // 名次：每個盃賽一頁，就是最終名次（decisive）。
  const raw = await fetchPageResults(
    options.client,
    pages.filter((p) => isCup(p.competitionId)).map((p) => p.page),
  );
  const rows: StoredResult[] = raw.flatMap((r) => {
    const hit = pages.find((p) => p.page === r.page);
    return hit ? [{ ...r, competitionId: hit.competitionId, decisive: true }] : [];
  });
  log(`名次 ${rows.length} 列`);
  if (options.confirm) {
    mkdirSync(path.dirname(cupResultsFile()), { recursive: true });
    writeFileSync(
      cupResultsFile(),
      `${JSON.stringify({ source: "leaguepedia", fetchedAt: new Date().toISOString(), rows })}\n`,
    );
  }
  return { pages: pages.length, series, results: rows.length };
}

/** 下載賽事頁資訊欄（|image=）的圖片存成本機 Logo；回傳圖檔名，沒有圖或失敗時回傳 null。 */
async function downloadInfoboxLogo(
  client: LeaguepediaClient,
  page: string,
  logoId: string,
): Promise<string | null> {
  try {
    const text = await client.wikitext(page);
    const img = /\|\s*image\s*=\s*([^\n|]+)/i.exec(text)?.[1]?.trim();
    if (!img) return null;
    const url = (await client.imageUrls([img], 256)).get(img);
    if (!url) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    return saveCompetitionLogo(logoId, new Uint8Array(await res.arrayBuffer())) ? img : null;
  } catch {
    return null;
  }
}
