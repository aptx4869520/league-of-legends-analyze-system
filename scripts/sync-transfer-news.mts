/**
 * 同步轉會消息（ADR-512）：PTT LoL 板、Sheep Esports（Google News）、X（@Sheep_Esports）、Leaguepedia 官方異動
 * → data/cache/transfer-news.json。Leaguepedia 異動讀 `npm run sync:transfers` 寫好的 data/roster-changes.json。
 *   npm run sync:transfer-news                       # 預設最近 30 天
 *   npm run sync:transfer-news -- --since 2026-11-01
 *   npm run sync:transfer-news -- --fetch-days 3     # 每小時排程用：只往回抓 3 天，保留 30 天
 */
import { parseArgs } from "node:util";
import { syncTransferNews } from "@/server/services/esports/transfer-news-service";

const { values } = parseArgs({
  options: { since: { type: "string" }, "fetch-days": { type: "string" } },
});
const since = values.since
  ? new Date(`${values.since}T00:00:00Z`).toISOString()
  : new Date(Date.now() - 30 * 86_400_000).toISOString();

const fetchDays = Number(values["fetch-days"]);
const fetchSince =
  fetchDays > 0 ? new Date(Date.now() - fetchDays * 86_400_000).toISOString() : undefined;

const data = await syncTransferNews({ since, fetchSince, log: (m) => console.log(m) });
const count = (s: string) => data.items.filter((i) => i.status === s).length;
console.log(
  `已寫入 data/cache/transfer-news.json：共 ${data.items.length} 則（官方 ${count("official")}、傳聞 ${count("rumor")}、證實 ${count("confirmed")}、謠言 ${count("denied")}）`,
);
for (const [src, s] of Object.entries(data.sources))
  if (!s?.ok) console.log(`⚠ ${src} 這次失敗，沿用上一份：${s?.error}`);
