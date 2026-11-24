/**
 * 下載已匯入隊伍的 Logo 與選手照片（Leaguepedia 縮圖）到 data/cache/media/。
 *   npm run sync:media             # 只下載還沒有的
 *   npm run sync:media -- --force  # 全部重新下載
 *   npm run sync:media -- --force-teams  # 只重新下載隊伍 Logo（例如改用 square 版後）
 * 不寫資料庫；先匯入賽事（npm run import:leaguepedia）才有隊伍與選手。
 */
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { syncMedia } from "@/server/services/media/media-service";

const { values } = parseArgs({
  options: {
    force: { type: "boolean", default: false },
    "force-teams": { type: "boolean", default: false },
  },
});
try {
  const r = await syncMedia({
    db: getDatabase(),
    client: createLeaguepediaClient({ log: (m) => console.log(m) }),
    force: values.force ? true : values["force-teams"] ? ["teams"] : false,
    log: (m) => console.log(m),
  });
  console.log(
    `完成：隊伍 ${r.teams.saved}／${r.teams.known}、選手 ${r.players.saved}／${r.players.known} 新下載，失敗 ${r.failed}`,
  );
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
