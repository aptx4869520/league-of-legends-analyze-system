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
