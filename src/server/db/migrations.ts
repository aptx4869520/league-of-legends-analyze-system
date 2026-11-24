import type Database from "better-sqlite3";

export interface Migration {
  /** 遞增且不可重複使用的版本號。已套用的 migration 不得修改，只能新增。 */
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "app_meta",
    sql: `
      CREATE TABLE app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: "core_schema",
    // ARCHITECTURE.md §4。JSON 欄位以 TEXT 儲存並在 repository 邊界驗證。
    // 外部來源 ID 不作主鍵，一律經 external_identity 映射（ADR-003）。
    sql: `
      CREATE TABLE source_provider (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('official', 'third_party', 'manual', 'fixture')),
        license_status TEXT NOT NULL CHECK (license_status IN ('approved', 'review-required', 'blocked')),
        terms_url TEXT,
        checked_at TEXT
      );

      CREATE TABLE sync_run (
        id INTEGER PRIMARY KEY,
        provider_id TEXT NOT NULL REFERENCES source_provider(id),
        resource TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
        started_at TEXT NOT NULL,
        finished_at TEXT,
        items_written INTEGER,
        error TEXT
      );
      CREATE INDEX sync_run_provider_resource ON sync_run (provider_id, resource, started_at);

      CREATE TABLE observation (
        id INTEGER PRIMARY KEY,
        provider_id TEXT NOT NULL REFERENCES source_provider(id),
        sync_run_id INTEGER REFERENCES sync_run(id),
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        data_mode TEXT NOT NULL CHECK (data_mode IN ('live', 'delayed', 'manual', 'simulated', 'historical')),
        confidence TEXT NOT NULL CHECK (confidence IN ('authoritative', 'reported', 'manual', 'simulated')),
        license_status TEXT NOT NULL CHECK (license_status IN ('approved', 'review-required', 'blocked')),
        observed_at TEXT,
        fetched_at TEXT NOT NULL,
        raw_hash TEXT
      );
      CREATE INDEX observation_entity ON observation (entity_type, entity_id, fetched_at);

      CREATE TABLE external_identity (
        provider_id TEXT NOT NULL REFERENCES source_provider(id),
        entity_type TEXT NOT NULL,
        external_id TEXT NOT NULL,
        internal_id TEXT NOT NULL,
        PRIMARY KEY (provider_id, entity_type, external_id)
      );
      CREATE INDEX external_identity_internal ON external_identity (entity_type, internal_id);

      CREATE TABLE manual_edit (
        id INTEGER PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        field TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        reason TEXT NOT NULL,
        edited_at TEXT NOT NULL
      );
      CREATE INDEX manual_edit_entity ON manual_edit (entity_type, entity_id, edited_at);

      CREATE TABLE patch (
        version TEXT NOT NULL,
        locale TEXT NOT NULL,
        provider_id TEXT NOT NULL REFERENCES source_provider(id),
        content_hash TEXT NOT NULL,
        fetched_at TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
        PRIMARY KEY (version, locale)
      );
      -- 每個 locale 最多一個 active 版本。
      CREATE UNIQUE INDEX patch_one_active_per_locale ON patch (locale) WHERE is_active = 1;

      CREATE TABLE champion_version (
        champion_id TEXT NOT NULL,
        version TEXT NOT NULL,
        locale TEXT NOT NULL,
        slug TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        stats_json TEXT NOT NULL,
        spells_json TEXT NOT NULL,
        passive_json TEXT NOT NULL,
        image TEXT NOT NULL,
        PRIMARY KEY (champion_id, version, locale),
        FOREIGN KEY (version, locale) REFERENCES patch(version, locale) ON DELETE CASCADE
      );

      CREATE TABLE item_version (
        item_id TEXT NOT NULL,
        version TEXT NOT NULL,
        locale TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        plaintext TEXT NOT NULL,
        gold_json TEXT NOT NULL,
        stats_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        from_json TEXT NOT NULL,
        into_json TEXT NOT NULL,
        maps_json TEXT NOT NULL,
        image TEXT NOT NULL,
        PRIMARY KEY (item_id, version, locale),
        FOREIGN KEY (version, locale) REFERENCES patch(version, locale) ON DELETE CASCADE
      );

      CREATE TABLE competition (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('league', 'international')),
        region TEXT,
        season TEXT
      );

      CREATE TABLE team (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        aliases_json TEXT NOT NULL DEFAULT '[]',
        logo_ref TEXT
      );

      CREATE TABLE player (
        id TEXT PRIMARY KEY,
        handle TEXT NOT NULL,
        real_name TEXT,
        nationality TEXT,
        aliases_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE TABLE roster_membership (
        team_id TEXT NOT NULL REFERENCES team(id),
        player_id TEXT NOT NULL REFERENCES player(id),
        role TEXT NOT NULL CHECK (role IN ('top', 'jungle', 'mid', 'bot', 'support', 'sub', 'coach')),
        start_date TEXT NOT NULL,
        end_date TEXT,
        PRIMARY KEY (team_id, player_id, start_date)
      );

      CREATE TABLE series (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL REFERENCES competition(id),
        stage TEXT,
        scheduled_at TEXT NOT NULL,
        best_of INTEGER NOT NULL CHECK (best_of IN (1, 3, 5)),
        team1_id TEXT REFERENCES team(id),
        team2_id TEXT REFERENCES team(id),
        team1_score INTEGER,
        team2_score INTEGER,
        status TEXT NOT NULL CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
        data_mode TEXT NOT NULL CHECK (data_mode IN ('live', 'delayed', 'manual', 'simulated', 'historical'))
      );
      CREATE INDEX series_schedule ON series (scheduled_at);

      CREATE TABLE game (
        id TEXT PRIMARY KEY,
        series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
        patch_version TEXT,
        status TEXT NOT NULL CHECK (status IN ('scheduled', 'in_progress', 'completed')),
        blue_team_id TEXT REFERENCES team(id),
        red_team_id TEXT REFERENCES team(id),
        winner_team_id TEXT REFERENCES team(id),
        started_at TEXT,
        ended_at TEXT,
        data_mode TEXT NOT NULL CHECK (data_mode IN ('live', 'delayed', 'manual', 'simulated', 'historical')),
        UNIQUE (series_id, ordinal)
      );

      CREATE TABLE game_participant (
        game_id TEXT NOT NULL REFERENCES game(id) ON DELETE CASCADE,
        player_id TEXT NOT NULL REFERENCES player(id),
        team_id TEXT NOT NULL REFERENCES team(id),
        role TEXT NOT NULL CHECK (role IN ('top', 'jungle', 'mid', 'bot', 'support')),
        champion_id TEXT,
        PRIMARY KEY (game_id, player_id)
      );

      CREATE TABLE draft_action (
        game_id TEXT NOT NULL REFERENCES game(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL CHECK (seq >= 1),
        side TEXT NOT NULL CHECK (side IN ('blue', 'red')),
        type TEXT NOT NULL CHECK (type IN ('pick', 'ban')),
        champion_id TEXT,
        player_id TEXT REFERENCES player(id),
        ruleset_id TEXT NOT NULL,
        PRIMARY KEY (game_id, seq)
      );

      CREATE TABLE game_event (
        id INTEGER PRIMARY KEY,
        game_id TEXT NOT NULL REFERENCES game(id) ON DELETE CASCADE,
        client_event_id TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL,
        game_time_ms INTEGER,
        payload_json TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        provider_id TEXT NOT NULL REFERENCES source_provider(id),
        data_mode TEXT NOT NULL CHECK (data_mode IN ('live', 'delayed', 'manual', 'simulated', 'historical'))
      );
      CREATE INDEX game_event_timeline ON game_event (game_id, game_time_ms, observed_at);

      CREATE TABLE tier_list (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        filters_json TEXT NOT NULL,
        tiers_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    name: "game_event_void",
    // 復原不刪除事件，只標記作廢並保留理由（AC-04）。
    sql: `
      ALTER TABLE game_event ADD COLUMN voided_at TEXT;
      ALTER TABLE game_event ADD COLUMN void_reason TEXT;
    `,
  },
  {
    version: 4,
    name: "postgame_stats",
    // H-10 賽後統計：全部可為 NULL（來源沒有就是未知，不可補 0）。
    sql: `
      ALTER TABLE game_participant ADD COLUMN kills INTEGER;
      ALTER TABLE game_participant ADD COLUMN deaths INTEGER;
      ALTER TABLE game_participant ADD COLUMN assists INTEGER;
      ALTER TABLE game_participant ADD COLUMN cs INTEGER;
      ALTER TABLE game_participant ADD COLUMN gold INTEGER;
      ALTER TABLE game_participant ADD COLUMN damage INTEGER;
      ALTER TABLE game_participant ADD COLUMN vision_score INTEGER;
      ALTER TABLE game_participant ADD COLUMN gold_diff_15 INTEGER;
      ALTER TABLE game_participant ADD COLUMN cs_diff_15 REAL;
      ALTER TABLE game_participant ADD COLUMN xp_diff_15 INTEGER;

      CREATE TABLE game_team_stat (
        game_id TEXT NOT NULL REFERENCES game(id) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES team(id),
        kills INTEGER,
        towers INTEGER,
        inhibitors INTEGER,
        dragons INTEGER,
        barons INTEGER,
        heralds INTEGER,
        grubs INTEGER,
        gold INTEGER,
        gold_diff_15 INTEGER,
        first_blood INTEGER CHECK (first_blood IN (0, 1)),
        first_dragon INTEGER CHECK (first_dragon IN (0, 1)),
        first_herald INTEGER CHECK (first_herald IN (0, 1)),
        first_baron INTEGER CHECK (first_baron IN (0, 1)),
        first_tower INTEGER CHECK (first_tower IN (0, 1)),
        bans_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (game_id, team_id)
      );
      CREATE INDEX game_team_stat_team ON game_team_stat (team_id);
    `,
  },
  {
    version: 5,
    name: "participant_items",
    // 選手最終出裝（Data Dragon 裝備 ID 的 JSON 陣列）；NULL＝來源沒有（未知），不可補空陣列。
    sql: `
      ALTER TABLE game_participant ADD COLUMN items_json TEXT;
    `,
  },
  {
    version: 6,
    name: "soloq",
    // ADR-026 單排爬取：只存統計需要的欄位，不存 puuid／召喚師名稱等玩家識別資料。
    sql: `
      CREATE TABLE soloq_match (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        queue_id INTEGER NOT NULL,
        game_start TEXT NOT NULL,
        duration_s INTEGER,
        patch TEXT,
        bans_json TEXT NOT NULL DEFAULT '[]',
        fetched_at TEXT NOT NULL
      );
      CREATE INDEX soloq_match_start ON soloq_match (game_start);

      CREATE TABLE soloq_participant (
        match_id TEXT NOT NULL REFERENCES soloq_match(id) ON DELETE CASCADE,
        slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 9),
        team_id INTEGER NOT NULL CHECK (team_id IN (100, 200)),
        position TEXT,
        champion_id TEXT NOT NULL,
        win INTEGER NOT NULL CHECK (win IN (0, 1)),
        items_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (match_id, slot)
      );
      CREATE INDEX soloq_participant_champion ON soloq_participant (champion_id);
    `,
  },
  {
    version: 7,
    name: "soloq_details",
    // 單排細節（ADR-027）：KDA／經濟／傷害、符文、召喚師技能，以及時間軸的購買紀錄與技能加點。
    // detail_version：1＝只有基本欄位（舊爬取），2＝含細節；爬蟲會重抓 1 的對局。
    sql: `
      ALTER TABLE soloq_match ADD COLUMN detail_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE soloq_participant ADD COLUMN kills INTEGER;
      ALTER TABLE soloq_participant ADD COLUMN deaths INTEGER;
      ALTER TABLE soloq_participant ADD COLUMN assists INTEGER;
      ALTER TABLE soloq_participant ADD COLUMN gold INTEGER;
      ALTER TABLE soloq_participant ADD COLUMN damage INTEGER;
      ALTER TABLE soloq_participant ADD COLUMN runes_json TEXT;
      ALTER TABLE soloq_participant ADD COLUMN spells_json TEXT;
      ALTER TABLE soloq_participant ADD COLUMN purchases_json TEXT;
      ALTER TABLE soloq_participant ADD COLUMN skills TEXT;
    `,
  },
  {
    version: 8,
    name: "participant_spells",
    // ADR-041：選手召喚師技能（Data Dragon 數字 key 的 JSON 陣列）；NULL＝來源沒有（未知），不可補空陣列。
    sql: `
      ALTER TABLE game_participant ADD COLUMN spells_json TEXT;
    `,
  },
  {
    version: 9,
    name: "void_grubs_unknown_before_2024",
    // ADR-102：巢蟲 2024 年才有，更早的 0 是來源填的預設值，改回未知。
    sql: `
      UPDATE game_team_stat SET grubs = NULL
      WHERE grubs = 0 AND game_id IN (
        SELECT g.id FROM game g JOIN series s ON s.id = g.series_id
        WHERE s.scheduled_at < '2024'
      );
    `,
  },
  {
    version: 10,
    name: "draft_prediction",
    // ADR-109：賽前存下的 BP 勝率。開賽前本機常還沒有對局列，用賽事 ID＋局數當鍵，賽後才填 game_id。
    sql: `
      CREATE TABLE draft_prediction (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        game_number INTEGER NOT NULL,
        blue_team_id TEXT NOT NULL REFERENCES team(id),
        red_team_id TEXT NOT NULL REFERENCES team(id),
        blue_picks_json TEXT NOT NULL,
        red_picks_json TEXT NOT NULL,
        predicted_at TEXT NOT NULL,
        blue_win_probability REAL NOT NULL,
        elo_probability REAL NOT NULL,
        model_version TEXT NOT NULL,
        game_id TEXT REFERENCES game(id) ON DELETE SET NULL,
        blue_won INTEGER CHECK (blue_won IN (0, 1)),
        settled_at TEXT
      );
      CREATE INDEX draft_prediction_unsettled ON draft_prediction (game_id) WHERE game_id IS NULL;
    `,
  },
  {
    version: 11,
    name: "participant_dtpm",
    // ADR-153：每分鐘承受傷害，來源是 Oracle's Elixir（Leaguepedia 匯入沒有）。
    sql: `
      ALTER TABLE game_participant ADD COLUMN dtpm REAL;
    `,
  },
  {
    version: 12,
    name: "early_mid_game_stats",
    // ADR-170：隊伍與選手數據表要的 10、25 分鐘數值與首殺，來源是 Oracle's Elixir。
    sql: `
      ALTER TABLE game_participant ADD COLUMN gold_diff_10 INTEGER;
      ALTER TABLE game_participant ADD COLUMN gold_diff_25 INTEGER;
      ALTER TABLE game_participant ADD COLUMN kills_10 INTEGER;
      ALTER TABLE game_participant ADD COLUMN deaths_10 INTEGER;
      ALTER TABLE game_participant ADD COLUMN assists_10 INTEGER;
      ALTER TABLE game_participant ADD COLUMN first_blood_kill INTEGER;
      ALTER TABLE game_participant ADD COLUMN first_blood_assist INTEGER;
      ALTER TABLE game_participant ADD COLUMN first_blood_victim INTEGER;
      ALTER TABLE game_team_stat ADD COLUMN gold_diff_10 INTEGER;
      ALTER TABLE game_team_stat ADD COLUMN gold_diff_25 INTEGER;
    `,
  },
  {
    version: 13,
    name: "pro_soloq",
    // ADR-181：職業選手的個人單排帳號（只限 OP.GG 公開登記的職業選手，修訂 ADR-026 的資料最小化）。
    // 匿名的 soloq_match／soloq_participant 不變；職業選手的對局另存，不混進英雄統計。
    sql: `
      CREATE TABLE pro_soloq_account (
        puuid TEXT PRIMARY KEY,
        game_name TEXT NOT NULL,
        tagline TEXT NOT NULL,
        platform TEXT NOT NULL,
        player_name TEXT NOT NULL,
        team_name TEXT NOT NULL,
        -- 本機選手與隊伍（用今年出賽名單核對過的才有）；連到選手頁與顯示 Logo 用。
        player_id TEXT,
        team_id TEXT,
        gpr_team_id TEXT,
        league_slug TEXT,
        position TEXT,
        tier TEXT,
        division TEXT,
        lp INTEGER,
        wins INTEGER,
        losses INTEGER,
        source TEXT NOT NULL,
        listed_at TEXT NOT NULL,
        rank_fetched_at TEXT
      );
      CREATE INDEX pro_soloq_account_player ON pro_soloq_account (team_name, player_name);

      CREATE TABLE pro_soloq_game (
        match_id TEXT NOT NULL,
        puuid TEXT NOT NULL REFERENCES pro_soloq_account(puuid) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        game_start TEXT NOT NULL,
        duration_s INTEGER,
        champion_id TEXT NOT NULL,
        position TEXT,
        win INTEGER NOT NULL CHECK (win IN (0, 1)),
        kills INTEGER,
        deaths INTEGER,
        assists INTEGER,
        fetched_at TEXT NOT NULL,
        PRIMARY KEY (match_id, puuid)
      );
      CREATE INDEX pro_soloq_game_puuid ON pro_soloq_game (puuid, game_start);
    `,
  },
  {
    version: 14,
    name: "pro_soloq_game_detail",
    // ADR-218：排行頁每日戰況的懸停明細——對位英雄、基石與副系符文、15 分鐘對位金差。
    // 只新增欄位；舊的局為 NULL，之後同步或回補的局才有。
    sql: `
      ALTER TABLE pro_soloq_game ADD COLUMN opponent_champion_id TEXT;
      ALTER TABLE pro_soloq_game ADD COLUMN keystone INTEGER;
      ALTER TABLE pro_soloq_game ADD COLUMN sub_style INTEGER;
      ALTER TABLE pro_soloq_game ADD COLUMN gold_diff_15 INTEGER;
    `,
  },
];

const BOOKKEEPING_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );
`;

/**
 * 依序套用尚未執行的 migration；每筆在獨立交易中執行，失敗時回滾該筆。
 * 回傳本次新套用的版本號。
 */
export function migrate(
  db: Database.Database,
  migrations: readonly Migration[] = MIGRATIONS,
  now: () => Date = () => new Date(),
): number[] {
  db.exec(BOOKKEEPING_SQL);

  const applied = new Set(
    db
      .prepare("SELECT version FROM schema_migrations")
      .all()
      .map((row) => (row as { version: number }).version),
  );

  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const versions = sorted.map((m) => m.version);
  if (new Set(versions).size !== versions.length) {
    throw new Error("Duplicate migration version");
  }

  const record = db.prepare(
    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
  );
  const newlyApplied: number[] = [];

  for (const migration of sorted) {
    if (applied.has(migration.version)) continue;
    db.transaction(() => {
      db.exec(migration.sql);
      record.run(migration.version, migration.name, now().toISOString());
    })();
    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}

export function currentSchemaVersion(db: Database.Database): number {
  const row = db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get() as
    { version: number | null } | undefined;
  return row?.version ?? 0;
}
