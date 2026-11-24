/**
 * Oracle's Elixir CSV「只補欄位」（2026-11-03 使用者選定方案 A）：
 * 不新增任何隊伍、選手、系列賽或對局，只把本機已有對局（Leaguepedia 匯入）缺少的
 * 首殺／首龍／首先鋒／首巴龍／首塔旗標與 15 分鐘差距補上（ADR-104）。直接用 import:oracles 會以 OE 自己的 ID
 * 建立另一套隊伍與對局，與 Leaguepedia 資料重複。
 *
 * 比對：OE 的隊伍列（position＝team）以隊名（忽略大小寫與符號，含別名）對應本機隊伍，
 * 再找同一對藍紅方、開賽時間相差 MATCH_WINDOW_HOURS 小時內最接近的本機對局。
 * 只寫入目前為 NULL 的欄位，不覆蓋既有值。
 */
import type Database from "better-sqlite3";
import {
  POSITION_ROLE,
  STAT_COLUMNS,
  TEAM_STAT_COLUMNS,
} from "@/server/providers/oracles-elixir/adapter";
import { parseCsv } from "@/server/providers/oracles-elixir/csv";

const MATCH_WINDOW_HOURS = 6;

const FIELDS = {
  first_blood: TEAM_STAT_COLUMNS.firstBlood,
  first_dragon: TEAM_STAT_COLUMNS.firstDragon,
  first_herald: TEAM_STAT_COLUMNS.firstHerald,
  first_baron: TEAM_STAT_COLUMNS.firstBaron,
  first_tower: TEAM_STAT_COLUMNS.firstTower,
} as const;
type Field = keyof typeof FIELDS;

/** 選手單局的 15 分鐘差距；隊伍只有經濟差。 */
const PLAYER_FIELDS = {
  gold_diff_15: STAT_COLUMNS.goldDiff15,
  cs_diff_15: STAT_COLUMNS.csDiff15,
  xp_diff_15: STAT_COLUMNS.xpDiff15,
  dtpm: "damagetakenperminute",
  gold_diff_10: "golddiffat10",
  gold_diff_25: "golddiffat25",
  kills_10: "killsat10",
  deaths_10: "deathsat10",
  assists_10: "assistsat10",
  first_blood_kill: "firstbloodkill",
  first_blood_assist: "firstbloodassist",
  first_blood_victim: "firstbloodvictim",
} as const;
type PlayerField = keyof typeof PLAYER_FIELDS;
const TEAM_NUMBER_FIELDS = {
  gold_diff_15: STAT_COLUMNS.goldDiff15,
  gold_diff_10: "golddiffat10",
  gold_diff_25: "golddiffat25",
} as const;
type TeamField = Field | keyof typeof TEAM_NUMBER_FIELDS;

export interface EnrichUpdate {
  gameId: string;
  teamId: string;
  values: Partial<Record<TeamField, number>>;
}

export interface EnrichPlayerUpdate {
  gameId: string;
  teamId: string;
  playerId: string;
  values: Partial<Record<PlayerField, number>>;
}

