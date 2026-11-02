import type Database from "better-sqlite3";
import type { Player, RosterEntry, SeriesView, Team } from "@/lib/domain/esports";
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

export interface TeamProfile {
  team: Team;
  record: Rate & { losses: number };
  blueSide: Rate;
  redSide: Rate;
  /** 平均時長（分鐘）與樣本數；沒有完整起訖時間時為 null。 */
  avgGameMinutes: { value: number | null; games: number };
  roster: Array<RosterEntry & { player: Player; games: number }>;
  upcoming: SeriesView | null;
  recent: Array<{ series: SeriesView; result: "W" | "L" | null; opponent: Team | null }>;
  standings: { competitionCode: string; rows: StandingRow[] } | null;
}

export interface PlayerProfile {
  player: Player;
  team: Team | null;
  role: RosterEntry["role"] | null;
  record: Rate;
  champions: Array<{ championId: string; name: string | null; slug: string | null } & Rate>;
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
      .map((s) => {
        const isTeam1 = s.team1Id === teamId;
        const mine = isTeam1 ? s.team1Score : s.team2Score;
        const theirs = isTeam1 ? s.team2Score : s.team1Score;
        return {
          series: s,
          opponent: isTeam1 ? s.team2 : s.team1,
          result:
            mine === null || theirs === null || mine === theirs
              ? null
              : mine > theirs
                ? ("W" as const)
                : ("L" as const),
        };
      });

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
          ...rate(c.wins, c.games),
        }))
        .sort((a, b) => b.games - a.games || (b.rate ?? 0) - (a.rate ?? 0)),
    };
  }
}

export function getTeamService(): TeamService {
  return new TeamService(getDatabase());
}
