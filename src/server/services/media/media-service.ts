/**
 * 戰隊 Logo 與選手照片（來源 Leaguepedia，ADR-020 個人非商用）。
 * 下載的縮圖存在 data/cache/media/{teams,players}/，對應關係寫在 index.json；不寫資料庫、不改 schema。
 * 頁面以 teamLogoSrc／playerPhotoSrc 取路徑（/media/...，由 src/app/media 路由提供），沒有圖片時回傳 null。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { readRosterChanges } from "@/server/services/esports/roster-changes-store";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";

export type MediaKind = "teams" | "players";

/**
 * 下載寬度（Leaguepedia 縮圖 iiurlwidth；原圖較小時給原圖）。選手卡片照片滿版，128px 會糊，
 * 2026-11-03 改為 400px；索引記錄當時寬度，寬度提高時自動重新下載。
 */
export const MEDIA_WIDTHS: Record<MediaKind, number> = { teams: 160, players: 400 };

export interface MediaIndex {
  meta: {
    source: "leaguepedia";
    fetchedAt: string;
    basis: "personal-noncommercial";
    /** 各種類下載時的寬度；舊索引沒有此欄位，視為 128。 */
    widths?: Partial<Record<MediaKind, number>>;
  };
  teams: Record<string, string>;
  players: Record<string, string>;
}

export function mediaDir(): string {
  return path.join(process.cwd(), "data", "cache", "media");
}

let cached: { mtimeMs: number; data: MediaIndex } | null = null;

/** 讀索引（檔案沒變就用記憶體中的版本）；尚未同步回傳 null。 */
export function readMediaIndex(dir = mediaDir()): MediaIndex | null {
  const file = path.join(dir, "index.json");
  if (!existsSync(file)) return null;
  const mtimeMs = statSync(file).mtimeMs;
  if (cached?.mtimeMs === mtimeMs) return cached.data;
  const data = JSON.parse(readFileSync(file, "utf8")) as MediaIndex;
  cached = { mtimeMs, data };
  return data;
}

/** 圖片網址帶上同步時間當版本：重新下載（檔名不變）後瀏覽器不會沿用快取的舊圖。 */
function mediaSrc(kind: MediaKind, id: string): string | null {
  const index = readMediaIndex();
  const file = index?.[kind][id];
  if (!file) return null;
  const v = Date.parse(index.meta.fetchedAt);
  return Number.isNaN(v) ? `/media/${kind}/${file}` : `/media/${kind}/${file}?v=${v.toString(36)}`;
}

export function teamLogoSrc(teamId: string): string | null {
  return mediaSrc("teams", teamId);
}

export function playerPhotoSrc(playerId: string): string | null {
  return mediaSrc("players", playerId);
}

/** 允許的檔名（路由也用同一規則，避免路徑穿越）。 */
export const MEDIA_FILE = /^[A-Za-z0-9_-]+\.(png|jpe?g|webp|gif|svg)$/;

/**
 * 依檔案開頭判斷實際格式：Fandom CDN 會依請求標頭改送 WebP，網址的副檔名不可靠（2026-11-03 實測）。
 */
export function sniffImageType(bytes: Uint8Array): "png" | "jpg" | "webp" | "gif" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(0, 4) === "GIF8") return "gif";
  return null;
}

function baseName(internalId: string): string {
  return internalId.replace(/[^A-Za-z0-9_-]/g, "_");
}

/** Leaguepedia 外部 ID（lp:team:Name、lp:player:Link）→ 內部 ID。 */
function mappings(db: Database.Database, entityType: "team" | "player", prefix: string) {
  const rows = db
    .prepare(
      `SELECT external_id AS ext, internal_id AS id FROM external_identity
       WHERE provider_id = ? AND entity_type = ?`,
    )
    .all(LEAGUEPEDIA_PROVIDER_ID, entityType) as Array<{ ext: string; id: string }>;
  return rows
    .filter((r) => r.ext.startsWith(prefix))
    .map((r) => ({ name: r.ext.slice(prefix.length), id: r.id }));
}

/**
 * 轉會資料（Leaguepedia 的名單異動與傳言）裡出現、但沒有 Leaguepedia 對應的人（ADR-514）：
 * 比賽資料來自 Oracle's Elixir 的老選手或教練，例如傳聞回鍋 T1 當教練的 Roach。
 * 用他的名稱當 Leaguepedia 頁名查照片；本站同名多人時不查。同名的人在 Leaguepedia 會是消歧義頁、沒有照片，
 * 所以查不到就是沒有，不會抓到別人。
 */
