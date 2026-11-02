import type Database from "better-sqlite3";
import type { Competition, Player, RosterEntry, SeriesView, Team } from "@/lib/domain/esports";
import { championImageUrl } from "@/lib/catalog/images";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { computeStandings, type StandingRow } from "./schedule-service";

/** 比率與其樣本數；樣本為 0 時 rate 為 null（不可顯示 0%）。 */
export interface Rate {
  wins: number;
  games: number;
  rate: number | null;
}

const rate = (wins: number, games: number): Rate => ({
  wins,
  games,
  rate: games > 0 ? wins / games : null,
});

/** 一筆系列賽戰績（從指定隊伍視角）。 */
export interface FormEntry {
  series: SeriesView;
  result: "W" | "L" | null;
  opponent: Team | null;
  /** 我方：對方 局數比分；未知時為 null。 */
  score: [number, number] | null;
}

/** 單一賽事的出賽紀錄（以單局計）。 */
export interface CompetitionRecord extends Rate {
  competition: Competition;
  /** 選手頁使用：當時效力隊伍。 */
  teamCode?: string | null;
}

export interface HeadToHead {
  /** 系列賽勝場。 */
  series: { team1: number; team2: number };
  /** 單局勝場（依系列賽比分加總）。 */
  games: { team1: number; team2: number };
  meetings: FormEntry[];
}

export interface PlayerGameEntry {
  gameId: string;
  seriesId: string;
  ordinal: number;
  scheduledAt: string;
  minutes: number | null;
  result: "W" | "L" | null;
  opponent: Team | null;
  championId: string | null;
  championName: string | null;
  championSlug: string | null;
  /** Data Dragon 圖片 URL；無版本或無資料時為 null。 */
  championImage: string | null;
}

export interface TeamProfile {
  team: Team;
  record: Rate & { losses: number };
  blueSide: Rate;
  redSide: Rate;
  /** 平均時長（分鐘）與樣本數；沒有完整起訖時間時為 null。 */
  avgGameMinutes: { value: number | null; games: number };
  roster: Array<RosterEntry & { player: Player; games: number }>;
  upcoming: SeriesView | null;
  recent: FormEntry[];
  competitions: CompetitionRecord[];
  standings: { competitionCode: string; rows: StandingRow[] } | null;
}

export interface PlayerProfile {
  player: Player;
  team: Team | null;
  role: RosterEntry["role"] | null;
  record: Rate;
  champions: Array<
    { championId: string; name: string | null; slug: string | null; image: string | null } & Rate
  >;
  recentGames: PlayerGameEntry[];
  competitions: CompetitionRecord[];
}

export class TeamService {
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

  teams(): Team[] {
    return this.esports.teams();
  }

  profile(teamId: string): TeamProfile | null {
    const team = this.esports.team(teamId);
    if (!team) return null;
    const today = this.now().toISOString().slice(0, 10);
    const games = this.esports
      .teamGames(teamId)
      .filter((g) => g.status === "completed" && g.winnerTeamId);
    const wins = games.filter((g) => g.winnerTeamId === teamId).length;
    const side = (s: "blue" | "red") => {
      const list = games.filter((g) => (s === "blue" ? g.blueTeamId : g.redTeamId) === teamId);
      return rate(list.filter((g) => g.winnerTeamId === teamId).length, list.length);
    };
    const timed = games.filter((g) => g.startedAt && g.endedAt);
    const avg =
      timed.length > 0
        ? timed.reduce((sum, g) => sum + (Date.parse(g.endedAt!) - Date.parse(g.startedAt!)), 0) /
          timed.length /
          60000
        : null;

    const allGames = this.esports.teamGames(teamId);
    const roster = this.esports.roster(teamId, today).map((r) => ({
      ...r,
      games: this.esports
        .playerGames(r.playerId)
        .filter((pg) => pg.teamId === teamId && allGames.some((g) => g.id === pg.gameId)).length,
    }));

    const series = this.esports.seriesOfTeam(teamId);
    const nowIso = this.now().toISOString();
    const upcoming =
      [...series]
        .reverse()
        .find(
          (s) =>
            s.status === "in_progress" || (s.status === "scheduled" && s.scheduledAt >= nowIso),
        ) ?? null;
    const recent = series
      .filter((s) => s.status === "completed")
      .slice(0, 10)
      .map((s) => toFormEntry(s, teamId));

    const competitionOf = this.competitionLookup();
    const competitions = groupRates(
      games.map((g) => ({ key: competitionOf(g.seriesId), won: g.winnerTeamId === teamId })),
    ).map(({ key, ...r }) => ({ competition: key, ...r }));

    // 以最近一場已結束系列賽的賽事為準；沒有時才用最近排定的賽事。
    const latestCompetition = (recent[0]?.series ?? series[0])?.competition ?? null;
    const standings = latestCompetition
      ? {
          competitionCode: latestCompetition.code,
          rows: computeStandings(
            this.esports.listSeries({ competitionIds: [latestCompetition.id] }),
          ),
        }
      : null;

    return {
      team,
      record: { ...rate(wins, games.length), losses: games.length - wins },
      blueSide: side("blue"),
      redSide: side("red"),
      avgGameMinutes: { value: avg, games: timed.length },
      roster,
      upcoming,
      recent,
      competitions,
      standings,
    };
  }

