/**
 * POM（Player of the Match，單場最佳選手；ADR-514）：Leaguepedia `MatchSchedule.MVP`，每場系列賽一位。
 * 2026-11-24 實測 LCK、LPL、LEC、世界賽都有填；`ScoreboardGames` 沒有 MVP 欄位、`MatchScheduleGame.MVP` 是空的。
 * 存成快取檔 data/cache/match-mvps.json（不改資料庫 schema，同生日快取的做法），只收支援的聯賽與國際賽。
 * 比賽資料多數來自 Oracle's Elixir、沒有 Leaguepedia 的場次代號，所以不對到系列賽，只統計到選手×賽事×年份。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";

export interface MatchMvp {
  /** Leaguepedia 場次代號，例如「LCK/2026 Season/Rounds 1-2_Week 1_1」。 */
  matchId: string;
  /** 比賽時間（UTC，ISO）。 */
  at: string;
  /** 本站賽事 ID（lck、worlds…）。 */
  competitionId: string;
  /** 本站選手 ID；對不到的選手（沒匯入）為 null。 */
  playerId: string | null;
  /** Leaguepedia 的選手頁名（原文）。 */
  page: string;
}

export interface MatchMvpFile {
  meta: { source: "leaguepedia"; fetchedAt: string; basis: "personal-noncommercial"; from: string };
  rows: MatchMvp[];
}

