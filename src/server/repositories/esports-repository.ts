import type Database from "better-sqlite3";
import type {
  Competition,
  Game,
  GameParticipant,
  Player,
  RosterEntry,
  Series,
  SeriesView,
  Team,
} from "@/lib/domain/esports";

const json = (v: unknown) => JSON.stringify(v);

/* eslint-disable @typescript-eslint/no-explicit-any -- row 映射集中在本檔 */
const toCompetition = (r: any): Competition => ({
  id: r.id,
  name: r.name,
  code: r.code,
  kind: r.kind,
  region: r.region,
  season: r.season,
});
const toTeam = (r: any): Team => ({
  id: r.id,
  name: r.name,
  code: r.code,
  aliases: JSON.parse(r.aliases_json),
  logoRef: r.logo_ref,
});
const toPlayer = (r: any): Player => ({
  id: r.id,
  handle: r.handle,
  realName: r.real_name,
  nationality: r.nationality,
  aliases: JSON.parse(r.aliases_json),
});
const toSeries = (r: any): Series => ({
  id: r.id,
  competitionId: r.competition_id,
  stage: r.stage,
  scheduledAt: r.scheduled_at,
  bestOf: r.best_of,
  team1Id: r.team1_id,
  team2Id: r.team2_id,
  team1Score: r.team1_score,
  team2Score: r.team2_score,
  status: r.status,
  dataMode: r.data_mode,
});
const toGame = (r: any): Game => ({
  id: r.id,
  seriesId: r.series_id,
  ordinal: r.ordinal,
  patchVersion: r.patch_version,
  status: r.status,
  blueTeamId: r.blue_team_id,
  redTeamId: r.red_team_id,
  winnerTeamId: r.winner_team_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  dataMode: r.data_mode,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 賽事、隊伍、選手、名單、系列賽與單局。 */
export class EsportsRepository {
  constructor(private readonly db: Database.Database) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  upsertCompetition(c: Competition) {
    this.db
      .prepare(
        `INSERT INTO competition (id, name, code, kind, region, season)
         VALUES (@id, @name, @code, @kind, @region, @season)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, code = excluded.code,
           kind = excluded.kind, region = excluded.region, season = excluded.season`,
      )
      .run(c);
  }

  upsertTeam(t: Team) {
    this.db
      .prepare(
        `INSERT INTO team (id, name, code, aliases_json, logo_ref) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, code = excluded.code,
           aliases_json = excluded.aliases_json, logo_ref = excluded.logo_ref`,
      )
      .run(t.id, t.name, t.code, json(t.aliases), t.logoRef);
  }

  upsertPlayer(p: Player) {
    this.db
      .prepare(
        `INSERT INTO player (id, handle, real_name, nationality, aliases_json) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET handle = excluded.handle, real_name = excluded.real_name,
           nationality = excluded.nationality, aliases_json = excluded.aliases_json`,
      )
      .run(p.id, p.handle, p.realName, p.nationality, json(p.aliases));
  }

  upsertRosterEntry(r: RosterEntry) {
    this.db
      .prepare(
        `INSERT INTO roster_membership (team_id, player_id, role, start_date, end_date)
         VALUES (@teamId, @playerId, @role, @startDate, @endDate)
         ON CONFLICT(team_id, player_id, start_date) DO UPDATE SET role = excluded.role,
           end_date = excluded.end_date`,
      )
      .run(r);
  }

  upsertSeries(s: Series) {
    this.db
      .prepare(
        `INSERT INTO series (id, competition_id, stage, scheduled_at, best_of, team1_id, team2_id,
           team1_score, team2_score, status, data_mode)
         VALUES (@id, @competitionId, @stage, @scheduledAt, @bestOf, @team1Id, @team2Id,
           @team1Score, @team2Score, @status, @dataMode)
         ON CONFLICT(id) DO UPDATE SET competition_id = excluded.competition_id,
           stage = excluded.stage, scheduled_at = excluded.scheduled_at, best_of = excluded.best_of,
           team1_id = excluded.team1_id, team2_id = excluded.team2_id,
           team1_score = excluded.team1_score, team2_score = excluded.team2_score,
           status = excluded.status, data_mode = excluded.data_mode`,
      )
      .run(s);
  }

  upsertGame(g: Game) {
    this.db
      .prepare(
        `INSERT INTO game (id, series_id, ordinal, patch_version, status, blue_team_id, red_team_id,
           winner_team_id, started_at, ended_at, data_mode)
         VALUES (@id, @seriesId, @ordinal, @patchVersion, @status, @blueTeamId, @redTeamId,
           @winnerTeamId, @startedAt, @endedAt, @dataMode)
         ON CONFLICT(id) DO UPDATE SET ordinal = excluded.ordinal,
           patch_version = excluded.patch_version, status = excluded.status,
           blue_team_id = excluded.blue_team_id, red_team_id = excluded.red_team_id,
           winner_team_id = excluded.winner_team_id, started_at = excluded.started_at,
           ended_at = excluded.ended_at, data_mode = excluded.data_mode`,
      )
      .run(g);
  }

  replaceParticipants(gameId: string, participants: GameParticipant[]) {
    this.db.prepare("DELETE FROM game_participant WHERE game_id = ?").run(gameId);
    const insert = this.db.prepare(
      `INSERT INTO game_participant (game_id, player_id, team_id, role, champion_id)
       VALUES (@gameId, @playerId, @teamId, @role, @championId)`,
    );
    for (const p of participants) insert.run(p);
  }

  competitions(): Competition[] {
    return this.db.prepare("SELECT * FROM competition ORDER BY id").all().map(toCompetition);
  }
  competition(id: string): Competition | null {
    const r = this.db.prepare("SELECT * FROM competition WHERE id = ?").get(id);
    return r ? toCompetition(r) : null;
  }
  team(id: string): Team | null {
    const r = this.db.prepare("SELECT * FROM team WHERE id = ?").get(id);
    return r ? toTeam(r) : null;
  }
  teams(): Team[] {
    return this.db.prepare("SELECT * FROM team ORDER BY name").all().map(toTeam);
  }
  player(id: string): Player | null {
    const r = this.db.prepare("SELECT * FROM player WHERE id = ?").get(id);
    return r ? toPlayer(r) : null;
  }
  series(id: string): Series | null {
    const r = this.db.prepare("SELECT * FROM series WHERE id = ?").get(id);
    return r ? toSeries(r) : null;
  }
  game(id: string): Game | null {
    const r = this.db.prepare("SELECT * FROM game WHERE id = ?").get(id);
    return r ? toGame(r) : null;
  }

  /** 依時間排序的系列賽，可依賽事與狀態篩選。 */
  listSeries(filter: {
    competitionIds?: string[];
    from?: string;
    to?: string;
    finished?: boolean;
  }): SeriesView[] {
    const where: string[] = [];
    const args: Record<string, unknown> = {};
    if (filter.competitionIds?.length) {
      where.push(
        `s.competition_id IN (${filter.competitionIds.map((_, i) => `@c${i}`).join(",")})`,
      );
      filter.competitionIds.forEach((c, i) => (args[`c${i}`] = c));
    }
    if (filter.from) {
      where.push("s.scheduled_at >= @from");
      args.from = filter.from;
    }
    if (filter.to) {
      where.push("s.scheduled_at < @to");
      args.to = filter.to;
    }
    if (filter.finished !== undefined) {
      where.push(filter.finished ? "s.status = 'completed'" : "s.status != 'completed'");
    }
    const order = filter.finished ? "DESC" : "ASC";
    const rows = this.db
      .prepare(
        `SELECT s.* FROM series s ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY s.scheduled_at ${order}, s.id`,
      )
      .all(args);
    return rows.map((r) => this.view(toSeries(r)));
  }

  view(s: Series): SeriesView {
    const competition = this.competition(s.competitionId);
    if (!competition) throw new Error(`Competition ${s.competitionId} missing`);
    return {
      ...s,
      competition,
      team1: s.team1Id ? this.team(s.team1Id) : null,
      team2: s.team2Id ? this.team(s.team2Id) : null,
    };
  }

  games(seriesId: string): Game[] {
    return this.db
      .prepare("SELECT * FROM game WHERE series_id = ? ORDER BY ordinal")
      .all(seriesId)
      .map(toGame);
  }

  participants(gameId: string): Array<GameParticipant & { handle: string }> {
    return (
      this.db
        .prepare(
          `SELECT gp.*, p.handle FROM game_participant gp JOIN player p ON p.id = gp.player_id
           WHERE gp.game_id = ?`,
        )
        .all(gameId) as Array<{
        game_id: string;
        player_id: string;
        team_id: string;
        role: GameParticipant["role"];
        champion_id: string | null;
        handle: string;
      }>
    ).map((r) => ({
      gameId: r.game_id,
      playerId: r.player_id,
      teamId: r.team_id,
      role: r.role,
      championId: r.champion_id,
      handle: r.handle,
    }));
  }

  /** 指定日期的名單（含當日仍在隊者）。 */
  roster(teamId: string, onDate: string): Array<RosterEntry & { player: Player }> {
    return (
      this.db
        .prepare(
          `SELECT rm.*, p.* FROM roster_membership rm JOIN player p ON p.id = rm.player_id
           WHERE rm.team_id = ? AND rm.start_date <= ? AND (rm.end_date IS NULL OR rm.end_date >= ?)
           ORDER BY CASE rm.role WHEN 'top' THEN 1 WHEN 'jungle' THEN 2 WHEN 'mid' THEN 3
             WHEN 'bot' THEN 4 WHEN 'support' THEN 5 WHEN 'sub' THEN 6 ELSE 7 END`,
        )
        .all(teamId, onDate, onDate) as Array<Record<string, unknown>>
    ).map((r) => ({
      teamId: r.team_id as string,
      playerId: r.player_id as string,
      role: r.role as RosterEntry["role"],
      startDate: r.start_date as string,
      endDate: (r.end_date as string | null) ?? null,
      player: toPlayer({ ...r, id: r.player_id }),
    }));
  }

  rosterEntry(teamId: string, playerId: string, startDate: string): RosterEntry | null {
    const r = this.db
      .prepare(
        "SELECT * FROM roster_membership WHERE team_id = ? AND player_id = ? AND start_date = ?",
      )
      .get(teamId, playerId, startDate) as Record<string, string | null> | undefined;
    return r
      ? {
          teamId: r.team_id as string,
          playerId: r.player_id as string,
          role: r.role as RosterEntry["role"],
          startDate: r.start_date as string,
          endDate: r.end_date ?? null,
        }
      : null;
  }

  /** 隊伍參與過的所有單局（含系列賽 ID 與比賽時間），新到舊。 */
  teamGames(teamId: string): Array<Game & { scheduledAt: string }> {
    return (
      this.db
        .prepare(
          `SELECT g.*, s.scheduled_at FROM game g JOIN series s ON s.id = g.series_id
           WHERE g.blue_team_id = ? OR g.red_team_id = ?
           ORDER BY s.scheduled_at DESC, g.ordinal DESC`,
        )
        .all(teamId, teamId) as Array<Record<string, unknown>>
    ).map((r) => ({ ...toGame(r), scheduledAt: r.scheduled_at as string }));
  }

  /** 選手出賽紀錄（含英雄與勝負），新到舊。 */
  playerGames(playerId: string): Array<{
    gameId: string;
    seriesId: string;
    competitionId: string;
    ordinal: number;
    teamId: string;
    opponentId: string | null;
    role: GameParticipant["role"];
    championId: string | null;
    won: boolean | null;
    scheduledAt: string;
    startedAt: string | null;
    endedAt: string | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT gp.game_id, g.series_id, s.competition_id, g.ordinal, gp.team_id, gp.role,
             gp.champion_id, g.winner_team_id, g.status, s.scheduled_at, g.started_at, g.ended_at,
             g.blue_team_id, g.red_team_id
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           WHERE gp.player_id = ? ORDER BY s.scheduled_at DESC, g.ordinal DESC`,
        )
        .all(playerId) as Array<Record<string, string | null>>
    ).map((r) => ({
      gameId: r.game_id as string,
      seriesId: r.series_id as string,
      competitionId: r.competition_id as string,
      ordinal: Number(r.ordinal),
      teamId: r.team_id as string,
      opponentId: r.blue_team_id === r.team_id ? r.red_team_id : r.blue_team_id,
      role: r.role as GameParticipant["role"],
      championId: r.champion_id,
      won: r.status === "completed" && r.winner_team_id ? r.winner_team_id === r.team_id : null,
      scheduledAt: r.scheduled_at as string,
      startedAt: r.started_at,
      endedAt: r.ended_at,
    }));
  }

  /** 選手目前（指定日期）所屬隊伍。 */
  currentTeamOf(
    playerId: string,
    onDate: string,
  ): { team: Team; role: RosterEntry["role"] } | null {
    const r = this.db
      .prepare(
        `SELECT t.*, rm.role AS roster_role FROM roster_membership rm JOIN team t ON t.id = rm.team_id
         WHERE rm.player_id = ? AND rm.start_date <= ? AND (rm.end_date IS NULL OR rm.end_date >= ?)
         ORDER BY rm.start_date DESC LIMIT 1`,
      )
      .get(playerId, onDate, onDate) as
      (Record<string, unknown> & { roster_role: string }) | undefined;
    return r ? { team: toTeam(r), role: r.roster_role as RosterEntry["role"] } : null;
  }

  seriesOfTeam(teamId: string): SeriesView[] {
    return this.db
      .prepare("SELECT * FROM series WHERE team1_id = ? OR team2_id = ? ORDER BY scheduled_at DESC")
      .all(teamId, teamId)
      .map((r) => this.view(toSeries(r)));
  }

  /** 搜尋隊伍（名稱、縮寫、別名，包含中文別名）。 */
  searchTeams(query: string): Team[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return this.teams().filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.aliases.some((a) => a.toLowerCase().includes(q)),
    );
  }
}
