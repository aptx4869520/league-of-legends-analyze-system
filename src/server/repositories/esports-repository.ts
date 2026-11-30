import { showEventOf } from "@/server/services/esports/show-events";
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
import { NO_STATS_COMPETITION_IDS } from "@/lib/config/competitions";

/** 不算統計的賽事（盃賽、表演賽）：隊伍戰績、近況查詢預設排除。 */
const CUP_IDS: readonly string[] = NO_STATS_COMPETITION_IDS;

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
/** 只有 enrich:oracles 會寫入的選手欄位：重新匯入時保留。 */
const ENRICH_ONLY_PARTICIPANT = [
  "gold_diff_10",
  "gold_diff_25",
  "kills_10",
  "deaths_10",
  "assists_10",
  "first_blood_kill",
  "first_blood_assist",
  "first_blood_victim",
] as const;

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

  /**
   * 寫入名單。同隊同選手同位置已有未結束的紀錄時不另建一筆（每個賽事匯入都會以該賽事首次出場日
   * 建立名單，2026-11-03 實測 T1 每人 4 筆）；新的開始日較早時改把既有紀錄提前。
   */
  upsertRosterEntry(r: RosterEntry) {
    if (r.endDate === null) {
      const open = this.db
        .prepare(
          `SELECT start_date FROM roster_membership
           WHERE team_id = ? AND player_id = ? AND role = ? AND end_date IS NULL AND start_date <> ?
           ORDER BY start_date LIMIT 1`,
        )
        .get(r.teamId, r.playerId, r.role, r.startDate) as { start_date: string } | undefined;
      if (open) {
        if (r.startDate < open.start_date)
          this.db
            .prepare(
              `UPDATE roster_membership SET start_date = ?
               WHERE team_id = ? AND player_id = ? AND start_date = ?`,
            )
            .run(r.startDate, r.teamId, r.playerId, open.start_date);
        return;
      }
    }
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

  /** 刪除一局（只給「放棄還沒記錄的手動局」用；相關列以外鍵 CASCADE 一起刪）。 */
  deleteGame(gameId: string) {
    this.db.prepare("DELETE FROM game WHERE id = ?").run(gameId);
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

  /**
   * 取代單局的出場選手。15 分鐘差距只有 Oracle's Elixir 有：重新匯入（Leaguepedia）時來源是空值就保留舊值，
   * 否則每日匯入會把 enrich:oracles 補上的資料清掉（ADR-104）。
   */
  replaceParticipants(gameId: string, participants: GameParticipant[]) {
    const previous = new Map(
      (
        this.db
          .prepare(
            `SELECT player_id, gold_diff_15, cs_diff_15, xp_diff_15, dtpm, ${ENRICH_ONLY_PARTICIPANT.join(", ")}
             FROM game_participant WHERE game_id = ?`,
          )
          .all(gameId) as Array<
          {
            player_id: string;
            gold_diff_15: number | null;
            cs_diff_15: number | null;
            xp_diff_15: number | null;
            dtpm: number | null;
          } & Record<(typeof ENRICH_ONLY_PARTICIPANT)[number], number | null>
        >
      ).map((r) => [r.player_id, r]),
    );
    this.db.prepare("DELETE FROM game_participant WHERE game_id = ?").run(gameId);
    const insert = this.db.prepare(
      `INSERT INTO game_participant (game_id, player_id, team_id, role, champion_id,
         kills, deaths, assists, cs, gold, damage, vision_score, gold_diff_15, cs_diff_15, xp_diff_15,
         dtpm, items_json, spells_json, ${ENRICH_ONLY_PARTICIPANT.join(", ")})
       VALUES (@gameId, @playerId, @teamId, @role, @championId,
         @kills, @deaths, @assists, @cs, @gold, @damage, @visionScore, @goldDiff15, @csDiff15, @xpDiff15,
         @dtpm, @itemsJson, @spellsJson, ${ENRICH_ONLY_PARTICIPANT.map((c) => `@${c}`).join(", ")})`,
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
        goldDiff15: p.stats?.goldDiff15 ?? previous.get(p.playerId)?.gold_diff_15 ?? null,
        csDiff15: p.stats?.csDiff15 ?? previous.get(p.playerId)?.cs_diff_15 ?? null,
        xpDiff15: p.stats?.xpDiff15 ?? previous.get(p.playerId)?.xp_diff_15 ?? null,
        // 只有 enrich:oracles 會寫入，重新匯入時保留。
        dtpm: previous.get(p.playerId)?.dtpm ?? null,
        ...Object.fromEntries(
          ENRICH_ONLY_PARTICIPANT.map((c) => [c, previous.get(p.playerId)?.[c] ?? null]),
        ),
        itemsJson: p.items ? JSON.stringify(p.items) : null,
        spellsJson: p.spells ? JSON.stringify(p.spells) : null,
      });
    }
  }

  /** 取代單局的隊伍賽後數據；經濟差與首物件來源是空值時保留舊值（理由同 replaceParticipants）。 */
  replaceTeamStats(gameId: string, stats: TeamGameStats[]) {
    const previous = new Map(
      (
        this.db
          .prepare(
            `SELECT team_id, gold_diff_15, gold_diff_10, gold_diff_25, first_blood, first_dragon, first_herald, first_baron, first_tower
             FROM game_team_stat WHERE game_id = ?`,
          )
          .all(gameId) as Array<{
          team_id: string;
          gold_diff_15: number | null;
          gold_diff_10: number | null;
          gold_diff_25: number | null;
          first_blood: number | null;
          first_dragon: number | null;
          first_herald: number | null;
          first_baron: number | null;
          first_tower: number | null;
        }>
      ).map((r) => [r.team_id, r]),
    );
    this.db.prepare("DELETE FROM game_team_stat WHERE game_id = ?").run(gameId);
    const insert = this.db.prepare(
      `INSERT INTO game_team_stat (game_id, team_id, kills, towers, inhibitors, dragons, barons,
         heralds, grubs, gold, gold_diff_15, first_blood, first_dragon, first_herald, first_baron,
         first_tower, bans_json, gold_diff_10, gold_diff_25)
       VALUES (@gameId, @teamId, @kills, @towers, @inhibitors, @dragons, @barons, @heralds, @grubs,
         @gold, @goldDiff15, @firstBlood, @firstDragon, @firstHerald, @firstBaron, @firstTower,
         @bansJson, @goldDiff10, @goldDiff25)`,
    );
    const bit = (v: boolean | null) => (v === null ? null : v ? 1 : 0);
    for (const { bans, ...t } of stats) {
      const old = previous.get(t.teamId);
      insert.run({
        ...t,
        gameId,
        goldDiff15: t.goldDiff15 ?? old?.gold_diff_15 ?? null,
        goldDiff10: old?.gold_diff_10 ?? null,
        goldDiff25: old?.gold_diff_25 ?? null,
        firstBlood: bit(t.firstBlood) ?? old?.first_blood ?? null,
        firstDragon: bit(t.firstDragon) ?? old?.first_dragon ?? null,
        firstHerald: bit(t.firstHerald) ?? old?.first_herald ?? null,
        firstBaron: bit(t.firstBaron) ?? old?.first_baron ?? null,
        firstTower: bit(t.firstTower) ?? old?.first_tower ?? null,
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
  /** 每位選手最後一場已匯入對局的隊伍、位置、時間與總出場局數（選手列表用）。 */
  playerLastAppearances(): Array<{
    player: Player;
    teamId: string;
    role: string;
    lastAt: string;
    games: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT p.*, x.team_id, x.role AS last_role, x.last_at, x.games FROM (
           SELECT gp.player_id, gp.team_id, gp.role, s.scheduled_at AS last_at,
                  COUNT(*) OVER (PARTITION BY gp.player_id) AS games,
                  ROW_NUMBER() OVER (PARTITION BY gp.player_id ORDER BY s.scheduled_at DESC) AS rn
           FROM game_participant gp
           JOIN game g ON g.id = gp.game_id
           JOIN series s ON s.id = g.series_id
         ) x JOIN player p ON p.id = x.player_id
         WHERE x.rn = 1`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      player: toPlayer(r),
      teamId: r.team_id as string,
      role: r.last_role as string,
      lastAt: r.last_at as string,
      games: r.games as number,
    }));
  }
  /** 某隊在某來源的外部 ID（例如 Leaguepedia 的 `lp:team:隊伍頁`）。 */
  teamExternalIds(teamId: string, providerId: string): string[] {
    return (
      this.db
        .prepare(
          "SELECT external_id FROM external_identity WHERE entity_type = 'team' AND provider_id = ? AND internal_id = ?",
        )
        .all(providerId, teamId) as Array<{ external_id: string }>
    ).map((r) => r.external_id);
  }
  /** 每支隊伍在各賽事的最後一場系列賽時間（隊伍頁依賽區分組用）。 */
  teamCompetitionLastSeen(): Array<{ teamId: string; competitionId: string; lastAt: string }> {
    return this.db
      .prepare(
        `SELECT teamId, competition_id AS competitionId, MAX(scheduled_at) AS lastAt FROM (
           SELECT team1_id AS teamId, competition_id, scheduled_at FROM series WHERE team1_id IS NOT NULL
           UNION ALL
           SELECT team2_id AS teamId, competition_id, scheduled_at FROM series WHERE team2_id IS NOT NULL
         ) GROUP BY teamId, competition_id`,
      )
      .all() as Array<{ teamId: string; competitionId: string; lastAt: string }>;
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
      ...eventOf(s),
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
      spells: typeof r.spells_json === "string" ? (JSON.parse(r.spells_json) as string[]) : null,
      dtpm: r.dtpm === null || r.dtpm === undefined ? null : Number(r.dtpm),
      firstBlood:
        r.first_blood_kill === null || r.first_blood_kill === undefined
          ? null
          : r.first_blood_kill === 1
            ? ("kill" as const)
            : r.first_blood_assist === 1
              ? ("assist" as const)
              : r.first_blood_victim === 1
                ? ("victim" as const)
                : ("none" as const),
    }));
  }

  /** 指定日期的名單（含當日仍在隊者）。 */
  roster(teamId: string, onDate: string): Array<RosterEntry & { player: Player }> {
    return (
      (
        this.db
          .prepare(
            `SELECT rm.*, p.* FROM roster_membership rm JOIN player p ON p.id = rm.player_id
           WHERE rm.team_id = ? AND rm.start_date <= ? AND (rm.end_date IS NULL OR rm.end_date >= ?)
           ORDER BY CASE rm.role WHEN 'top' THEN 1 WHEN 'jungle' THEN 2 WHEN 'mid' THEN 3
             WHEN 'bot' THEN 4 WHEN 'support' THEN 5 WHEN 'sub' THEN 6 ELSE 7 END, rm.start_date`,
          )
          .all(teamId, onDate, onDate) as Array<Record<string, unknown>>
      )
        // 同一選手同位置只留最早的一筆（舊匯入可能留下重複的未結束紀錄）。
        .filter(
          (r, i, all) =>
            all.findIndex((x) => x.player_id === r.player_id && x.role === r.role) === i,
        )
        .map((r) => ({
          teamId: r.team_id as string,
          playerId: r.player_id as string,
          role: r.role as RosterEntry["role"],
          startDate: r.start_date as string,
          endDate: (r.end_date as string | null) ?? null,
          player: toPlayer({ ...r, id: r.player_id }),
        }))
    );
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

  /**
   * 指定系列賽裡每局的上場名單與勝負（交手紀錄依目前陣容計算用，ADR-328）。
   * 只查這幾場，比逐一讀選手生涯紀錄快很多。
   */
  seriesParticipants(seriesIds: readonly string[]): Array<{
    gameId: string;
    seriesId: string;
    teamId: string;
    playerId: string;
    won: boolean | null;
  }> {
    if (seriesIds.length === 0) return [];
    const marks = seriesIds.map(() => "?").join(",");
    const rows = this.db
      .prepare(
        `SELECT gp.game_id, g.series_id, gp.team_id, gp.player_id, g.winner_team_id, g.status
         FROM game_participant gp JOIN game g ON g.id = gp.game_id
         WHERE g.series_id IN (${marks})`,
      )
      .all(...seriesIds) as Array<Record<string, string | null>>;
    return rows.map((r) => ({
      gameId: String(r.game_id),
      seriesId: String(r.series_id),
      teamId: String(r.team_id),
      playerId: String(r.player_id),
      won: r.status === "completed" && r.winner_team_id ? r.winner_team_id === r.team_id : null,
    }));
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
    /** 本隊在藍方或紅方；資料沒有時為 null。 */
    side: "blue" | "red" | null;
    bestOf: number;
    /** 系列賽階段（賽事分段用，例如 LCK 的 Rounds 1-2）。 */
    stage: string | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT gp.game_id, g.series_id, s.competition_id, s.best_of, s.stage, g.ordinal, gp.team_id, gp.role,
             gp.champion_id, g.winner_team_id, g.status, s.scheduled_at, g.started_at, g.ended_at,
             g.blue_team_id, g.red_team_id, gp.kills, gp.deaths, gp.assists, gp.cs, gp.gold,
             gp.damage, gp.vision_score, gp.gold_diff_15, gp.cs_diff_15, gp.xp_diff_15, gp.gold_diff_10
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
      side: r.blue_team_id === r.team_id ? "blue" : r.red_team_id === r.team_id ? "red" : null,
      bestOf: Number(r.best_of),
      stage: r.stage ?? null,
    }));
  }

  /** 選手每局同位置的對手（對位紀錄）：對手選手與其 K/D/A、傷害、補刀、經濟。 */
  laneOpponents(playerId: string): Array<{
    gameId: string;
    playerId: string;
    handle: string;
    teamId: string;
    stats: ParticipantStats | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT o.game_id, o.player_id, p.handle, o.team_id, o.kills, o.deaths, o.assists, o.cs,
             o.gold, o.damage, o.vision_score, o.gold_diff_15, o.cs_diff_15, o.xp_diff_15
           FROM game_participant me
           JOIN game_participant o ON o.game_id = me.game_id AND o.role = me.role AND o.team_id != me.team_id
           JOIN player p ON p.id = o.player_id
           WHERE me.player_id = ?`,
        )
        .all(playerId) as Array<Record<string, string | null>>
    ).map((r) => ({
      gameId: r.game_id as string,
      playerId: r.player_id as string,
      handle: r.handle as string,
      teamId: r.team_id as string,
      stats: toParticipantStats(r),
    }));
  }

  /** 指定賽事中每隊每局的隊伍數據與勝負（隊伍頁雷達圖的母體）。 */
  teamGameRows(competitionIds: readonly string[]): Array<{
    teamId: string;
    seriesId: string;
    competitionId: string;
    stage: string | null;
    scheduledAt: string;
    won: boolean;
    kills: number | null;
    towers: number | null;
    dragons: number | null;
    barons: number | null;
    heralds: number | null;
    grubs: number | null;
    gold: number | null;
    deaths: number | null;
    damage: number | null;
    vision: number | null;
    firstTower: boolean | null;
    firstDragon: boolean | null;
    firstBaron: boolean | null;
    champions: string[];
    /** 單局分鐘數；沒有完整起訖時間時為 null。 */
    minutes: number | null;
  }> {
    if (competitionIds.length === 0) return [];
    return (
      this.db
        .prepare(
          `SELECT t.team_id, g.series_id, s.competition_id, s.stage, s.scheduled_at, g.winner_team_id,
             t.kills, t.towers, t.dragons, t.barons, t.heralds, t.grubs, t.gold,
             t.first_tower, t.first_dragon, t.first_baron, g.started_at, g.ended_at,
             -- 有人缺值就視為整隊未知，避免少算一人的總和被拿去比較。
             CASE WHEN COUNT(p.deaths) = 5 THEN SUM(p.deaths) END AS deaths,
             CASE WHEN COUNT(p.damage) = 5 THEN SUM(p.damage) END AS damage,
             CASE WHEN COUNT(p.vision_score) = 5 THEN SUM(p.vision_score) END AS vision,
             GROUP_CONCAT(p.champion_id) AS champions
           FROM game_team_stat t JOIN game g ON g.id = t.game_id JOIN series s ON s.id = g.series_id
           LEFT JOIN game_participant p ON p.game_id = t.game_id AND p.team_id = t.team_id
           WHERE g.status = 'completed' AND g.winner_team_id IS NOT NULL
             AND s.competition_id IN (${competitionIds.map(() => "?").join(",")})
           GROUP BY t.game_id, t.team_id`,
        )
        .all(...competitionIds) as Array<Record<string, string | number | null>>
    ).map((r) => ({
      teamId: r.team_id as string,
      seriesId: r.series_id as string,
      competitionId: r.competition_id as string,
      stage: (r.stage as string | null) ?? null,
      scheduledAt: r.scheduled_at as string,
      won: r.winner_team_id === r.team_id,
      kills: r.kills as number | null,
      towers: r.towers as number | null,
      dragons: r.dragons as number | null,
      barons: r.barons as number | null,
      heralds: r.heralds as number | null,
      grubs: r.grubs as number | null,
      gold: r.gold as number | null,
      deaths: r.deaths as number | null,
      damage: r.damage as number | null,
      vision: r.vision as number | null,
      firstTower: r.first_tower === null ? null : r.first_tower === 1,
      firstDragon: r.first_dragon === null ? null : r.first_dragon === 1,
      firstBaron: r.first_baron === null ? null : r.first_baron === 1,
      champions: r.champions ? (r.champions as string).split(",") : [],
      minutes:
        r.started_at && r.ended_at
          ? (Date.parse(r.ended_at as string) - Date.parse(r.started_at as string)) / 60000
          : null,
    }));
  }

  /** 某隊所有出場紀錄（每人每局一筆），隊伍頁「完整名單」用。 */
  teamParticipants(teamId: string): Array<{
    gameId: string;
    player: Player;
    role: GameParticipant["role"];
    kills: number | null;
    deaths: number | null;
    assists: number | null;
    damage: number | null;
  }> {
    return (
      this.db
        .prepare(
          `SELECT gp.game_id, gp.role, gp.kills, gp.deaths, gp.assists, gp.damage, p.*
           FROM game_participant gp JOIN player p ON p.id = gp.player_id
           WHERE gp.team_id = ?`,
        )
        .all(teamId) as Array<Record<string, unknown>>
    ).map((r) => ({
      gameId: r.game_id as string,
      player: toPlayer(r),
      role: r.role as GameParticipant["role"],
      kills: (r.kills as number | null) ?? null,
      deaths: (r.deaths as number | null) ?? null,
      assists: (r.assists as number | null) ?? null,
      damage: (r.damage as number | null) ?? null,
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

  /**
   * 隊伍的全部系列賽（新到舊）。預設不含盃賽（KeSPA Cup 等只列賽程、不算統計，使用者 2026-11-25）：
   * 這裡的結果會拿去算戰績、對戰紀錄、近況，所以盃賽要明確傳 includeCups 才會出現。
   */
  seriesOfTeam(teamId: string, options: { includeCups?: boolean } = {}): SeriesView[] {
    const cups = options.includeCups ? [] : CUP_IDS;
    return this.db
      .prepare(
        `SELECT * FROM series WHERE (team1_id = ? OR team2_id = ?)
           AND competition_id NOT IN (${cups.map(() => "?").join(",") || "''"})
         ORDER BY scheduled_at DESC`,
      )
      .all(teamId, teamId, ...cups)
      .map((r) => this.view(toSeries(r)));
  }

  /**
   * 隊伍最近已結束的系列賽（新到舊、最多 limit 場）：只整理要用的那幾場。seriesOfTeam 會把全部歷史
   * 系列賽逐場整理（T1 上百場），排行頁每隊只要近 5 場（使用者 2026-11-23：網站很卡）。
   */
  recentCompletedSeriesOfTeam(teamId: string, limit: number, before?: string): SeriesView[] {
    return this.db
      .prepare(
        `SELECT * FROM series WHERE (team1_id = ? OR team2_id = ?) AND status = 'completed'
           AND competition_id NOT IN (${CUP_IDS.map(() => "?").join(",") || "''"})
           AND (? IS NULL OR scheduled_at < ?) ORDER BY scheduled_at DESC LIMIT ?`,
      )
      .all(teamId, teamId, ...CUP_IDS, before ?? null, before ?? null, limit)
      .map((r) => this.view(toSeries(r)));
  }

  /**
   * 指定賽事中、某日之後出賽過的選手與隊伍（轉會消息比對選手與隊伍名稱用，ADR-512）。
   */
  activeEntities(
    competitionIds: readonly string[],
    since: string,
  ): { players: Player[]; teams: Team[] } {
    const marks = competitionIds.map(() => "?").join(", ");
    const players = this.db
      .prepare(
        `SELECT DISTINCT p.* FROM player p
           JOIN game_participant gp ON gp.player_id = p.id JOIN game g ON g.id = gp.game_id
           JOIN series s ON s.id = g.series_id
          WHERE s.competition_id IN (${marks}) AND s.scheduled_at >= ?`,
      )
      .all(...competitionIds, since)
      .map(toPlayer);
    const teams = this.db
      .prepare(
        `SELECT DISTINCT t.* FROM team t JOIN series s ON s.team1_id = t.id OR s.team2_id = t.id
          WHERE s.competition_id IN (${marks}) AND s.scheduled_at >= ?`,
      )
      .all(...competitionIds, since)
      .map(toTeam);
    return { players, teams };
  }

  /** 某一年每支隊伍的出賽局數與勝場（轉會頁陣容對照的主教練勝率用，ADR-514）。 */
  teamYearRecords(year: number): Array<{ teamId: string; games: number; wins: number }> {
    return this.db
      .prepare(
        `SELECT t.id AS teamId, COUNT(*) AS games,
                SUM(CASE WHEN g.winner_team_id = t.id THEN 1 ELSE 0 END) AS wins
           FROM game g JOIN team t ON t.id IN (g.blue_team_id, g.red_team_id)
          WHERE g.status = 'completed' AND g.started_at >= ? AND g.started_at < ?
          GROUP BY t.id`,
      )
      .all(`${year}-01-01`, `${year + 1}-01-01`) as Array<{
      teamId: string;
      games: number;
      wins: number;
    }>;
  }

  /**
   * 某一年每位選手各英雄的出場數與 KDA 合計（轉會頁陣容對照的英雄池、KDA、常用英雄用，ADR-514）。
   */
  yearPlayerChampions(year: number): Array<{
    playerId: string;
    championId: string;
    games: number;
    k: number;
    d: number;
    a: number;
  }> {
    return this.db
      .prepare(
        `SELECT gp.player_id AS playerId, gp.champion_id AS championId, COUNT(*) AS games,
                COALESCE(SUM(gp.kills), 0) AS k, COALESCE(SUM(gp.deaths), 0) AS d,
                COALESCE(SUM(gp.assists), 0) AS a
           FROM game_participant gp JOIN game g ON g.id = gp.game_id
          WHERE g.started_at >= ? AND g.started_at < ? AND gp.champion_id IS NOT NULL
          GROUP BY gp.player_id, gp.champion_id`,
      )
      .all(`${year}-01-01`, `${year + 1}-01-01`) as Array<{
      playerId: string;
      championId: string;
      games: number;
      k: number;
      d: number;
      a: number;
    }>;
  }

  /**
   * 選手各年效力的隊伍（每人每隊每年一筆，含當年第一場與最後一場的日期）；轉會頁懸停卡的效力期間用，
   * 一次查完所有選手（ADR-514）。
   */
  teamSpans(): Array<{ playerId: string; teamId: string; first: string; last: string }> {
    return this.db
      .prepare(
        `SELECT gp.player_id AS playerId, gp.team_id AS teamId,
                MIN(g.started_at) AS first, MAX(g.started_at) AS last
           FROM game_participant gp JOIN game g ON g.id = gp.game_id
          WHERE g.started_at IS NOT NULL
          GROUP BY gp.player_id, gp.team_id, substr(g.started_at, 1, 4)
          ORDER BY first`,
      )
      .all() as Array<{ playerId: string; teamId: string; first: string; last: string }>;
  }

  /**
   * 選手參加過的國際賽（每人每屆一筆：賽事、年份、代表隊伍，取該屆出場最多的隊）；轉會評分的國際賽資歷用，
   * 一次查完所有選手（逐人 playerGames 約 30ms×數百人，ADR-512）。
   */
  eventParticipations(
    competitionIds: readonly string[],
  ): Array<{ playerId: string; competitionId: string; year: number; teamId: string }> {
    const marks = competitionIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT gp.player_id AS playerId, s.competition_id AS competitionId,
                CAST(substr(s.scheduled_at, 1, 4) AS INTEGER) AS year, gp.team_id AS teamId, COUNT(*) AS n
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
          WHERE s.competition_id IN (${marks}) AND gp.player_id IS NOT NULL
          GROUP BY gp.player_id, s.competition_id, year, gp.team_id
          ORDER BY n DESC`,
      )
      .all(...competitionIds) as Array<{
      playerId: string;
      competitionId: string;
      year: number;
      teamId: string;
      n: number;
    }>;
    const seen = new Set<string>();
    return rows
      .filter((r) => {
        const k = `${r.playerId}|${r.competitionId}|${r.year}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map(({ playerId, competitionId, year, teamId }) => ({
        playerId,
        competitionId,
        year,
        teamId,
      }));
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
  const stats = Object.fromEntries(entries) as unknown as ParticipantStats;
  // GD@10 只讀（enrich:oracles 寫入），查詢有選到這個欄位時才帶上。
  if ("gold_diff_10" in r)
    stats.goldDiff10 =
      r.gold_diff_10 === null || r.gold_diff_10 === undefined ? null : Number(r.gold_diff_10);
  return stats;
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

/** 表演賽附上所屬活動的名稱與 Logo（使用者 2026-11-25：賽程與系列賽頁都要顯示紅牛盃等活動名稱）。 */
function eventOf(s: Series): Pick<SeriesView, "event"> {
  if (s.competitionId !== "showmatch") return {};
  const e = showEventOf(s.id);
  return e ? { event: { slug: e.slug, name: e.name, logoId: e.logoId } } : {};
}
