/**
 * 匯入盃賽（KeSPA Cup、德瑪西亞盃、亞運、LCK Season Opening）的賽程、比分與名次（使用者 2026-11-25）。
 * 只讀賽程、不讀單局數據；不算進任何統計。
 *   npm run sync:cups -- --from 2023            # 預覽
 *   npm run sync:cups -- --from 2023 --confirm
 */
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncCups } from "@/server/services/esports/cups";

const { values } = parseArgs({
  options: {
    from: { type: "string", default: "2023" },
    confirm: { type: "boolean", default: false },
  },
});
try {
  const r = await syncCups({
    db: getDatabase(),
    client: createLeaguepediaClient({ cache: false, log: (m) => console.log(m) }),
    fromYear: Number(values.from),
    confirm: values.confirm,
    log: (m) => console.log(m),
  });
  console.log(
    `${values.confirm ? "已寫入" : "預覽（加 --confirm 才寫入）"}：${r.pages} 個盃賽頁、${r.series} 個系列賽、名次 ${r.results} 列`,
  );
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