  player(playerId: string): PlayerProfile | null {
    const player = this.esports.player(playerId);
    if (!player) return null;
    const current = this.esports.currentTeamOf(playerId, this.now().toISOString().slice(0, 10));
    const games = this.esports.playerGames(playerId).filter((g) => g.won !== null);
    const version = this.catalog.activePatch(this.locale)?.version ?? null;
    const names = version ? this.catalog.championNames(version, this.locale) : new Map();
    const byChampion = new Map<string, { wins: number; games: number }>();
    for (const g of games) {
      if (!g.championId) continue;
      const entry = byChampion.get(g.championId) ?? { wins: 0, games: 0 };
      entry.games++;
      if (g.won) entry.wins++;
      byChampion.set(g.championId, entry);
    }
    const imageOf = (championId: string | null) => {
      const file = championId ? names.get(championId)?.image : undefined;
      return file && version ? championImageUrl(version, file) : null;
    };
    const competitionOf = this.competitionLookup();
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string | null) => {
      if (!id) return null;
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id)!;
    };
    const recentGames: PlayerGameEntry[] = games.slice(0, 15).map((g) => ({
      gameId: g.gameId,
      seriesId: g.seriesId,
      ordinal: g.ordinal,
      scheduledAt: g.scheduledAt,
      minutes:
        g.startedAt && g.endedAt
          ? Math.round((Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 60000)
          : null,
      result: g.won === null ? null : g.won ? "W" : "L",
      opponent: teamOf(g.opponentId),
      championId: g.championId,
      championName: g.championId ? (names.get(g.championId)?.name ?? null) : null,
      championSlug: g.championId ? (names.get(g.championId)?.slug ?? null) : null,
      championImage: imageOf(g.championId),
    }));
    const competitions = groupRates(
      games.map((g) => ({
        key: `${g.competitionId}\u0000${g.teamId}`,
        won: g.won === true,
      })),
    ).map(({ key, ...r }) => {
      const [competitionId, teamId] = key.split("\u0000");
      return {
        competition: competitionOf(null, competitionId),
        teamCode: teamOf(teamId)?.code ?? null,
        ...r,
      };
    });

    return {
      player,
      team: current?.team ?? null,
      role: current?.role ?? null,
      record: rate(games.filter((g) => g.won).length, games.length),
      champions: [...byChampion.entries()]
        .map(([championId, c]) => ({
          championId,
          name: names.get(championId)?.name ?? null,
          slug: names.get(championId)?.slug ?? null,
          image: imageOf(championId),
          ...rate(c.wins, c.games),
        }))
        .sort((a, b) => b.games - a.games || (b.rate ?? 0) - (a.rate ?? 0)),
      recentGames,
      competitions,
    };
  }

  /** 兩隊在 `before` 之前已結束的交手紀錄（不含當場，避免洩漏結果）。 */
  headToHead(team1Id: string, team2Id: string, before?: string): HeadToHead {
    const meetings = this.esports
      .seriesOfTeam(team1Id)
      .filter(
        (s) =>
          s.status === "completed" &&
          (s.team1Id === team2Id || s.team2Id === team2Id) &&
          (!before || s.scheduledAt < before),
      )
      .map((s) => toFormEntry(s, team1Id));
    const sum = (f: (e: FormEntry) => number) => meetings.reduce((acc, e) => acc + f(e), 0);
    return {
      series: {
        team1: meetings.filter((m) => m.result === "W").length,
        team2: meetings.filter((m) => m.result === "L").length,
      },
      games: { team1: sum((m) => m.score?.[0] ?? 0), team2: sum((m) => m.score?.[1] ?? 0) },
      meetings,
    };
  }

  /** 隊伍在 `before` 之前最近已結束的系列賽（新到舊）。 */
  form(teamId: string, before?: string, limit = 8): FormEntry[] {
    return this.esports
      .seriesOfTeam(teamId)
      .filter((s) => s.status === "completed" && (!before || s.scheduledAt < before))
      .slice(0, limit)
      .map((s) => toFormEntry(s, teamId));
  }

  /** 以系列賽 ID 或賽事 ID 取得賽事（同一次呼叫內快取）。 */
  private competitionLookup(): (seriesId: string | null, competitionId?: string) => Competition {
    const bySeries = new Map<string, string>();
    const byId = new Map<string, Competition>();
    return (seriesId, competitionId) => {
      let id = competitionId;
      if (!id && seriesId) {
        if (!bySeries.has(seriesId)) {
          bySeries.set(seriesId, this.esports.series(seriesId)!.competitionId);
        }
        id = bySeries.get(seriesId)!;
      }
      if (!byId.has(id!)) byId.set(id!, this.esports.competition(id!)!);
      return byId.get(id!)!;
    };
  }
}

function toFormEntry(s: SeriesView, teamId: string): FormEntry {
  const isTeam1 = s.team1Id === teamId;
  const mine = isTeam1 ? s.team1Score : s.team2Score;
  const theirs = isTeam1 ? s.team2Score : s.team1Score;
  const known = mine !== null && theirs !== null;
  return {
    series: s,
    opponent: isTeam1 ? s.team2 : s.team1,
    score: known ? [mine, theirs] : null,
    result: !known || mine === theirs ? null : mine > theirs ? "W" : "L",
  };
}

/** 依 key 分組計算勝率，保留第一次出現的順序（輸入為新到舊）。 */
function groupRates<K>(rows: Array<{ key: K; won: boolean }>): Array<Rate & { key: K }> {
  const groups = new Map<K, { wins: number; games: number }>();
  for (const r of rows) {
    const g = groups.get(r.key) ?? { wins: 0, games: 0 };
    g.games++;
    if (r.won) g.wins++;
    groups.set(r.key, g);
  }
  return [...groups.entries()].map(([key, g]) => ({ key, ...rate(g.wins, g.games) }));
}

export function getTeamService(): TeamService {
  return new TeamService(getDatabase());
}
