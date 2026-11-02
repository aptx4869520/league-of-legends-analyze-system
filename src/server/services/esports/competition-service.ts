import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { championImageUrl } from "@/lib/catalog/images";
import type { Competition, Role, SeriesView, Team } from "@/lib/domain/esports";
import { average, share, sumKda, type Average } from "@/lib/stats/kda";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { computeStandings, type ChampionRef, type StandingRow } from "./schedule-service";
import { toKdaSummary, type KdaSummary, type Rate } from "./team-service";

export interface CompetitionSummary {
  competition: Competition;
  years: number[];
  seriesCount: number;
  firstAt: string | null;
  lastAt: string | null;
  ongoing: boolean;
}

export interface PlayerStatRow {
  playerId: string;
  handle: string;
  team: Team | null;
  /** 本期間最常打的位置。 */
  role: Role;
  games: number;
  wins: number;
  rate: number | null;
  kda: KdaSummary;
  damagePerMin: Average;
  csPerMin: Average;
  goldDiff15: Average;
  csDiff15: Average;
  /** 參團率：(K+A) / 隊伍擊殺；隊伍擊殺未知的局不計入。 */
  killParticipation: Average;
  /** 最常用的英雄（最多 3 隻）。 */
  champions: ChampionRef[];
}

export interface TeamStatRow {
  team: Team;
  games: number;
  wins: number;
  rate: number | null;
  goldDiff15: Average;
  firstBlood: Rate;
  firstTower: Rate;
  dragons: Average;
  grubs: Average;
  /** 拿到預示者的比例。 */
  herald: Rate;
  gameMinutes: Average;
}

export interface ChampionStatRow {
  champion: ChampionRef;
  picks: number;
  wins: number;
  rate: number | null;
  kda: KdaSummary;
  damagePerMin: Average;
  csPerMin: Average;
  players: number;
  roles: Role[];
}

export interface CompetitionDetail {
  competition: Competition;
  year: number | null;
  years: number[];
  firstAt: string | null;
  lastAt: string | null;
  stages: Array<{ stage: string; teams: Team[] }>;
  upcoming: SeriesView[];
  results: SeriesView[];
  standings: StandingRow[];
  players: PlayerStatRow[];
  teams: TeamStatRow[];
  champions: ChampionStatRow[];
}

const yearRange = (year: number) => ({
  from: `${year}-01-01T00:00:00`,
  to: `${year + 1}-01-01T00:00:00`,
});

const toRate = (wins: number, games: number): Rate => ({
  wins,
  games,
  rate: games > 0 ? wins / games : null,
});

/** 依 key 分組，保留第一次出現順序。 */
function groupBy<T, K>(items: readonly T[], key: (t: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const it of items) {
    const k = key(it);
    const list = m.get(k);
    if (list) list.push(it);
    else m.set(k, [it]);
  }
  return m;
}

