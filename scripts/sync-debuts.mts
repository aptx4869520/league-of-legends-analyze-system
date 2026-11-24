/**
 * 從 Leaguepedia 下載選手的一級賽事出道日（ADR-514），轉會頁陣容對照的職業年資用。
 *   npm run sync:debuts
 * 只查近一年半出賽過的選手，每 40 位一次查詢；寫入 data/cache/player-debuts.json，不改資料庫。
 */
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncPlayerDebuts } from "@/server/services/esports/player-debuts";

try {
  const { players, found } = await syncPlayerDebuts({
    db: getDatabase(),
    client: createLeaguepediaClient({ cache: false, log: (m) => console.log(m) }),
    activeSince: new Date(Date.now() - 548 * 86_400_000).toISOString(),
    log: (m) => console.log(m),
  });
  console.log(`完成：${players} 位選手中 ${found} 位查到出道日`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
