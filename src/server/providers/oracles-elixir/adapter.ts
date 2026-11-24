import type { ImportBundle } from "@/lib/esports/import-schema";

/**
 * Oracle's Elixir 格式 CSV → 賽事匯入檔（H-01，ADR-007）。
 * 只依欄位名稱讀取，只要求本專案用到的欄位；格式變動時明確列出缺少的欄位。
 * 本 adapter 不連網、不寫資料庫（A-02）；寫入走既有匯入流程（預覽 → 確認）。
 */
export const OE_PROVIDER_ID = "oracles-elixir";

export const REQUIRED_COLUMNS = [
  "gameid",
  "league",
  "date",
  "game",
  "patch",
  "side",
  "position",
  "playername",
  "teamname",
  "champion",
  "result",
] as const;

/** 賽後統計欄位（H-10）：有就讀，沒有就留空並在預覽提示。 */
export const STAT_COLUMNS = {
  kills: "kills",
  deaths: "deaths",
  assists: "assists",
  cs: "total cs",
  gold: "totalgold",
  damage: "damagetochampions",
  visionScore: "visionscore",
  goldDiff15: "golddiffat15",
  csDiff15: "csdiffat15",
  xpDiff15: "xpdiffat15",
} as const;

export const TEAM_STAT_COLUMNS = {
  towers: "towers",
  inhibitors: "inhibitors",
  dragons: "dragons",
  barons: "barons",
  heralds: "heralds",
  grubs: "void_grubs",
  firstBlood: "firstblood",
  firstDragon: "firstdragon",
  firstHerald: "firstherald",
  firstBaron: "firstbaron",
  firstTower: "firsttower",
} as const;

const BAN_COLUMNS = ["ban1", "ban2", "ban3", "ban4", "ban5"] as const;

type StatValues = Record<keyof typeof STAT_COLUMNS, number | null>;
type TeamValues = Record<keyof typeof TEAM_STAT_COLUMNS, number | null> & {
  kills: number | null;
  gold: number | null;
  goldDiff15: number | null;
  bans: string[];
};