/** 賽事頁（OverviewPage）開頭 → 本站賽事 ID；順序有意義（先比對較長的）。 */
export const MVP_PAGES: ReadonlyArray<{ like: string; test: RegExp; competitionId: string }> = [
  { like: "LCK/%", test: /^LCK\//, competitionId: "lck" },
  { like: "LPL/%", test: /^LPL\//, competitionId: "lpl" },
  { like: "LEC/%", test: /^LEC\//, competitionId: "lec" },
  { like: "LCS/%", test: /^LCS\//, competitionId: "lcs" },
  { like: "LCP/%", test: /^LCP\//, competitionId: "lcp" },
  { like: "CBLOL/%", test: /^CBLOL\//, competitionId: "cblol" },
  { like: "%World Championship%", test: /World Championship/, competitionId: "worlds" },
  { like: "%Mid-Season Invitational%", test: /Mid-Season Invitational/, competitionId: "msi" },
  { like: "%First Stand%", test: /First Stand/, competitionId: "first-stand" },
];

export const competitionOfPage = (page: string): string | null =>
  MVP_PAGES.find((p) => p.test.test(page))?.competitionId ?? null;

const defaultFile = () => path.join(process.cwd(), "data", "cache", "match-mvps.json");

export async function syncMatchMvps(options: {
  db: Database.Database;
  client: Pick<LeaguepediaClient, "query">;
  /** 從這一年開始抓（含）。 */
  fromYear: number;
  file?: string;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ rows: number; matched: number }> {
  const log = options.log ?? (() => {});
  const file = options.file ?? defaultFile();
  const idByPage = new Map(
    (
      options.db
        .prepare(
          `SELECT external_id AS ext, internal_id AS id FROM external_identity
           WHERE provider_id = ? AND entity_type = 'player' AND external_id LIKE 'lp:player:%'`,
        )
        .all(LEAGUEPEDIA_PROVIDER_ID) as Array<{ ext: string; id: string }>
    ).map((p) => [p.ext.slice("lp:player:".length).toLowerCase(), p.id]),
  );
  // 沒有 Leaguepedia 代號的選手（比賽資料來自 Oracle's Elixir 的老選手）用名稱比對；同名多人就不比。
  const byHandle = new Map<string, string | null>();
  for (const p of options.db.prepare("SELECT id, handle FROM player").all() as Array<{
    id: string;
    handle: string;
  }>) {
    const k = p.handle.toLowerCase();
    byHandle.set(k, byHandle.has(k) ? null : p.id);
  }
  const resolve = (page: string) =>
    idByPage.get(page.toLowerCase()) ??
    byHandle.get(page.replace(/\s*\(.*\)\s*$/, "").toLowerCase()) ??
    null;
  const pages = MVP_PAGES.map((p) => `M.OverviewPage LIKE '${p.like}'`).join(" OR ");
  const raw = await options.client.query({
    tables: "MatchSchedule=M",
    fields: "M.MatchId=MatchId,M.MVP=MVP,M.DateTime_UTC=At,M.OverviewPage=Page",
    where: `M.MVP IS NOT NULL AND M.MVP != '' AND M.DateTime_UTC >= '${options.fromYear}-01-01' AND (${pages})`,
    orderBy: "M.DateTime_UTC",
  });
  const rows: MatchMvp[] = [];
  for (const r of raw) {
    const page = (r.MVP ?? "").trim();
    const competitionId = competitionOfPage(r.Page ?? "");
    // 「N/A」是來源明確標示沒有 POM 的場次。
    if (!page || /^n\/?a$/i.test(page) || !competitionId || !r.MatchId || !r.At) continue;
    rows.push({
      matchId: r.MatchId,
      at: `${r.At.replace(" ", "T")}Z`,
      competitionId,
      playerId: resolve(page),
      page,
    });
  }
  // 查到 0 筆多半是來源出問題，保留上一份（AGENTS 第 10 條）。
  if (rows.length === 0) {
    log("沒有查到任何 POM，保留上一份快取。");
    return { rows: 0, matched: 0 };
  }
  const data: MatchMvpFile = {
    meta: {
      source: "leaguepedia",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
      from: `${options.fromYear}-01-01`,
    },
    rows,
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(data)}\n`);
  renameSync(`${file}.tmp`, file);
  cache = null;
  return { rows: rows.length, matched: rows.filter((r) => r.playerId).length };
}

let cache: { mtime: number; data: MatchMvpFile } | null = null;

export function readMatchMvps(file = defaultFile()): MatchMvpFile | null {
  if (!existsSync(file)) return null;
  try {
    const { mtimeMs } = statSync(file);
    if (cache && cache.mtime === mtimeMs) return cache.data;
    const data = JSON.parse(readFileSync(file, "utf8")) as MatchMvpFile;
    if (!Array.isArray(data.rows)) return null;
    cache = { mtime: mtimeMs, data };
    return data;
  } catch {
    return null;
  }
}

export interface PomTally {
  total: number;
  /** 年份 → 次數。 */
  byYear: Record<string, number>;
  /** `${年份}|${賽事 ID}` → 次數。 */
  byEvent: Record<string, number>;
}

/** 選手 ID → POM 次數（全部、各年、各年各賽事）。純函式，方便測試。 */
export function tallyPoms(rows: readonly MatchMvp[]): Map<string, PomTally> {
  const out = new Map<string, PomTally>();
  for (const r of rows) {
    if (!r.playerId) continue;
    const t = out.get(r.playerId) ?? { total: 0, byYear: {}, byEvent: {} };
    const year = r.at.slice(0, 4);
    t.total++;
    t.byYear[year] = (t.byYear[year] ?? 0) + 1;
    const k = `${year}|${r.competitionId}`;
    t.byEvent[k] = (t.byEvent[k] ?? 0) + 1;
    out.set(r.playerId, t);
  }
  return out;
}

let tallyCache: { data: MatchMvpFile; tally: Map<string, PomTally> } | null = null;

/** 所有選手的 POM 次數（依快取檔，檔案更新後重算）。 */
export function pomTallies(file = defaultFile()): Map<string, PomTally> {
  const data = readMatchMvps(file);
  if (!data) return new Map();
  if (tallyCache?.data !== data) tallyCache = { data, tally: tallyPoms(data.rows) };
  return tallyCache.tally;
}

export const pomFetchedAt = (file = defaultFile()): string | null =>
  readMatchMvps(file)?.meta.fetchedAt ?? null;
