import type Database from "better-sqlite3";
import type { InternationalSeries } from "@/lib/domain/pro-soloq";

/** 職業選手個人單排帳號與對局的讀寫（ADR-181）。 */
export interface ProSoloqAccountRow {
  puuid: string;
  gameName: string;
  tagline: string;
  platform: string;
  playerName: string;
  teamName: string;
  playerId: string | null;
  teamId: string | null;
  gprTeamId: string | null;
  leagueSlug: string | null;
  position: string | null;
  tier: string | null;
  division: string | null;
  lp: number | null;
  wins: number | null;
  losses: number | null;
  listedAt: string;
  rankFetchedAt: string | null;
}

export interface ProSoloqGameRow {
  matchId: string;
  puuid: string;
  platform: string;
  gameStart: string;
  championId: string;
  win: boolean;
}

/** 每日戰況用的對局明細（ADR-218）；新欄位在舊資料為 null。 */
export interface ProSoloqGameDetail extends ProSoloqGameRow {
  position: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  opponentChampionId: string | null;
  keystone: number | null;
  subStyle: number | null;
  goldDiff15: number | null;
}

export interface RosterPlayer {
  id: string;
  handle: string;
  aliases: string[];
  role: string;
}

export class ProSoloqRepository {
  constructor(private readonly db: Database.Database) {}

  /** 某隊從 since 起有出賽的選手（用來核對 OP.GG 名單是否過時）；角色取出賽最多的位置。 */
  roster(teamId: string, since: string): RosterPlayer[] {
    const rows = this.db
      .prepare(
        `SELECT p.id, p.handle, p.aliases_json AS aliases, gp.role, COUNT(*) AS n
         FROM game_participant gp
         JOIN game g ON g.id = gp.game_id
         JOIN series s ON s.id = g.series_id
         JOIN player p ON p.id = gp.player_id
         WHERE gp.team_id = ? AND s.scheduled_at >= ?
         GROUP BY p.id, gp.role
         ORDER BY n DESC`,
      )
      .all(teamId, since) as Array<{ id: string; handle: string; aliases: string; role: string }>;
    const out = new Map<string, RosterPlayer>();
    for (const r of rows) {
      if (out.has(r.id)) continue;
      let aliases: string[] = [];
      try {
        aliases = JSON.parse(r.aliases) as string[];
      } catch {
        aliases = [];
      }
      out.set(r.id, { id: r.id, handle: r.handle, aliases, role: r.role });
    }
    return [...out.values()];
  }

  /** 已解析過的 Riot ID → puuid（省下 account-v1 請求）。 */
  puuidOf(gameName: string, tagline: string, platform: string): string | null {
    const row = this.db
      .prepare(
        `SELECT puuid FROM pro_soloq_account
         WHERE lower(game_name) = lower(?) AND lower(tagline) = lower(?) AND platform = ?`,
      )
      .get(gameName, tagline, platform) as { puuid: string } | undefined;
    return row?.puuid ?? null;
  }

  upsertAccount(
    a: Omit<ProSoloqAccountRow, "tier" | "division" | "lp" | "wins" | "losses" | "rankFetchedAt">,
    source: string,
  ) {
    this.db
      .prepare(
        `INSERT INTO pro_soloq_account (puuid, game_name, tagline, platform, player_name, team_name,
           player_id, team_id, gpr_team_id, league_slug, position, source, listed_at)
         VALUES (@puuid, @gameName, @tagline, @platform, @playerName, @teamName, @playerId, @teamId,
           @gprTeamId, @leagueSlug, @position, @source, @listedAt)
         ON CONFLICT(puuid) DO UPDATE SET game_name = excluded.game_name, tagline = excluded.tagline,
           platform = excluded.platform, player_name = excluded.player_name,
           team_name = excluded.team_name, player_id = excluded.player_id, team_id = excluded.team_id,
           gpr_team_id = excluded.gpr_team_id, league_slug = excluded.league_slug,
           position = excluded.position, source = excluded.source, listed_at = excluded.listed_at`,
      )
      .run({ ...a, source });
  }

  /**
   * 換掉帳號的 PUUID（ADR-365）：Riot 的加密 ID 綁定申請的應用程式，換成另一個應用程式的金鑰後，
   * 舊 PUUID 查詢會回 400「Exception decrypting」。帳號與已存的對局一起改成新 ID（同一個交易，外鍵延後檢查）；
   * 新 ID 已存在時（同一帳號被重複列入）保留新的那筆、刪掉舊的。
   */
  renamePuuid(oldPuuid: string, newPuuid: string) {
    if (oldPuuid === newPuuid) return;
    this.db.transaction(() => {
      this.db.pragma("defer_foreign_keys = ON");
      this.db
        .prepare("UPDATE OR IGNORE pro_soloq_game SET puuid = ? WHERE puuid = ?")
        .run(newPuuid, oldPuuid);
      this.db.prepare("DELETE FROM pro_soloq_game WHERE puuid = ?").run(oldPuuid);
      const exists = this.db
        .prepare("SELECT 1 FROM pro_soloq_account WHERE puuid = ?")
        .get(newPuuid);
      if (exists) this.db.prepare("DELETE FROM pro_soloq_account WHERE puuid = ?").run(oldPuuid);
      else
        this.db
          .prepare("UPDATE pro_soloq_account SET puuid = ? WHERE puuid = ?")
          .run(newPuuid, oldPuuid);
    })();
  }

