/**
 * 轉會名單上、本站資料庫沒有的新人：從 Leaguepedia 補照片與生日（使用者 2026-11-26）。
 *   npm run sync:newcomers
 */
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncNewcomerProfiles } from "@/server/services/esports/newcomer-profiles";

try {
  const r = await syncNewcomerProfiles({
    client: createLeaguepediaClient({ log: (m) => console.log(m) }),
    log: (m) => console.log(m),
  });
  console.log(`完成：新人 ${r.people} 位，新下載照片 ${r.photos} 張，有生日 ${r.birthdates} 位`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
