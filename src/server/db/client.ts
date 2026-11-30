import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { markDbFlushed } from "./change-stamp";
import { migrate } from "./migrations";

const DEFAULT_DATABASE_PATH = path.join(process.cwd(), "data", "app.sqlite");

export function resolveDatabasePath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DATABASE_PATH?.trim();
  return configured ? path.resolve(configured) : DEFAULT_DATABASE_PATH;
}

/**
 * 資料庫實體檔（解析連結後）是否在專案資料夾內（ADR-076）。開發伺服器會在同一行程裡碰專案內的檔案，
 * 釋放 SQLite 的 POSIX 鎖；之後匯入腳本等其他程序關閉時以為自己是最後一條連線，截斷 WAL，伺服器就回報
 * `SQLITE_CORRUPT`。所以 `data/app.sqlite` 應是指向專案外（`~/.lol-as/data/`）的連結。
 */
export function isInsideProject(filePath: string, root = process.cwd()): boolean {
  const rel = path.relative(realPath(root), realPath(filePath));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** 解析連結後的路徑；檔案還不存在時解析最近一個存在的上層目錄。 */
function realPath(p: string): string {
  const abs = path.resolve(p);
  try {
    return fs.realpathSync(abs);
  } catch {
    const parent = path.dirname(abs);
    return parent === abs ? abs : path.join(realPath(parent), path.basename(abs));
  }
}

/** 開啟資料庫並套用 migration。`:memory:` 供測試使用。 */
export function openDatabase(filePath: string): Database.Database {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  // 其他程序（匯入、爬取）寫入時等待最多 5 秒，而不是立刻 SQLITE_BUSY。
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  migrate(db);
  // 排程、匯入等腳本（不在 Next 伺服器、不是測試）結束時若寫過資料庫，留下標記讓網站立刻採用新資料
  // （change-stamp.ts：外部寫入平時節流，使用者 2026-11-30）。
  if (filePath !== ":memory:" && !process.env.NEXT_RUNTIME && !process.env.VITEST) {
    let marked = false;
    const markIfWrote = () => {
      if (marked || !db.open) return;
      const n = (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
      if (n > 0) {
        marked = true;
        markDbFlushed();
      }
    };
    // 腳本自己先 close 時，關閉前檢查；沒有 close 的在行程結束時檢查。
    const close = db.close.bind(db);
    db.close = () => {
      markIfWrote();
      return close();
    };
    process.once("exit", markIfWrote);
  }
  return db;
}

// 開發模式熱重載時重用同一個連線，避免開啟過多 handle。
const globalForDb = globalThis as unknown as { __lolDb?: Database.Database };

export function getDatabase(): Database.Database {
  if (!globalForDb.__lolDb) {
    const file = resolveDatabasePath();
    if (process.env.NODE_ENV === "development" && isInsideProject(file)) {
      console.warn(
        `[db] 資料庫實體檔在專案資料夾內（${file}），開發伺服器執行時其他程序寫入會造成 SQLITE_CORRUPT。` +
          "請改成指向專案外的連結，見 ADR-076。",
      );
    }
    globalForDb.__lolDb = openDatabase(file);
  }
  return globalForDb.__lolDb;
}
