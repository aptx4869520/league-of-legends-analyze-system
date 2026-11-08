/**
 * Leaguepedia Cargo 資料 → 匯入格式（F-03，ADR-020）。純函式：不連網、不碰資料庫。
 * 欄位名稱已於 2026-11-03 以 `action=cargofields` 實測確認（MatchSchedule、ScoreboardGames、
 * ScoreboardPlayers、Teams）。ScoreboardGames 的 Team1 為藍方、Team2 為紅方；Winner 為 "1"／"2"。
 * Leaguepedia 沒有 15 分鐘差距與首殺系列欄位，這些一律留空（未知），不推算。
 */
import type { ImportBundle } from "@/lib/esports/import-schema";
import { inferTeamCode } from "@/server/providers/oracles-elixir/adapter";

export const LEAGUEPEDIA_PROVIDER_ID = "leaguepedia";

type Row = Record<string, string | null>;

export interface LeaguepediaTables {
  schedule: Row[];
  games: Row[];
  players: Row[];
  teams: Row[];
}

export interface LeaguepediaConvertOptions {
  competition: {
    id: string;
    name: string;
    code: string;
    kind: "league" | "international";
    region: string | null;
  };
  season: string;
  /** 匯入時的賽事頁（例如 "LCK/2026 Season"）；子頁名稱以它為基準取相對路徑。 */
  page?: string;
  resolveChampion: (name: string) => string | null;
  /** 英文裝備名稱 → Data Dragon 裝備 ID；未提供時不匯入出裝。 */
  resolveItem?: (name: string) => string | null;
  /** 判斷「現在」以決定未開打／進行中，測試時可固定。 */
  now?: Date;
}

export interface LeaguepediaConvertResult {
  bundle: ImportBundle;
  warnings: string[];
  stats: { series: number; games: number; players: number; teams: number };
}

const ROLES: Record<string, "top" | "jungle" | "mid" | "bot" | "support"> = {
  top: "top",
  jungle: "jungle",
  mid: "mid",
  bot: "bot",
  adc: "bot",
  support: "support",
};