  updateRank(
    puuid: string,
    r: { tier: string; division: string | null; lp: number; wins: number; losses: number } | null,
    fetchedAt: string,
  ) {
    this.db
      .prepare(
        `UPDATE pro_soloq_account SET tier = ?, division = ?, lp = ?, wins = ?, losses = ?,
           rank_fetched_at = ? WHERE puuid = ?`,
      )
      .run(
        r?.tier ?? null,
        r?.division ?? null,
        r?.lp ?? null,
        r?.wins ?? null,
        r?.losses ?? null,
        fetchedAt,
        puuid,
      );
  }

  hasGame(matchId: string, puuid: string): boolean {
    return !!this.db
      .prepare("SELECT 1 FROM pro_soloq_game WHERE match_id = ? AND puuid = ?")
      .get(matchId, puuid);
  }

  saveGame(g: {
    matchId: string;
    puuid: string;
    platform: string;
    gameStart: string;
    durationS: number | null;
    championId: string;
    position: string | null;
    win: boolean;
    kills: number | null;
    deaths: number | null;
    assists: number | null;
    fetchedAt: string;
    opponentChampionId?: string | null;
    keystone?: number | null;
    subStyle?: number | null;
    goldDiff15?: number | null;
  }) {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO pro_soloq_game (match_id, puuid, platform, game_start, duration_s,
           champion_id, position, win, kills, deaths, assists, fetched_at,
           opponent_champion_id, keystone, sub_style, gold_diff_15)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        g.matchId,
        g.puuid,
        g.platform,
        g.gameStart,
        g.durationS,
        g.championId,
        g.position,
        g.win ? 1 : 0,
        g.kills,
        g.deaths,
        g.assists,
        g.fetchedAt,
        g.opponentChampionId ?? null,
        g.keystone ?? null,
        g.subStyle ?? null,
        g.goldDiff15 ?? null,
      );
  }

  /** 最近一次同步列出的帳號（listed_at ≥ since）；不在最新清單的舊帳號不顯示。 */
  accounts(since: string): ProSoloqAccountRow[] {
    return this.db
      .prepare(
        `SELECT puuid, game_name AS gameName, tagline, platform, player_name AS playerName,
           team_name AS teamName, player_id AS playerId, team_id AS teamId, gpr_team_id AS gprTeamId,
           league_slug AS leagueSlug, position, tier, division, lp, wins, losses,
           listed_at AS listedAt, rank_fetched_at AS rankFetchedAt
         FROM pro_soloq_account WHERE listed_at >= ?`,
      )
      .all(since) as ProSoloqAccountRow[];
  }

  latestListedAt(): string | null {
    const row = this.db.prepare("SELECT MAX(listed_at) AS t FROM pro_soloq_account").get() as {
      t: string | null;
    };
    return row.t;
  }

  /**
   * 最後一次「完整跑完」的名單時間（使用者 2026-11-10，ADR-364）：同步逐一寫入帳號，中途失敗時
   * 只有前面幾個帳號拿到新的 listed_at；頁面若取最新時間戳，整份名單會只剩那幾個人。
   * 同步開始時間就是該批的 listed_at，所以取最後一次成功的 pro-soloq 同步；之後失敗的同步已更新的帳號
   * 時間戳更新，`accounts(since)` 仍會列入。從沒成功過時退回最新時間戳。
   */
  latestCompleteListedAt(): string | null {
    const row = this.db
      .prepare(
        `SELECT MAX(started_at) AS t FROM sync_run
         WHERE resource = 'pro-soloq' AND status = 'succeeded'`,
      )
      .get() as { t: string | null } | undefined;
    return row?.t ?? this.latestListedAt();
  }

  /** 國際賽的系列賽（判斷賽事期間與參賽隊伍，ADR-184）。 */
  internationalSeries(since: string): InternationalSeries[] {
    return (
      this.db
        .prepare(
          `SELECT c.id AS competitionId, c.name, c.code, s.scheduled_at AS scheduledAt,
             s.team1_id AS team1, s.team2_id AS team2
           FROM series s JOIN competition c ON c.id = s.competition_id
           WHERE c.kind = 'international' AND s.status != 'cancelled' AND s.scheduled_at >= ?`,
        )
        .all(since) as Array<
        Omit<InternationalSeries, "teamIds"> & { team1: string | null; team2: string | null }
      >
    ).map(({ team1, team2, ...r }) => ({ ...r, teamIds: [team1, team2] }));
  }

  /** 每日戰況：期間內的對局明細（含 KDA、對位、符文、GD@15）。 */
  gameDetails(since: string): ProSoloqGameDetail[] {
    return (
      this.db
        .prepare(
          `SELECT match_id AS matchId, puuid, platform, game_start AS gameStart, champion_id AS championId,
             win, position, kills, deaths, assists, opponent_champion_id AS opponentChampionId,
             keystone, sub_style AS subStyle, gold_diff_15 AS goldDiff15
           FROM pro_soloq_game WHERE game_start >= ? ORDER BY game_start DESC`,
        )
        .all(since) as Array<Omit<ProSoloqGameDetail, "win"> & { win: number }>
    ).map((g) => ({ ...g, win: g.win === 1 }));
  }

  games(since: string): ProSoloqGameRow[] {
    return (
      this.db
        .prepare(
          `SELECT match_id AS matchId, puuid, platform, game_start AS gameStart, champion_id AS championId, win
           FROM pro_soloq_game WHERE game_start >= ? ORDER BY game_start DESC`,
        )
        .all(since) as Array<Omit<ProSoloqGameRow, "win"> & { win: number }>
    ).map((g) => ({ ...g, win: g.win === 1 }));
  }
}
