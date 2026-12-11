/** 最近結束的一次單排爬取是否成功（update-soloq.sh 用）：成功結束代碼 0，否則 1。 */
import { getDatabase } from "@/server/db/client";
import { RIOT_PROVIDER } from "@/server/services/soloq/soloq-crawl";

const row = getDatabase()
  .prepare(
    `SELECT status, finished_at AS at, items_written AS n, error FROM sync_run
     WHERE provider_id = ? AND resource LIKE 'soloq:%' AND finished_at IS NOT NULL
     ORDER BY finished_at DESC LIMIT 1`,
  )
  .get(RIOT_PROVIDER.id) as
  { status: string; at: string; n: number | null; error: string | null } | undefined;
console.log(
  row
    ? `最近一次爬取：${row.status}（${row.at}，${row.n ?? 0} 場${row.error ? `，${row.error}` : ""}）`
    : "沒有爬取紀錄",
);
// 超過 1 小時前結束的不算剛等到的那一次。
process.exitCode =
  row?.status === "succeeded" && Date.now() - Date.parse(row.at) < 3_600_000 ? 0 : 1;
