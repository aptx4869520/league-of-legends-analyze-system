import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";

/**
 * 資料庫的變更戳記：給模組層級的快取當 key 的一部分，資料一變就失效（使用者 2026-11-23：網站很卡，
 * 加快取後不能讓匯入、合併等寫入看不到）。
 * - `total_changes()`：本連線（網站自己，例如設定頁）的寫入，立即生效。
 * - `PRAGMA data_version`：其他程序（排程、匯入、爬取）提交後會變。這類寫入改成「節流」：
 *   長時間的排程（例如 sync:pro-soloq 跑 40 分鐘、每場比賽寫一次）原本會讓全站快取每次請求都失效、
 *   每頁都從頭重算（/rankings 實測 218 秒）。現在外部寫入最多每 `EXTERNAL_THROTTLE_MS` 才讓快取重算一次
 *   （使用者 2026-11-30「先修快取失效」）。
 * - 寫入的腳本結束時會留下標記檔（`markDbFlushed`，在 `openDatabase` 掛上），伺服器看到標記更新就立刻生效，
 *   跑完匯入不用等節流時間。
 */
export const EXTERNAL_THROTTLE_MS = 5 * 60_000;

/** 排程寫完的標記檔；放專案的 data/cache（不是資料庫實體檔，ADR-076 不受影響）。 */
export function flushMarkerPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.DB_FLUSH_MARKER?.trim() || path.join(process.cwd(), "data", "cache", "db-flush.json");
}

/** 腳本寫完資料庫後呼叫：更新標記檔，讓網站立刻看到新資料。 */
export function markDbFlushed(file = flushMarkerPath()): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), pid: process.pid }));
  } catch {
    // 標記失敗只會讓網站晚一點（節流時間內）看到新資料，不影響寫入本身。
  }
}

export interface StampOptions {
  now?: () => number;
  throttleMs?: number;
  /** 讀標記檔的修改時間；回傳 0 表示沒有標記。 */
  readMarker?: () => number;
}

interface ExternalState {
  /** 目前快取採用的外部版本。 */
  effective: number;
  /** 最近看到的外部版本。 */
  seen: number;
  /** 第一次看到「尚未採用的外部版本」的時間；null＝沒有待採用的寫入。 */
  pendingSince: number | null;
  /** 上次採用時的標記檔時間。 */
  marker: number;
}

/** 標記檔的修改時間，1 秒內重複呼叫沿用上次結果（每個請求會呼叫很多次）。 */
let markerCache = { at: 0, value: 0 };
function readMarkerMtime(): number {
  const t = Date.now();
  if (t - markerCache.at < 1000) return markerCache.value;
  let value = 0;
  try {
    value = fs.statSync(flushMarkerPath()).mtimeMs;
  } catch {
    value = 0;
  }
  markerCache = { at: t, value };
  return value;
}

const EXTERNAL = new WeakMap<Database.Database, ExternalState>();

/** 外部寫入的「採用版本」：節流，或標記檔更新時立刻採用。 */
function externalVersion(db: Database.Database, opts: StampOptions): number {
  const now = (opts.now ?? Date.now)();
  const throttle = opts.throttleMs ?? EXTERNAL_THROTTLE_MS;
  const version = db.pragma("data_version", { simple: true }) as number;
  const marker = (opts.readMarker ?? readMarkerMtime)();
  let s = EXTERNAL.get(db);
  if (!s) {
    s = { effective: version, seen: version, pendingSince: null, marker };
    EXTERNAL.set(db, s);
    return s.effective;
  }
  if (version !== s.effective) {
    s.seen = version;
    if (s.pendingSince === null) s.pendingSince = now;
    if (marker !== s.marker || now - s.pendingSince >= throttle) {
      s.effective = version;
      s.pendingSince = null;
    }
  } else {
    s.pendingSince = null;
  }
  s.marker = marker;
  return s.effective;
}

export function changeStamp(db: Database.Database, opts: StampOptions = {}): string {
  const version = externalVersion(db, opts);
  const changes = (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  return `${version}:${changes}`;
}

const MEMO = new WeakMap<Database.Database, Map<string, { stamp: string; value: unknown }>>();
/** 每個資料庫最多保留的結果數；超過時丟掉最舊的。 */
const MEMO_LIMIT = 64;

/**
 * 依資料庫變更戳記快取計算結果：同樣的 key、戳記沒變時直接回傳上次的結果（回傳值由呼叫端唯讀使用）。
 * 快取依資料庫實例分開（測試互不干擾）。網站自己寫入立即失效；其他程序寫入依上面的節流規則失效。
 */
export function memoByStamp<T>(db: Database.Database, key: string, compute: () => T): T {
  const stamp = changeStamp(db);
  let cache = MEMO.get(db);
  if (!cache) MEMO.set(db, (cache = new Map()));
  const hit = cache.get(key);
  if (hit && hit.stamp === stamp) return hit.value as T;
  const value = compute();
  cache.delete(key);
  cache.set(key, { stamp, value });
  if (cache.size > MEMO_LIMIT) cache.delete(cache.keys().next().value!);
  return value;
}