function mostCommon<T>(values: readonly T[]): T[] {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/** 賽事頁（I-11，參考 Sheep Events）。 */
export class CompetitionService {
  private readonly esports: EsportsRepository;
  private readonly catalog: CatalogRepository;

  constructor(
    db: Database.Database,
    private readonly now: () => Date = () => new Date(),
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.esports = new EsportsRepository(db);
    this.catalog = new CatalogRepository(db);
  }

  list(): CompetitionSummary[] {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    const nowIso = this.now().toISOString();
    return SUPPORTED_COMPETITIONS.map((c) => known.get(c.id))
      .filter((c): c is Competition => !!c)
      .map((competition) => {
        const series = this.esports.listSeries({ competitionIds: [competition.id] });
        return {
          competition,
          years: this.esports.competitionYears(competition.id),
          seriesCount: series.length,
          firstAt: series[0]?.scheduledAt ?? null,
          lastAt: series.at(-1)?.scheduledAt ?? null,
          ongoing: series.some(
            (s) =>
              s.status === "in_progress" || (s.status === "scheduled" && s.scheduledAt >= nowIso),
          ),
        };
      });
  }

  /** `year` 不在資料中時改用最近一年；完全沒有比賽時 year 為 null。 */
  detail(competitionId: string, requestedYear?: number | null): CompetitionDetail | null {
    const competition = this.esports.competition(competitionId);
    if (!competition) return null;
    const years = this.esports.competitionYears(competitionId);
    const year =
      requestedYear && years.includes(requestedYear) ? requestedYear : (years[0] ?? null);
    const empty: CompetitionDetail = {
      competition,
      year,
      years,
      firstAt: null,
      lastAt: null,
      stages: [],
      upcoming: [],
      results: [],
      standings: [],
      players: [],
      teams: [],
      champions: [],
    };
    if (year === null) return empty;

    const { from, to } = yearRange(year);
    const series = this.esports.listSeries({ competitionIds: [competitionId], from, to });
    const nowIso = this.now().toISOString();
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string) => {
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id) ?? null;
    };

    const stages = [...groupBy(series, (s) => s.stage ?? "其他").entries()].map(([stage, list]) => {
      const teams = new Map<string, Team>();
      for (const s of list) for (const t of [s.team1, s.team2]) if (t) teams.set(t.id, t);
      return {
        stage,
        teams: [...teams.values()].sort((a, b) => a.code.localeCompare(b.code)),
      };
    });

    return {
      ...empty,
      firstAt: series[0]?.scheduledAt ?? null,
      lastAt: series.at(-1)?.scheduledAt ?? null,
      stages,
      upcoming: series.filter(
        (s) => s.status === "in_progress" || (s.status === "scheduled" && s.scheduledAt >= nowIso),
      ),
      results: series.filter((s) => s.status === "completed").reverse(),
      standings: computeStandings(series),
      ...this.stats(competitionId, from, to, teamOf),
    };
  }

  private stats(
    competitionId: string,
    from: string,
    to: string,
    teamOf: (id: string) => Team | null,
  ): Pick<CompetitionDetail, "players" | "teams" | "champions"> {
    const playerRows = this.esports.competitionPlayerRows(competitionId, from, to);
    const teamRows = this.esports.competitionTeamRows(competitionId, from, to);
    const version = this.catalog.activePatch(this.locale)?.version ?? null;
    const names = version ? this.catalog.championNames(version, this.locale) : new Map();
    const champion = (id: string): ChampionRef => {
      const c = names.get(id);
      return {
        id,
        name: c?.name ?? null,
        slug: c?.slug ?? null,
        image: c && version ? championImageUrl(version, c.image) : null,
      };
    };

    // 隊伍單局擊殺：優先隊伍數據；否則由該隊五人加總（任一未知則未知）。
    const teamKills = new Map<string, number | null>();
    for (const t of teamRows) {
      if (t.stats?.kills !== null && t.stats?.kills !== undefined) {
        teamKills.set(`${t.gameId}|${t.teamId}`, t.stats.kills);
      }
    }
    for (const [key, list] of groupBy(playerRows, (r) => `${r.gameId}|${r.teamId}`)) {
      if (teamKills.has(key)) continue;
      const ks = list.map((r) => r.stats?.kills ?? null);
      teamKills.set(
        key,
        ks.some((k) => k === null) ? null : (ks as number[]).reduce((a, b) => a + b, 0),
      );
    }
    const perMin = (v: number | null | undefined, minutes: number | null) =>
      v === null || v === undefined || minutes === null ? null : v / minutes;

    const players: PlayerStatRow[] = [
      ...groupBy(playerRows, (r) => `${r.playerId}|${r.teamId}`).values(),
    ].map((list) => {
      const first = list[0];
      const decided = list.filter((r) => r.won !== null);
      const wins = decided.filter((r) => r.won).length;
      return {
        playerId: first.playerId,
        handle: first.handle,
        team: teamOf(first.teamId),
        role: mostCommon(list.map((r) => r.role))[0],
        games: list.length,
        wins,
        rate: decided.length > 0 ? wins / decided.length : null,
        kda: toKdaSummary(sumKda(list.map((r) => r.stats))),
        damagePerMin: average(list.map((r) => perMin(r.stats?.damage, r.minutes))),
        csPerMin: average(list.map((r) => perMin(r.stats?.cs, r.minutes))),
        goldDiff15: average(list.map((r) => r.stats?.goldDiff15)),
        csDiff15: average(list.map((r) => r.stats?.csDiff15)),
        killParticipation: average(
          list.map((r) => {
            const tk = teamKills.get(`${r.gameId}|${r.teamId}`);
            const st = r.stats;
            if (!st || st.kills === null || st.assists === null || !tk) return null;
            return (st.kills + st.assists) / tk;
          }),
        ),
        champions: mostCommon(list.map((r) => r.championId).filter((c): c is string => !!c))
          .slice(0, 3)
          .map(champion),
      };
    });

    const teams: TeamStatRow[] = [...groupBy(teamRows, (r) => r.teamId).entries()]
      .map(([teamId, list]) => {
        const team = teamOf(teamId);
        if (!team) return null;
        const decided = list.filter((r) => r.won !== null);
        const wins = decided.filter((r) => r.won).length;
        const s = list.map((r) => r.stats);
        const fb = share(s.map((x) => x?.firstBlood));
        const ft = share(s.map((x) => x?.firstTower));
        const herald = share(s.map((x) => (x?.heralds == null ? null : x.heralds > 0)));
        return {
          team,
          games: list.length,
          wins,
          rate: decided.length > 0 ? wins / decided.length : null,
          goldDiff15: average(s.map((x) => x?.goldDiff15)),
          firstBlood: toRate(fb.wins, fb.games),
          firstTower: toRate(ft.wins, ft.games),
          dragons: average(s.map((x) => x?.dragons)),
          grubs: average(s.map((x) => x?.grubs)),
          herald: toRate(herald.wins, herald.games),
          gameMinutes: average(list.map((r) => r.minutes)),
        } satisfies TeamStatRow;
      })
      .filter((r): r is TeamStatRow => r !== null);

    const champions: ChampionStatRow[] = [
      ...groupBy(
        playerRows.filter((r) => r.championId),
        (r) => r.championId!,
      ).entries(),
    ].map(([id, list]) => {
      const decided = list.filter((r) => r.won !== null);
      const wins = decided.filter((r) => r.won).length;
      return {
        champion: champion(id),
        picks: list.length,
        wins,
        rate: decided.length > 0 ? wins / decided.length : null,
        kda: toKdaSummary(sumKda(list.map((r) => r.stats))),
        damagePerMin: average(list.map((r) => perMin(r.stats?.damage, r.minutes))),
        csPerMin: average(list.map((r) => perMin(r.stats?.cs, r.minutes))),
        players: new Set(list.map((r) => r.playerId)).size,
        roles: mostCommon(list.map((r) => r.role)),
      };
    });

    return { players, teams, champions };
  }
}

export function getCompetitionService(): CompetitionService {
  return new CompetitionService(getDatabase());
}
