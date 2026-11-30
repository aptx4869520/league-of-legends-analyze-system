/**
 * 選手去背照（ADR-058）：LoL Esports 官網隊伍頁的選手照是透明背景 PNG，選手頁看板用。
 * `npm run sync:cutouts`：目前名單（roster_membership 沒有結束日）的每支隊伍抓一次官網隊伍頁，
 * 以選手 ID（不分大小寫）對應本專案選手（含教練，使用者 2026-11-28：教練頁也用去背照），下載 512px 寬的縮圖到 data/cache/media/cutouts/，
 * 索引存 data/cache/media/cutouts.json。對不到或官網只有預設頭像的選手沿用 Leaguepedia 照片（ADR-025）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import {
  cutoutUrl,
  fetchTeamRoster,
  type FetchLike,
} from "@/server/providers/lolesports-site/team-roster";
import { mediaDir } from "./media-service";

export interface CutoutIndex {
  meta: {
    source: "lolesports.com";
    fetchedAt: string;
    basis: "personal-noncommercial";
  };
  /** 本專案選手 ID → 檔名（cutouts/ 底下）。 */
  players: Record<string, string>;
  /** 本機以 Vision 去背產生的（教練，`sync:coach-cutouts`）；官網有照片時改用官網的並移出此清單。 */
  generated?: string[];
}

const indexFile = (dir: string) => path.join(dir, "cutouts.json");
const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function syncPlayerCutouts(options: {
  db: Database.Database;
  fetchImpl?: FetchLike;
  dir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  /** 請求間隔（毫秒）；測試傳 0。 */
  delayMs?: number;
}): Promise<{ teams: number; found: number; saved: number }> {
  const log = options.log ?? (() => {});
  const fetchImpl = options.fetchImpl ?? fetch;
  const dir = options.dir ?? mediaDir();
  const delay = options.delayMs ?? 1000;
  const rows = options.db
    .prepare(
      `SELECT t.id AS teamId, t.name AS teamName, t.code AS teamCode, p.id AS playerId, p.handle
       FROM roster_membership r JOIN team t ON t.id = r.team_id JOIN player p ON p.id = r.player_id
       WHERE r.end_date IS NULL`,
    )
    .all() as Array<{
    teamId: string;
    teamName: string;
    teamCode: string;
    playerId: string;
    handle: string;
  }>;
  const teams = new Map<string, { name: string; code: string; players: Map<string, string> }>();
  for (const r of rows) {
    const t = teams.get(r.teamId) ?? { name: r.teamName, code: r.teamCode, players: new Map() };
    t.players.set(r.handle.trim().toLowerCase(), r.playerId);
    teams.set(r.teamId, t);
  }

  const index: CutoutIndex = readCutoutIndex(dir) ?? {
    meta: { source: "lolesports.com", fetchedAt: "", basis: "personal-noncommercial" },
    players: {},
  };
  mkdirSync(path.join(dir, "cutouts"), { recursive: true });
  let found = 0;
  let saved = 0;
  for (const [teamId, team] of teams) {
    try {
      const roster = await fetchTeamRoster(team, fetchImpl);
      if (!roster) {
        log(`${team.name}：官網找不到隊伍頁`);
        continue;
      }
      for (const sp of roster.players) {
        const playerId = team.players.get(sp.handle.toLowerCase());
        if (!playerId) continue;
        found++;
        const res = await fetchImpl(cutoutUrl(sp.image), { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) continue;
        const file = `${safe(playerId)}.png`;
        const target = path.join(dir, "cutouts", file);
        writeFileSync(`${target}.tmp`, new Uint8Array(await res.arrayBuffer()));
        renameSync(`${target}.tmp`, target);
        index.players[playerId] = file;
        index.generated = index.generated?.filter((x) => x !== playerId);
        saved++;
      }
      log(`${team.name}（${roster.slug}）：官網 ${roster.players.length} 位有照片`);
    } catch (e) {
      log(`${team.name}（${teamId}）讀取失敗：${(e as Error).message}`);
    }
    if (delay > 0) await sleep(delay);
  }
  index.meta.fetchedAt = (options.now?.() ?? new Date()).toISOString();
  writeFileSync(`${indexFile(dir)}.tmp`, JSON.stringify(index));
  renameSync(`${indexFile(dir)}.tmp`, indexFile(dir));
  return { teams: teams.size, found, saved };
}

let cache: { file: string; mtimeMs: number; data: CutoutIndex } | null = null;

export function readCutoutIndex(dir = mediaDir()): CutoutIndex | null {
  const file = indexFile(dir);
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  const mtimeMs = statSync(/*turbopackIgnore: true*/ file).mtimeMs;
  if (cache?.file === file && cache.mtimeMs === mtimeMs) return cache.data;
  const data = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as CutoutIndex;
  cache = { file, mtimeMs, data };
  return data;
}

/** 選手去背照網址（/media/cutouts/…，帶同步時間當版本）；沒有時回傳 null。 */
export function playerCutoutSrc(playerId: string): string | null {
  const index = readCutoutIndex();
  const file = index?.players[playerId];
  if (!file) return null;
  const v = Date.parse(index.meta.fetchedAt);
  return Number.isNaN(v) ? `/media/cutouts/${file}` : `/media/cutouts/${file}?v=${v.toString(36)}`;
}
