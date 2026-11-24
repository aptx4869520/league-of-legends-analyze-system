/**
 * 歷年轉會期（ADR-500）：年份下拉選單選到過去的轉會期時，用本機比賽資料比對兩季實際上場的陣容，
 * 不需要 Leaguepedia 名單異動：
 * - 上季：該聯賽 Y 年最後一個分段，每隊每個位置出場最多的選手。
 * - 下一季：Y+1 年第一個分段，同一支隊伍每個位置出場最多的選手。
 * - 去向：上季選手在 Y+1 年第一個分段開打後 150 天內出場最多的隊伍（任何聯賽）；查不到為「—」（退休、替補或資料沒收的聯賽）。
 * 教練、合約與傳言只有本季的轉會期才有（歷史教練名單與傳言沒有本機資料），這裡只列五個位置。
 */
import type Database from "better-sqlite3";
import type { Competition } from "@/lib/domain/esports";
import { splitOf } from "@/lib/esports/tournament";
import { TRANSFER_ROLES, type TransferRole, type TransferStatus } from "@/lib/esports/transfers";
import type { SeriesView } from "@/lib/domain/esports";
import type { EsportsRepository } from "@/server/repositories/esports-repository";
import type {
  TransferBoard,
  TransferOut,
  TransferPerson,
  TransferRow,
  TransferTeam,
} from "./transfers-service";

/** 世界賽資格賽、升降級賽等附屬賽段：不算正式分段（與 transfers-service 相同）。 */
const isSideEvent = (stage: string | null) => !!stage && /regional|qualif|promotion/i.test(stage);

const PLAYER_ROLES = TRANSFER_ROLES.filter(
  (r) => r !== "coach" && r !== "strategic" && r !== "staff",
);

type Lineups = Map<string, Map<TransferRole, TransferPerson>>;

export class TransferHistory {
  constructor(
    private readonly db: Database.Database,
    private readonly esports: EsportsRepository,
  ) {}

  private readonly series = new Map<string, SeriesView[]>();

  /** 已完成的正式分段系列賽（同一個實例內快取：選年份清單與看板都要用）。 */
  private seriesOf(competitionId: string): SeriesView[] {
    let list = this.series.get(competitionId);
    if (!list) {
      list = this.esports
        .listSeries({ competitionIds: [competitionId] })
        .filter((s) => s.status === "completed" && !isSideEvent(s.stage));
      this.series.set(competitionId, list);
    }
    return list;
  }

