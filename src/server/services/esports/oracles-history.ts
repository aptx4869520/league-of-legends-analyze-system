/**
 * Oracle's Elixir 歷史匯入（ADR-031 方案 B，F-09c）：把本機沒有的舊年份對局匯入，隊伍與選手先對到本機既有實體。
 *
 * 1. 錨點：用與本機重疊年份的 OE 檔（2025、2026）把 OE 對局對到本機對局，
 *    得到「OE teamid／playerid → 本機隊伍／選手」。OE 的 ID 跨年份穩定，舊年份即使隊名不同也能接上。
 * 2. 沒有錨點的隊伍再用名稱（含別名、冠名規則）與人工對照檔（data/oe-team-aliases.json）對應；都對不到才新增。
 *    選手只用錨點對應（同名選手太多，名稱比對風險高），其餘新增。
 * 3. 每個賽事只匯入本機最早一場對局之前的 OE 對局，之後的時段以 Leaguepedia 為主（ADR-030），不重複。
 * 已對上的隊伍與選手不覆寫本機名稱；不新增時只寫入外部 ID 對應。
 */
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS, dbKindOf } from "@/lib/config/competitions";
import { oeLeaguesForYear } from "@/lib/config/oracles-leagues";
import {
  championResolver,
  convertOracleCsv,
  OE_PROVIDER_ID,
  normalizeName as norm,
  POSITION_ROLE,
  type OeConvertResult,
} from "@/server/providers/oracles-elixir/adapter";
import { parseCsv } from "@/server/providers/oracles-elixir/csv";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { previewImport, type ImportPreview } from "./import-service";
import { createLocalGameMatcher, createTeamResolver } from "./oracles-enrich";

type Row = Record<string, string>;

export interface OracleAnchors {
  /** OE teamid → 本機隊伍 ID。 */
  teams: Map<string, string>;
  /** OE playerid → 本機選手 ID。 */
  players: Map<string, string>;
  matchedGames: number;
}

/** 多數決：同一個 OE ID 在不同對局可能對到不同本機實體（極少見），取次數最多者。 */
function majority(votes: Map<string, Map<string, number>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, counts] of votes) {
    const best = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (best) out.set(key, best[0]);
  }
  return out;
}

const vote = (votes: Map<string, Map<string, number>>, key: string, value: string) => {
  const m = votes.get(key) ?? new Map<string, number>();
  m.set(value, (m.get(value) ?? 0) + 1);
  votes.set(key, m);
};

/** 由與本機重疊年份的 OE 檔建立錨點。 */
export function buildOracleAnchors(db: Database.Database, texts: readonly string[]): OracleAnchors {
  const resolveName = createTeamResolver(db);
  const matchLocal = createLocalGameMatcher(db);
  const participants = db.prepare(
    "SELECT player_id AS player, team_id AS team, role FROM game_participant WHERE game_id = ?",
  );
  const teamVotes = new Map<string, Map<string, number>>();
  const playerVotes = new Map<string, Map<string, number>>();
  let matchedGames = 0;

  for (const text of texts) {
    const games = new Map<string, Row[]>();
    for (const r of parseCsv(text).rows) {
      if (!r.gameid) continue;
      games.set(r.gameid, [...(games.get(r.gameid) ?? []), r]);
    }
    for (const rows of games.values()) {
      const side = (s: string) => rows.find((r) => r.position === "team" && r.side === s);
      const blueRow = side("Blue");
      const redRow = side("Red");
      if (!blueRow || !redRow) continue;
      const blue = resolveName(blueRow.teamname)?.id;
      const red = resolveName(redRow.teamname)?.id;
      if (!blue || !red) continue;
      const localId = matchLocal(blue, red, blueRow.date);
      if (!localId) continue;
      matchedGames++;
      if (blueRow.teamid) vote(teamVotes, blueRow.teamid, blue);
      if (redRow.teamid) vote(teamVotes, redRow.teamid, red);
      const local = participants.all(localId) as Array<{
        player: string;
        team: string;
        role: string;
      }>;
      for (const r of rows) {
        const role = POSITION_ROLE[r.position?.toLowerCase()];
        if (!role || !r.playerid) continue;
        const team = r.side === "Blue" ? blue : r.side === "Red" ? red : null;
        const hit = local.find((p) => p.team === team && p.role === role);
        if (hit) vote(playerVotes, r.playerid, hit.player);
      }
    }
  }
  return { teams: majority(teamVotes), players: majority(playerVotes), matchedGames };
}

/** 各賽事本機最早一場系列賽的時間；匯入只取這之前的 OE 對局。 */
export function competitionCutoffs(db: Database.Database): Map<string, string> {
  const rows = db
    .prepare("SELECT competition_id AS id, MIN(scheduled_at) AS at FROM series GROUP BY 1")
    .all() as Array<{ id: string; at: string }>;
  return new Map(rows.map((r) => [r.id, new Date(r.at).toISOString()]));
}

