/**
 * 從 Leaguepedia 下載已匯入選手的生日與合約到期日（Players.Birthdate／Contract），隊伍頁與選手頁用。
 *   npm run sync:birthdates
 * 寫入 data/cache/leaguepedia-birthdates.json，不改資料庫；每 50 位選手一次查詢。
 */
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncPlayerBirthdates } from "@/server/services/esports/player-birthdates";

try {
  const { players, found, contracts } = await syncPlayerBirthdates({
    db: getDatabase(),
    client: createLeaguepediaClient({ log: (m) => console.log(m) }),
    log: (m) => console.log(m),
  });
  console.log(`完成：${players} 位選手中 ${found} 位有公開生日、${contracts} 位有合約到期日`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
