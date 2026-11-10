/**
 * 比對頁（ADR-188）：兩支隊伍或兩名選手並排。只整理既有服務的資料，不另外存資料。
 * 年份：沒指定時取兩邊都有出賽的最近一年；只有一邊時用那一邊的預設。
 */
import type { Champion } from "@/lib/domain/catalog";
import type { Team } from "@/lib/domain/esports";
import { radarProfile, type RadarAxis, type RadarAxisSpec } from "@/lib/stats/radar";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import {
  getStatsService,
  type ChampionPerformance,
  type ChampionPlayerStat,
  type ChampionStat,
} from "@/server/services/stats/stats-service";
import type { GprTeam } from "@/lib/domain/gpr";
import type { LaneMatchup } from "@/lib/esports/player-insights";
import type { PlayerMeetings } from "@/lib/esports/compare";
import {
  getCompetitionService,
  type PlayerYearRanking,
} from "@/server/services/esports/competition-service";
import {
  getTeamService,
  type HeadToHead,
  type PlayerProfile,
  type TeamProfile,
} from "@/server/services/esports/team-service";
import { findGprTeam, gprYears, readGpr } from "@/server/services/rankings/gpr-service";
import { proSoloqTable } from "@/server/services/soloq/pro-soloq-service";

/** 挑選器的一個選項。 */
export interface CompareOption {
  id: string;
  label: string;
  /** 次要資訊（隊伍簡稱、位置）。 */
  hint: string | null;
  /** 比對用的小寫文字。 */
  search: string;
}

export interface TeamCompareSide {
  team: Team;
  profile: TeamProfile;
  gpr: { team: GprTeam; leagueRank: number } | null;
}

export interface TeamCompare {
  a: TeamCompareSide | null;
  b: TeamCompareSide | null;
  year: number | null;
  /** 任一邊有出賽的年份（新到舊）。 */
  years: number[];
  h2h: HeadToHead | null;
  options: CompareOption[];
}

const pickYear = (asked: number | null, a: number[], b: number[] | null): number | null => {
  const all = [...new Set([...a, ...(b ?? [])])];
  if (asked !== null && all.includes(asked)) return asked;
  const common = b ? a.filter((y) => b.includes(y)) : a;
  return [...common].sort((x, y) => y - x)[0] ?? null;
};

export function compareTeams(input: {
  a: string | null;
  b: string | null;
  year: number | null;
}): TeamCompare {
  const service = getTeamService();
  const base = (id: string | null) => (id ? service.profile(id) : null);
  const pa = base(input.a);
  const pb = base(input.b);
  const year = pickYear(input.year, pa?.years ?? [], pb ? pb.years : null);
  const scoped = (p: TeamProfile | null) =>
    p && year !== null && p.scope.year !== year ? service.profile(p.team.id, String(year)) : p;
  const gprYear = gprYears()[0];
  const snapshot = gprYear ? readGpr(gprYear)?.snapshot : null;
  const side = (p: TeamProfile | null): TeamCompareSide | null => {
    if (!p) return null;
    const g = snapshot ? findGprTeam(snapshot, p.team) : null;
    return {
      team: p.team,
      profile: p,
      gpr:
        g && snapshot
          ? {
              team: g,
              leagueRank:
                snapshot.teams.filter((t) => t.league?.id === g.league?.id && t.rank < g.rank)
                  .length + 1,
            }
          : null,
    };
  };
  const a = side(scoped(pa));
  const b = side(scoped(pb));
  // 挑選器：近年有出賽的隊伍在前，再列過往隊伍。
  const groups = service.teamsByLeague();
  const options = [...groups.flatMap((g) => g.active), ...groups.flatMap((g) => g.past)].map(
    (e) => ({
      id: e.team.id,
      label: e.team.name,
      hint: e.team.code,
      search: [e.team.name, e.team.code, ...e.searchKeys].join(" ").toLowerCase(),
    }),
  );
  return {
    a,
    b,
    year,
    years: [...new Set([...(pa?.years ?? []), ...(pb?.years ?? [])])].sort((x, y) => y - x),
    h2h: a && b ? service.headToHead(a.team.id, b.team.id) : null,
    options,
  };
}

