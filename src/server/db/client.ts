import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { migrate } from "./migrations";

const DEFAULT_DATABASE_PATH = path.join(process.cwd(), "data", "app.sqlite");

export function resolveDatabasePath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DATABASE_PATH?.trim();
  return configured ? path.resolve(configured) : DEFAULT_DATABASE_PATH;
}

/** 開啟資料庫並套用 migration。`:memory:` 供測試使用。 */
export function openDatabase(filePath: string): Database.Database {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

// 開發模式熱重載時重用同一個連線，避免開啟過多 handle。
const globalForDb = globalThis as unknown as { __lolDb?: Database.Database };

export function getDatabase(): Database.Database {
  if (!globalForDb.__lolDb) {
    globalForDb.__lolDb = openDatabase(resolveDatabasePath());
  }
  return globalForDb.__lolDb;
}
