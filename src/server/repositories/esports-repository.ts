import type Database from "better-sqlite3";
import {
  PARTICIPANT_STAT_KEYS,
  type Competition,
  type Game,
  type GameParticipant,
  type ParticipantStats,
  type Player,
  type RosterEntry,
  type Series,
  type SeriesView,
  type Team,
  type TeamGameStats,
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
      `INSERT INTO game_participant (game_id, player_id, team_id, role, champion_id,
         kills, deaths, assists, cs, gold, damage, vision_score, gold_diff_15, cs_diff_15, xp_diff_15)
       VALUES (@gameId, @playerId, @teamId, @role, @championId,
         @kills, @deaths, @assists, @cs, @gold, @damage, @visionScore, @goldDiff15, @csDiff15, @xpDiff15)`,
    );
    for (const p of participants) {
      const stats = Object.fromEntries(PARTICIPANT_STAT_KEYS.map((k) => [k, p.stats?.[k] ?? null]));
      insert.run({
        gameId: p.gameId,
        playerId: p.playerId,
        teamId: p.teamId,
        role: p.role,
        championId: p.championId,
        ...stats,
      });
    }
  }

  /** 取代單局的隊伍賽後數據。 */
  replaceTeamStats(gameId: string, stats: TeamGameStats[]) {
    this.db.prepare("DELETE FROM game_team_stat WHERE game_id = ?").run(gameId);
    const insert = this.db.prepare(
      `INSERT INTO game_team_stat (game_id, team_id, kills, towers, inhibitors, dragons, barons,
         heralds, grubs, gold, gold_diff_15, first_blood, first_dragon, first_herald, first_baron,
         first_tower, bans_json)
       VALUES (@gameId, @teamId, @kills, @towers, @inhibitors, @dragons, @barons, @heralds, @grubs,
         @gold, @goldDiff15, @firstBlood, @firstDragon, @firstHerald, @firstBaron, @firstTower,
         @bansJson)`,
    );
    const bit = (v: boolean | null) => (v === null ? null : v ? 1 : 0);
    for (const { bans, ...t } of stats) {
      insert.run({
        ...t,
        gameId,
        firstBlood: bit(t.firstBlood),
        firstDragon: bit(t.firstDragon),
        firstHerald: bit(t.firstHerald),
        firstBaron: bit(t.firstBaron),
        firstTower: bit(t.firstTower),
        bansJson: JSON.stringify(bans),
      });
    }
  }

  teamStats(gameId: string): TeamGameStats[] {
    return this.db
      .prepare("SELECT * FROM game_team_stat WHERE game_id = ?")
      .all(gameId)
      .map((r) => toTeamStats(r as Record<string, unknown>));
  }

  /** 隊伍所有有賽後數據的單局（含對手同局數據）。 */
  teamStatHistory(teamId: string): Array<{ own: TeamGameStats; opponent: TeamGameStats | null }> {
    const rows = this.db
      .prepare(
        `SELECT own.*, opp.team_id AS o_team_id, opp.kills AS o_kills, opp.gold AS o_gold
         FROM game_team_stat own
         LEFT JOIN game_team_stat opp ON opp.game_id = own.game_id AND opp.team_id != own.team_id
         WHERE own.team_id = ?`,
      )
      .all(teamId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      own: toTeamStats(r),
      opponent: r.o_team_id
        ? ({
            ...toTeamStats({}),
            gameId: r.game_id as string,
            teamId: r.o_team_id as string,
            kills: (r.o_kills as number | null) ?? null,
            gold: (r.o_gold as number | null) ?? null,
          } satisfies TeamGameStats)
        : null,
    }));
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
        .all(gameId) as Array<
        {
          game_id: string;
          player_id: string;
          team_id: string;
          role: GameParticipant["role"];
          champion_id: string | null;
          handle: string;
        } & Record<string, unknown>
      >
    ).map((r) => ({
      gameId: r.game_id,
      playerId: r.player_id,
      teamId: r.team_id,
      role: r.role,
      championId: r.champion_id,
      handle: r.handle,
      stats: toParticipantStats(r),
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
    stats: ParticipantStats | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT gp.game_id, g.series_id, s.competition_id, g.ordinal, gp.team_id, gp.role,
             gp.champion_id, g.winner_team_id, g.status, s.scheduled_at, g.started_at, g.ended_at,
             g.blue_team_id, g.red_team_id, gp.kills, gp.deaths, gp.assists, gp.cs, gp.gold,
             gp.damage, gp.vision_score, gp.gold_diff_15, gp.cs_diff_15, gp.xp_diff_15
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
      stats: toParticipantStats(r),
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

  /** 賽事有比賽的年份（依排定時間的 UTC 年份），新到舊。 */
  competitionYears(competitionId: string): number[] {
    return (
      this.db
        .prepare(
          `SELECT DISTINCT CAST(substr(scheduled_at, 1, 4) AS INTEGER) AS y FROM series
           WHERE competition_id = ? ORDER BY y DESC`,
        )
        .all(competitionId) as Array<{ y: number }>
    ).map((r) => r.y);
  }

  /** 賽事（指定期間）已結束單局的選手列，含賽後數據。 */
  competitionPlayerRows(
    competitionId: string,
    from: string,
    to: string,
  ): Array<{
    gameId: string;
    playerId: string;
    handle: string;
    teamId: string;
    role: GameParticipant["role"];
    championId: string | null;
    won: boolean | null;
    minutes: number | null;
    stats: ParticipantStats | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT gp.*, p.handle, g.winner_team_id, g.started_at, g.ended_at
           FROM game_participant gp
           JOIN game g ON g.id = gp.game_id
           JOIN series s ON s.id = g.series_id
           JOIN player p ON p.id = gp.player_id
           WHERE s.competition_id = ? AND g.status = 'completed'
             AND s.scheduled_at >= ? AND s.scheduled_at < ?`,
        )
        .all(competitionId, from, to) as Array<Record<string, unknown>>
    ).map((r) => ({
      gameId: r.game_id as string,
      playerId: r.player_id as string,
      handle: r.handle as string,
      teamId: r.team_id as string,
      role: r.role as GameParticipant["role"],
      championId: (r.champion_id as string | null) ?? null,
      won: r.winner_team_id ? r.winner_team_id === r.team_id : null,
      minutes: minutesBetween(r.started_at as string | null, r.ended_at as string | null),
      stats: toParticipantStats(r),
    }));
  }

  /** 賽事（指定期間）已結束單局的雙方列，含隊伍賽後數據（沒有時 stats 為 null）。 */
  competitionTeamRows(
    competitionId: string,
    from: string,
    to: string,
  ): Array<{
    gameId: string;
    teamId: string;
    won: boolean | null;
    minutes: number | null;
    stats: TeamGameStats | null;
  }> {
    const games = this.db
      .prepare(
        `SELECT g.id, g.blue_team_id, g.red_team_id, g.winner_team_id, g.started_at, g.ended_at
         FROM game g JOIN series s ON s.id = g.series_id
         WHERE s.competition_id = ? AND g.status = 'completed'
           AND s.scheduled_at >= ? AND s.scheduled_at < ?`,
      )
      .all(competitionId, from, to) as Array<Record<string, string | null>>;
    const statOf = this.db.prepare(
      "SELECT * FROM game_team_stat WHERE game_id = ? AND team_id = ?",
    );
    return games.flatMap((g) =>
      [g.blue_team_id, g.red_team_id]
        .filter((t): t is string => !!t)
        .map((teamId) => {
          const row = statOf.get(g.id, teamId) as Record<string, unknown> | undefined;
          return {
            gameId: g.id as string,
            teamId,
            won: g.winner_team_id ? g.winner_team_id === teamId : null,
            minutes: minutesBetween(g.started_at, g.ended_at),
            stats: row ? toTeamStats(row) : null,
          };
        }),
    );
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

const STAT_COLUMNS: Record<(typeof PARTICIPANT_STAT_KEYS)[number], string> = {
  kills: "kills",
  deaths: "deaths",
  assists: "assists",
  cs: "cs",
  gold: "gold",
  damage: "damage",
  visionScore: "vision_score",
  goldDiff15: "gold_diff_15",
  csDiff15: "cs_diff_15",
  xpDiff15: "xp_diff_15",
};

/** 全部欄位皆為 NULL 時回傳 null（代表沒有賽後統計）。 */
function toParticipantStats(r: Record<string, unknown>): ParticipantStats | null {
  const entries = PARTICIPANT_STAT_KEYS.map((k) => {
    const v = r[STAT_COLUMNS[k]];
    return [k, v === null || v === undefined ? null : Number(v)] as const;
  });
  if (entries.every(([, v]) => v === null)) return null;
  return Object.fromEntries(entries) as unknown as ParticipantStats;
}

function toTeamStats(r: Record<string, unknown>): TeamGameStats {
  const n = (k: string) => (r[k] === null || r[k] === undefined ? null : Number(r[k]));
  const b = (k: string) => (r[k] === null || r[k] === undefined ? null : r[k] === 1);
  return {
    gameId: (r.game_id as string) ?? "",
    teamId: (r.team_id as string) ?? "",
    kills: n("kills"),
    towers: n("towers"),
    inhibitors: n("inhibitors"),
    dragons: n("dragons"),
    barons: n("barons"),
    heralds: n("heralds"),
    grubs: n("grubs"),
    gold: n("gold"),
    goldDiff15: n("gold_diff_15"),
    firstBlood: b("first_blood"),
    firstDragon: b("first_dragon"),
    firstHerald: b("first_herald"),
    firstBaron: b("first_baron"),
    firstTower: b("first_tower"),
    bans: r.bans_json ? (JSON.parse(r.bans_json as string) as string[]) : [],
  };
}

function minutesBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const m = (Date.parse(end) - Date.parse(start)) / 60000;
  return Number.isFinite(m) && m > 0 ? m : null;
}
