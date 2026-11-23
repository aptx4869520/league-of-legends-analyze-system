import type Database from "better-sqlite3";

/**
 * 資料庫的變更戳記：任何寫入（本連線或其他程序）後都會不同。給模組層級的快取當 key 的一部分，
 * 資料一變就自動失效（使用者 2026-11-23：網站很卡，加快取後不能讓匯入、合併等寫入看不到）。
 * - `PRAGMA data_version`：其他連線提交後會變（同一連線自己寫不會變）。
 * - `total_changes()`：本連線累計異動列數，自己寫入後會變。
 */
export function changeStamp(db: Database.Database): string {
  const version = db.pragma("data_version", { simple: true }) as number;
  const changes = (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  return `${version}:${changes}`;
}

const MEMO = new WeakMap<Database.Database, Map<string, { stamp: string; value: unknown }>>();
/** 每個資料庫最多保留的結果數；超過時丟掉最舊的。 */
const MEMO_LIMIT = 64;

/**
 * 依資料庫變更戳記快取計算結果：同樣的 key、資料庫沒寫入時直接回傳上次的結果（回傳值由呼叫端唯讀使用）。
 * 快取依資料庫實例分開（測試互不干擾），寫入後自動失效。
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
