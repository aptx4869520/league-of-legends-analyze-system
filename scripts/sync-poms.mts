/**
 * 從 Leaguepedia 下載每場系列賽的 POM（MatchSchedule.MVP，ADR-514），選手頁與轉會頁用。
 *   npm run sync:poms                    # 預設從 2015 年（本機比賽資料的起點）
 *   npm run sync:poms -- --from 2026     # 只抓 2026 年以後（會覆寫整份快取，平常不要用）
 * 寫入 data/cache/match-mvps.json，不改資料庫；每 500 筆一次查詢，請求間隔由 Leaguepedia 用戶端控制。
 */
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncMatchMvps } from "@/server/services/esports/match-mvps";

const { values } = parseArgs({ options: { from: { type: "string" } } });
const fromYear = Number(values.from ?? 2015);

try {
  const { rows, matched } = await syncMatchMvps({
    db: getDatabase(),
    // 不用查詢快取：每次都要拿到最新的場次。
    client: createLeaguepediaClient({ cache: false, log: (m) => console.log(m) }),
    fromYear,
    log: (m) => console.log(m),
  });
  console.log(`完成：${rows} 場有 POM，其中 ${matched} 場對得到本站選手`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
