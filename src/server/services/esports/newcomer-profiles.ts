/**
 * 新人資料（使用者 2026-11-26：GEN 新輔助 Cloud 沒有照片、年齡）：轉會名單上加入或傳出的人，若本站資料庫完全沒有
 * 這個人（從二軍、青訓升上來，沒打過已匯入的一級聯賽），就沒有照片、生日。這裡直接用轉會資料裡的 Leaguepedia
 * 頁面名去查照片（PlayerImages）與生日（Players.Birthdate）：
 * - 照片存進一般選手照片（data/cache/media/players/nc-<頁名>.*），鍵是 `nc-<頁名 slug>`，畫面照常用 playerPhotoSrc。
 * - 生日與頁名對照存 data/cache/newcomer-profiles.json（不改資料表、不建選手紀錄）。
 * 評分仍然沒有（沒有一級聯賽比賽）。`npm run sync:newcomers`；每日轉會排程接在 sync:media 後面。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { displayName } from "@/lib/esports/transfers";
import { getDatabase } from "@/server/db/client";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import {
  MEDIA_WIDTHS,
  mediaDir,
  playerFiles,
  readMediaIndex,
  sniffImageType,
  type MediaIndex,
} from "@/server/services/media/media-service";
import { readRosterChanges } from "./roster-changes-store";

export interface NewcomerProfile {
  /** Leaguepedia 頁面名。 */
  page: string;
  /** 照片鍵（media index 的 players），沒有照片時為 null。 */
  photoId: string | null;
  /** 生日 YYYY-MM-DD；Leaguepedia 沒有公開時為 null。 */
  birthdate: string | null;
}

interface NewcomerFile {
  fetchedAt: string;
  /** 顯示名稱（小寫）→ 資料。 */
  people: Record<string, NewcomerProfile>;
}

const file = () => path.join(process.cwd(), "data", "cache", "newcomer-profiles.json");
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const slug = (page: string) =>
  page
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** 轉會資料（近 180 天的異動與傳言）裡、本站資料庫沒有這個名字的人的 Leaguepedia 頁面名。 */
function candidatePages(db: Database.Database): string[] {
  const data = readRosterChanges();
  if (!data) return [];
  const since = new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10);
  const pages = new Set<string>();
  for (const c of data.changes) if (c.date >= since) pages.add(c.player);
  for (const r of data.rumors ?? []) pages.add(r.player);
  const known = new Set(
    (db.prepare("SELECT lower(handle) AS h FROM player").all() as Array<{ h: string }>).map(
      (r) => r.h,
    ),
  );
  return [...pages].filter((p) => !known.has(displayName(p).toLowerCase()));
}

export async function syncNewcomerProfiles(options: {
  client: Pick<LeaguepediaClient, "query" | "imageUrls">;
  db?: Database.Database;
  log?: (m: string) => void;
}): Promise<{ people: number; photos: number; birthdates: number }> {
  const db = options.db ?? getDatabase();
  const log = options.log ?? (() => {});
  const pages = candidatePages(db);
  log(`轉會資料裡本站沒有的人：${pages.length} 位`);
  // 生日。
  const birth = new Map<string, string>();
  for (let i = 0; i < pages.length; i += 40) {
    const batch = pages.slice(i, i + 40);
    const rows = await options.client.query({
      tables: "Players",
      fields: "OverviewPage,Birthdate",
      where: `OverviewPage IN (${batch.map(quote).join(",")})`,
    });
    for (const r of rows) {
      const d = r.Birthdate?.slice(0, 10);
      if (r.OverviewPage && d && /^\d{4}-\d{2}-\d{2}$/.test(d)) birth.set(r.OverviewPage, d);
    }
  }
  // 照片：和一般選手同一套挑圖規則（PlayerImages，最近的賽事照優先）。
  const files = await playerFiles(options.client as LeaguepediaClient, pages);
  const urls = await options.client.imageUrls([...files.values()], MEDIA_WIDTHS.players);
  const dir = mediaDir();
  mkdirSync(path.join(dir, "players"), { recursive: true });
  const previous = readMediaIndex(dir);
  const index: MediaIndex = {
    meta: previous?.meta ?? {
      source: "leaguepedia",
      fetchedAt: new Date().toISOString(),
      basis: "personal-noncommercial",
    },
    teams: { ...(previous?.teams ?? {}) },
    players: { ...(previous?.players ?? {}) },
  };
  const people: NewcomerFile["people"] = {};
  let photos = 0;
  for (const page of pages) {
    const id = `nc-${slug(page)}`;
    let photoId: string | null = index.players[id] ? id : null;
    const url = urls.get(files.get(page) ?? "");
    if (url && !photoId) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const type = sniffImageType(bytes);
        if (!type) throw new Error("不是可辨識的圖片格式");
        writeFileSync(path.join(dir, "players", `${id}.${type}`), bytes);
        index.players[id] = `${id}.${type}`;
        photoId = id;
        photos++;
      } catch (e) {
        log(`照片下載失敗：${page}（${(e as Error).message}）`);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    people[displayName(page).toLowerCase()] = {
      page,
      photoId,
      birthdate: birth.get(page) ?? null,
    };
  }
  const indexFile = path.join(dir, "index.json");
  writeFileSync(`${indexFile}.tmp`, JSON.stringify(index));
  renameSync(`${indexFile}.tmp`, indexFile);
  writeFileSync(
    file(),
    `${JSON.stringify({ fetchedAt: new Date().toISOString(), people } satisfies NewcomerFile)}\n`,
  );
  return { people: pages.length, photos, birthdates: birth.size };
}

let cache: { mtimeMs: number; data: NewcomerFile } | null = null;

/** 本站沒有紀錄的新人資料（照片鍵、生日），用顯示名稱查；沒有時回傳 null。 */
export function newcomerProfile(name: string): NewcomerProfile | null {
  const f = file();
  if (!existsSync(f)) return null;
  try {
    const { mtimeMs } = statSync(f);
    if (cache?.mtimeMs !== mtimeMs)
      cache = { mtimeMs, data: JSON.parse(readFileSync(f, "utf8")) as NewcomerFile };
    return cache.data.people[name.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}
