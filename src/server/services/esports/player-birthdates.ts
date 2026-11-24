/**
 * 選手生日、合約、本名與國家（Leaguepedia Players.Birthdate／Contract／Name／Country，2026-11-03、11-04 確認欄位存在）：
 * 隊伍頁、選手頁顯示年齡，選手頁顯示合約到期日（使用者 2026-11-04 決定接入）。
 * 存成快取檔 data/cache/leaguepedia-birthdates.json（不改資料庫 schema，同 ADR-022 做法），
 * 只收已匯入、有 Leaguepedia 對應的選手；生日或合約未公開的選手不寫入。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";

export interface BirthdateCacheFile {
  meta: { source: "leaguepedia"; fetchedAt: string; basis: "personal-noncommercial" };
  /** 本專案選手 ID → 生日（YYYY-MM-DD）。 */
  birthdates: Record<string, string>;
  /** 本專案選手 ID → 合約（到期日 YYYY-MM-DD 與 Leaguepedia 登記的隊伍）；舊快取沒有此欄位。 */
  contracts?: Record<string, PlayerContract>;
  /** 本專案選手 ID → 本名（羅馬拼音）與國家（英文國名）；舊快取沒有此欄位。 */
  profiles?: Record<string, PlayerBio>;
}

export interface PlayerBio {
  name: string | null;
  country: string | null;
}

export interface PlayerContract {
  until: string;
  team: string | null;
}

const defaultFile = () => path.join(process.cwd(), "data", "cache", "leaguepedia-birthdates.json");
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

export async function syncPlayerBirthdates(options: {
  db: Database.Database;
  client: LeaguepediaClient;
  file?: string;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ players: number; found: number; contracts: number }> {
  const log = options.log ?? (() => {});
  const players = (
    options.db
      .prepare(
        `SELECT external_id AS ext, internal_id AS id FROM external_identity
         WHERE provider_id = ? AND entity_type = 'player' AND external_id LIKE 'lp:player:%'`,
      )
      .all(LEAGUEPEDIA_PROVIDER_ID) as Array<{ ext: string; id: string }>
  ).map((p) => ({ page: p.ext.slice("lp:player:".length), id: p.id }));
  const idByPage = new Map(players.map((p) => [p.page, p.id]));
  const birthdates: Record<string, string> = {};
  const contracts: Record<string, PlayerContract> = {};
  const profiles: Record<string, PlayerBio> = {};
  for (let i = 0; i < players.length; i += 50) {
    const batch = players.slice(i, i + 50);
    const rows = await options.client.query({
      tables: "Players",
      fields: "OverviewPage,Birthdate,Contract,Team,Name,Country",
      where: `OverviewPage IN (${batch.map((p) => quote(p.page)).join(",")})`,
    });
    for (const r of rows) {
      const id = r.OverviewPage ? idByPage.get(r.OverviewPage) : undefined;
      const date = r.Birthdate?.slice(0, 10);
      if (id && date && /^\d{4}-\d{2}-\d{2}$/.test(date)) birthdates[id] = date;
      const until = r.Contract?.slice(0, 10);
      if (id && until && /^\d{4}-\d{2}-\d{2}$/.test(until))
        contracts[id] = { until, team: r.Team || null };
      if (id && (r.Name || r.Country))
        profiles[id] = { name: r.Name || null, country: r.Country || null };
    }
    log(`已查 ${Math.min(i + 50, players.length)}／${players.length} 位選手`);
  }
  const file = options.file ?? defaultFile();
  const data: BirthdateCacheFile = {
    meta: {
      source: "leaguepedia",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
    },
    birthdates,
    contracts,
    profiles,
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return {
    players: players.length,
    found: Object.keys(birthdates).length,
    contracts: Object.keys(contracts).length,
  };
}

let cache: { file: string; mtimeMs: number; data: BirthdateCacheFile } | null = null;

function readCache(file: string): BirthdateCacheFile | null {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  const mtimeMs = statSync(/*turbopackIgnore: true*/ file).mtimeMs;
  if (cache?.file === file && cache.mtimeMs === mtimeMs) return cache.data;
  const data = JSON.parse(
    readFileSync(/*turbopackIgnore: true*/ file, "utf8"),
  ) as BirthdateCacheFile;
  cache = { file, mtimeMs, data };
  return data;
}

/** 選手 ID → 生日；尚未同步回傳空物件。檔案沒變就用記憶體中的版本。 */
export function playerBirthdates(file = defaultFile()): Record<string, string> {
  return readCache(file)?.birthdates ?? {};
}

/** 選手 ID → 合約到期日；尚未同步或舊快取回傳空物件。 */
export function playerContracts(file = defaultFile()): Record<string, PlayerContract> {
  return readCache(file)?.contracts ?? {};
}

/** 選手 ID → 本名與國家；尚未同步或舊快取回傳空物件。 */
export function playerBios(file = defaultFile()): Record<string, PlayerBio> {
  return readCache(file)?.profiles ?? {};
}

/** 快取取得時間（UI 標示來源用）；尚未同步為 null。 */
export function playerProfileFetchedAt(file = defaultFile()): string | null {
  return readCache(file)?.meta.fetchedAt ?? null;
}

/** 生日 → 指定日期當天的足歲。 */
export function ageOn(birthdate: string, today: string): number {
  const [by, bm, bd] = birthdate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}
