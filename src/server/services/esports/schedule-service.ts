import type Database from "better-sqlite3";
import {
  FEATURED_COMPETITION_IDS,
  SUPPORTED_COMPETITIONS,
  CUP_COMPETITIONS,
  SHOWMATCH_COMPETITIONS,
} from "@/lib/config/competitions";
import { championImageUrl } from "@/lib/catalog/images";
import type {
  Competition,
  Game,
  GameParticipant,
  SeriesView,
  Team,
  TeamGameStats,
} from "@/lib/domain/esports";
import { STAGE_PHASES, splitOf, stagePhase } from "@/lib/esports/tournament";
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
export interface CurrentStandings {
  competition: Competition;
  year: number;
  split: string | null;
  phases: Array<{ key: string; label: string }>;
  phase: string | null;
  rows: StandingRow[];
  /** 這個賽事的歷屆（年份＋分段，新到舊；key＝「年份|分段」），標題可切換（使用者 2026-11-25）。 */
  editions: Array<{ key: string; year: number; split: string | null }>;
  /** 目前顯示的屆次 key。 */
  edition: string;
}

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

  /** 首頁賽程的賽事：常看的賽事（ADR-024，設定檔順序）中，資料庫已有者。 */
  competitions(): Competition[] {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    return SUPPORTED_COMPETITIONS.filter((c) => c.featured)
      .map((c) => known.get(c.id))
      .filter((c): c is Competition => !!c);
  }

  /** 盃賽（KeSPA Cup 等，使用者 2026-11-25）：資料庫已有者，側欄收在「Other」分組，預設賽程也列出。 */
  cupCompetitions(): Competition[] {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    return CUP_COMPETITIONS.map((c) => known.get(c.id)).filter((c): c is Competition => !!c);
  }

  /** 表演賽（使用者 2026-11-25：篩選列與側欄另成 Show 一類）。 */
  showCompetitions(): Competition[] {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    return SHOWMATCH_COMPETITIONS.map((c) => known.get(c.id)).filter((c): c is Competition => !!c);
  }

  /** competitionId 可傳單一賽事或一組（篩選列的 Main／Other／Show 分組）。 */
  schedule(
    view: ScheduleView,
    competitionId: string | readonly string[] | null,
    limit?: number,
  ): DayGroup[] {
    // 預設範圍：常看賽事＋盃賽＋表演賽（只列賽程、不算統計，但仍是比賽，使用者 2026-11-25）。
    const ids = competitionId
      ? typeof competitionId === "string"
        ? [competitionId]
        : [...competitionId]
      : [
          ...FEATURED_COMPETITION_IDS,
          ...CUP_COMPETITIONS.map((c) => c.id),
          ...SHOWMATCH_COMPETITIONS.map((c) => c.id),
        ];
    const series = this.esports.listSeries({ competitionIds: ids, finished: view === "results" });
    return groupByDay(limit === undefined ? series : series.slice(0, limit));
  }

  /**
   * 首頁側欄戰績：只算該賽事「當屆」（最近一場系列賽的年份與分段），不是歷年總和。
   * 國際賽依階段分開（入圍賽、小組／瑞士輪、淘汰賽），預設為最近一場已結束系列賽的階段。
   */
  standings(
    competitionId: string,
    phase?: string | null,
    editionKey?: string | null,
  ): CurrentStandings | null {
    const all = this.esports.listSeries({ competitionIds: [competitionId] });
    if (all.length === 0) return null;
    const latest = all.reduce((a, b) => (b.scheduledAt > a.scheduledAt ? b : a));
    // 歷屆（年份＋分段），新到舊；指定的屆次存在就用它，否則用最近一屆。
    const keyOf = (s: SeriesView) =>
      `${s.scheduledAt.slice(0, 4)}|${splitOf(s.stage, s.competition.kind) ?? ""}`;
    const lastAt = new Map<string, string>();
    for (const s of all) {
      const k = keyOf(s);
      if (!lastAt.has(k) || s.scheduledAt > lastAt.get(k)!) lastAt.set(k, s.scheduledAt);
    }
    const editions = [...lastAt]
      .sort((a, b) => b[1].localeCompare(a[1]))
      .map(([key]) => ({
        key,
        year: Number(key.split("|")[0]),
        split: key.split("|")[1] || null,
      }));
    const chosen = editions.find((e) => e.key === editionKey)?.key ?? keyOf(latest);
    const year = chosen.split("|")[0];
    const split = chosen.split("|")[1] || null;
    const edition = all.filter(
      (s) => s.scheduledAt.slice(0, 4) === year && splitOf(s.stage, s.competition.kind) === split,
    );
    const phaseOf = (s: SeriesView) =>
      s.competition.kind === "international" ? stagePhase(s.stage) : null;
    const present = new Set(edition.map(phaseOf).filter((x): x is string => x !== null));
    const phases = STAGE_PHASES.filter((ph) => present.has(ph.key));
    const lastDone = edition
      .filter((s) => s.status === "completed")
      .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
      .map(phaseOf)
      .find((x) => x !== null);
    const current =
      phases.length > 1
        ? (phases.find((ph) => ph.key === phase)?.key ?? lastDone ?? phases[0].key)
        : null;
    return {
      competition: latest.competition,
      year: Number(year),
      split,
      phases: phases.length > 1 ? [...phases] : [],
      phase: current,
      rows: computeStandings(current ? edition.filter((s) => phaseOf(s) === current) : edition),
      editions,
      edition: chosen,
    };
  }

  /**
   * 首頁賽事清單的狀態：live＝有進行中的系列賽；active＝當屆還有未打完的系列賽；finished＝當屆已全部結束。
   */
  competitionStatus(): Map<string, "live" | "active" | "finished"> {
    const out = new Map<string, "live" | "active" | "finished">();
    // 盃賽也算狀態（Events 的 Other 分組一樣分 Active／Finished，使用者 2026-11-25）。
    for (const c of [...this.competitions(), ...this.cupCompetitions()]) {
      const all = this.esports.listSeries({ competitionIds: [c.id] });
      if (all.some((s) => s.status === "in_progress")) out.set(c.id, "live");
      else if (all.some((s) => s.status !== "completed")) out.set(c.id, "active");
      else out.set(c.id, "finished");
    }
    return out;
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

  /** english：系列賽與單局統計頁傳 true，英雄名稱改用英文；即時頁維持原語系。 */
  seriesDetail(
    id: string,
    { english = false }: { english?: boolean } = {},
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
      const names = version
        ? english
          ? this.catalog.championNamesEnglish(version, this.locale)
          : this.catalog.championNames(version, this.locale)
        : new Map();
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