/** 數字欄位：空字串、缺欄位或非數字皆為 null（不可當 0）。 */
function num(r: Record<string, string>, col: string): number | null {
  const v = r[col];
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export const POSITION_ROLE: Record<string, "top" | "jungle" | "mid" | "bot" | "support"> = {
  top: "top",
  jng: "jungle",
  jungle: "jungle",
  mid: "mid",
  bot: "bot",
  adc: "bot",
  sup: "support",
  support: "support",
};

/** 英文英雄名 → Data Dragon id 的例外（其餘以去除符號後比對）。 */
const CHAMPION_NAME_EXCEPTIONS: Record<string, string> = {
  wukong: "MonkeyKing",
  nunuwillump: "Nunu",
  renataglasc: "Renata",
};

export const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 由英雄 slug 清單建立名稱解析器；回傳 Data Dragon 數字 id 或 null。 */
export function championResolver(champions: Array<{ id: string; slug: string }>) {
  const bySlug = new Map(champions.map((c) => [normalizeName(c.slug), c.id]));
  return (name: string): string | null => {
    const n = normalizeName(name);
    const slug = CHAMPION_NAME_EXCEPTIONS[n];
    return bySlug.get(slug ? normalizeName(slug) : n) ?? null;
  };
}

export interface OeConvertResult {
  bundle: ImportBundle | null;
  missingColumns: string[];
  /** 不影響匯入、但需讓使用者知道的事項（例如推定 BO、無法對應的英雄）。 */
  warnings: string[];
  stats: {
    rowsRead: number;
    rowsKept: number;
    games: number;
    series: number;
    excludedGames: number;
  };
}

interface GameRows {
  id: string;
  league: string;
  date: string;
  ordinal: number;
  patch: string | null;
  playoffs: boolean;
  split: string;
  lengthSec: number | null;
  sides: Partial<
    Record<"Blue" | "Red", { teamId: string; teamName: string; win: boolean; stats?: TeamValues }>
  >;
  players: Array<{
    side: "Blue" | "Red";
    teamId: string;
    playerId: string;
    handle: string;
    role: "top" | "jungle" | "mid" | "bot" | "support";
    champion: string;
    stats: StatValues | null;
  }>;
}

/** 解析 OE 日期（"2026-10-12 08:15:03"，視為 UTC）。 */
function toIso(date: string): string | null {
  const m = date.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (!m) return null;
  const iso = `${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}+00:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

export function convertOracleCsv(
  headers: string[],
  rows: Array<Record<string, string>>,
  options: {
    /** OE league 代碼 → 本專案賽事 id。 */
    leagues: Record<string, string>;
    resolveChampion: (name: string) => string | null;
    competitionInfo: Record<
      string,
      { name: string; code: string; kind: "league" | "international"; region: string | null }
    >;
    /** 隊名 → 英文縮寫（ADR-012）；未指定者以規則推定並提示。 */
    teamCodes?: Record<string, string>;
    /** 只保留回傳 true 的對局（歷史匯入用：本機已有該賽事資料的時段不重複匯入，ADR-031）。 */
    include?: (competitionId: string, iso: string) => boolean;
    /** 名單以最後一次出賽為結束日（歷史匯入用，避免舊選手被當成現役）。 */
    closeRosters?: boolean;
  },
): OeConvertResult {
  const missingColumns = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  const stats = { rowsRead: rows.length, rowsKept: 0, games: 0, series: 0, excludedGames: 0 };
  if (missingColumns.length > 0) return { bundle: null, missingColumns, warnings: [], stats };

  const warnings: string[] = [];
  const games = new Map<string, GameRows>();
  const unmapped = new Set<string>();
  const badDates = new Set<string>();
  const excluded = new Set<string>();

  for (const r of rows) {
    const competitionId = options.leagues[r.league];
    if (!competitionId) continue;
    const date = toIso(r.date);
    if (!date) {
      badDates.add(r.gameid);
      continue;
    }
    if (options.include && !options.include(competitionId, date)) {
      excluded.add(r.gameid);
      continue;
    }
    stats.rowsKept++;
    const teamId = r.teamid || `team:${r.teamname}`;
    const side = r.side === "Blue" || r.side === "Red" ? r.side : null;
    if (!side) continue;
    const game =
      games.get(r.gameid) ??
      ({
        id: r.gameid,
        league: competitionId,
        date,
        ordinal: Number(r.game) || 1,
        patch: r.patch || null,
        playoffs: r.playoffs === "1",
        split: r.split?.trim() ?? "",
        lengthSec: r.gamelength ? Number(r.gamelength) : null,
        sides: {},
        players: [],
      } satisfies GameRows);
    games.set(r.gameid, game);
    game.sides[side] = {
      ...game.sides[side],
      teamId,
      teamName: r.teamname,
      win: r.result === "1",
    };

    const role = POSITION_ROLE[r.position?.toLowerCase()];
    if (!role) {
      // 隊伍列（position = team）：物件、首殺、禁用。
      if (r.position?.toLowerCase() === "team") {
        const bans: string[] = [];
        for (const c of BAN_COLUMNS) {
          const name = r[c]?.trim();
          if (!name) continue;
          const banId = options.resolveChampion(name);
          if (banId) bans.push(banId);
          else unmapped.add(name);
        }
        game.sides[side]!.stats = {
          ...(Object.fromEntries(
            Object.entries(TEAM_STAT_COLUMNS).map(([k, col]) => [k, num(r, col)]),
          ) as Record<keyof typeof TEAM_STAT_COLUMNS, number | null>),
          kills: num(r, STAT_COLUMNS.kills),
          gold: num(r, STAT_COLUMNS.gold),
          goldDiff15: num(r, STAT_COLUMNS.goldDiff15),
          bans,
        };
      }
      continue;
    }
    const values = Object.fromEntries(
      Object.entries(STAT_COLUMNS).map(([k, col]) => [k, num(r, col)]),
    ) as StatValues;
    const championId = r.champion ? options.resolveChampion(r.champion) : null;
    if (r.champion && !championId) unmapped.add(r.champion);
    game.players.push({
      side,
      teamId,
      playerId: r.playerid || `${teamId}:${r.playername}`,
      handle: r.playername,
      role,
      champion: championId ?? "",
      stats: Object.values(values).some((v) => v !== null) ? values : null,
    });
  }

  const missingStats = [...Object.values(STAT_COLUMNS), ...Object.values(TEAM_STAT_COLUMNS)].filter(
    (c) => !headers.includes(c),
  );
  if (missingStats.length > 0) {
    warnings.push(`缺少賽後統計欄位（對應數據將顯示為無資料）：${missingStats.join("、")}`);
  }
  if (badDates.size > 0) warnings.push(`${badDates.size} 場比賽日期格式無法解析，已略過`);
  if (unmapped.size > 0) {
    warnings.push(`無法對應的英雄名稱（出賽英雄將留空）：${[...unmapped].sort().join("、")}`);
  }

  // 系列賽：同賽事、同日、同一組隊伍。
  const seriesMap = new Map<string, GameRows[]>();
  for (const g of games.values()) {
    const blue = g.sides.Blue?.teamId;
    const red = g.sides.Red?.teamId;
    if (!blue || !red) continue;
    const key = `${g.league}|${g.date.slice(0, 10)}|${[blue, red].sort().join("|")}`;
    seriesMap.set(key, [...(seriesMap.get(key) ?? []), g]);
  }

  const teams = new Map<string, { name: string }>();
  const players = new Map<string, { handle: string }>();
  const roster = new Map<
    string,
    { team: string; player: string; roles: Map<string, number>; first: string; last: string }
  >();
  let inferred = 0;
  const series: ImportBundle["series"] = [];

  for (const [key, list] of seriesMap) {
    list.sort((a, b) => a.ordinal - b.ordinal || a.date.localeCompare(b.date));
    const [league, day] = key.split("|");
    const first = list[0];
    const [t1, t2] = [first.sides.Blue!.teamId, first.sides.Red!.teamId];
    const wins = (team: string) =>
      list.filter((g) => (g.sides.Blue?.teamId === team ? g.sides.Blue.win : g.sides.Red?.win))
        .length;
    const maxOrdinal = Math.max(...list.map((g) => g.ordinal));
    const w1 = wins(t1);
    const w2 = wins(t2);
    // 原始資料沒有 BO 欄位：依局數、比分與是否季後賽推定，並在預覽中提示。
    // 任一方贏 3 局必為 BO5（國際賽的 BO5 不一定標成季後賽）。
    const decided = maxOrdinal >= 4 || Math.max(w1, w2) >= 3;
    const bestOf: 1 | 3 | 5 = decided
      ? 5
      : maxOrdinal === 1 && list.length === 1
        ? 1
        : first.playoffs
          ? 5
          : 3;
    if (!decided) inferred++;

    for (const g of list) {
      for (const s of ["Blue", "Red"] as const)
        teams.set(g.sides[s]!.teamId, { name: g.sides[s]!.teamName });
      for (const p of g.players) {
        players.set(p.playerId, { handle: p.handle });
        const rk = `${p.teamId}|${p.playerId}`;
        const entry = roster.get(rk) ?? {
          team: p.teamId,
          player: p.playerId,
          roles: new Map(),
          first: g.date.slice(0, 10),
          last: g.date.slice(0, 10),
        };
        entry.roles.set(p.role, (entry.roles.get(p.role) ?? 0) + 1);
        if (g.date.slice(0, 10) < entry.first) entry.first = g.date.slice(0, 10);
        if (g.date.slice(0, 10) > entry.last) entry.last = g.date.slice(0, 10);
        roster.set(rk, entry);
      }
    }

    series.push({
      externalId: `${league}-${day}-${[t1, t2].sort().join("-vs-")}`,
      competition: league,
      // 「分段 · 階段」，與 Leaguepedia 匯入的階段格式一致，賽事分段（splitOf）才切得出來。
      stage: first.split
        ? `${first.split} · ${first.playoffs ? "Playoffs" : "Regular Season"}`
        : first.playoffs
          ? "Playoffs"
          : null,
      scheduledAt: first.date,
      bestOf,
      team1: t1,
      team2: t2,
      team1Score: w1,
      team2Score: w2,
      // 歷史資料一律視為已結束；比分未達勝場數時仍保留原始比分。
      status: "completed",
      games: list.map((g, i) => {
        const end = g.lengthSec
          ? new Date(Date.parse(g.date) + g.lengthSec * 1000).toISOString()
          : null;
        const winner = g.sides.Blue!.win
          ? g.sides.Blue!.teamId
          : g.sides.Red!.win
            ? g.sides.Red!.teamId
            : null;
        return {
          ordinal: i + 1,
          patch: g.patch,
          status: "completed" as const,
          blue: g.sides.Blue!.teamId,
          red: g.sides.Red!.teamId,
          winner,
          startedAt: g.date,
          endedAt: end,
          participants: g.players.map((p) => ({
            player: p.playerId,
            team: p.teamId,
            role: p.role,
            champion: p.champion || null,
            stats: p.stats ? toStats(p.stats) : null,
          })),
          teamStats: (["Blue", "Red"] as const).flatMap((s) => {
            const t = g.sides[s]!;
            return t.stats ? [{ team: t.teamId, ...toTeamStats(t.stats) }] : [];
          }),
        };
      }),
    });
  }
  if (inferred > 0) warnings.push(`${inferred} 個系列賽的 BO 數為推定值（原始資料沒有 BO 欄位）`);

  stats.games = [...seriesMap.values()].reduce((n, l) => n + l.length, 0);
  stats.excludedGames = excluded.size;
  stats.series = series.length;
  const usedCompetitions = [...new Set(series.map((s) => s.competition))];

  const guessed: string[] = [];
  const teamCode = (name: string) => {
    const given = options.teamCodes?.[name];
    if (given) return given.slice(0, 8);
    guessed.push(name);
    return inferTeamCode(name);
  };
  const teamList = [...teams.entries()].map(([externalId, t]) => ({
    externalId,
    name: t.name,
    code: teamCode(t.name),
    aliases: [],
  }));
  if (guessed.length > 0) {
    warnings.push(
      `${guessed.length} 支隊伍的縮寫為推定值（例如 ${guessed
        .slice(0, 3)
        .map((n) => `${n}→${inferTeamCode(n)}`)
        .join("、")}），可在 data/team-codes.json 指定`,
    );
  }
  return {
    missingColumns,
    warnings,
    stats,
    bundle: {
      dataMode: "historical",
      competitions: usedCompetitions.map((id) => ({
        externalId: id,
        ...options.competitionInfo[id],
        season: null,
      })),
      teams: teamList,
      players: [...players.entries()].map(([externalId, p]) => ({
        externalId,
        handle: p.handle,
        aliases: [],
      })),
      rosters: [...roster.values()].map((r) => ({
        team: r.team,
        player: r.player,
        role: [...r.roles.entries()].sort((a, b) => b[1] - a[1])[0][0] as "top",
        startDate: r.first,
        ...(options.closeRosters ? { endDate: r.last } : {}),
      })),
      series,
    },
  };
}

/** 隊伍縮寫推定：短名（≤5）直接大寫；多字取字首；其餘取前 3 字母。 */
export function inferTeamCode(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9 ]/g, "").trim();
  if (!clean) return "TBD";
  const words = clean.split(/\s+/);
  if (words.length === 1) return (clean.length <= 5 ? clean : clean.slice(0, 3)).toUpperCase();
  return words
    .map((w) => w[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

const int = (v: number | null) => (v === null ? null : Math.round(v));
const nonNeg = (v: number | null) => (v === null || v < 0 ? null : Math.round(v));
const bool = (v: number | null) => (v === null ? null : v === 1);

function toStats(v: StatValues) {
  return {
    kills: nonNeg(v.kills),
    deaths: nonNeg(v.deaths),
    assists: nonNeg(v.assists),
    cs: nonNeg(v.cs),
    gold: nonNeg(v.gold),
    damage: nonNeg(v.damage),
    visionScore: nonNeg(v.visionScore),
    goldDiff15: int(v.goldDiff15),
    csDiff15: v.csDiff15,
    xpDiff15: int(v.xpDiff15),
  };
}

function toTeamStats(v: TeamValues) {
  return {
    kills: nonNeg(v.kills),
    towers: nonNeg(v.towers),
    inhibitors: nonNeg(v.inhibitors),
    dragons: nonNeg(v.dragons),
    barons: nonNeg(v.barons),
    heralds: nonNeg(v.heralds),
    grubs: nonNeg(v.grubs),
    gold: nonNeg(v.gold),
    goldDiff15: int(v.goldDiff15),
    firstBlood: bool(v.firstBlood),
    firstDragon: bool(v.firstDragon),
    firstHerald: bool(v.firstHerald),
    firstBaron: bool(v.firstBaron),
    firstTower: bool(v.firstTower),
    bans: v.bans,
  };
}
