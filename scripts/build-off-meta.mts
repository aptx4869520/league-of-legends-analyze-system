/**
 * 產生英雄列表「Off-meta」檢視的快照（ADR-518），寫到 data/cache/off-meta.json。
 *   npm run build:off-meta                       # 資料庫最新一場往回 14 天
 *   npm run build:off-meta -- --until 2026-11-15 # 指定結束日（台北時間當天 00:00，不含）
 * `crawl:soloq` 完成後會自動執行；區間內對局太少時不覆寫上一份。
 */
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { refreshOffMeta } from "./lib/off-meta";

const { values } = parseArgs({ options: { until: { type: "string" } } });
const until = values.until ? new Date(`${values.until}T00:00:00+08:00`) : undefined;
if (until && Number.isNaN(until.getTime())) {
  console.error("--until 格式為 YYYY-MM-DD");
  process.exit(2);
}
if (!refreshOffMeta(getDatabase(), until)) process.exit(1);
