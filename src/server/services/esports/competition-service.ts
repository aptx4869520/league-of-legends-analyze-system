import type Database from "better-sqlite3";
import { changeStamp } from "@/server/db/change-stamp";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { championImageUrl } from "@/lib/catalog/images";
import type { Competition, Role, SeriesView, Team } from "@/lib/domain/esports";
import { average, formatKda, formatSigned, share, sumKda, type Average } from "@/lib/stats/kda";
import { radarProfile, type RadarAxis, type RadarAxisSpec } from "@/lib/stats/radar";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { computeStandings, type ChampionRef, type StandingRow } from "./schedule-service";
import { toKdaSummary, type KdaSummary, type Rate } from "./team-service";
import {
  expandTeamNames,
  latestChampionRow,
  readResults,
  type StoredResult,
} from "./tournament-results";
import { teamNameKey } from "@/lib/esports/placements";
import { eventInfoFor, type EventInfoView } from "./event-info";
import { showEventOf, showEvents } from "./show-events";

export interface CompetitionSummary {
  competition: Competition;
  years: number[];
  seriesCount: number;
  /** 已結束的系列賽數。 */
  completedCount: number;
  firstAt: string | null;
  lastAt: string | null;
  ongoing: boolean;
}

export interface CompetitionChampion {
  /** 對不到本機隊伍時為 null，改顯示 name。 */
  team: Team | null;
  name: string;
  year: string;
  /** 分段名稱（Season Playoffs 等）；整屆只有一段的賽事為 null。 */
  split: string | null;
}

/** 名次檔的一列 → 冠軍資料：從最近的比賽往回找隊伍，隊名可能被後來的隊伍沿用。 */
function toChampion(
  row: StoredResult,
  renames: ReturnType<typeof readResults>["renames"],
  series: readonly SeriesView[],
): CompetitionChampion {
  const keys = new Set(
    expandTeamNames([row.team, ...(row.teamPage ? [row.teamPage] : [])], renames),
  );
  const team =
    series
      .toReversed()
      .flatMap((s) => [s.team1, s.team2])
      .find((t) => !!t && [t.name, ...t.aliases].some((name) => keys.has(teamNameKey(name)))) ??
    null;
  const segments = row.page.split("/");
  return {
    team,
    name: row.team,
    year: row.dateStart.slice(0, 4),
    split: segments.length > 1 ? segments.at(-1)! : null,
  };
}