function transferPeopleWithoutLeaguepedia(db: Database.Database) {
  const data = readRosterChanges();
  const names = new Set(
    [...(data?.changes ?? []), ...(data?.rumors ?? [])].map((c) => c.player.toLowerCase()),
  );
  const rows = db
    .prepare(
      `SELECT p.id AS id, p.handle AS name FROM player p
        WHERE NOT EXISTS (SELECT 1 FROM external_identity e
                           WHERE e.internal_id = p.id AND e.entity_type = 'player' AND e.provider_id = ?)
          AND (SELECT COUNT(*) FROM player q WHERE lower(q.handle) = lower(p.handle)) = 1`,
    )
    .all(LEAGUEPEDIA_PROVIDER_ID) as Array<{ id: string; name: string }>;
  return rows.filter((r) => names.has(r.name.toLowerCase()) && /^[\x20-\x7e]+$/.test(r.name));
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * 指定改用的 Logo 檔（Leaguepedia 頁面名 → 檔名）：預設的 profile 版帶隊名文字、在小尺寸看不清時，
 * 改用只有圖形的 square 版。
 */
const TEAM_LOGO_OVERRIDES: Record<string, string> = {
  "LYON (2024 American Team)": "LYON (2024 American Team)logo square.png",
};

/**
 * 隊伍 Logo：優先用只有圖示的 square 版（`<隊伍頁>logo square.png`），沒有時才用 Teams.Image
 * （多為帶隊名文字的 profile 版）；TEAM_LOGO_OVERRIDES 最優先。
 * 使用者 2026-11-04 指定：Logo 本身就含文字的設計照原樣，否則不要另外加上隊名的版本。
 */
async function teamFiles(client: LeaguepediaClient, names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < names.length; i += 40) {
    const batch = names
      .slice(i, i + 40)
      .map(quote)
      .join(",");
    // 匯入的隊名可能是隊伍頁面名（"LYON (2024 American Team)"），Teams.Name 則是顯示名。
    const rows = await client.query({
      tables: "Teams",
      fields: "Name,Image,OverviewPage",
      where: `Name IN (${batch}) OR OverviewPage IN (${batch})`,
    });
    for (const r of rows) {
      if (!r.Image) continue;
      if (r.OverviewPage) out.set(r.OverviewPage, r.Image);
      if (r.Name && !out.has(r.Name)) out.set(r.Name, r.Image);
    }
  }
  // square 版是否存在：一次查一批圖片網址，查得到的才替換。
  const square = new Map(names.map((n) => [n, `${n}logo square.png`]));
  const found = await client.imageUrls([...square.values()], MEDIA_WIDTHS.teams);
  for (const [n, file] of square) if (found.has(file)) out.set(n, file);
  for (const n of names) if (TEAM_LOGO_OVERRIDES[n]) out.set(n, TEAM_LOGO_OVERRIDES[n]);
  return out;
}

/** 照片的新舊：取 Tournament（或檔名）中最大的年份，同年再比檔名（例如 Split 2 晚於 Split 1）。 */
function photoRank(r: { Tournament?: string | null; FileName?: string | null }): [number, string] {
  const years = `${r.Tournament ?? ""} ${r.FileName ?? ""}`.match(/\b(19|20)\d{2}\b/g) ?? [];
  return [Math.max(0, ...years.map(Number)), r.FileName ?? ""];
}

/**
 * 選手照片：Players.Image 在 2026 已多為空（實測 Faker、Chovy 皆空），改用 PlayerImages，
 * 每位選手取最新的一張（SortDate 也是空的，故以年份判斷）。
 * 外部 ID 是頁面名，MediaWiki 會把首字轉大寫（KkOma），PlayerImages.Link 則保留原拼法（kkOma），
 * Cargo 比對區分大小寫，所以同時查首字小寫的寫法，再對回原本的名稱（2026-11-04 實測）。
 */
