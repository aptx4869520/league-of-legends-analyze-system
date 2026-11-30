/**
 * 各賽區戰隊的國際賽冠亞季軍次數（使用者 2026-11-26：排行頁右欄、賽區強度下面）。
 * - 名次：Leaguepedia 賽事名次（tournament-results，決定名次的頁面），Worlds／MSI／First Stand／EWC 前三名；
 *   「3-4」並列算季軍。
 * - 隊伍：用本站隊伍的名稱、別名、Leaguepedia 隊伍頁（含改名前隊名，例如 SK Telecom T1 → T1）對回；
 *   一筆名次只算給一隊（出賽最多的優先），對不回本站隊伍的不列。
 * - 賽區：該隊出賽最多的聯賽（舊聯賽已併入現行賽區，例如 LMS → LCP）。
 */
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { Team } from "@/lib/domain/esports";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { readResults, resultsForTeam } from "./tournament-results";
import { getTeamService } from "./team-service";

export const PODIUM_EVENTS = [
  { id: "worlds", code: "WLD" },
  { id: "msi", code: "MSI" },
  { id: "first-stand", code: "FST" },
  { id: "ewc", code: "EWC" },
] as const;
export type PodiumEvent = (typeof PODIUM_EVENTS)[number]["id"];

export interface TeamPodiums {
  team: Team;
  /** 各賽事 [冠, 亞, 季] 次數。 */
  counts: Record<PodiumEvent, [number, number, number]>;
  /** 排序用：冠軍、亞軍、季軍總數。 */
  totals: [number, number, number];
}

export interface RegionPodiums {
  league: { id: string; code: string };
  teams: TeamPodiums[];
}

export function internationalPodiums(): RegionPodiums[] {
  const data = readResults();
  const events = new Set<string>(PODIUM_EVENTS.map((e) => e.id));
  const rows = data.rows.filter(
    (r) =>
      events.has(r.competitionId) &&
      r.decisive &&
      r.placeNumber !== null &&
      r.placeNumber >= 1 &&
      r.placeNumber <= 3,
  );
  if (rows.length === 0) return [];
  const db = getDatabase();
  // 每隊出賽最多的聯賽與出賽數。
  const homes = db
    .prepare(
      `SELECT t.team_id AS teamId, s.competition_id AS league, COUNT(*) AS n
       FROM (SELECT id, competition_id, team1_id AS team_id FROM series
             UNION ALL SELECT id, competition_id, team2_id FROM series) t
       JOIN series s ON s.id = t.id
       JOIN competition c ON c.id = s.competition_id AND c.kind = 'league'
       WHERE t.team_id IS NOT NULL
       GROUP BY t.team_id, s.competition_id`,
    )
    .all() as Array<{ teamId: string; league: string; n: number }>;
  const home = new Map<string, { league: string; n: number; total: number }>();
  for (const h of homes) {
    const cur = home.get(h.teamId);
    const total = (cur?.total ?? 0) + h.n;
    if (!cur || h.n > cur.n) home.set(h.teamId, { league: h.league, n: h.n, total });
    else cur.total = total;
  }
  const svc = getTeamService();
  const repo = new EsportsRepository(db);
  // 出賽多的隊伍先配，同一筆名次只算一次。
  const teams = svc
    .teams()
    .filter((t) => home.has(t.id))
    .sort((a, b) => (home.get(b.id)?.total ?? 0) - (home.get(a.id)?.total ?? 0));
  const used = new Set<object>();
  const byName = new Map<string, Team[]>();
  for (const t of svc.teams()) {
    const k = t.name.toLowerCase();
    byName.set(k, [...(byName.get(k) ?? []), t]);
  }
  const withLogo = (team: Team): Team =>
    teamLogoSrc(team.id)
      ? team
      : ((byName.get(team.name.toLowerCase()) ?? []).find((t) => teamLogoSrc(t.id)) ?? team);
  const out = new Map<string, TeamPodiums[]>();
  for (const team of teams) {
    const names = [
      team.name,
      ...team.aliases,
      ...repo.teamExternalIds(team.id, "leaguepedia").map((id) => id.replace(/^lp:team:/, "")),
    ];
    const mine = resultsForTeam({ rows, renames: data.renames }, names).filter((r) => !used.has(r));
    if (mine.length === 0) continue;
    const counts = Object.fromEntries(
      PODIUM_EVENTS.map((e) => [e.id, [0, 0, 0]]),
    ) as TeamPodiums["counts"];
    const totals: [number, number, number] = [0, 0, 0];
    for (const r of mine) {
      used.add(r);
      const i = (r.placeNumber as number) - 1;
      counts[r.competitionId as PodiumEvent][i]++;
      totals[i]++;
    }
    const league = home.get(team.id)!.league;
    // 顯示用的隊伍（使用者 2026-11-26：RNGU、FP、RC 沒有 Logo）：舊的 Oracle's Elixir 匯入會留下同名的重複紀錄，
    // 有同名、有 Logo 的另一筆（通常是 Leaguepedia 那筆，縮寫也比較正確，例如 RNG、FPX）就改用那筆。
    const display = withLogo(team);
    out.set(league, [...(out.get(league) ?? []), { team: display, counts, totals }]);
  }
  const order = new Map(SUPPORTED_COMPETITIONS.map((c, i) => [c.id, i]));
  return [...out.entries()]
    .map(([id, list]) => ({
      league: {
        id,
        code: SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id.toUpperCase(),
      },
      teams: list.sort(
        (a, b) =>
          b.totals[0] - a.totals[0] || b.totals[1] - a.totals[1] || b.totals[2] - a.totals[2],
      ),
    }))
    .sort((a, b) => (order.get(a.league.id) ?? 99) - (order.get(b.league.id) ?? 99));
}