/** 賽事頁一列的資料：摘要加上上屆冠軍、下一場與這一屆的進度。 */
export interface CompetitionOverview extends CompetitionSummary {
  champion: CompetitionChampion | null;
  /** 進行中或下一場；當屆已打完為 null。 */
  next: SeriesView | null;
  /** 下一場所在年份的進度（不混入歷年場數）；沒有下一場時為 null。 */
  edition: { year: string; completed: number; total: number } | null;
  /** 這一屆（有下一場用那一年，否則最近一年）的主辦國與獎金（ADR-305）。 */
  info: EventInfoView | null;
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
  goldPerMin: Average;
  goldDiff15: Average;
  csDiff15: Average;
  xpDiff15: Average;
  /** 10 分鐘經濟差（ADR-507）。 */
  goldDiff10: Average;
  /** 參團率：(K+A) / 隊伍擊殺；隊伍擊殺未知的局不計入。 */
  killParticipation: Average;
  visionPerMin: Average;
  /** 傷害、經濟佔全隊比例：全隊加總未知的局不計入。 */
  damageShare: Average;
  goldShare: Average;
  /** 每單位經濟打出的傷害。 */
  damagePerGold: Average;
  deathsPerGame: Average;
  /** 最常用的英雄（最多 5 隻，使用者 2026-11-08）。 */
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

/** 選手雷達：在選手出場最多的賽事（最近一年）中，與同位置選手比較的百分位。 */
export interface PlayerRadar {
  competition: Competition;
  year: number;
  role: Role;
  /** 同位置、本期間有出場的選手數（含本人）。 */
  peers: number;
  axes: RadarAxis[];
}

/** 整年跨賽事的同位置排名（選手頁表現列表與看板雷達，使用者 2026-11-04 參考 Sheep Esports）。 */
export interface PlayerYearRanking {
  year: number;
  role: Role;
  /** 同位置、當年出場至少 MIN_PEER_GAMES 局的選手數（含本人）。 */
  peers: number;
  /** 本人當年局數、勝場與勝率。 */
  games: number;
  wins: number;
  rate: number | null;
  /** 雷達圖的軸。 */
  axes: RadarAxis[];
  /** 表現列表的全部項目（含雷達的軸）。 */
  metrics: RadarAxis[];
}

/** 排名母體的最低局數：一兩局的極端值不列入比較。 */
const MIN_PEER_GAMES = 5;

const mergeAverage = (list: Average[]): Average => {
  const known = list.filter((a) => a.value !== null && a.games > 0);
  const games = known.reduce((n, a) => n + a.games, 0);
  return {
    value: games > 0 ? known.reduce((sum, a) => sum + a.value! * a.games, 0) / games : null,
    games,
  };
};

/** 同一位選手在各賽事（或不同隊伍）的數據合併：平均依局數加權，KDA 加總後重算。 */
export function mergePlayerRows(rows: PlayerStatRow[]): PlayerStatRow {
  const first = rows[0];
  const byRole = new Map<Role, number>();
  for (const r of rows) byRole.set(r.role, (byRole.get(r.role) ?? 0) + r.games);
  const games = rows.reduce((n, r) => n + r.games, 0);
  const wins = rows.reduce((n, r) => n + r.wins, 0);
  const decided = rows.reduce((n, r) => n + (r.rate === null ? 0 : r.games), 0);
  const sum = (f: (r: PlayerStatRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  return {
    ...first,
    role: [...byRole.entries()].sort((a, b) => b[1] - a[1])[0][0],
    games,
    wins,
    rate: decided > 0 ? wins / decided : null,
    kda: toKdaSummary({
      kills: sum((r) => r.kda.kills),
      deaths: sum((r) => r.kda.deaths),
      assists: sum((r) => r.kda.assists),
      games: sum((r) => r.kda.games),
    }),
    damagePerMin: mergeAverage(rows.map((r) => r.damagePerMin)),
    csPerMin: mergeAverage(rows.map((r) => r.csPerMin)),
    goldPerMin: mergeAverage(rows.map((r) => r.goldPerMin)),
    goldDiff15: mergeAverage(rows.map((r) => r.goldDiff15)),
    csDiff15: mergeAverage(rows.map((r) => r.csDiff15)),
    xpDiff15: mergeAverage(rows.map((r) => r.xpDiff15)),
    goldDiff10: mergeAverage(rows.map((r) => r.goldDiff10)),
    killParticipation: mergeAverage(rows.map((r) => r.killParticipation)),
    visionPerMin: mergeAverage(rows.map((r) => r.visionPerMin)),
    damageShare: mergeAverage(rows.map((r) => r.damageShare)),
    goldShare: mergeAverage(rows.map((r) => r.goldShare)),
    damagePerGold: mergeAverage(rows.map((r) => r.damagePerGold)),
    deathsPerGame: mergeAverage(rows.map((r) => r.deathsPerGame)),
  };
}

const kdaNumber = (k: KdaSummary) => (k.ratio === "perfect" ? Number.POSITIVE_INFINITY : k.ratio);

/**
 * 選手雷達的軸（ADR-104）；使用者 2026-11-04 參考 Sheep Esports：KDA、CS/m、GPM、DMG/m、KP、CSD15、XPD15、GD15，順時針）。
 * 參考圖還有首殺參與（FB%），單局選手數據沒有這個欄位，所以不列。
 */
export const RADAR_AXES: ReadonlyArray<RadarAxisSpec<PlayerStatRow>> = [
  {
    key: "kda",
    label: "KDA",
    value: (r) => kdaNumber(r.kda),
    format: (v) => formatKda(Number.isFinite(v) ? v : "perfect"),
  },
  { key: "csm", label: "CS/m", value: (r) => r.csPerMin.value, format: (v) => v.toFixed(1) },
  { key: "gpm", label: "GPM", value: (r) => r.goldPerMin.value, format: (v) => v.toFixed(0) },
  { key: "dpm", label: "DMG/m", value: (r) => r.damagePerMin.value, format: (v) => v.toFixed(0) },
  { key: "vspm", label: "VSPM", value: (r) => r.visionPerMin.value, format: (v) => v.toFixed(2) },
  {
    key: "csd15",
    label: "CSD15",
    value: (r) => r.csDiff15.value,
    format: (v) => formatSigned(v, 1),
  },
  { key: "xpd15", label: "XPD15", value: (r) => r.xpDiff15.value, format: (v) => formatSigned(v) },
  { key: "gd15", label: "GD15", value: (r) => r.goldDiff15.value, format: (v) => formatSigned(v) },
];

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;

/** 同位置表現列表的項目：雷達的軸，加上和雷達軸相關性較高、放圖上會重複的數據（ADR-104）。 */
export const PERFORMANCE_AXES: ReadonlyArray<RadarAxisSpec<PlayerStatRow>> = [
  ...RADAR_AXES,
  // KP 穩定度最低、和勝率幾乎無關，看打法不看強弱，所以不放雷達（ADR-104）。
  {
    key: "kp",
    label: "KP",
    value: (r) => r.killParticipation.value,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  // 對線補到四項（使用者 2026-11-23，ADR-507）；不放雷達，只在表現列表與選手頁平均數據用。
  { key: "gd10", label: "GD10", value: (r) => r.goldDiff10.value, format: (v) => formatSigned(v) },
  { key: "dmgShare", label: "DMG%", value: (r) => r.damageShare.value, format: percent },
  { key: "goldShare", label: "Gold%", value: (r) => r.goldShare.value, format: percent },
  { key: "dpg", label: "DPG", value: (r) => r.damagePerGold.value, format: (v) => v.toFixed(2) },
  {
    // 越少越好：比較時用負值，名次與百分位才會把死得少的排前面。
    key: "deaths",
    label: "Deaths",
    value: (r) => (r.deathsPerGame.value === null ? null : -r.deathsPerGame.value),
    format: (v) => Math.abs(v).toFixed(1),
  },
];

export interface CompetitionDetail {
  competition: Competition;
  year: number | null;
  years: number[];
  /** 表演賽依活動分頁（使用者 2026-11-25）：目前的活動與可切換的活動（新到舊）；其他賽事為 null／空陣列。 */
  event: { slug: string; name: string; logoId: string | null } | null;
  events: Array<{ slug: string; name: string; year: number }>;
  firstAt: string | null;
  lastAt: string | null;
  stages: Array<{ stage: string; teams: Team[] }>;
  /** 這一年各分段的冠軍（依結束日）；名次檔還沒有結果時為空陣列。 */
  titles: CompetitionChampion[];
  /** 這一年的主辦國與獎金（ADR-305）；沒有資料為 null。 */
  info: EventInfoView | null;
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

  /** 模組層級快取依資料庫分開（測試會用不同的資料庫）。 */
  private readonly db: Database.Database;

  constructor(
    db: Database.Database,
    private readonly now: () => Date = () => new Date(),
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.db = db;
    this.esports = new EsportsRepository(db);
    this.catalog = new CatalogRepository(db);
  }

  list(): CompetitionSummary[] {
    return this.withSeries().map(({ summary }) => summary);
  }

  /** 各賽事的摘要與全部系列賽（賽事頁還要用系列賽，同一份資料不重查）。 */
  /**
   * 各賽事摘要＋系列賽：逐場查隊伍與賽事約 0.55 秒，賽事頁、排名都會用；同一分鐘內、資料庫沒寫入時沿用
   * （使用者 2026-11-23：網站很卡）。回傳的陣列由呼叫端唯讀使用。
   */
  private withSeries(): Array<{ summary: CompetitionSummary; series: SeriesView[] }> {
    const key = `${changeStamp(this.db)}|${Math.floor(this.now().getTime() / 60_000)}|${this.locale}`;
    const hit = WITH_SERIES_CACHE.get(this.db);
    if (hit?.key === key) return hit.value;
    const value = this.buildWithSeries();
    WITH_SERIES_CACHE.set(this.db, { key, value });
    return value;
  }

  private buildWithSeries(): Array<{ summary: CompetitionSummary; series: SeriesView[] }> {
    const known = new Map(this.esports.competitions().map((c) => [c.id, c]));
    const nowIso = this.now().toISOString();
    return SUPPORTED_COMPETITIONS.map((c) => known.get(c.id))
      .filter((c): c is Competition => !!c)
      .map((competition) => {
        const series = this.esports.listSeries({ competitionIds: [competition.id] });
        return {
          series,
          summary: {
            competition,
            years: this.esports.competitionYears(competition.id),
            seriesCount: series.length,
            completedCount: series.filter((s) => s.status === "completed").length,
            firstAt: series[0]?.scheduledAt ?? null,
            lastAt: series.at(-1)?.scheduledAt ?? null,
            ongoing: series.some(
              (s) =>
                s.status === "in_progress" || (s.status === "scheduled" && s.scheduledAt >= nowIso),
            ),
          },
        };
      });
  }

  overview(): CompetitionOverview[] {
    const results = readResults();
    const nowIso = this.now().toISOString();
    return this.withSeries().map(({ summary, series }) => {
      const next =
        series.find((s) => s.status === "in_progress") ??
        series.find((s) => s.status === "scheduled" && s.scheduledAt >= nowIso) ??
        null;
      const year = next?.scheduledAt.slice(0, 4);
      // 表演賽的「這一屆」是下一場所屬的活動，不是整年（使用者 2026-11-25：紅牛盃還沒打就顯示 13／19）。
      const nextEvent =
        next && summary.competition.id === "showmatch" ? showEventOf(next.id) : null;
      const inEdition = nextEvent
        ? series.filter((s) => showEventOf(s.id)?.slug === nextEvent.slug)
        : year
          ? series.filter((s) => s.scheduledAt.startsWith(year))
          : [];
      const row = latestChampionRow(results.rows, summary.competition.id);
      const champion = row ? toChampion(row, results.renames, series) : null;
      return {
        ...summary,
        champion,
        next,
        edition: year
          ? {
              year,
              completed: inEdition.filter((s) => s.status === "completed").length,
              total: inEdition.length,
            }
          : null,
        info: eventInfoFor(summary.competition.id, year ?? summary.years[0]),
      };
    });
  }

  playerRadar(playerId: string): PlayerRadar | null {
    let best: { detail: CompetitionDetail; row: PlayerStatRow } | null = null;
    for (const c of this.list()) {
      const d = this.detail(c.competition.id);
      const row = d?.players.find((p) => p.playerId === playerId);
      if (d && d.year !== null && row && (!best || row.games > best.row.games))
        best = { detail: d, row };
    }
    if (!best || best.detail.year === null) return null;
    const peers = best.detail.players.filter((p) => p.role === best.row.role);
    return {
      competition: best.detail.competition,
      year: best.detail.year,
      role: best.row.role,
      peers: peers.length,
      axes: radarProfile(best.row, peers, RADAR_AXES),
    };
  }

  /** 支援且資料庫裡有的賽事 ID（與 list() 同一份清單，但不查系列賽；list() 一次約 0.6 秒）。 */
  private competitionIds(): string[] {
    const known = new Set(this.esports.competitions().map((c) => c.id));
    return SUPPORTED_COMPETITIONS.map((c) => c.id).filter((id) => known.has(id));
  }

  private yearRows(competitions: string[], year: number): Map<string, PlayerStatRow[]> {
    const now = this.now().getTime();
    let cache = YEAR_ROWS_CACHE.get(this.db);
    if (!cache) YEAR_ROWS_CACHE.set(this.db, (cache = new Map()));
    const stamp = changeStamp(this.db);
    const hit = cache.get(year);
    if (hit && hit.stamp === stamp && now - hit.at < 10 * 60_000) return hit.rows;
    const rows = new Map<string, PlayerStatRow[]>();
    for (const id of competitions) {
      if (!this.esports.competitionYears(id).includes(year)) continue;
      const d = this.detail(id, year);
      if (!d || d.year !== year) continue;
      for (const r of d.players) rows.set(r.playerId, [...(rows.get(r.playerId) ?? []), r]);
    }
    cache.set(year, { at: now, stamp, rows });
    return rows;
  }

  /**
   * 整年跨賽事的同位置排名：取本人最近有出賽的年份，合併當年所有支援賽事的選手數據，
   * 與同位置、至少 MIN_PEER_GAMES 局的選手比較（本人局數不足也照算，只是不影響母體門檻）。
   */
  playerYearRanking(playerId: string, requestedYear?: number | null): PlayerYearRanking | null {
    const competitions = this.competitionIds();
    let year: number | null = requestedYear ?? null;
    if (year === null)
      for (const id of competitions) {
        const d = this.detail(id);
        if (d?.year != null && d.players.some((p) => p.playerId === playerId))
          year = Math.max(year ?? d.year, d.year);
      }
    if (year === null) return null;
    const rowsByPlayer = this.yearRows(competitions, year);
    const mine = rowsByPlayer.get(playerId);
    if (!mine) return null;
    const target = mergePlayerRows(mine);
    const peers = [...rowsByPlayer.entries()]
      .map(([id, rows]) => (id === playerId ? target : mergePlayerRows(rows)))
      .filter(
        (r) => r.role === target.role && (r.playerId === playerId || r.games >= MIN_PEER_GAMES),
      );
    const metrics = radarProfile(target, peers, PERFORMANCE_AXES);
    const radarKeys = new Set(RADAR_AXES.map((a) => a.key));
    return {
      year,
      role: target.role,
      peers: peers.length,
      games: target.games,
      wins: target.wins,
      rate: target.rate,
      axes: metrics.filter((m) => radarKeys.has(m.key)),
      metrics,
    };
  }

  /** `year` 不在資料中時改用最近一年；完全沒有比賽時 year 為 null。 */
  detail(
    competitionId: string,
    requestedYear?: number | null,
    requestedEvent?: string | null,
  ): CompetitionDetail | null {
    const competition = this.esports.competition(competitionId);
    if (!competition) return null;
    // 表演賽：所有活動同一個賽事，依活動（show-events.json）分開，不依年份合併（使用者 2026-11-25）。
    const showList =
      competitionId === "showmatch"
        ? this.esports.listSeries({ competitionIds: [competitionId] })
        : [];
    const events =
      competitionId === "showmatch"
        ? [...showEvents()]
            .filter((e) => showList.some((x) => showEventOf(x.id)?.slug === e.slug))
            .sort((a, b) => b.start.localeCompare(a.start))
        : [];
    // 預設活動：還沒打完的最早一個（即將開打），否則最近一個。
    const nowIso0 = this.now().toISOString();
    const pending = showList
      .filter((x) => x.status !== "completed" && x.scheduledAt >= nowIso0.slice(0, 10))
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
    const ev =
      events.find((e) => e.slug === requestedEvent) ??
      (pending && events.find((e) => e.slug === showEventOf(pending.id)?.slug)) ??
      events[0] ??
      null;
    const evLogo = ev ? (showEventOf(`lp-match-${ev.slug}`)?.logoId ?? null) : null;
    const years = ev
      ? [Number(ev.start.slice(0, 4))]
      : this.esports.competitionYears(competitionId);
    const year =
      requestedYear && years.includes(requestedYear) ? requestedYear : (years[0] ?? null);
    const empty: CompetitionDetail = {
      competition,
      year,
      years,
      event: ev && { slug: ev.slug, name: ev.name, logoId: evLogo },
      events: events.map((e) => ({
        slug: e.slug,
        name: e.name,
        year: Number(e.start.slice(0, 4)),
      })),
      firstAt: null,
      lastAt: null,
      stages: [],
      titles: [],
      info: eventInfoFor(competitionId, year),
      upcoming: [],
      results: [],
      standings: [],
      players: [],
      teams: [],
      champions: [],
    };
    if (year === null) return empty;

    const series = ev
      ? showList.filter((x) => showEventOf(x.id)?.slug === ev.slug)
      : this.esports.listSeries({ competitionIds: [competitionId], ...yearRange(year) });
    // 統計的期間：表演賽用這個活動的第一場到最後一場（隔天），其他賽事用整年。
    const { from, to } = ev
      ? {
          from: series[0]?.scheduledAt.slice(0, 10) ?? `${year}-01-01`,
          to: nextDay(series.at(-1)?.scheduledAt.slice(0, 10) ?? `${year}-12-31`),
        }
      : yearRange(year);
    const nowIso = this.now().toISOString();
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string) => {
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id) ?? null;
    };

    // 參賽隊伍依大階段分組：賽段名稱「階段 · 輪次」只取前段（例如 "Cup · Week 1" → "Cup"），
    // 避免聯賽每週一個區塊。
    const phaseOf = (stage: string | null) => (stage ?? "其他").split(" · ")[0];
    const stages = [...groupBy(series, (s) => phaseOf(s.stage)).entries()].map(([stage, list]) => {
      const teams = new Map<string, Team>();
      for (const s of list) for (const t of [s.team1, s.team2]) if (t) teams.set(t.id, t);
      return {
        stage,
        teams: [...teams.values()].sort((a, b) => a.code.localeCompare(b.code)),
      };
    });

    const results = readResults();
    const titles = results.rows
      .filter(
        (r) =>
          r.competitionId === competitionId &&
          r.decisive &&
          r.placeNumber === 1 &&
          r.dateStart.startsWith(String(year)),
      )
      .sort((a, b) => (a.dateEnd ?? a.dateStart).localeCompare(b.dateEnd ?? b.dateStart))
      .map((r) => toChampion(r, results.renames, series));

    return {
      ...empty,
      titles,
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

  /**
   * 指定期間（from ≤ 開賽 < to）某賽事的選手與隊伍數據列；轉會評分依賽段（S1／S2／S3、FST、MSI、世界賽）取樣用（ADR-512）。
   */
  rowsBetween(
    competitionId: string,
    from: string,
    to: string,
  ): Pick<CompetitionDetail, "players" | "teams"> {
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string) => {
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id) ?? null;
    };
    const { players, teams } = this.stats(competitionId, from, to, teamOf);
    return { players, teams };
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
    // 賽事統計：英雄名稱用英文。
    const names = version ? this.catalog.championNamesEnglish(version, this.locale) : new Map();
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
    // 全隊單局總傷害、總經濟：五人任一未知則未知，佔比不計入。
    const teamTotals = new Map<string, { damage: number | null; gold: number | null }>();
    for (const [key, list] of groupBy(playerRows, (r) => `${r.gameId}|${r.teamId}`)) {
      const total = (pick: (s: NonNullable<(typeof list)[number]["stats"]>) => number | null) => {
        const vs = list.map((r) => (r.stats ? pick(r.stats) : null));
        return vs.some((v) => v === null) ? null : (vs as number[]).reduce((a, b) => a + b, 0);
      };
      teamTotals.set(key, { damage: total((s) => s.damage), gold: total((s) => s.gold) });
    }
    const ratio = (v: number | null | undefined, whole: number | null | undefined) =>
      v === null || v === undefined || !whole ? null : v / whole;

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
        goldPerMin: average(list.map((r) => perMin(r.stats?.gold, r.minutes))),
        goldDiff15: average(list.map((r) => r.stats?.goldDiff15)),
        csDiff15: average(list.map((r) => r.stats?.csDiff15)),
        xpDiff15: average(list.map((r) => r.stats?.xpDiff15)),
        goldDiff10: average(list.map((r) => r.stats?.goldDiff10)),
        killParticipation: average(
          list.map((r) => {
            const tk = teamKills.get(`${r.gameId}|${r.teamId}`);
            const st = r.stats;
            if (!st || st.kills === null || st.assists === null || !tk) return null;
            return (st.kills + st.assists) / tk;
          }),
        ),
        visionPerMin: average(list.map((r) => perMin(r.stats?.visionScore, r.minutes))),
        damageShare: average(
          list.map((r) =>
            ratio(r.stats?.damage, teamTotals.get(`${r.gameId}|${r.teamId}`)?.damage),
          ),
        ),
        goldShare: average(
          list.map((r) => ratio(r.stats?.gold, teamTotals.get(`${r.gameId}|${r.teamId}`)?.gold)),
        ),
        damagePerGold: average(list.map((r) => ratio(r.stats?.damage, r.stats?.gold))),
        deathsPerGame: average(list.map((r) => r.stats?.deaths)),
        champions: mostCommon(list.map((r) => r.championId).filter((c): c is string => !!c))
          .slice(0, 5)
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

/**
 * 某年所有支援賽事的選手數據（依選手分組）；整理一次約 0.8 秒，快取 10 分鐘。
 * 放在模組層級：getCompetitionService() 每次都建新的實例，原本存在實例上的快取永遠不會命中
 * （使用者 2026-11-23：網站很卡，選手頁每次都重算排名）。
 */
/** withSeries() 的短期快取：資料庫 → 最近一次的 key（變更戳記＋分鐘＋語系）與結果。 */
const WITH_SERIES_CACHE = new WeakMap<
  Database.Database,
  { key: string; value: Array<{ summary: CompetitionSummary; series: SeriesView[] }> }
>();

const YEAR_ROWS_CACHE = new WeakMap<
  Database.Database,
  Map<number, { at: number; stamp: string; rows: Map<string, PlayerStatRow[]> }>
>();

export function getCompetitionService(): CompetitionService {
  return new CompetitionService(getDatabase());
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