export async function playerFiles(
  client: LeaguepediaClient,
  links: string[],
): Promise<Map<string, string>> {
  const best = new Map<string, { file: string; rank: [number, string] }>();
  const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  for (let i = 0; i < links.length; i += 40) {
    const batch = links.slice(i, i + 40);
    // 比對鍵只看大小寫不同的首字：kkOma 與 KkOma 視為同一位。
    const original = new Map(batch.map((l) => [lowerFirst(l), l]));
    const variants = [...new Set(batch.flatMap((l) => [l, lowerFirst(l)]))];
    const rows = await client.query({
      tables: "PlayerImages",
      fields: "Link,FileName,Tournament",
      where: `Link IN (${variants.map(quote).join(",")})`,
    });
    for (const r of rows) {
      if (!r.Link || !r.FileName) continue;
      const link = original.get(lowerFirst(r.Link));
      if (!link) continue;
      const rank = photoRank(r);
      const current = best.get(link);
      if (
        !current ||
        rank[0] > current.rank[0] ||
        (rank[0] === current.rank[0] && rank[1] > current.rank[1])
      )
        best.set(link, { file: r.FileName, rank });
    }
  }
  return new Map([...best].map(([link, b]) => [link, b.file]));
}

export interface MediaSyncResult {
  teams: { known: number; saved: number };
  players: { known: number; saved: number };
  failed: number;
}

/**
 * 取得已匯入隊伍與選手的圖片：查 Leaguepedia Teams／Players 的 Image 欄位、取縮圖網址並下載。
 * 已下載的檔案不重抓（除非 force）；下載之間間隔 delayMs，降低對來源的負擔。
 */
export async function syncMedia(options: {
  db: Database.Database;
  client: LeaguepediaClient;
  fetchImpl?: typeof fetch;
  dir?: string;
  /** true＝全部重新下載；也可只指定種類（例如換 Logo 版本時只重抓隊伍）。 */
  force?: boolean | MediaKind[];
  delayMs?: number;
  log?: (m: string) => void;
  now?: () => Date;
}): Promise<MediaSyncResult> {
  const dir = options.dir ?? mediaDir();
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? (() => {});
  const delay = options.delayMs ?? 150;
  const previous = readMediaIndex(dir);
  const index: MediaIndex = {
    meta: {
      source: "leaguepedia",
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
      widths: MEDIA_WIDTHS,
    },
    teams: { ...(previous?.teams ?? {}) },
    players: { ...(previous?.players ?? {}) },
  };
  let failed = 0;

  const run = async (
    kind: MediaKind,
    entries: Array<{ name: string; id: string }>,
    lookup: (client: LeaguepediaClient, names: string[]) => Promise<Map<string, string>>,
  ) => {
    const files = await lookup(
      options.client,
      entries.map((e) => e.name),
    );
    const urls = await options.client.imageUrls([...files.values()], MEDIA_WIDTHS[kind]);
    const outdated = (previous?.meta.widths?.[kind] ?? 128) < MEDIA_WIDTHS[kind];
    mkdirSync(path.join(dir, kind), { recursive: true });
    let saved = 0;
    for (const e of entries) {
      const url = urls.get(files.get(e.name) ?? "");
      if (!url) continue;
      const existing = previous?.[kind][e.id];
      if (
        !(
          options.force === true ||
          (Array.isArray(options.force) && options.force.includes(kind))
        ) &&
        !outdated &&
        existing &&
        existsSync(/*turbopackIgnore: true*/ path.join(dir, kind, existing))
      ) {
        index[kind][e.id] = existing;
        continue;
      }
      try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const type = sniffImageType(bytes);
        if (!type) throw new Error("不是可辨識的圖片格式");
        const name = `${baseName(e.id)}.${type}`;
        writeFileSync(path.join(dir, kind, name), bytes);
        index[kind][e.id] = name;
        saved++;
      } catch (err) {
        failed++;
        log(`下載失敗：${e.name}（${(err as Error).message}）`);
      }
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    }
    log(
      `${kind === "teams" ? "隊伍" : "選手"}：${entries.length} 筆，有圖 ${urls.size}，新下載 ${saved}`,
    );
    return { known: entries.length, saved };
  };

  const teams = await run("teams", mappings(options.db, "team", "lp:team:"), teamFiles);
  const players = await run(
    "players",
    [
      ...mappings(options.db, "player", "lp:player:"),
      ...transferPeopleWithoutLeaguepedia(options.db),
    ],
    playerFiles,
  );
  mkdirSync(dir, { recursive: true });
  const indexFile = path.join(dir, "index.json");
  writeFileSync(`${indexFile}.tmp`, JSON.stringify(index));
  renameSync(`${indexFile}.tmp`, indexFile);
  return { teams, players, failed };
}
