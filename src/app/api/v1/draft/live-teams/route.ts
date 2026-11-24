import { connection } from "next/server";
import type { Team } from "@/lib/domain/esports";
import { getLiveGameService } from "@/server/services/esports/live-game-service";
import { teamMatchesName } from "@/server/services/esports/live-score-service";
import { getTeamService } from "@/server/services/esports/team-service";

/** 等單局資料（藍紅方）最多這麼久；BP 進行中來源常還沒有這一局，等不到就用賽程順序。 */
const SIDE_WAIT_MS = 1500;

interface LiveSideTeam {
  /** 填進 BP 頁隊名的值：對到本機隊伍時用本機代碼（預測、英雄池才查得到），否則用直播來源的代碼。 */
  code: string;
  name: string;
  linked: boolean;
  /** 這個系列賽已贏的局數。 */
  wins: number;
}

/**
 * BP 頁轉播模式自動帶入隊名（使用者 2026-11-06）：本站支援賽區中正在直播的比賽與雙方隊伍。
 * 藍紅方取自目前這一局的即時資料；取不到時依賽程順序並標 sidesKnown=false（頁面提示可按 Swap 對調）。
 */
export async function GET() {
  await connection();
  const service = getLiveGameService();
  const schedule = await service.schedule().catch(() => null);
  const live = (schedule?.items ?? []).filter((i) => i.state === "inProgress");
  const teams = getTeamService().teams();
  const toLocal = (code: string, name: string, wins: number): LiveSideTeam => {
    const team = teams.find((t: Team) => teamMatchesName(t, code, name));
    return team
      ? { code: team.code, name: team.name, linked: true, wins }
      : { code, name, linked: false, wins };
  };
  const matches = await Promise.all(
    live.map(async (item) => {
      const current =
        item.games.find((g) => g.state === "inProgress") ??
        item.games.find((g) => g.state === "unstarted");
      const view = current
        ? await Promise.race([
            service.game(item.eventId, current.number).catch(() => null),
            new Promise<null>((r) => setTimeout(() => r(null), SIDE_WAIT_MS)),
          ])
        : null;
      const known = !!(view?.blue && view.red && view.gameNumber === current?.number);
      const [a, b] = item.teams;
      const blue = known ? view!.blue! : a;
      const red = known ? view!.red! : b;
      const winsOf = (code: string) => item.teams.find((t) => t.code === code)?.gameWins ?? 0;
      return {
        eventId: item.eventId,
        league: item.leagueSlug,
        gameNumber: current?.number ?? null,
        bestOf: item.bestOf,
        patch: known ? view!.patch : null,
        sidesKnown: known,
        blue: blue ? toLocal(blue.code, blue.name, winsOf(blue.code)) : null,
        red: red ? toLocal(red.code, red.name, winsOf(red.code)) : null,
      };
    }),
  );
  return Response.json({
    data: matches.filter((m) => m.blue && m.red),
    meta: { source: "lolesports", dataMode: "live", fetchedAt: schedule?.fetchedAt ?? null },
  });
}