export interface PlayerCompareSide {
  profile: PlayerProfile;
  /** 歷年（全部年份）在主要位置上的英雄紀錄：英雄池第二行比對拿手英雄用（ADR-347／350）。 */
  career: ReturnType<ReturnType<typeof getTeamService>["championRecords"]>;
  ranking: PlayerYearRanking | null;
  /** 個人單排（Pro SoloQ 本地伺服器、牌位最高的帳號，ADR-181）；沒同步到時為 null。 */
  soloq: {
    tier: string | null;
    division: string | null;
    lp: number | null;
    wins: number;
    losses: number;
    platform: string;
  } | null;
}

export interface PlayerCompare {
  a: PlayerCompareSide | null;
  b: PlayerCompareSide | null;
  year: number | null;
  years: number[];
  versus: { meetings: PlayerMeetings; lane: LaneMatchup | null } | null;
  options: CompareOption[];
}

export function comparePlayers(input: {
  a: string | null;
  b: string | null;
  year: number | null;
}): PlayerCompare {
  const service = getTeamService();
  const yearsOf = (id: string | null) =>
    id ? [...new Set(service.playerTournaments(id).map((t) => t.year))] : [];
  const ya = yearsOf(input.a);
  const yb = input.b ? yearsOf(input.b) : null;
  const year = pickYear(input.year, ya, yb);
  const soloq = new Map(
    proSoloqTable("home")
      .rows.filter((r) => r.playerId)
      .map((r) => [r.playerId!, r.best]),
  );
  const side = (id: string | null): PlayerCompareSide | null => {
    if (!id) return null;
    const profile = service.player(id, year);
    if (!profile) return null;
    const best = soloq.get(id);
    return {
      profile,
      // 只算主要位置的局（使用者 2026-11-10：不計算不在該選手路線的情況）。
      career: service.championRecords(
        id,
        profile.role && profile.role !== "sub" && profile.role !== "coach" ? profile.role : null,
      ),
      ranking: year !== null ? getCompetitionService().playerYearRanking(id, year) : null,
      soloq: best
        ? {
            tier: best.tier,
            division: best.division,
            lp: best.lp,
            wins: best.wins,
            losses: best.losses,
            platform: best.platform,
          }
        : null,
    };
  };
  const a = side(input.a);
  const b = side(input.b);
  const groups = service.playersByLeague();
  const options = [...groups.flatMap((g) => g.active), ...groups.flatMap((g) => g.past)].map(
    (e) => ({
      id: e.player.id,
      label: e.player.handle,
      hint: [e.team.code, e.role.toUpperCase()].filter(Boolean).join(" · "),
      search: [e.player.handle, e.team.name, e.team.code].join(" ").toLowerCase(),
    }),
  );
  return {
    a,
    b,
    year,
    years: [...new Set([...ya, ...(yb ?? [])])].sort((x, y) => y - x),
    versus: a && b ? service.playerVersus(a.profile.player.id, b.profile.player.id) : null,
    options,
  };
}

/* ---------- 英雄比對（ADR-200） ---------- */

export interface ChampionCompareSide {
  champion: Champion;
  stat: ChampionStat | null;
  perf: ChampionPerformance | null;
  /** 與同年被選至少 MIN_CHAMPION_PICKS 次的英雄比較的百分位雷達。 */
  radar: RadarAxis[] | null;
  players: ChampionPlayerStat[];
}

export interface ChampionCompare {
  a: ChampionCompareSide | null;
  b: ChampionCompareSide | null;
  year: number | null;
  years: number[];
  version: string | null;
  /** 兩隻英雄在同一路線正面對上的戰績（a 的角度）。 */
  matchup: { games: number; wins: number } | null;
  /** 雷達圖的母體數。 */
  peers: number;
  options: CompareOption[];
}

