import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { championImageUrl } from "@/lib/catalog/images";
import type {
  Competition,
  Game,
  GameParticipant,
  SeriesView,
  Team,
  TeamGameStats,
} from "@/lib/domain/esports";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";

export type ScheduleView = "schedule" | "results";

export interface DayGroup {
  /** 台北時間日期 YYYY-MM-DD。 */
  date: string;
  series: SeriesView[];
}

export interface StandingRow {
  team: Team;
  wins: number;
  losses: number;
}

export interface ChampionRef {
  id: string;
  name: string | null;
  slug: string | null;
  /** Data Dragon 圖片 URL；無資料時為 null。 */
  image: string | null;
}

export interface GameDetail extends Game {
  participants: Array<
    GameParticipant & {
      handle: string;
      championName: string | null;
      championSlug: string | null;
      championImage: string | null;
    }
  >;
  /** 隊伍賽後數據（H-10）；沒有匯入時為空陣列。 */
  teamStats: Array<Omit<TeamGameStats, "bans"> & { bans: ChampionRef[] }>;
}

const taipeiDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toTaipeiDate(iso: string): string {
  return taipeiDate.format(new Date(iso));
}

/** 依台北日期分組（輸入已排序）。 */
export function groupByDay(series: SeriesView[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const s of series) {
    const date = toTaipeiDate(s.scheduledAt);
    const last = groups.at(-1);
    if (last?.date === date) last.series.push(s);
    else groups.push({ date, series: [s] });
  }
  return groups;
}

/** 依已匯入的已結束系列賽計算勝敗（不是官方積分榜）。 */
export function computeStandings(series: SeriesView[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  const row = (team: Team) => {
    if (!rows.has(team.id)) rows.set(team.id, { team, wins: 0, losses: 0 });
    return rows.get(team.id)!;
  };
  for (const s of series) {
    if (s.status !== "completed" || !s.team1 || !s.team2) continue;
    if (s.team1Score === null || s.team2Score === null || s.team1Score === s.team2Score) continue;
    const [winner, loser] = s.team1Score > s.team2Score ? [s.team1, s.team2] : [s.team2, s.team1];
    row(winner).wins++;
    row(loser).losses++;
  }
  return [...rows.values()].sort(
    (a, b) => b.wins - a.wins || a.losses - b.losses || a.team.code.localeCompare(b.team.code),
  );
}

export class ScheduleService {
  private readonly esports: EsportsRepository;
  private readonly catalog: CatalogRepository;
  private readonly provenance: ProvenanceRepository;

  constructor(
    db: Database.Database,
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.esports = new EsportsRepository(db);
    this.catalog = new CatalogRepository(db);
    this.provenance = new ProvenanceRepository(db);
  }

  /** 首版支援的賽事（設定檔順序）中，資料庫已有者。 */
  competitions(): Competition[] {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    return SUPPORTED_COMPETITIONS.map((c) => known.get(c.id)).filter((c): c is Competition => !!c);
  }

  schedule(view: ScheduleView, competitionId: string | null): DayGroup[] {
    const ids = competitionId ? [competitionId] : SUPPORTED_COMPETITIONS.map((c) => c.id);
    return groupByDay(
      this.esports.listSeries({ competitionIds: ids, finished: view === "results" }),
    );
  }

  standings(competitionId: string): StandingRow[] {
    return computeStandings(this.esports.listSeries({ competitionIds: [competitionId] }));
  }

  /** 進行中的賽事（有進行中的系列賽）。 */
  ongoingCompetitionIds(): Set<string> {
    return new Set(
      this.esports
        .listSeries({ finished: false })
        .filter((s) => s.status === "in_progress")
        .map((s) => s.competitionId),
    );
  }

  seriesDetail(
    id: string,
  ): { series: SeriesView; games: GameDetail[]; updatedAt: string | null } | null {
    const s = this.esports.series(id);
    if (!s) return null;
    const active = this.catalog.activePatch(this.locale)?.version ?? null;
    const games = this.esports.games(id).map((g) => {
      // 依該局版本取英雄名稱；沒有該版本資料時使用目前版本。
      const version =
        g.patchVersion && this.catalog.hasPatch(g.patchVersion, this.locale)
          ? g.patchVersion
          : active;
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
      return {
        ...g,
        participants: this.esports.participants(g.id).map((p) => {
          const c = p.championId ? champion(p.championId) : null;
          return {
            ...p,
            championName: c?.name ?? null,
            championSlug: c?.slug ?? null,
            championImage: c?.image ?? null,
          };
        }),
        teamStats: this.esports
          .teamStats(g.id)
          .map((t) => ({ ...t, bans: t.bans.map((id) => champion(id)) })),
      };
    });
    return {
      series: this.esports.view(s),
      games,
      updatedAt: this.provenance.lastSuccessfulSync({ resource: "esports" })?.finishedAt ?? null,
    };
  }
}

export function getScheduleService(): ScheduleService {
  return new ScheduleService(getDatabase());
}