export interface EnrichPreview {
  /** CSV 中的對局數（以 gameid 計）。 */
  oeGames: number;
  /** 對到本機對局的局數。 */
  matchedGames: number;
  /** 兩隊都認得、但找不到本機對局（多半是本機沒匯入的賽事或時段）。 */
  unmatchedGames: number;
  /** 對不到本機隊伍的 OE 隊名（依出現次數排序，前幾名）。 */
  unknownTeams: Array<{ name: string; games: number }>;
  /** 本機對局存在，但沒有隊伍數據列可補（Leaguepedia 該局沒有賽後統計）。 */
  missingStatRows: number;
  /** 實際要寫入的欄位（只含目前為 NULL 的欄位）。 */
  updates: EnrichUpdate[];
  fieldsFilled: number;
  /** 選手 15 分鐘差距（只含目前為 NULL 的欄位）。 */
  playerUpdates: EnrichPlayerUpdate[];
  playerFieldsFilled: number;
  /** 名字對不到、改用同隊同位置對應的選手列。 */
  playersMatchedByRole: number;
  /** 名字與位置都無法唯一對應、略過的選手列。 */
  playersSkipped: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const flag = (v: string | undefined): 0 | 1 | null => (v === "1" ? 1 : v === "0" ? 0 : null);
/** 空字串是「來源沒有」，不可當成 0。 */
const whole = (v: string | undefined): number | null => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

/**
 * 本機隊伍名稱解析器：名稱與別名（正規化後）→ 隊伍 ID。同名多隊時不採用該名稱，避免誤配。
 * 先比完全相同；對不到時接受唯一的
 * (1) OE 名＝冠名＋本機名（HANJIN BRION → BRION、Kiwoom DRX → DRX），
 * (2) 本機名＝OE 名＋後綴（Ninjas in Pyjamas → Ninjas in Pyjamas.CN）。
 * 不接受「OE 名＝本機名＋後綴」，否則二軍（Dplus Kia Academy）會被配給一軍。
 * 回傳的 method 標示是完全相同（exact）還是規則推定（fuzzy），供預覽列出。
 */
export function createTeamResolver(db: Database.Database) {
  const nameToTeam = new Map<string, string | null>();
  const addName = (name: string, id: string) => {
    const key = norm(name);
    if (!key) return;
    const prev = nameToTeam.get(key);
    nameToTeam.set(key, prev === undefined || prev === id ? id : null);
  };
  for (const t of db.prepare("SELECT id, name, aliases_json FROM team").all() as Array<{
    id: string;
    name: string;
    aliases_json: string;
  }>) {
    addName(t.name, t.id);
    // Leaguepedia 為區分同名隊伍會加括號說明，例如「LYON (2024 American Team)」，OE 只寫「LYON」。
    addName(t.name.replace(/\s*\(.*\)\s*$/, ""), t.id);
    for (const a of JSON.parse(t.aliases_json || "[]") as string[]) addName(a, t.id);
  }
  const resolved = new Map<string, { id: string; method: "exact" | "fuzzy" } | null>();
  return (oeName: string): { id: string; method: "exact" | "fuzzy" } | null => {
    const key = norm(oeName);
    if (resolved.has(key)) return resolved.get(key)!;
    const exact = nameToTeam.get(key);
    let hit: { id: string; method: "exact" | "fuzzy" } | null = exact
      ? { id: exact, method: "exact" }
      : null;
    if (!hit && exact === undefined && key.length >= 3) {
      const hits = new Set<string>();
      for (const [name, teamId] of nameToTeam) {
        if (!teamId || name.length < 3) continue;
        if (key.endsWith(name) || (key.length >= 4 && name.startsWith(key))) hits.add(teamId);
      }
      hit = hits.size === 1 ? { id: [...hits][0], method: "fuzzy" } : null;
    }
    resolved.set(key, hit);
    return hit;
  };
}

/** 本機對局（含藍紅方）依「藍方|紅方」分組，用來把 OE 對局對到本機對局。 */
export function createLocalGameMatcher(db: Database.Database) {
  const localGames = new Map<string, Array<{ id: string; at: number }>>();
  for (const g of db
    .prepare(
      `SELECT g.id, g.blue_team_id AS blue, g.red_team_id AS red, COALESCE(g.started_at, s.scheduled_at) AS at
       FROM game g JOIN series s ON s.id = g.series_id
       WHERE g.blue_team_id IS NOT NULL AND g.red_team_id IS NOT NULL`,
    )
    .all() as Array<{ id: string; blue: string; red: string; at: string }>) {
    const key = `${g.blue}|${g.red}`;
    localGames.set(key, [...(localGames.get(key) ?? []), { id: g.id, at: Date.parse(g.at) }]);
  }
  const used = new Set<string>();
  /** 同一對藍紅方、開賽時間相差 MATCH_WINDOW_HOURS 內最接近且尚未用過的本機對局。 */
  return (blue: string, red: string, oeDate: string): string | null => {
    // OE 的 date 為 UTC（"2026-01-14 08:15:00"）。
    const at = Date.parse(`${oeDate.replace(" ", "T")}Z`);
    const local = (localGames.get(`${blue}|${red}`) ?? [])
      .filter((c) => !used.has(c.id) && Math.abs(c.at - at) <= MATCH_WINDOW_HOURS * 3600_000)
      .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (!local) return null;
    used.add(local.id);
    return local.id;
  };
}

export function previewOracleEnrich(
  db: Database.Database,
  texts: readonly string[],
): EnrichPreview {
  const resolveName = createTeamResolver(db);
  const resolveTeam = (name: string) => resolveName(name)?.id ?? null;
  const matchLocal = createLocalGameMatcher(db);

  const statRow = db.prepare(
    `SELECT ${Object.keys(FIELDS).join(", ")}, ${Object.keys(TEAM_NUMBER_FIELDS).join(", ")} FROM game_team_stat WHERE game_id = ? AND team_id = ?`,
  );
  const participantRows = db.prepare(
    `SELECT p.player_id AS playerId, p.role, pl.handle, ${Object.keys(PLAYER_FIELDS)
      .map((f) => `p.${f}`)
      .join(", ")}
     FROM game_participant p JOIN player pl ON pl.id = p.player_id
     WHERE p.game_id = ? AND p.team_id = ?`,
  );

  // OE 的隊伍列與選手列依 gameid 分組（同一 gameid 只取一次，跨檔案重複也只算一次）。
  const oe = new Map<
    string,
    {
      date: string;
      sides: Record<string, Record<string, string>>;
      players: Record<string, Array<Record<string, string>>>;
    }
  >();
  for (const text of texts) {
    const { rows } = parseCsv(text);
    for (const r of rows) {
      if (!r.gameid || (r.side !== "Blue" && r.side !== "Red")) continue;
      const g = oe.get(r.gameid) ?? { date: r.date, sides: {}, players: { Blue: [], Red: [] } };
      if (r.position === "team") g.sides[r.side] = r;
      else g.players[r.side].push(r);
      oe.set(r.gameid, g);
    }
  }

  const unknown = new Map<string, number>();
  const updates: EnrichUpdate[] = [];
  let matchedGames = 0;
  let unmatchedGames = 0;
  let missingStatRows = 0;
  let fieldsFilled = 0;
  const playerUpdates: EnrichPlayerUpdate[] = [];
  let playerFieldsFilled = 0;
  let playersMatchedByRole = 0;
  let playersSkipped = 0;
  for (const g of oe.values()) {
    const blueRow = g.sides.Blue;
    const redRow = g.sides.Red;
    if (!blueRow || !redRow) continue;
    const blue = resolveTeam(blueRow.teamname);
    const red = resolveTeam(redRow.teamname);
    if (!blue || !red) {
      for (const [id, row] of [
        [blue, blueRow],
        [red, redRow],
      ] as const)
        if (!id) unknown.set(row.teamname, (unknown.get(row.teamname) ?? 0) + 1);
      continue;
    }
    const localId = matchLocal(blue, red, g.date);
    if (!localId) {
      unmatchedGames++;
      continue;
    }
    const local = { id: localId };
    matchedGames++;
    for (const [teamId, side] of [
      [blue, "Blue"],
      [red, "Red"],
    ] as const) {
      const locals = participantRows.all(local.id, teamId) as Array<
        { playerId: string; role: string; handle: string } & Record<PlayerField, number | null>
      >;
      for (const r of g.players[side]) {
        // 先比名字（換位或替補時位置不可靠），對不到才用同隊同位置。
        const byName = locals.filter((p) => norm(p.handle) === norm(r.playername ?? ""));
        const byRole = locals.filter((p) => p.role === POSITION_ROLE[r.position?.toLowerCase()]);
        const target =
          byName.length === 1 ? byName[0] : byRole.length === 1 ? byRole[0] : undefined;
        if (!target) {
          playersSkipped++;
          continue;
        }
        if (byName.length !== 1) playersMatchedByRole++;
        const values: EnrichPlayerUpdate["values"] = {};
        for (const [field, column] of Object.entries(PLAYER_FIELDS) as Array<
          [PlayerField, string]
        >) {
          const v = whole(r[column]);
          if (v !== null && target[field] === null) values[field] = v;
        }
        const n = Object.keys(values).length;
        if (n > 0) {
          playerUpdates.push({ gameId: local.id, teamId, playerId: target.playerId, values });
          playerFieldsFilled += n;
        }
      }
      const row = g.sides[side];
      const current = statRow.get(local.id, teamId) as Record<TeamField, number | null> | undefined;
      if (!current) {
        missingStatRows++;
        continue;
      }
      const values: EnrichUpdate["values"] = {};
      for (const [field, column] of Object.entries(FIELDS) as Array<[Field, string]>) {
        const v = flag(row[column]);
        if (v !== null && current[field] === null) values[field] = v;
      }
      for (const [field, column] of Object.entries(TEAM_NUMBER_FIELDS) as Array<
        [keyof typeof TEAM_NUMBER_FIELDS, string]
      >) {
        const v = whole(row[column]);
        if (v !== null && current[field] === null) values[field] = v;
      }
      const n = Object.keys(values).length;
      if (n > 0) {
        updates.push({ gameId: local.id, teamId, values });
        fieldsFilled += n;
      }
    }
  }
  return {
    oeGames: oe.size,
    matchedGames,
    unmatchedGames,
    unknownTeams: [...unknown]
      .map(([name, games]) => ({ name, games }))
      .sort((a, b) => b.games - a.games),
    missingStatRows,
    updates,
    fieldsFilled,
    playerUpdates,
    playerFieldsFilled,
    playersMatchedByRole,
    playersSkipped,
  };
}

/** 寫入預覽的欄位（單一交易）；回傳更新的列數（隊伍列＋選手列）。 */
export function applyOracleEnrich(db: Database.Database, preview: EnrichPreview): number {
  const run = db.transaction(() => {
    let n = 0;
    for (const u of preview.updates) {
      const cols = Object.keys(u.values) as TeamField[];
      if (cols.length === 0) continue;
      db.prepare(
        `UPDATE game_team_stat SET ${cols.map((c) => `${c} = ?`).join(", ")}
         WHERE game_id = ? AND team_id = ?`,
      ).run(...cols.map((c) => u.values[c]!), u.gameId, u.teamId);
      n++;
    }
    for (const u of preview.playerUpdates) {
      const cols = Object.keys(u.values) as PlayerField[];
      if (cols.length === 0) continue;
      db.prepare(
        `UPDATE game_participant SET ${cols.map((c) => `${c} = ?`).join(", ")}
         WHERE game_id = ? AND team_id = ? AND player_id = ?`,
      ).run(...cols.map((c) => u.values[c]!), u.gameId, u.teamId, u.playerId);
      n++;
    }
    return n;
  });
  return run();
}