  /**
   * 可選的轉會期（以上季年份表示，新到舊）：第一個是本季（最新有比賽的年份），其餘是 Y 與 Y+1 都有比賽的年份。
   * 直接用一次 SQL 查年份（每頁要查所有賽區，賽區切換的連結才知道該賽區有沒有同一年）。
   */
  years(competitionId: string): number[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT CAST(substr(scheduled_at, 1, 4) AS INTEGER) AS y FROM series
          WHERE competition_id = ? AND status = 'completed'
            AND lower(coalesce(stage, '')) NOT LIKE '%regional%'
            AND lower(coalesce(stage, '')) NOT LIKE '%qualif%'
            AND lower(coalesce(stage, '')) NOT LIKE '%promotion%'
          ORDER BY y DESC`,
      )
      .all(competitionId) as Array<{ y: number }>;
    const set = new Set(rows.map((r) => r.y));
    const sorted = rows.map((r) => r.y);
    if (sorted.length === 0) return [];
    return [sorted[0], ...sorted.slice(1).filter((y) => set.has(y + 1))];
  }

  board(competition: Competition, year: number): TransferBoard | null {
    const all = this.seriesOf(competition.id);
    const inYear = (y: number) => all.filter((s) => s.scheduledAt.startsWith(`${y}-`));
    const prevYear = inYear(year);
    const nextYear = inYear(year + 1);
    if (prevYear.length === 0 || nextYear.length === 0) return null;
    const split = (s: SeriesView) => splitOf(s.stage, s.competition.kind);
    const last = prevYear.reduce((a, b) => (b.scheduledAt > a.scheduledAt ? b : a));
    const first = nextYear.reduce((a, b) => (b.scheduledAt < a.scheduledAt ? b : a));
    const prevSplit = prevYear.filter((s) => split(s) === split(last));
    const nextSplit = nextYear.filter((s) => split(s) === split(first));
    const prev = this.lineups(prevSplit.map((s) => s.id));
    const next = this.lineups(nextSplit.map((s) => s.id));
    const nextStart = first.scheduledAt.slice(0, 10);
    const outUntil = new Date(Date.parse(nextStart) + 150 * 86_400_000).toISOString().slice(0, 10);
    // 去向與原隊伍各用一次查詢批次算完（出賽表沒有選手索引，逐人查詢一個賽區要 1.7 秒）。
    const ids = (l: Lineups) =>
      [...l.values()].flatMap((m) => [...m.values()].map((p) => p.playerId!));
    const outTeams = this.mainTeams(ids(prev), nextStart, outUntil);
    const lastTeams = this.lastTeams(ids(next), nextStart);

    const teams: TransferTeam[] = [];
    for (const [teamId, roles] of prev) {
      const team = this.esports.team(teamId);
      if (!team) continue;
      const after = next.get(teamId);
      const rows: TransferRow[] = PLAYER_ROLES.map((role) => {
        const p = roles.get(role) ?? null;
        const n = after?.get(role) ?? null;
        const status: TransferStatus = !n
          ? "unknown"
          : p && p.playerId === n.playerId
            ? "same"
            : "new";
        return {
          role,
          prev: p,
          next: n,
          status,
          rumors: [],
          contractEnd: null,
          expiredContract: null,
          released: null,
          from: status === "new" && n?.playerId ? fromOf(lastTeams.get(n.playerId), teamId) : null,
          out: outOf(p ? outTeams.get(p.playerId!) : undefined, teamId),
        };
      });
      teams.push({ team, rows, changed: rows.some((r) => r.status === "new") });
    }
    teams.sort(
      (a, b) => Number(b.changed) - Number(a.changed) || a.team.name.localeCompare(b.team.name),
    );
    return {
      competition,
      previous: { year, split: split(last) },
      next: { year: year + 1, split: split(first) },
      historical: true,
      since: last.scheduledAt.slice(0, 10),
      teams,
      fetchedAt: null,
    };
  }

  /** 指定系列賽中，每隊每個位置出場局數最多的選手。 */
  private lineups(seriesIds: string[]): Lineups {
    const out: Lineups = new Map();
    if (seriesIds.length === 0) return out;
    const rows = this.db
      .prepare(
        `SELECT gp.team_id AS teamId, gp.role, gp.player_id AS playerId, p.handle, COUNT(*) AS n
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN player p ON p.id = gp.player_id
          WHERE g.series_id IN (SELECT value FROM json_each(?))
          GROUP BY gp.team_id, gp.role, gp.player_id
          ORDER BY n DESC`,
      )
      .all(JSON.stringify(seriesIds)) as Array<{
      teamId: string;
      role: TransferRole;
      playerId: string;
      handle: string;
      n: number;
    }>;
    for (const r of rows) {
      const roles = out.get(r.teamId) ?? new Map<TransferRole, TransferPerson>();
      if (!roles.has(r.role)) roles.set(r.role, { name: r.handle, playerId: r.playerId });
      out.set(r.teamId, roles);
    }
    return out;
  }

  /** 每位選手在 [from, until) 期間出場最多的隊伍。 */
  private mainTeams(playerIds: string[], from: string, until: string): Map<string, TeamRef> {
    const rows = this.db
      .prepare(
        `SELECT gp.player_id AS playerId, t.id, t.name, COUNT(*) AS n FROM game_participant gp
           JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id JOIN team t ON t.id = gp.team_id
          WHERE gp.player_id IN (SELECT value FROM json_each(?)) AND s.scheduled_at >= ? AND s.scheduled_at < ?
          GROUP BY gp.player_id, t.id ORDER BY n DESC`,
      )
      .all(JSON.stringify(playerIds), from, until) as Array<TeamRef & { playerId: string }>;
    const out = new Map<string, TeamRef>();
    for (const r of rows) if (!out.has(r.playerId)) out.set(r.playerId, { id: r.id, name: r.name });
    return out;
  }

  /** 每位選手在 before 之前最後一場比賽的隊伍。 */
  private lastTeams(playerIds: string[], before: string): Map<string, TeamRef> {
    // SQLite 的 MAX() 聚合會讓同列的其他欄位取自最大值那一列（最後一場的隊伍）。
    const rows = this.db
      .prepare(
        `SELECT gp.player_id AS playerId, t.id, t.name, MAX(s.scheduled_at) AS at FROM game_participant gp
           JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id JOIN team t ON t.id = gp.team_id
          WHERE gp.player_id IN (SELECT value FROM json_each(?)) AND s.scheduled_at < ?
          GROUP BY gp.player_id`,
      )
      .all(JSON.stringify(playerIds), before) as Array<TeamRef & { playerId: string }>;
    return new Map(rows.map((r) => [r.playerId, { id: r.id, name: r.name }]));
  }
}

interface TeamRef {
  id: string;
  name: string;
}

/** 上季選手的去向：下一季開打後 150 天內出場最多的隊伍；查不到為 unknown（「—」）。 */
function outOf(t: TeamRef | undefined, teamId: string): TransferOut {
  if (!t) return { kind: "unknown", team: null, contractEnd: null, rumors: [] };
  if (t.id === teamId) return { kind: "stay", team: null, contractEnd: null, rumors: [] };
  return { kind: "joined", team: t.name, contractEnd: null, rumors: [] };
}

/** 新加入選手原本的隊伍：下一季開打前他最後一場比賽的隊伍（不是本隊時）。 */
function fromOf(t: TeamRef | undefined, teamId: string): { name: string; teamId: string } | null {
  return t && t.id !== teamId ? { name: t.name, teamId: t.id } : null;
}
