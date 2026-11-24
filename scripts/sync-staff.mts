/**
 * 從 Leaguepedia 同步已匯入隊伍的教練（Players 表 Role 含 Coach、未退休），寫入名單（role＝coach）。
 *   npm run sync:staff
 * 之後執行 npm run sync:media 可一併下載教練照片。
 */
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { syncStaff } from "@/server/services/esports/staff-sync";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";

try {
  await syncStaff({
    db: getDatabase(),
    client: createLeaguepediaClient({ log: (m) => console.log(m) }),
    log: (m) => console.log(m),
  });
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