export interface TeamMapping {
  oeId: string;
  oeName: string;
  localId: string;
  localName: string;
  method: "linked" | "anchor" | "exact" | "fuzzy" | "manual" | "rename";
  games: number;
}

export interface OracleHistoryPreview {
  year: number;
  convert: OeConvertResult;
  preview: ImportPreview | null;
  /** 對到本機既有隊伍的 OE 隊伍。 */
  mappedTeams: TeamMapping[];
  /** 將新增的隊伍（依局數排序）。 */
  newTeams: Array<{ oeId: string; name: string; games: number; competitions: string[] }>;
  players: { mapped: number; created: number };
  /** 各賽事將匯入的局數。 */
  gamesByCompetition: Record<string, number>;
  /** 兩隊在同一局對戰卻對到同一支本機隊伍等衝突（已取消這些對應，改為新增）。 */
  conflicts: string[];
}

export function previewOracleHistory(
  db: Database.Database,
  input: {
    text: string;
    year: number;
    anchors: OracleAnchors;
    /** 人工對照：OE 隊名或 teamid → 本機隊伍 ID。 */
    manualAliases?: Record<string, string>;
    /** 依 Leaguepedia 改名紀錄找到的對應：OE 隊名 → 本機隊伍 ID（見 resolveRenames）。 */
    renames?: Record<string, string>;
    cutoffs?: Map<string, string>;
    locale?: string;
  },
): OracleHistoryPreview {
  const { headers, rows } = parseCsv(input.text);
  const cutoffs = input.cutoffs ?? competitionCutoffs(db);
  const competitionInfo: Parameters<typeof convertOracleCsv>[2]["competitionInfo"] = {};
  for (const c of SUPPORTED_COMPETITIONS)
    competitionInfo[c.id] = { name: c.name, code: c.code, kind: dbKindOf(c), region: c.region };
  const catalog = new CatalogRepository(db);
  const locale = input.locale ?? DEFAULT_LOCALE;
  const version = catalog.activePatch(locale)?.version;
  const champions = version
    ? catalog.champions(version, locale).map((c) => ({ id: c.id, slug: c.slug }))
    : [];
  const convert = convertOracleCsv(headers, rows, {
    leagues: oeLeaguesForYear(input.year),
    competitionInfo,
    resolveChampion: championResolver(champions),
    include: (competitionId, iso) => {
      const cutoff = cutoffs.get(competitionId);
      return !cutoff || Date.parse(iso) < Date.parse(cutoff);
    },
    closeRosters: true,
  });
  if (!version)
    convert.warnings.unshift(
      "尚未同步英雄資料，所有出賽英雄將留空（請先執行 npm run sync:catalog）",
    );
  const empty: OracleHistoryPreview = {
    year: input.year,
    convert,
    preview: null,
    mappedTeams: [],
    newTeams: [],
    players: { mapped: 0, created: 0 },
    gamesByCompetition: {},
    conflicts: [],
  };
  const bundle = convert.bundle;
  if (!bundle) return empty;

  // 每支 OE 隊伍的局數與賽事（預覽排序、列出用）。
  const teamGames = new Map<string, { games: number; competitions: Set<string> }>();
  const gamesByCompetition: Record<string, number> = {};
  for (const s of bundle.series) {
    gamesByCompetition[s.competition] = (gamesByCompetition[s.competition] ?? 0) + s.games.length;
    for (const t of [s.team1, s.team2]) {
      if (!t) continue;
      const e = teamGames.get(t) ?? { games: 0, competitions: new Set<string>() };
      e.games += s.games.length;
      e.competitions.add(s.competition);
      teamGames.set(t, e);
    }
  }

  const localNames = new Map(
    (db.prepare("SELECT id, name FROM team").all() as Array<{ id: string; name: string }>).map(
      (t) => [t.id, t.name],
    ),
  );
  const resolveName = createTeamResolver(db);
  const provenance = new ProvenanceRepository(db);
  const manual = input.manualAliases ?? {};
  const teamLinks = new Map<string, TeamMapping>();
  for (const t of bundle.teams) {
    const games = teamGames.get(t.externalId)?.games ?? 0;
    const viaManual = manual[t.externalId] ?? manual[t.name];
    // 前幾年匯入時已建立的對應（同一個 OE teamid）優先，名稱規則不得改配到別隊。
    const viaLink = provenance.resolveExternalId(OE_PROVIDER_ID, "team", t.externalId);
    const viaAnchor = input.anchors.teams.get(t.externalId);
    const viaName = resolveName(t.name);
    const viaRename = input.renames?.[t.name];
    const hit: [string, TeamMapping["method"]] | null =
      viaManual && localNames.has(viaManual)
        ? [viaManual, "manual"]
        : viaLink
          ? [viaLink, "linked"]
          : viaAnchor
            ? [viaAnchor, "anchor"]
            : viaName
              ? [viaName.id, viaName.method]
              : viaRename && localNames.has(viaRename)
                ? [viaRename, "rename"]
                : null;
    if (hit)
      teamLinks.set(t.externalId, {
        oeId: t.externalId,
        oeName: t.name,
        localId: hit[0],
        localName: localNames.get(hit[0]) ?? hit[0],
        method: hit[1],
        games,
      });
  }

  // 衝突：同一局的兩隊對到同一支本機隊伍（例如 2016 年的 NRG 與 CLG：CLG 依改名紀錄已接到現在的 NRG）。
  // 保留隊名與本機名稱相符者（都相符或都不符時保留局數多者），另一方改用專屬外部 ID（`#alt`）
  // 新增為獨立隊伍；往前幾年遇到同一隊時沿用同一個 ID，不改動已寫入的對應。
  const conflicts: string[] = [];
  const rekey = new Map<string, string>();
  const sameName = (m: TeamMapping) => norm(m.oeName) === norm(m.localName);
  for (const s of bundle.series) {
    const a = s.team1 ? teamLinks.get(s.team1) : undefined;
    const b = s.team2 ? teamLinks.get(s.team2) : undefined;
    if (!a || !b || a.localId !== b.localId) continue;
    const loser = sameName(a) !== sameName(b) ? (sameName(a) ? b : a) : a.games >= b.games ? b : a;
    conflicts.push(
      `${a.oeName} 與 ${b.oeName} 對戰過，卻都對到 ${a.localName}；${loser.oeName} 改為獨立隊伍`,
    );
    rekey.set(loser.oeId, `${loser.oeId}#alt`);
    teamLinks.delete(loser.oeId);
  }
  // 外部 ID 只出現在隊伍參照欄位；OE 的 ID 為 "oe:team:…" 這類不會與其他字串撞名的值，可整份替換。
  const rekeyed: typeof bundle =
    rekey.size === 0
      ? bundle
      : JSON.parse(JSON.stringify(bundle), (_k, v) =>
          typeof v === "string" && rekey.has(v) ? rekey.get(v) : v,
        );
  for (const [from, to] of rekey) {
    const games = teamGames.get(from);
    if (games) teamGames.set(to, games);
  }

  const knownLinks = new Map<string, string>();
  for (const m of teamLinks.values()) knownLinks.set(`team|${m.oeId}`, m.localId);
  let mappedPlayers = 0;
  for (const p of rekeyed.players) {
    const local = input.anchors.players.get(p.externalId);
    if (local) {
      knownLinks.set(`player|${p.externalId}`, local);
      mappedPlayers++;
    }
  }
  // 已對上的實體不放進匯入檔，避免以 OE 的舊名覆寫本機名稱。
  const filtered = {
    ...rekeyed,
    teams: rekeyed.teams.filter((t) => !teamLinks.has(t.externalId)),
    players: rekeyed.players.filter((p) => !knownLinks.has(`player|${p.externalId}`)),
  };
  // 前幾年匯入時已建立的選手也算「對到本機」，不算新增。
  const linkedBefore = (type: string, id: string) =>
    provenance.resolveExternalId(OE_PROVIDER_ID, type, id) !== null;
  const priorPlayers = filtered.players.filter((p) => linkedBefore("player", p.externalId)).length;

  return {
    ...empty,
    preview: previewImport(db, filtered, OE_PROVIDER_ID, knownLinks),
    mappedTeams: [...teamLinks.values()].sort((a, b) => b.games - a.games),
    newTeams: filtered.teams
      .filter((t) => !linkedBefore("team", t.externalId))
      .map((t) => ({
        oeId: t.externalId,
        name: t.name,
        games: teamGames.get(t.externalId)?.games ?? 0,
        competitions: [...(teamGames.get(t.externalId)?.competitions ?? [])],
      }))
      .sort((a, b) => b.games - a.games),
    players: {
      mapped: mappedPlayers + priorPlayers,
      created: filtered.players.length - priorPlayers,
    },
    gamesByCompetition,
    conflicts: [...new Set(conflicts)],
  };
}

/**
 * 依改名紀錄（舊名 → 新名，可多段）找出現在的本機隊伍。lookup 一次查一批名稱、回傳每個舊名的下一個名稱；
 * 最多追 5 段，追到本機認得的名稱就停。
 */
export async function resolveRenames(
  db: Database.Database,
  names: readonly string[],
  lookup: (names: string[]) => Promise<Map<string, string>>,
): Promise<Record<string, string>> {
  const resolveName = createTeamResolver(db);
  const out: Record<string, string> = {};
  let current = new Map(names.map((n) => [n, n]));
  for (let hop = 0; hop < 5 && current.size > 0; hop++) {
    const next = await lookup([...new Set(current.values())]);
    const pending = new Map<string, string>();
    for (const [original, name] of current) {
      const renamed = next.get(name);
      if (!renamed || renamed === name) continue;
      const hit = resolveName(renamed);
      if (hit?.method === "exact") out[original] = hit.id;
      else pending.set(original, renamed);
    }
    current = pending;
  }
  return out;
}
