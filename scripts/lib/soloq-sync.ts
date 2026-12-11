/**
 * 單排對局的增量同步（ADR-519）：Mac 補抓的對局只把雲端缺的部分匯出成一個小資料庫，主機再匯入。
 * 只搬 soloq_match 與 soloq_participant（不含玩家識別碼），其他資料仍以主機為準。
 */
import type Database from "better-sqlite3";
import { SOLOQ_DETAIL_VERSION } from "@/lib/domain/soloq";

const TABLES = ["soloq_match", "soloq_participant"] as const;
/** 每個交易的對局數：分批寫入，不長時間鎖住主機上的其他排程。 */
const BATCH = 500;

export function completeMatchIds(db: Database.Database): string[] {
  return db
    .prepare("SELECT id FROM soloq_match WHERE detail_version >= ? ORDER BY id")
    .pluck()
    .all(SOLOQ_DETAIL_VERSION) as string[];
}

const columns = (db: Database.Database, schema: string, table: string) =>
  (db.prepare(`PRAGMA ${schema}.table_info(${table})`).all() as Array<{ name: string }>).map(
    (c) => c.name,
  );

/** 把來源裡、對方沒有的完整對局寫進空的 out 資料庫；回傳場數。來源只讀取。 */
export function exportMissing(
  out: Database.Database,
  sourceFile: string,
  remoteIds: Iterable<string>,
): number {
  out.prepare("ATTACH DATABASE ? AS src").run(sourceFile);
  try {
    out.exec("CREATE TEMP TABLE remote (id TEXT PRIMARY KEY)");
    const add = out.prepare("INSERT OR IGNORE INTO remote VALUES (?)");
    out.transaction(() => {
      for (const id of remoteIds) add.run(id);
      out
        .prepare(
          `CREATE TABLE soloq_match AS SELECT * FROM src.soloq_match
           WHERE detail_version >= ${SOLOQ_DETAIL_VERSION} AND id NOT IN (SELECT id FROM remote)`,
        )
        .run();
      out
        .prepare(
          `CREATE TABLE soloq_participant AS SELECT * FROM src.soloq_participant
           WHERE match_id IN (SELECT id FROM main.soloq_match)`,
        )
        .run();
    })();
    out.exec("CREATE INDEX incoming_match ON soloq_participant (match_id)");
    return out.prepare("SELECT COUNT(*) FROM main.soloq_match").pluck().get() as number;
  } finally {
    out.exec("DETACH DATABASE src");
  }
}

/** 匯入 exportMissing 產生的檔案；已有的對局整場取代，可重複執行。任一場不是 10 位玩家就拒絕整批。 */
export function importMatches(db: Database.Database, file: string): number {
  db.prepare("ATTACH DATABASE ? AS incoming").run(file);
  try {
    const bad = db
      .prepare(
        `SELECT COUNT(*) FROM incoming.soloq_match m
         WHERE (SELECT COUNT(*) FROM incoming.soloq_participant p WHERE p.match_id = m.id) <> 10`,
      )
      .pluck()
      .get() as number;
    if (bad > 0) throw new Error(`匯入檔有 ${bad} 場玩家資料不完整`);
    const cols = Object.fromEntries(
      TABLES.map((t) => {
        const own = new Set(columns(db, "main", t));
        const missing = columns(db, "incoming", t).filter((c) => !own.has(c));
        if (missing.length > 0) throw new Error(`${t} 沒有欄位 ${missing.join("、")}，先部署新版`);
        return [t, columns(db, "incoming", t).join(", ")];
      }),
    );
    const ids = db
      .prepare("SELECT id FROM incoming.soloq_match ORDER BY game_start, id")
      .pluck()
      .all() as string[];
    const [match, participant] = TABLES.map((t) => {
      const key = t === "soloq_match" ? "id" : "match_id";
      return {
        remove: db.prepare(`DELETE FROM main.${t} WHERE ${key} = ?`),
        insert: db.prepare(
          `INSERT INTO main.${t} (${cols[t]}) SELECT ${cols[t]} FROM incoming.${t} WHERE ${key} = ?`,
        ),
      };
    });
    const save = db.transaction((batch: string[]) => {
      for (const id of batch) {
        participant.remove.run(id);
        match.remove.run(id);
        match.insert.run(id);
        participant.insert.run(id);
      }
    });
    for (let i = 0; i < ids.length; i += BATCH) save.immediate(ids.slice(i, i + BATCH));
    return ids.length;
  } finally {
    db.exec("DETACH DATABASE incoming");
  }
}
