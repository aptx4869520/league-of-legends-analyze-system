/**
 * 從 Leaguepedia 下載教練的歷年任期（使用者 2026-11-25），隊伍頁教練生涯勝率與成績、轉會頁主教練用。
 *   npm run sync:coach-tenures
 * 查本機名單上的教練（role＝coach），以及各賽區轉會看板上新賽季的主教練人選（含傳言，使用者 2026-11-26：
 * 新加入的教練也要有分數）；每 40 位一次查詢；寫入 data/cache/coach-tenures.json，不改資料庫。
 * 本機沒有 Leaguepedia 對應的人，以名字當頁名查、以 coachNameKey 存。
 */
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { getDatabase } from "@/server/db/client";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { coachNameKey, syncCoachTenures } from "@/server/services/esports/coach-careers";
import { TRANSFER_LEAGUES, getTransfersService } from "@/server/services/esports/transfers-service";

const db = getDatabase();
const lpPage = new Map(
  (
    db
      .prepare(
        `SELECT internal_id AS id, external_id AS ext FROM external_identity
          WHERE provider_id = 'leaguepedia' AND entity_type = 'player' AND external_id LIKE 'lp:player:%'`,
      )
      .all() as Array<{ id: string; ext: string }>
  ).map((r) => [r.id, r.ext.slice("lp:player:".length)]),
);
const extra = new Map<string, { key: string; page: string }>();
const add = (name: string | undefined | null, playerId: string | null) => {
  if (!name) return;
  const page = playerId ? lpPage.get(playerId) : undefined;
  const x = page ? { key: playerId!, page } : { key: coachNameKey(name), page: name };
  extra.set(x.page.toLowerCase(), x);
};
const svc = getTransfersService();
for (const league of TRANSFER_LEAGUES) {
  const board = svc.board(league);
  if (!board || board.historical) continue;
  for (const t of board.teams)
    for (const r of t.rows) {
      if (r.role !== "coach") continue;
      add(r.prev?.name, r.prev?.playerId ?? null);
      add(r.next?.name, r.next?.playerId ?? null);
      for (const rumor of r.rumors) add(rumor.name, null);
    }
}

try {
  const { coaches, stints } = await syncCoachTenures({
    client: createLeaguepediaClient({ cache: false, log: (m) => console.log(m) }),
    log: (m) => console.log(m),
    extra: [...extra.values()],
  });
  console.log(`完成：${coaches} 位教練、${stints} 段教練任期（轉會看板人選 ${extra.size} 位）`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
