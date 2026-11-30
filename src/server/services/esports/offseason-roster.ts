/**
 * 休賽季的下季名單（使用者 2026-11-26）：隊伍頁的名單只認實際上場紀錄，新賽季第一場比賽匯入前，
 * 「現役名單」會一直是上季的人（例如 T1 上路還是 Doran）。休賽季改用轉會看板已確認的下季陣容顯示：
 * - 只讀推算，不寫資料表；新賽季第一場比賽匯入後（這隊有晚於上季年份的已完成比賽）自動不再使用。
 * - 只採用官方確認：新簽、續約、合約中留隊（看板右欄有人）；傳言與沒有人選的位置不列。
 * - 新加入的人附原屬隊伍，卡片上的數據是他上季在原隊的成績（由頁面標示）。
 */
import type { Player, Role, Team } from "@/lib/domain/esports";
import { sumKda } from "@/lib/stats/kda";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { newcomerProfile } from "./newcomer-profiles";
import { toKdaSummary, type KdaSummary } from "./team-service";
import { TRANSFER_LEAGUES, getTransfersService } from "./transfers-service";

const PLAYER_ROLES: ReadonlySet<string> = new Set(["top", "jungle", "mid", "bot", "support"]);

export interface OffseasonMember {
  teamId: string;
  /** 本機選手 ID；本站沒有紀錄的新人用照片鍵（nc-…），沒有連結。 */
  playerId: string;
  role: Role | "coach";
  startDate: string;
  endDate: string | null;
  player: Player;
  /** 上季（previousYear）的出賽數與 KDA，不限隊伍（新加入的人是在原隊的成績）。 */
  games: number;
  kda: KdaSummary;
  status: "starter" | "coach";
  /** 新加入：原屬隊伍（code 為縮寫，查不到時用全名；都沒有時為 null）；續約或留隊時為 null。 */
  incoming: { code: string | null; name: string | null; team: Team | null } | null;
  /** 本站有選手頁可連。 */
  linked: boolean;
}

export interface OffseasonRoster {
  /** 上季年份（數據來源）。 */
  previousYear: number;
  members: OffseasonMember[];
  /** 還沒有官方確認人選的選手位置（頁面放「待定」佔位卡，免得整排少一張）。 */
  vacant: Role[];
}

/** 這隊在休賽季、且轉會看板有官方確認的下季陣容時回傳；否則 null（照常用上場紀錄）。 */
export function offseasonRoster(teamId: string): OffseasonRoster | null {
  const svc = getTransfersService();
  const repo = new EsportsRepository(getDatabase());
  for (const league of TRANSFER_LEAGUES) {
    const board = svc.board(league);
    if (!board || board.historical) continue;
    const card = board.teams.find((t) => t.team.id === teamId);
    if (!card) continue;
    const prevYear = board.previous.year;
    // 新賽季已經開打（這隊有晚於上季年份的已完成比賽）：上場紀錄就是新陣容，不再推算。
    const started = repo
      .seriesOfTeam(teamId, { includeCups: true })
      .some((s) => s.status === "completed" && Number(s.scheduledAt.slice(0, 4)) > prevYear);
    if (started) return null;
    // 沒有任何確認的新人就不必換（名單和上季一樣）。
    if (!card.rows.some((r) => r.next && r.status === "new")) return null;
    const startDate = `${prevYear + 1}-01-01`;
    // 原隊：異動資料只有隊名時用隊名查本機隊伍（例如 Hanwha Life Esports → HLE），卡片要放 Logo。
    const fromTeam = (teamId: string | null, name: string | null) => {
      if (teamId) return repo.team(teamId);
      if (!name) return null;
      const row = getDatabase()
        .prepare("SELECT id FROM team WHERE lower(name) = lower(?) LIMIT 1")
        .get(name) as { id: string } | undefined;
      return row ? repo.team(row.id) : null;
    };
    const members: OffseasonMember[] = [];
    for (const r of card.rows) {
      if (!r.next) continue;
      const isPlayer = PLAYER_ROLES.has(r.role);
      const local = r.next.playerId ? repo.player(r.next.playerId) : null;
      const nc = local ? null : newcomerProfile(r.next.name);
      const id = local?.id ?? nc?.photoId ?? `nc-${r.next.name.toLowerCase()}`;
      const played = local
        ? repo
            .playerGames(local.id)
            .filter((g) => Number(g.scheduledAt.slice(0, 4)) === prevYear && g.role !== null)
        : [];
      members.push({
        teamId,
        playerId: id,
        role: isPlayer ? (r.role as Role) : "coach",
        startDate,
        endDate: null,
        player: local ?? {
          id,
          handle: r.next.name,
          realName: null,
          nationality: null,
          aliases: [],
        },
        games: isPlayer ? played.length : 0,
        kda: toKdaSummary(sumKda(isPlayer ? played.map((g) => g.stats) : [])),
        status: isPlayer ? "starter" : "coach",
        incoming:
          r.status === "new"
            ? (() => {
                const t = fromTeam(r.from?.teamId ?? null, r.from?.name ?? null);
                return { code: t?.code ?? null, name: r.from?.name ?? null, team: t };
              })()
            : null,
        linked: !!local,
      });
    }
    const vacant = (["top", "jungle", "mid", "bot", "support"] as const).filter(
      (role) => !members.some((m) => m.role === role),
    );
    return { previousYear: prevYear, members, vacant };
  }
  return null;
}