const str = (v: string | null | undefined) => (v ?? "").trim();
const num = (v: string | null | undefined): number | null => {
  const s = str(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const count = (v: string | null | undefined) => {
  const n = num(v);
  return n === null || n < 0 ? null : Math.round(n);
};
const isTbd = (name: string) => !name || /^tbd$/i.test(name);

/** "2026-11-04 06:00:00"（UTC）→ ISO；無法解析回 null。 */
export function lpDateTime(v: string | null | undefined): string | null {
  const m = str(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const iso = `${m[1]}T${m[2]}:${m[3] ?? "00"}+00:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

const teamId = (name: string) => `lp:team:${name}`;
const playerId = (link: string) => `lp:player:${link}`;
const splitList = (v: string | null | undefined) =>
  str(v)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== "none");

/**
 * Leaguepedia 召喚師技能英文名稱 → Data Dragon 數字 key（ADR-041；召喚峽谷可用的技能，名稱穩定）。
 */
export const SUMMONER_SPELL_KEYS: Record<string, string> = {
  cleanse: "1",
  exhaust: "3",
  flash: "4",
  ghost: "6",
  heal: "7",
  smite: "11",
  teleport: "12",
  ignite: "14",
  barrier: "21",
};

export function convertLeaguepedia(
  tables: LeaguepediaTables,
  options: LeaguepediaConvertOptions,
): LeaguepediaConvertResult {
  const warnings: string[] = [];
  const now = options.now ?? new Date();
  const unresolved = new Set<string>();
  const champion = (name: string | null | undefined) => {
    const n = str(name);
    if (!n) return null;
    const id = options.resolveChampion(n);
    if (!id) unresolved.add(n);
    return id;
  };
  const unresolvedItems = new Set<string>();
  /** Leaguepedia Items：以「;」分隔、空格位為空字串（2026-11-03 實測）。 */
  const items = (raw: string | null | undefined): string[] | undefined => {
    if (!options.resolveItem) return undefined;
    return str(raw)
      .split(";")
      .map((n) => n.trim())
      .filter(Boolean)
      .flatMap((n) => {
        const id = options.resolveItem!(n);
        if (!id) unresolvedItems.add(n);
        return id ? [id] : [];
      });
  };

  const unresolvedSpells = new Set<string>();
  /** Leaguepedia SummonerSpells：英文名稱以「,」分隔；沒有資料回傳 undefined（未知）。 */
  const spells = (raw: string | null | undefined): string[] | undefined => {
    const names = splitList(raw);
    if (names.length === 0) return undefined;
    return names.flatMap((n) => {
      const key = SUMMONER_SPELL_KEYS[n.toLowerCase().replace(/[^a-z]/g, "")];
      if (!key) unresolvedSpells.add(n);
      return key ? [key] : [];
    });
  };

  // 對局表的隊名可能是隊伍頁面名（"LYON (2024 American Team)"，用來區分同名隊伍），
  // 以頁面名與顯示名都能查到 Teams 的顯示名與簡稱；ID 仍用對局表的名稱，維持穩定。
  const teamInfo = new Map<string, { display: string; short: string }>();
  for (const t of tables.teams) {
    const info = { display: str(t.Name), short: str(t.Short) };
    if (str(t.OverviewPage)) teamInfo.set(str(t.OverviewPage), info);
    if (!teamInfo.has(str(t.Name))) teamInfo.set(str(t.Name), info);
  }
  const teams = new Map<string, ImportBundle["teams"][number]>();
  const ensureTeam = (name: string) => {
    if (isTbd(name)) return null;
    if (!teams.has(name)) {
      const info = teamInfo.get(name);
      const display = info?.display || name;
      teams.set(name, {
        externalId: teamId(name),
        name: display,
        code: (info?.short || inferTeamCode(display)).slice(0, 8),
        aliases: display === name ? [] : [name],
      });
    }
    return teamId(name);
  };

  // 單局：依 MatchId 分組。
  const gamesByMatch = new Map<string, Row[]>();
  for (const g of tables.games) {
    const key = str(g.MatchId);
    if (!key) continue;
    gamesByMatch.set(key, [...(gamesByMatch.get(key) ?? []), g]);
  }
  const playersByGame = new Map<string, Row[]>();
  for (const p of tables.players) {
    const key = str(p.GameId);
    if (!key) continue;
    playersByGame.set(key, [...(playersByGame.get(key) ?? []), p]);
  }

  const players = new Map<string, ImportBundle["players"][number]>();
  const rosterFirstSeen = new Map<
    string,
    { team: string; player: string; role: string; at: string }
  >();

  // 賽段名稱：Leaguepedia 的 Round 多為空、輪次在 Tab。不同子頁（例如 Play-In 與 Main Event）
  // 可能都有「Round 1」，此時加上子頁名稱區分（2026-11-03 實測）。
  // 子頁名稱：相對於匯入頁（"LCK/2026 Season/Cup" → "Cup"）；沒給匯入頁時取第一個斜線之後。
  const base = options.page ? `${options.page.replace(/\/+$/, "")}/` : null;
  const subpage = (m: Row) => {
    const page = str(m.OverviewPage);
    if (base && page.startsWith(base)) return page.slice(base.length);
    const i = page.indexOf("/");
    return i >= 0 ? page.slice(i + 1) : "";
  };
  const roundOf = (m: Row) => str(m.Round) || str(m.Tab);
  const subpagesByRound = new Map<string, Set<string>>();
  for (const m of tables.schedule) {
    const r = roundOf(m);
    if (!r) continue;
    subpagesByRound.set(r, (subpagesByRound.get(r) ?? new Set()).add(subpage(m)));
  }
  const multiplePages = new Set(tables.schedule.map(subpage)).size > 1;
  const stageOf = (m: Row) => {
    const r = roundOf(m);
    if (!r) return null;
    const sub = subpage(m);
    // 多子頁賽事一律加子頁前綴（「Cup · Week 1」「Main Event · Quarterfinals」），名稱一致、
    // 也讓總覽能依「·」前的大階段分組；單一子頁或撞名時同樣適用。
    return sub && (multiplePages || (subpagesByRound.get(r)?.size ?? 0) > 1) ? `${sub} · ${r}` : r;
  };

  const series: ImportBundle["series"] = [];
  for (const m of tables.schedule) {
    const matchId = str(m.MatchId);
    const scheduledAt = lpDateTime(m.DateTime_UTC);
    const bestOf = num(m.BestOf);
    if (!matchId || !scheduledAt || (bestOf !== 1 && bestOf !== 3 && bestOf !== 5)) {
      warnings.push(`略過無法解析的比賽：${matchId || "（無 MatchId）"}`);
      continue;
    }
    const t1 = ensureTeam(str(m.Team1));
    const t2 = ensureTeam(str(m.Team2));
    const s1 = count(m.Team1Score);
    const s2 = count(m.Team2Score);
    const winner = str(m.Winner);
    const games = (gamesByMatch.get(matchId) ?? []).sort(
      (a, b) => (num(a.N_GameInMatch) ?? 0) - (num(b.N_GameInMatch) ?? 0),
    );
    const status =
      winner === "1" || winner === "2"
        ? "completed"
        : games.length > 0 ||
            ((s1 ?? 0) + (s2 ?? 0) > 0 && Date.parse(scheduledAt) <= now.getTime())
          ? "in_progress"
          : "scheduled";

    series.push({
      externalId: `lp:match:${matchId}`,
      competition: options.competition.id,
      stage: stageOf(m),
      scheduledAt,
      bestOf,
      team1: t1,
      team2: t2,
      team1Score: s1,
      team2Score: s2,
      status,
      games: games.map((g, i) => {
        const blue = ensureTeam(str(g.Team1));
        const red = ensureTeam(str(g.Team2));
        const startedAt = lpDateTime(g.DateTime_UTC);
        const minutes = num(g.Gamelength_Number);
        const w = str(g.Winner);
        const gameKey = str(g.GameId);
        const participants = (playersByGame.get(gameKey) ?? []).flatMap((p) => {
          const role = ROLES[str(p.Role).toLowerCase()];
          const link = str(p.Link) || str(p.Name);
          const team = ensureTeam(str(p.Team));
          if (!role || !link || !team) return [];
          const pid = playerId(link);
          if (!players.has(pid))
            players.set(pid, { externalId: pid, handle: str(p.Name) || link, aliases: [] });
          const rosterKey = `${team}|${pid}`;
          if (startedAt && !rosterFirstSeen.has(rosterKey))
            rosterFirstSeen.set(rosterKey, { team, player: pid, role, at: startedAt });
          return [
            {
              player: pid,
              team,
              role,
              champion: champion(p.Champion),
              items: items(p.Items),
              spells: spells(p.SummonerSpells),
              stats: {
                kills: count(p.Kills),
                deaths: count(p.Deaths),
                assists: count(p.Assists),
                cs: count(p.CS),
                gold: count(p.Gold),
                damage: count(p.DamageToChampions),
                visionScore: count(p.VisionScore),
              },
            },
          ];
        });
        const side = (n: 1 | 2, team: string | null) =>
          team
            ? [
                {
                  team,
                  kills: count(g[`Team${n}Kills`]),
                  towers: count(g[`Team${n}Towers`]),
                  inhibitors: count(g[`Team${n}Inhibitors`]),
                  dragons: count(g[`Team${n}Dragons`]),
                  barons: count(g[`Team${n}Barons`]),
                  heralds: count(g[`Team${n}RiftHeralds`]),
                  grubs: count(g[`Team${n}VoidGrubs`]),
                  gold: count(g[`Team${n}Gold`]),
                  bans: splitList(g[`Team${n}Bans`])
                    .map((b) => champion(b))
                    .filter((b): b is string => b !== null)
                    .slice(0, 5),
                },
              ]
            : [];
        return {
          ordinal: Math.min(5, Math.max(1, num(g.N_GameInMatch) ?? i + 1)),
          patch: str(g.Patch) || null,
          status: w === "1" || w === "2" ? ("completed" as const) : ("in_progress" as const),
          blue,
          red,
          winner: w === "1" ? blue : w === "2" ? red : null,
          startedAt,
          endedAt:
            startedAt && minutes !== null
              ? new Date(Date.parse(startedAt) + minutes * 60_000).toISOString()
              : null,
          participants,
          teamStats: [...side(1, blue), ...side(2, red)],
        };
      }),
    });
  }

  if (unresolved.size > 0)
    warnings.push(`無法對應的英雄（留空）：${[...unresolved].sort().join("、")}`);
  if (unresolvedSpells.size > 0)
    warnings.push(`無法對應的召喚師技能（略過）：${[...unresolvedSpells].sort().join("、")}`);
  if (unresolvedItems.size > 0)
    warnings.push(`無法對應的裝備（略過）：${[...unresolvedItems].sort().join("、")}`);

  const rosters: ImportBundle["rosters"] = [...rosterFirstSeen.values()].map((r) => ({
    team: r.team,
    player: r.player,
    role: r.role as ImportBundle["rosters"][number]["role"],
    startDate: r.at.slice(0, 10),
  }));

  const bundle: ImportBundle = {
    dataMode: "historical",
    competitions: [
      {
        externalId: options.competition.id,
        name: options.competition.name,
        code: options.competition.code,
        kind: options.competition.kind,
        region: options.competition.region,
        season: options.season,
      },
    ],
    teams: [...teams.values()],
    players: [...players.values()],
    rosters,
    series,
  };
  return {
    bundle,
    warnings,
    stats: {
      series: series.length,
      games: series.reduce((n, s) => n + s.games.length, 0),
      players: players.size,
      teams: teams.size,
    },
  };
}
