import type Database from "better-sqlite3";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import {
  computeOffMeta,
  OFF_META_MIN_MATCHES,
  writeOffMeta,
} from "@/server/services/soloq/off-meta";

/** 重算並寫入 Off-meta 快照；資料不足時保留上一份並回傳 false。 */
export function refreshOffMeta(db: Database.Database, until?: Date): boolean {
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  if (!version) {
    console.error("尚未同步英雄與裝備資料（npm run sync:catalog）");
    return false;
  }
  const items = new Map(catalog.items(version).map((i) => [i.id, i]));
  const { matches, snapshot } = computeOffMeta(db, items, { until });
  if (!snapshot) {
    console.error(
      `區間內只有 ${matches} 場（至少 ${OFF_META_MIN_MATCHES} 場），Off-meta 沿用上一份快照`,
    );
    return false;
  }
  writeOffMeta(snapshot);
  console.log(
    `Off-meta 快照：${snapshot.matches} 場（${snapshot.from.slice(0, 10)}～${snapshot.to.slice(0, 10)}），${snapshot.entries.length} 個冷門流派`,
  );
  return true;
}
