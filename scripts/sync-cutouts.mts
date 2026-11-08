/**
 * 從 LoL Esports 官網隊伍頁下載目前名單選手的去背照（ADR-058），選手頁看板用。
 *   npm run sync:cutouts
 * 每支隊伍一次請求、間隔 1 秒；存 data/cache/media/cutouts/ 與 cutouts.json，不改資料庫。
 */
import { getDatabase } from "@/server/db/client";
import { syncPlayerCutouts } from "@/server/services/media/player-cutouts";

const { teams, found, saved } = await syncPlayerCutouts({
  db: getDatabase(),
  log: (m) => console.log(m),
});
console.log(`完成：${teams} 支隊伍，官網對到 ${found} 位選手，下載 ${saved} 張去背照`);
