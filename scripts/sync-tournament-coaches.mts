/**
 * 從 Leaguepedia 下載歷年各賽事的教練名單（使用者 2026-11-26），隊伍頁看過去的年份時顯示當年的教練。
 *   npm run sync:tournament-coaches
 * 一次查詢（客戶端分頁），寫入 data/cache/tournament-coaches.json，不改資料庫。
 */
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncTournamentCoaches } from "@/server/services/esports/tournament-coaches";

try {
  const { rows, tournaments } = await syncTournamentCoaches({
    client: createLeaguepediaClient({ cache: false, log: (m) => console.log(m) }),
    log: (m) => console.log(m),
  });
  console.log(`完成：${tournaments} 個賽事、${rows} 筆教練`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