/** 雷達與母體：被選太少的英雄數字不穩，不列入。 */
const MIN_CHAMPION_PICKS = 5;

interface ChampionRow {
  stat: ChampionStat;
  perf: ChampionPerformance | null;
}

const CHAMPION_AXES: ReadonlyArray<RadarAxisSpec<ChampionRow>> = [
  {
    key: "wr",
    label: "WR",
    value: (r) => r.stat.winRate.rate,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "presence",
    label: "Presence",
    value: (r) => r.stat.presence,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  { key: "kda", label: "KDA", value: (r) => r.perf?.kda ?? null, format: (v) => v.toFixed(1) },
  {
    key: "kp",
    label: "KP%",
    value: (r) => r.perf?.kp ?? null,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: "dpm",
    label: "DPM",
    value: (r) => r.perf?.dpm ?? null,
    format: (v) => Math.round(v).toString(),
  },
  {
    key: "gd15",
    label: "GD@15",
    value: (r) => r.perf?.gd15 ?? null,
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`,
  },
  {
    key: "laneWr",
    label: "Lane WR",
    value: (r) => r.perf?.laneWinRate ?? null,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  { key: "vspm", label: "VSPM", value: (r) => r.perf?.vspm ?? null, format: (v) => v.toFixed(2) },
];

export function compareChampions(input: {
  a: string | null;
  b: string | null;
  year: number | null;
}): ChampionCompare {
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  // 名稱用英文（統計頁慣例）；其他欄位（屬性、圖片）沿用目錄。
  const english = version ? catalog.championNamesEnglish(version) : new Map();
  const all = (version ? catalog.champions(version) : []).map((ch) => ({
    ...ch,
    name: english.get(ch.id)?.name ?? ch.name,
  }));
  const bySlug = new Map(all.map((c) => [c.slug.toLowerCase(), c]));
  const stats = getStatsService();
  const years = stats.years();
  const year = input.year !== null && years.includes(input.year) ? input.year : (years[0] ?? null);
  const filter = { year };
  const result = stats.championStats(filter);
  const perfs = stats.championPerformance(filter);
  const statOf = new Map(result.champions.map((s) => [s.championId, s]));
  const peers: ChampionRow[] = result.champions
    .filter((s) => s.picks >= MIN_CHAMPION_PICKS)
    .map((s) => ({ stat: s, perf: perfs.get(s.championId) ?? null }));
  const side = (slug: string | null): ChampionCompareSide | null => {
    const champion = slug ? bySlug.get(slug.toLowerCase()) : undefined;
    if (!champion) return null;
    const stat = statOf.get(champion.id) ?? null;
    const perf = perfs.get(champion.id) ?? null;
    return {
      champion,
      stat,
      perf,
      radar: stat && stat.picks > 0 ? radarProfile({ stat, perf }, peers, CHAMPION_AXES) : null,
      players: stat ? stats.championPlayers(champion.id, filter, 5) : [],
    };
  };
  const a = side(input.a);
  const b = side(input.b);
  const m =
    a && b
      ? stats.championMatchups(a.champion.id, filter).find((x) => x.opponentId === b.champion.id)
      : null;
  return {
    a,
    b,
    year,
    years,
    version,
    matchup: m ? { games: m.games, wins: m.wins } : null,
    peers: peers.length,
    options: [...all]
      .sort(
        (x, y) =>
          (statOf.get(y.id)?.picks ?? 0) - (statOf.get(x.id)?.picks ?? 0) ||
          x.name.localeCompare(y.name),
      )
      .map((c) => ({
        id: c.slug,
        label: c.name,
        hint: statOf.get(c.id)?.picks ? `${statOf.get(c.id)!.picks} picks` : null,
        search: [c.name, c.slug, c.title].join(" ").toLowerCase(),
      })),
  };
}
