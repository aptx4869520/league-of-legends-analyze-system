/**
 * 下載隊伍合照（Leaguepedia TeamRosterPhotos，每隊最新一張）到 data/cache/media/team-photos/，隊伍頁背景用。
 *   npm run sync:team-photos
 * 只查支援聯賽裡目前有出賽的隊伍；已下載且來源相同的略過，每張間隔 600ms。
 */
import { getDatabase } from "@/server/db/client";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { getTeamService } from "@/server/services/esports/team-service";
import { syncTeamPhotos } from "@/server/services/media/team-photos";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";

const client = createLeaguepediaClient({ cache: false, log: (m) => console.log(m) });
try {
  const esports = new EsportsRepository(getDatabase());
  const leagueIds = new Set(
    SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id),
  );
  const teams = new Map<string, string[]>();
  for (const g of getTeamService().teamsByLeague()) {
    if (!g.competitionId || !leagueIds.has(g.competitionId)) continue;
    for (const { team } of g.active)
      teams.set(team.id, [
        team.name,
        ...esports.teamExternalIds(team.id, "leaguepedia").map((id) => id.replace(/^lp:team:/, "")),
      ]);
  }
  const { saved, total } = await syncTeamPhotos({ client, teams, log: (m) => console.log(m) });
  console.log(`完成：${teams.size} 隊中 ${total} 隊有合照，本次新增 ${saved} 張`);
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
