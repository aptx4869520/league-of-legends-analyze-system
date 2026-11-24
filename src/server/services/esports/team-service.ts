import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { changeStamp } from "@/server/db/change-stamp";
import type Database from "better-sqlite3";
import type {
  Competition,
  Player,
  RosterEntry,
  SeriesView,
  Team,
  TeamGameStats,
} from "@/lib/domain/esports";
import {
  STAGE_PHASES,
  stagePhase,
  splitOf,
  tournamentKey as tournamentKey_,
  tournamentLabel,
} from "@/lib/esports/tournament";
import { championImageUrl } from "@/lib/catalog/images";
import { coreTally, type CoreHit, type CoreTally } from "@/lib/esports/h2h-core";
import { average, kdaRatio, share, sumKda, type Average, type KdaTotals } from "@/lib/stats/kda";
import { radarProfile, type RadarAxis } from "@/lib/stats/radar";
import { TEAM_RADAR_AXES, teamRadarSummary } from "@/lib/stats/team-radar";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import {
  compareByGprRank,
  gprRankByTeamId,
  gprYears,
  readGpr,
} from "@/server/services/rankings/gpr-service";
import { computeStandings, type StandingRow } from "./schedule-service";
import { placementFor, teamNameKey } from "@/lib/esports/placements";
import {
  careerTimeline,
  laneMatchups,
  matchStyle,
  vsTeams,
  yearTrend,
  type CareerStint,
  type LaneMatchup,
  type MatchStyle,
  type VsTeam,
  type YearTrend,
} from "@/lib/esports/player-insights";
import { expandTeamNames, readResults, resultsForTeam } from "./tournament-results";
import { playerEarlyStints } from "./player-debuts";
import { playerMeetings, type PlayerMeetings } from "@/lib/esports/compare";

/** 比率與其樣本數；樣本為 0 時 rate 為 null（不可顯示 0%）。 */
export interface Rate {
  wins: number;
  games: number;
  rate: number | null;
}

const rate = (wins: number, games: number): Rate => ({
  wins,
  games,
  rate: games > 0 ? wins / games : null,
});

/** 一筆系列賽戰績（從指定隊伍視角）。 */
export interface FormEntry {
  series: SeriesView;
  result: "W" | "L" | null;
  opponent: Team | null;
  /** 我方：對方 局數比分；未知時為 null。 */
  score: [number, number] | null;
}

/** 單一賽事的出賽紀錄（以單局計）。 */
export interface CompetitionRecord extends Rate {
  competition: Competition;
  /** 選手頁使用。 */
  kda?: KdaSummary;
  /** 選手頁使用：當時效力隊伍。 */
  teamCode?: string | null;
  /** 選手頁使用：當時效力隊伍的 ID（畫隊伍 Logo，使用者 2026-11-24）。 */
  teamId?: string | null;
}

export interface HeadToHead {
  /** 系列賽勝場。 */
  series: { team1: number; team2: number };
  /** 單局勝場（依系列賽比分加總）。 */
  games: { team1: number; team2: number };
  meetings: FormEntry[];
}

export interface PlayerGameEntry {
  gameId: string;
  seriesId: string;
  ordinal: number;
  scheduledAt: string;
  minutes: number | null;
  result: "W" | "L" | null;
  opponent: Team | null;
  championId: string | null;
  championName: string | null;
  championSlug: string | null;
  /** Data Dragon 圖片 URL；無版本或無資料時為 null。 */
  championImage: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}

/** KDA 摘要：比率與加總；沒有完整 K/D/A 的局不計入。 */
export interface KdaSummary extends KdaTotals {
  ratio: number | "perfect" | null;
}

export function toKdaSummary(t: KdaTotals): KdaSummary {
  return { ...t, ratio: t.games > 0 ? kdaRatio(t.kills, t.deaths, t.assists) : null };
}

/** 隊伍物件數據（H-10）。 */
export interface TeamObjectives {
  /** 有隊伍賽後數據的局數。 */
  games: number;
  kills: Average;
  towers: Average;
  dragons: Average;
  barons: Average;
  heralds: Average;
  grubs: Average;
  goldDiff15: Average;
  firstBlood: Rate;
  firstDragon: Rate;
  firstHerald: Rate;
  firstBaron: Rate;
  firstTower: Rate;
  /** 拿到首龍／首巴龍／首塔時的勝率。 */
  firstDragonWin: Rate;
  firstBaronWin: Rate;
  firstTowerWin: Rate;
}

/** 選手分均數據（H-10）。 */
export interface PlayerAverages {
  csPerMin: Average;
  goldPerMin: Average;
  damagePerMin: Average;
  visionScore: Average;
  /** 分均視野分數（VSPM）：與同位置排名的 vspm 對得上（使用者 2026-11-23：VS 缺名次）。 */
  visionPerMin: Average;
  goldDiff15: Average;
  csDiff15: Average;
  xpDiff15: Average;
  /** 10 分鐘經濟差（ADR-507）。 */
  goldDiff10: Average;
}

/** 隊伍參加過的賽事分段（盃賽、Rounds 1-2、Worlds…），選單與賽事歷程用。 */
export interface TeamTournament extends Rate {
  key: string;
  competition: Competition;
  split: string | null;
  label: string;
  /** 第一場的年份（選單依年份分組）。 */
  year: number;
  firstAt: string;
  /** 最後一場的時間（選定分段時，教練名單取這天的）。 */
  lastAt: string;
  /** 最終名次（Leaguepedia，`npm run import:results`）；沒有資料時為 null。 */
  placement: TeamPlacement | null;
}

export interface TeamPlacement {
  /** 名次文字，例如 "1"、"3-4"。 */
  place: string;
  placeNumber: number | null;
  /** 是否為該分段的最終名次；false 表示例行賽排名（同分段另有季後賽）。 */
  decisive: boolean;
}

/** 榮譽：某賽事的冠軍／亞軍／季軍紀錄（只計決定名次的頁面）。 */
export interface TeamHonor {
  competition: Competition;
  /** 1＝冠軍、2＝亞軍、3＝季軍（含並列 3-4）。 */
  place: 1 | 2 | 3;
  /** 各次（新到舊）：年份與分段標籤、賽事分段鍵。 */
  items: Array<{ key: string; year: number; label: string }>;
}

/** 完整名單：範圍內所有替這隊出場過的選手（含已離隊）。 */
export interface TeamPlayerLine {
  player: Player;
  role: RosterEntry["role"];
  games: number;
  /** 每局平均擊殺／死亡／助攻；沒有 K/D/A 的局不計入。 */
  avg: { kills: number; deaths: number; assists: number } | null;
  kda: KdaSummary;
  /** 勝率：只算勝負已知的局；沒有時為 null。 */
  winRate: number | null;
  /** 參團率：（擊殺＋助攻）／同局本隊總擊殺，各局加總後相除；沒有擊殺資料時為 null。 */
  killParticipation: number | null;
  /** 傷害佔比：對英雄傷害／同局本隊總傷害，各局加總後相除；沒有傷害資料時為 null。 */
  damageShare: number | null;
}

export interface TeamProfile {
  team: Team;
  /** 目前篩選的賽事分段；null 為全部。 */
  tournament: TeamTournament | null;
  /**
   * 目前範圍：選定分段（tournament）、某一年的全部賽事（預設今年；今年沒有對局時為最近一年），
   * 或歷年全部（`all`）。歷史資料匯入後（ADR-031），避免預設把多年資料混在一起。
   */
  scope: { kind: "tournament" | "year" | "all"; year: number | null };
  /** 本隊有對局的年份（新到舊）。 */
  years: number[];
  tournaments: TeamTournament[];
  players: TeamPlayerLine[];
  record: Rate & { losses: number };
  blueSide: Rate;
  redSide: Rate;
  /** 平均時長（分鐘）與樣本數；沒有完整起訖時間時為 null。 */
  avgGameMinutes: { value: number | null; games: number };
  /** status：先發（該位置出場最多）、替補（同位置出場較少）、教練（role＝coach）。 */
  roster: Array<
    RosterEntry & {
      player: Player;
      games: number;
      kda: KdaSummary;
      status: "starter" | "sub" | "coach";
    }
  >;
  upcoming: SeriesView | null;
  recent: FormEntry[];
  competitions: CompetitionRecord[];
  /** 榮譽（冠亞季；國際賽在前，依賽事設定順序）。 */
  honors: TeamHonor[];
  objectives: TeamObjectives;
  /**
   * 戰績表：跟著目前範圍（選定分段；選年份時為該年最後參加的賽事；歷年全部時為最近一場的賽事）。
   * 國際賽可依階段切換（入圍賽、小組／瑞士輪、淘汰賽），預設為本隊最後出賽的階段。
   */
  standings: {
    label: string;
    competition: Competition;
    year: number;
    tournamentKey: string;
    phases: Array<{ key: string; label: string }>;
    phase: string | null;
    rows: StandingRow[];
  } | null;
  /** 與同範圍隊伍比較的百分位雷達（勝率與場均物件）；比較隊伍不足時為 null。 */
  radar: { peers: number; axes: RadarAxis[] } | null;
  /** 近期戰績下方的 11 軸雷達（ADR-098），母體與 radar 相同。 */
  radarDetail: RadarAxis[] | null;
  /** 同範圍各隊平均時長的平均（分鐘）與隊數；標頭時長對比用。 */
  peerMinutes: { value: number | null; teams: number };
}

export interface PlayerTournament {
  key: string;
  competition: Competition;
  split: string | null;
  label: string;
  year: number;
  firstAt: string;
  games: number;
}

export interface PlayerHonor {
  competition: Competition;
  place: 1 | 2 | 3;
  /** 各次（新到舊）：年份與分段標籤、當時的隊伍。 */
  items: Array<{ year: number; label: string; team: Team }>;
}

export interface PlayerInsights {
  honors: PlayerHonor[];
  timeline: Array<
    CareerStint & {
      team: Team | null;
      /** 沒對到本站隊伍時的 Leaguepedia 隊名（2015 年前的早期隊伍）。 */
      teamName?: string;
      /** 2015 年前在這隊打的一級賽事場數（Leaguepedia；本機比賽資料從 2015 年開始，沒有勝負，不算進勝率）。 */
      earlyGames?: number;
    }
  >;
  trend: YearTrend[];
  vsTeams: Array<VsTeam & { team: Team | null }>;
  lanes: Array<LaneMatchup & { team: Team | null }>;
  style: MatchStyle;
}

export interface PlayerProfile {
  player: Player;
  team: Team | null;
  role: RosterEntry["role"] | null;
  record: Rate;
  kda: KdaSummary;
  averages: PlayerAverages;
  /** 勝場與敗場各自的 KDA 與分均（同一範圍）。 */
  winLoss: Record<"win" | "loss", { games: number; kda: KdaSummary; averages: PlayerAverages }>;
  champions: Array<
    {
      championId: string;
      name: string | null;
      slug: string | null;
      image: string | null;
      kda: KdaSummary;
    } & Rate
  >;
  recentGames: PlayerGameEntry[];
  competitions: CompetitionRecord[];
}

export interface TeamLeagueEntry {
  team: Team;
  /** 最後一場系列賽時間；沒有比賽紀錄時為 null。 */
  lastAt: string | null;
  /** 搜尋用的名稱鍵（小寫英數）：隊名、別名，以及 Leaguepedia 改名紀錄裡的舊名（SK Telecom T1 → T1）。 */
  searchKeys: string[];
}

export interface TeamLeagueGroup {
  /** 賽區（國內聯賽）ID；只打過國際賽或沒有紀錄時為 null（「其他」）。 */
  competitionId: string | null;
  active: TeamLeagueEntry[];
  past: TeamLeagueEntry[];
}

export interface PlayerLeagueEntry {
  player: Player;
  /** 最後一場出賽的隊伍與位置。 */
  team: Team;
  role: string;
  lastAt: string;
  games: number;
}

export interface PlayerLeagueGroup {
  /** 賽區＝最後所屬隊伍的賽區（與隊伍頁相同規則）；null 為「其他」。 */
  competitionId: string | null;
  active: PlayerLeagueEntry[];
  past: PlayerLeagueEntry[];
}

export class TeamService {
  private readonly esports: EsportsRepository;
  private readonly catalog: CatalogRepository;

  /** 模組層級快取依資料庫分開（測試會用不同的資料庫）。 */
  private readonly db: Database.Database;

  constructor(
    db: Database.Database,
    private readonly now: () => Date = () => new Date(),
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.db = db;
    this.esports = new EsportsRepository(db);
    this.catalog = new CatalogRepository(db);
  }

  teams(): Team[] {
    return this.esports.teams();
  }

  /**
   * 隊伍依賽區分組（隊伍頁）：賽區＝最近一場國內聯賽（kind: league）所屬賽事；只打過國際賽或沒有比賽紀錄的歸到「其他」。
   * 每組內分「現役」（最後一場在 365 天內，依最新 GPR 名次，ADR-103）與「過往」（依最後出賽時間由新到舊、再依隊名）。
   */
  teamsByLeague(): TeamLeagueGroup[] {
    const leagues = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league");
    const leagueIds = new Set(leagues.map((c) => c.id));
    const seen = this.esports.teamCompetitionLastSeen();
    const lastLeague = new Map<string, { id: string; at: string }>();
    const lastAny = new Map<string, string>();
    for (const r of seen) {
      if (!lastAny.has(r.teamId) || r.lastAt > lastAny.get(r.teamId)!)
        lastAny.set(r.teamId, r.lastAt);
      if (!leagueIds.has(r.competitionId)) continue;
      const cur = lastLeague.get(r.teamId);
      if (!cur || r.lastAt > cur.at)
        lastLeague.set(r.teamId, { id: r.competitionId, at: r.lastAt });
    }
    const cutoff = new Date(this.now().getTime() - 365 * 24 * 3_600_000).toISOString();
    const { renames } = readResults();
    const groups = new Map<string, TeamLeagueGroup>();
    const groupOf = (id: string | null) => {
      const key = id ?? "other";
      if (!groups.has(key)) groups.set(key, { competitionId: id, active: [], past: [] });
      return groups.get(key)!;
    };
    for (const team of this.esports.teams()) {
      const at = lastAny.get(team.id) ?? null;
      const g = groupOf(lastLeague.get(team.id)?.id ?? null);
      const searchKeys = expandTeamNames([team.name, team.code, ...team.aliases], renames);
      (at && at >= cutoff ? g.active : g.past).push({ team, lastAt: at, searchKeys });
    }
    const byRecent = (a: TeamLeagueEntry, b: TeamLeagueEntry) =>
      (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || a.team.name.localeCompare(b.team.name);
    const gprYear = gprYears()[0];
    const ranks = gprRankByTeamId(
      gprYear ? (readGpr(gprYear)?.snapshot ?? null) : null,
      [...groups.values()].flatMap((g) => g.active.map((e) => e.team)),
    );
    const byGpr = compareByGprRank(ranks);
    const order = [...leagues.map((c) => c.id), null];
    return order
      .map((id) => groups.get(id ?? "other"))
      .filter((g): g is TeamLeagueGroup => !!g)
      .map((g) => ({
        ...g,
        active: g.active.sort((a, b) => byGpr(a.team, b.team)),
        past: g.past.sort(byRecent),
      }));
  }

  /**
   * 選手依賽區分組（選手頁）：賽區＝最後一場出賽隊伍的賽區（沿用隊伍頁的判定），
   * 一年內有出賽的為「現役」，隊伍順序與隊伍頁相同（GPR 名次），同隊依位置（上中下順序）排列，其餘放「過往選手」依最後出賽時間由新到舊。
   */
  playersByLeague(): PlayerLeagueGroup[] {
    const regionOf = new Map<string, string | null>();
    const teams = new Map<string, Team>();
    const groups = this.teamsByLeague();
    const teamOrder = new Map<string, number>();
    for (const g of groups)
      for (const e of [...g.active, ...g.past]) {
        regionOf.set(e.team.id, g.competitionId);
        teams.set(e.team.id, e.team);
        teamOrder.set(e.team.id, teamOrder.size);
      }
    const cutoff = new Date(this.now().getTime() - 365 * 24 * 3_600_000).toISOString();
    const out = new Map<string | null, PlayerLeagueGroup>(
      groups.map((g) => [
        g.competitionId,
        { competitionId: g.competitionId, active: [], past: [] },
      ]),
    );
    for (const a of this.esports.playerLastAppearances()) {
      const team = teams.get(a.teamId);
      if (!team) continue;
      const g = out.get(regionOf.get(a.teamId) ?? null);
      if (!g) continue;
      (a.lastAt >= cutoff ? g.active : g.past).push({ ...a, team });
    }
    const roleRank = (r: string) => {
      const i = ROLE_ORDER.indexOf(r);
      return i === -1 ? 9 : i;
    };
    return [...out.values()]
      .map((g) => ({
        ...g,
        active: g.active.sort(
          (x, y) =>
            (teamOrder.get(x.team.id) ?? 0) - (teamOrder.get(y.team.id) ?? 0) ||
            roleRank(x.role) - roleRank(y.role) ||
            y.games - x.games,
        ),
        past: g.past.sort((x, y) => y.lastAt.localeCompare(x.lastAt)),
      }))
      .filter((g) => g.active.length + g.past.length > 0);
  }

  /**
   * 隊伍資料。scopeKey：賽事分段鍵（`lck~2026~Rounds 1-2`）只計該分段；四位數年份只計該年；
   * `all` 為歷年全部；省略或找不到時為今年（今年沒有對局則為最近一年）。
   */
  /**
   * 隊伍完整資料。整理一次約 1 秒（每位選手的對局、全隊出場紀錄、雷達），隊伍頁與選手頁（下一場、隊友）都會用，
   * 所以同一分鐘內、資料庫沒有寫入時，同樣的參數直接沿用（使用者 2026-11-23：網站很卡）。
   */
  profile(
    teamId: string,
    tournamentKey?: string | null,
    standingPhase?: string | null,
    /** 戰績表指定的賽事分段鍵（戰績下拉選單）；省略時跟著目前範圍。 */
    standingTournamentKey?: string | null,
  ): TeamProfile | null {
    const minute = Math.floor(this.now().getTime() / 60_000);
    // 資料庫一有寫入（匯入、合併、同步）就換 key，不會拿到舊資料。
    const stamp = changeStamp(this.db);
    const key = JSON.stringify([
      teamId,
      tournamentKey,
      standingPhase,
      standingTournamentKey,
      stamp,
      minute,
    ]);
    let cache = PROFILE_CACHE.get(this.db);
    if (!cache) PROFILE_CACHE.set(this.db, (cache = new Map()));
    if (cache.has(key)) return cache.get(key)!;
    const value = this.buildProfile(teamId, tournamentKey, standingPhase, standingTournamentKey);
    // 只留目前這一分鐘的結果，舊的丟掉，記憶體不會累積。
    for (const k of cache.keys()) if (!k.endsWith(`,${minute}]`)) cache.delete(k);
    cache.set(key, value);
    return value;
  }

  private buildProfile(
    teamId: string,
    tournamentKey?: string | null,
    standingPhase?: string | null,
    standingTournamentKey?: string | null,
  ): TeamProfile | null {
    const team = this.esports.team(teamId);
    if (!team) return null;
    const today = this.now().toISOString().slice(0, 10);
    const series = this.esports.seriesOfTeam(teamId);
    const keyOf = new Map(
      series.map((s) => [
        s.id,
        tournamentKey_(
          s.competition.id,
          yearOf(s.scheduledAt),
          splitOf(s.stage, s.competition.kind),
        ),
      ]),
    );

    const allGames = this.esports.teamGames(teamId);
    const completed = allGames.filter((g) => g.status === "completed" && g.winnerTeamId);
    const tournaments = this.tournamentsOf(series, completed, teamId);
    const honors = this.attachPlacements(team, tournaments);
    const tournament = tournaments.find((t) => t.key === tournamentKey) ?? null;
    const years = [...new Set(tournaments.map((t) => t.year))].sort((a, b) => b - a);
    const askedYear = Number(tournamentKey);
    const currentYear = this.now().getUTCFullYear();
    const scope: TeamProfile["scope"] = tournament
      ? { kind: "tournament", year: tournament.year }
      : tournamentKey === "all" || years.length === 0
        ? { kind: "all", year: null }
        : {
            kind: "year",
            year: years.includes(askedYear)
              ? askedYear
              : years.includes(currentYear)
                ? currentYear
                : years[0],
          };
    const seriesYear = new Map(series.map((s) => [s.id, yearOf(s.scheduledAt)]));
    const inScope = (seriesId: string) =>
      tournament
        ? keyOf.get(seriesId) === tournament.key
        : scope.kind === "year"
          ? seriesYear.get(seriesId) === scope.year
          : true;

    const games = completed.filter((g) => inScope(g.seriesId));
    const scopeIds = new Set(allGames.filter((g) => inScope(g.seriesId)).map((g) => g.id));
    const wonGame = new Map(games.map((g) => [g.id, g.winnerTeamId === teamId]));
    const wins = games.filter((g) => g.winnerTeamId === teamId).length;
    const side = (s: "blue" | "red") => {
      const list = games.filter((g) => (s === "blue" ? g.blueTeamId : g.redTeamId) === teamId);
      return rate(list.filter((g) => g.winnerTeamId === teamId).length, list.length);
    };
    const timed = games.filter((g) => g.startedAt && g.endedAt);
    const avg =
      timed.length > 0
        ? timed.reduce((sum, g) => sum + (Date.parse(g.endedAt!) - Date.parse(g.startedAt!)), 0) /
          timed.length /
          60000
        : null;

    // 名單：全部賽事用今天的名單；選定分段時改用該分段實際出場的選手（含已離隊者），
    // 教練取分段最後一場比賽當天在名單上的人（教練沒有歷史資料時就不顯示）。
    const scopedParticipants = this.esports
      .teamParticipants(teamId)
      .filter((pt) => scopeIds.has(pt.gameId));
    // 選定分段或過去年份：用當時實際出場的選手；今年或歷年全部：用今天的名單。
    const yearTournaments =
      !tournament && scope.kind === "year" && scope.year !== currentYear
        ? tournaments.filter((t) => t.year === scope.year)
        : [];
    const period = tournament
      ? { firstAt: tournament.firstAt, lastAt: tournament.lastAt }
      : yearTournaments.length > 0
        ? {
            firstAt: yearTournaments.map((t) => t.firstAt).sort()[0],
            lastAt: yearTournaments
              .map((t) => t.lastAt)
              .sort()
              .at(-1)!,
          }
        : null;
    const withGames = period
      ? [
          ...playerLines(scopedParticipants).map((l) => ({
            teamId,
            playerId: l.player.id,
            role: l.role,
            startDate: period.firstAt.slice(0, 10),
            endDate: period.lastAt.slice(0, 10),
            player: l.player,
            games: l.games,
            kda: l.kda,
          })),
          ...this.esports
            .roster(teamId, period.lastAt.slice(0, 10))
            .filter((r) => r.role === "coach")
            .map((r) => ({ ...r, games: 0, kda: toKdaSummary(sumKda([])) })),
        ]
      : this.esports.roster(teamId, today).map((r) => {
          const played = this.esports
            .playerGames(r.playerId)
            .filter((pg) => pg.teamId === teamId && scopeIds.has(pg.gameId));
          return {
            ...r,
            games: played.length,
            kda: toKdaSummary(sumKda(played.map((pg) => pg.stats))),
          };
        });
    // 同位置出場最多者為先發（同場數都算先發），其餘為替補；教練另列。
    const most = new Map<string, number>();
    for (const r of withGames)
      if (r.role !== "coach") most.set(r.role, Math.max(most.get(r.role) ?? 0, r.games));
    const roster = withGames.map((r) => ({
      ...r,
      status: (r.role === "coach"
        ? "coach"
        : r.games >= (most.get(r.role) ?? 0)
          ? "starter"
          : "sub") as "starter" | "sub" | "coach",
    }));

    // 已過開賽時間但本機還沒更新的比賽，8 小時內仍列為即將開賽（延遲比分會覆蓋狀態，ADR-034）。
    const startedSince = new Date(this.now().getTime() - 8 * 3_600_000).toISOString();
    const upcoming =
      [...series]
        .reverse()
        .find(
          (s) =>
            s.status === "in_progress" ||
            (s.status === "scheduled" && s.scheduledAt >= startedSince),
        ) ?? null;
    const recent = series
      .filter((s) => s.status === "completed" && inScope(s.id))
      .slice(0, tournament ? 30 : 15)
      .map((s) => toFormEntry(s, teamId));

    const competitionOf = this.competitionLookup();
    const competitions = groupRates(
      games.map((g) => ({ key: competitionOf(g.seriesId), won: g.winnerTeamId === teamId })),
    ).map(({ key, ...r }) => ({ competition: key, ...r }));

    // 積分：選定分段就算該分段；否則用最近一場已結束系列賽所屬的分段。
    // 戰績表跟著目前範圍：選年份時取該年最後參加的賽事，否則取最近一場系列賽所屬的賽事。
    const standingKey =
      (standingTournamentKey && tournaments.some((t) => t.key === standingTournamentKey)
        ? standingTournamentKey
        : null) ??
      tournament?.key ??
      (scope.kind === "year"
        ? tournaments.find((t) => t.year === scope.year)?.key
        : keyOf.get((recent[0]?.series ?? series[0])?.id ?? ""));
    const standingTournament = standingKey
      ? (tournaments.find((t) => t.key === standingKey) ?? null)
      : null;
    let standings: TeamProfile["standings"] = null;
    if (standingTournament) {
      const inTournament = this.esports
        .listSeries({ competitionIds: [standingTournament.competition.id] })
        .filter(
          (s) =>
            yearOf(s.scheduledAt) === standingTournament.year &&
            splitOf(s.stage, s.competition.kind) === standingTournament.split,
        );
      // 國際賽依階段分開；聯賽的分段本身就是一個階段。
      const phaseOf = (s: SeriesView) =>
        s.competition.kind === "international" ? stagePhase(s.stage) : null;
      const present = new Set(inTournament.map(phaseOf).filter((x): x is string => x !== null));
      const phases = STAGE_PHASES.filter((ph) => present.has(ph.key));
      const own = inTournament
        // 預設階段看已結束的比賽（尚未開打的淘汰賽不算，否則會停在還沒有本隊戰績的階段）。
        .filter(
          (s) => s.status === "completed" && (s.team1?.id === teamId || s.team2?.id === teamId),
        )
        .sort((x, y) => y.scheduledAt.localeCompare(x.scheduledAt));
      const ownPhase = own.map(phaseOf).find((x) => x !== null) ?? null;
      const phase =
        phases.length > 1
          ? (phases.find((ph) => ph.key === standingPhase)?.key ?? ownPhase ?? phases[0].key)
          : null;
      standings = {
        label: standingTournament.label,
        competition: standingTournament.competition,
        year: standingTournament.year,
        tournamentKey: standingTournament.key,
        phases: phases.length > 1 ? phases : [],
        phase,
        rows: computeStandings(
          phase ? inTournament.filter((s) => phaseOf(s) === phase) : inTournament,
        ),
      };
    }

    const history = this.esports
      .teamStatHistory(teamId)
      .map((h) => h.own)
      .filter((t) => scopeIds.has(t.gameId));
    const winWhen = (pick: (t: TeamGameStats) => boolean | null) => {
      const list = history.filter((t) => pick(t) === true && wonGame.has(t.gameId));
      return rate(list.filter((t) => wonGame.get(t.gameId)).length, list.length);
    };
    const objectives: TeamObjectives = {
      games: history.length,
      kills: average(history.map((t) => t.kills)),
      towers: average(history.map((t) => t.towers)),
      dragons: average(history.map((t) => t.dragons)),
      barons: average(history.map((t) => t.barons)),
      heralds: average(history.map((t) => t.heralds)),
      grubs: average(history.map((t) => t.grubs)),
      goldDiff15: average(history.map((t) => t.goldDiff15)),
      firstBlood: shareRate(history.map((t) => t.firstBlood)),
      firstDragon: shareRate(history.map((t) => t.firstDragon)),
      firstHerald: shareRate(history.map((t) => t.firstHerald)),
      firstBaron: shareRate(history.map((t) => t.firstBaron)),
      firstTower: shareRate(history.map((t) => t.firstTower)),
      firstDragonWin: winWhen((t) => t.firstDragon),
      firstBaronWin: winWhen((t) => t.firstBaron),
      firstTowerWin: winWhen((t) => t.firstTower),
    };

    const { radar, radarDetail, peerMinutes } = this.teamRadar(
      teamId,
      tournament,
      tournaments,
      scope.year,
    );

    const players = playerLines(
      scopedParticipants
        .filter((p) => wonGame.has(p.gameId))
        .map((p) => ({ ...p, won: wonGame.get(p.gameId) })),
    );

    return {
      team,
      tournament,
      scope,
      years,
      tournaments,
      players,
      objectives,
      record: { ...rate(wins, games.length), losses: games.length - wins },
      blueSide: side("blue"),
      redSide: side("red"),
      avgGameMinutes: { value: avg, games: timed.length },
      roster,
      upcoming,
      recent,
      competitions,
      honors,
      standings,
      radar,
      radarDetail,
      peerMinutes,
    };
  }

  /**
   * 雷達母體：選定分段時為該分段的所有隊伍；選定年份時為本隊當年參加過的賽事、只計當年對局；
   * 歷年全部時為本隊參加過的所有賽事。
   * 每隊至少 MIN_RADAR_GAMES 局有隊伍數據才列入，避免樣本太少的隊伍拉高或拉低百分位。
   */
  private teamRadar(
    teamId: string,
    tournament: TeamTournament | null,
    tournaments: TeamTournament[],
    year: number | null,
  ): {
    radar: { peers: number; axes: RadarAxis[] } | null;
    radarDetail: RadarAxis[] | null;
    peerMinutes: { value: number | null; teams: number };
  } {
    const pool = year === null ? tournaments : tournaments.filter((t) => t.year === year);
    const competitions = tournament
      ? [tournament.competition]
      : [...new Map(pool.map((t) => [t.competition.id, t.competition])).values()];
    const kindOf = new Map(competitions.map((c) => [c.id, c.kind]));
    const rows = this.esports
      .teamGameRows(competitions.map((c) => c.id))
      .filter(
        (r) =>
          (year === null || yearOf(r.scheduledAt) === year) &&
          (!tournament ||
            splitOf(r.stage, kindOf.get(r.competitionId) ?? "league") === tournament.split),
      );
    const byTeam = new Map<string, typeof rows>();
    for (const r of rows) byTeam.set(r.teamId, [...(byTeam.get(r.teamId) ?? []), r]);
    const summaries = [...byTeam].map(([id, list]) => ({
      id,
      games: list.length,
      winRate: list.filter((r) => r.won).length / list.length,
      kills: average(list.map((r) => r.kills)).value,
      towers: average(list.map((r) => r.towers)).value,
      dragons: average(list.map((r) => r.dragons)).value,
      barons: average(list.map((r) => r.barons)).value,
      heralds: average(list.map((r) => r.heralds)).value,
      minutes: average(list.map((r) => r.minutes)).value,
      stats: teamRadarSummary(list),
    }));
    const peers = summaries.filter((t) => t.games >= MIN_RADAR_GAMES);
    const timed = peers.filter((t) => t.minutes !== null);
    const peerMinutes = {
      value: timed.length > 0 ? timed.reduce((sum, t) => sum + t.minutes!, 0) / timed.length : null,
      teams: timed.length,
    };
    const self = peers.find((t) => t.id === teamId);
    if (!self || peers.length < 3) return { radar: null, radarDetail: null, peerMinutes };
    const fixed = (d: number) => (v: number) => v.toFixed(d);
    const radar = {
      peers: peers.length,
      axes: radarProfile(self, peers, [
        {
          key: "win",
          label: "Win%",
          value: (t) => t.winRate,
          format: (v) => `${Math.round(v * 100)}%`,
        },
        { key: "kills", label: "Kills", value: (t) => t.kills, format: fixed(1) },
        { key: "towers", label: "Towers", value: (t) => t.towers, format: fixed(1) },
        { key: "dragons", label: "Dragons", value: (t) => t.dragons, format: fixed(1) },
        { key: "barons", label: "Barons", value: (t) => t.barons, format: fixed(2) },
        { key: "heralds", label: "Heralds", value: (t) => t.heralds, format: fixed(2) },
      ]),
    };
    const radarDetail = radarProfile(
      self.stats,
      peers.map((t) => t.stats),
      TEAM_RADAR_AXES,
    );
    return { radar, radarDetail, peerMinutes };
  }

  /**
   * 為每個分段填上最終名次，並整理榮譽（冠亞季）。名次列以隊名、別名與 Leaguepedia 隊伍頁比對，
   * 再依賽事與日期對到分段；只有對到本隊分段的名次才列入榮譽，避免同名的其他隊伍混入。
   */
  private attachPlacements(team: Team, tournaments: TeamTournament[]): TeamHonor[] {
    const pages = this.esports
      .teamExternalIds(team.id, "leaguepedia")
      .map((id) => id.replace(/^lp:team:/, ""));
    const rows = resultsForTeam(readResults(), [team.name, ...team.aliases, ...pages]);
    if (rows.length === 0) return [];
    const honors = new Map<string, TeamHonor>();
    for (const t of tournaments) {
      const r = placementFor(rows, {
        competitionId: t.competition.id,
        firstAt: t.firstAt,
        lastAt: t.lastAt,
      });
      if (!r) continue;
      t.placement = { place: r.place, placeNumber: r.placeNumber, decisive: r.decisive };
      const n = r.placeNumber;
      if (!r.decisive || n === null || n > 3) continue;
      const place = n as 1 | 2 | 3;
      const id = `${t.competition.id}:${place}`;
      const h = honors.get(id) ?? { competition: t.competition, place, items: [] };
      h.items.push({
        key: t.key,
        year: t.year,
        label: t.split ? `${t.year} ${t.split}` : `${t.year}`,
      });
      honors.set(id, h);
    }
    const order = new Map(SUPPORTED_COMPETITIONS.map((c, i) => [c.id, i]));
    // 國際賽在前（世界賽、MSI…），再依名次。
    const rank = (h: TeamHonor) =>
      (h.competition.kind === "international" ? 0 : 100) + (order.get(h.competition.id) ?? 99);
    return [...honors.values()].sort((a, b) => rank(a) - rank(b) || a.place - b.place);
  }

  /** 依賽事分段彙整已結束對局（新到舊）。 */
  private tournamentsOf(
    series: SeriesView[],
    games: Array<{ seriesId: string; winnerTeamId: string | null }>,
    teamId: string,
  ): TeamTournament[] {
    const bySeries = new Map(series.map((s) => [s.id, s]));
    const out = new Map<string, TeamTournament>();
    for (const g of games) {
      const s = bySeries.get(g.seriesId);
      if (!s) continue;
      const split = splitOf(s.stage, s.competition.kind);
      const key = tournamentKey_(s.competition.id, yearOf(s.scheduledAt), split);
      const t =
        out.get(key) ??
        ({
          key,
          competition: s.competition,
          split,
          label: tournamentLabel(s.competition, split),
          year: yearOf(s.scheduledAt),
          firstAt: s.scheduledAt,
          lastAt: s.scheduledAt,
          wins: 0,
          games: 0,
          rate: null,
          placement: null,
        } satisfies TeamTournament);
      t.games += 1;
      if (g.winnerTeamId === teamId) t.wins += 1;
      t.rate = t.wins / t.games;
      if (s.scheduledAt > t.lastAt) t.lastAt = s.scheduledAt;
      if (s.scheduledAt < t.firstAt) t.firstAt = s.scheduledAt;
      out.set(key, t);
    }
    return [...out.values()].sort((a, b) => b.firstAt.localeCompare(a.firstAt));
  }

  /**
   * 選手頁總覽下方的分析（使用者 2026-11-05）：生涯榮譽與隊伍生涯、年度趨勢為歷年；
   * 對戰隊伍、對位紀錄、比賽型態跟著年份（year 省略時為歷年）。
   */
  playerInsights(
    playerId: string,
    year?: number | null,
    tournament?: string | null,
  ): PlayerInsights | null {
    if (!this.esports.player(playerId)) return null;
    const all = this.esports.playerGames(playerId).filter((g) => g.won !== null);
    const scoped = this.scopePlayerGames(all, year, tournament);
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string | null) => {
      if (!id) return null;
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id) ?? null;
    };
    return {
      honors: this.playerHonors(all),
      timeline: this.withEarlyStints(
        playerId,
        careerTimeline(all).map((x) => ({ ...x, team: teamOf(x.teamId) })),
      ),
      trend: yearTrend(all),
      vsTeams: vsTeams(scoped).map((x) => ({ ...x, team: teamOf(x.teamId) })),
      lanes: laneMatchups(scoped, this.esports.laneOpponents(playerId)).map((x) => ({
        ...x,
        team: teamOf(x.teamId),
      })),
      style: matchStyle(scoped),
    };
  }

  /**
   * 選手的冠亞季：對每支待過的隊伍整理賽事分段與名次（同隊伍頁榮譽，ADR-053），
   * 只算選手本人在該分段替這隊出賽過的（替補沒上場的不算）。
   */
  /**
   * 隊伍生涯補上 2015 年前的經歷（使用者 2026-11-24：Faker 的 SKT T1 2013–2014 沒算到）：
   * 本機比賽資料從 2015 年開始，2015 年前出道的人另外用 Leaguepedia 的早期隊伍（`sync:debuts`）。
   * 同一組織的分隊（SK Telecom T1 2、SK Telecom T1 K）合成一段；和本機第一段是同一隊（名稱或別名相同）就把起點往前延，
   * 否則另外加一段。早期場數沒有勝負紀錄，只標場數、不算進勝率。
   */
  private withEarlyStints(playerId: string, timeline: PlayerInsights["timeline"]) {
    const early = playerEarlyStints(playerId);
    if (early.length === 0) return timeline;
    const org = (name: string) => name.replace(/\s+(K|S|2|#\d+|Academy)$/i, "").trim();
    const groups: Array<{ name: string; first: string; last: string; games: number }> = [];
    for (const e of early) {
      const g = groups.find((x) => x.name === org(e.team));
      if (g) {
        g.first = e.first < g.first ? e.first : g.first;
        g.last = e.last > g.last ? e.last : g.last;
        g.games += e.games;
      } else groups.push({ name: org(e.team), first: e.first, last: e.last, games: e.games });
    }
    groups.sort((a, b) => a.first.localeCompare(b.first));
    const out = [...timeline];
    const oldest = out.at(-1);
    // 隊名比對含 Leaguepedia 的改名紀錄（SK Telecom T1 → T1），舊隊名也對得到。
    const renames = readResults().renames;
    const names = (t: Team | null) =>
      t ? new Set(expandTeamNames([t.name, ...t.aliases], renames)) : new Set<string>();
    // 由新到舊處理：最後一段早期隊伍和本機第一段同隊就合併，其餘依序接在後面。
    for (const g of [...groups].reverse()) {
      const last = out.at(-1);
      if (last && last === oldest && names(last.team).has(teamNameKey(g.name))) {
        out[out.length - 1] = { ...last, from: g.first, earlyGames: g.games };
        continue;
      }
      const team = this.esports.teams().find((t) => names(t).has(teamNameKey(g.name))) ?? null;
      out.push({
        teamId: team?.id ?? "",
        team,
        teamName: g.name,
        from: g.first,
        to: g.last,
        games: 0,
        wins: 0,
        rate: null,
        earlyGames: g.games,
      });
    }
    return out;
  }

  private playerHonors(games: ReturnType<EsportsRepository["playerGames"]>): PlayerHonor[] {
    const honors = new Map<string, PlayerHonor>();
    for (const teamId of new Set(games.map((g) => g.teamId))) {
      const team = this.esports.team(teamId);
      if (!team) continue;
      const series = this.esports.seriesOfTeam(teamId);
      const completed = this.esports
        .teamGames(teamId)
        .filter((g) => g.status === "completed" && g.winnerTeamId);
      const tournaments = this.tournamentsOf(series, completed, teamId);
      this.attachPlacements(team, tournaments);
      for (const t of tournaments) {
        const n = t.placement?.placeNumber ?? null;
        if (!t.placement?.decisive || n === null || n > 3) continue;
        const played = games.some(
          (g) =>
            g.teamId === teamId &&
            g.competitionId === t.competition.id &&
            g.scheduledAt >= t.firstAt &&
            g.scheduledAt <= t.lastAt,
        );
        if (!played) continue;
        const place = n as 1 | 2 | 3;
        const id = `${t.competition.id}:${place}`;
        const h = honors.get(id) ?? { competition: t.competition, place, items: [] };
        h.items.push({ year: t.year, label: t.split ? `${t.year} ${t.split}` : `${t.year}`, team });
        honors.set(id, h);
      }
    }
    const order = new Map(SUPPORTED_COMPETITIONS.map((c, i) => [c.id, i]));
    const rank = (h: PlayerHonor) =>
      (h.competition.kind === "international" ? 0 : 100) + (order.get(h.competition.id) ?? 99);
    for (const h of honors.values()) h.items.sort((a, b) => b.year - a.year);
    return [...honors.values()].sort((a, b) => rank(a) - rank(b) || a.place - b.place);
  }

  /** 選手每局所屬的賽事分段鍵（同隊伍頁：賽事＋年份＋分段）。 */
  private playerGameKey() {
    const kinds = new Map<string, Competition | null>();
    return (g: { competitionId: string; scheduledAt: string; stage: string | null }) => {
      if (!kinds.has(g.competitionId))
        kinds.set(g.competitionId, this.esports.competition(g.competitionId));
      const c = kinds.get(g.competitionId);
      return tournamentKey_(
        g.competitionId,
        yearOf(g.scheduledAt),
        c ? splitOf(g.stage, c.kind) : null,
      );
    };
  }

  /** 依年份或賽事分段篩選選手的局；分段優先。 */
  private scopePlayerGames<
    G extends { competitionId: string; scheduledAt: string; stage: string | null },
  >(games: G[], year?: number | null, tournament?: string | null): G[] {
    if (tournament) {
      const keyOf = this.playerGameKey();
      return games.filter((g) => keyOf(g) === tournament);
    }
    return year ? games.filter((g) => yearOf(g.scheduledAt) === year) : games;
  }

  /** 選手出賽過的賽事分段（新到舊），各附局數（選手頁年份／分段選單，比照隊伍頁）。 */
  playerTournaments(playerId: string): PlayerTournament[] {
    const keyOf = this.playerGameKey();
    const out = new Map<string, PlayerTournament>();
    for (const g of this.esports.playerGames(playerId)) {
      const c = this.esports.competition(g.competitionId);
      if (!c) continue;
      const key = keyOf(g);
      const split = splitOf(g.stage, c.kind);
      const t = out.get(key) ?? {
        key,
        competition: c,
        split,
        label: tournamentLabel(c, split),
        year: yearOf(g.scheduledAt),
        firstAt: g.scheduledAt,
        games: 0,
      };
      t.games++;
      if (g.scheduledAt < t.firstAt) t.firstAt = g.scheduledAt;
      out.set(key, t);
    }
    return [...out.values()].sort((a, b) => b.firstAt.localeCompare(a.firstAt));
  }

  /** 選手有出賽的年份（新到舊）：各年局數與參加的賽事（選手頁年份選單，使用者 2026-11-04 比照隊伍頁）。 */
  playerYears(
    playerId: string,
  ): Array<{ year: number; games: number; competitions: Competition[] }> {
    const byYear = new Map<number, { games: number; competitions: Map<string, Competition> }>();
    for (const g of this.esports.playerGames(playerId)) {
      const year = Number(g.scheduledAt.slice(0, 4));
      const entry = byYear.get(year) ?? { games: 0, competitions: new Map() };
      entry.games++;
      const c = this.esports.competition(g.competitionId);
      if (c) entry.competitions.set(c.id, c);
      byYear.set(year, entry);
    }
    return [...byYear.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, e]) => ({ year, games: e.games, competitions: [...e.competitions.values()] }));
  }

  /**
   * 選手資料；year 指定時，戰績、KDA、分均、英雄池、出賽歷程只算該年（選手頁年份選單，使用者 2026-11-04）。
   * 近期對局永遠是最新的 15 局，不受年份影響。
   */
  /**
   * 選手歷年（全部年份）在某個位置上的英雄紀錄（比對頁英雄池第二行，ADR-350）：
   * 只算這個位置的局，換路打的局不列入；`role` 為 null 時不篩選。依局數多到少。
   */
  championRecords(
    playerId: string,
    role: string | null,
  ): Array<{
    championId: string;
    games: number;
    wins: number;
    slug: string | null;
    name: string | null;
    image: string | null;
  }> {
    const version = this.catalog.activePatch(this.locale)?.version ?? null;
    const names = version ? this.catalog.championNamesEnglish(version, this.locale) : new Map();
    const by = new Map<string, { games: number; wins: number }>();
    for (const g of this.esports.playerGames(playerId)) {
      if (g.won === null || !g.championId || (role && g.role !== role)) continue;
      const e = by.get(g.championId) ?? { games: 0, wins: 0 };
      e.games++;
      if (g.won) e.wins++;
      by.set(g.championId, e);
    }
    return [...by]
      .map(([championId, e]) => {
        const n = names.get(championId);
        return {
          championId,
          ...e,
          slug: n?.slug ?? null,
          name: n?.name ?? null,
          image: n?.image && version ? championImageUrl(version, n.image) : null,
        };
      })
      .sort((a, b) => b.games - a.games);
  }

  player(playerId: string, year?: number | null, tournament?: string | null): PlayerProfile | null {
    const player = this.esports.player(playerId);
    if (!player) return null;
    const current = this.esports.currentTeamOf(playerId, this.now().toISOString().slice(0, 10));
    const allGames = this.esports.playerGames(playerId).filter((g) => g.won !== null);
    const games = this.scopePlayerGames(allGames, year, tournament);
    const version = this.catalog.activePatch(this.locale)?.version ?? null;
    // 選手頁是統計頁：英雄名稱用英文。
    const names = version ? this.catalog.championNamesEnglish(version, this.locale) : new Map();
    const byChampion = new Map<
      string,
      { wins: number; games: number; stats: Array<(typeof games)[number]["stats"]> }
    >();
    for (const g of games) {
      if (!g.championId) continue;
      const entry = byChampion.get(g.championId) ?? { wins: 0, games: 0, stats: [] };
      entry.games++;
      if (g.won) entry.wins++;
      entry.stats.push(g.stats);
      byChampion.set(g.championId, entry);
    }
    const imageOf = (championId: string | null) => {
      const file = championId ? names.get(championId)?.image : undefined;
      return file && version ? championImageUrl(version, file) : null;
    };
    const competitionOf = this.competitionLookup();
    const teamCache = new Map<string, Team | null>();
    const teamOf = (id: string | null) => {
      if (!id) return null;
      if (!teamCache.has(id)) teamCache.set(id, this.esports.team(id));
      return teamCache.get(id)!;
    };
    // 30 場：選手頁先顯示 15 場，其餘收進 more（使用者 2026-11-23）。
    const recentGames: PlayerGameEntry[] = allGames.slice(0, 30).map((g) => ({
      gameId: g.gameId,
      seriesId: g.seriesId,
      ordinal: g.ordinal,
      scheduledAt: g.scheduledAt,
      minutes:
        g.startedAt && g.endedAt
          ? Math.round((Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 60000)
          : null,
      result: g.won === null ? null : g.won ? "W" : "L",
      opponent: teamOf(g.opponentId),
      championId: g.championId,
      championName: g.championId ? (names.get(g.championId)?.name ?? null) : null,
      championSlug: g.championId ? (names.get(g.championId)?.slug ?? null) : null,
      championImage: imageOf(g.championId),
      kills: g.stats?.kills ?? null,
      deaths: g.stats?.deaths ?? null,
      assists: g.stats?.assists ?? null,
    }));
    const competitions = groupRates(
      games.map((g) => ({
        key: `${g.competitionId}\u0000${g.teamId}`,
        won: g.won === true,
      })),
    ).map(({ key, ...r }) => {
      const [competitionId, teamId] = key.split("\u0000");
      return {
        competition: competitionOf(null, competitionId),
        teamCode: teamOf(teamId)?.code ?? null,
        teamId: teamOf(teamId)?.id ?? null,
        kda: toKdaSummary(
          sumKda(
            games
              .filter((g) => g.competitionId === competitionId && g.teamId === teamId)
              .map((g) => g.stats),
          ),
        ),
        ...r,
      };
    });
    const perMin = (
      pick: (st: NonNullable<(typeof games)[number]["stats"]>) => number | null,
      gs: typeof games = games,
    ) =>
      average(
        gs.map((g) => {
          const v = g.stats ? pick(g.stats) : null;
          if (v === null || !g.startedAt || !g.endedAt) return null;
          const minutes = (Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 60000;
          return minutes > 0 ? v / minutes : null;
        }),
      );
    const averagesOf = (gs: typeof games): PlayerAverages => ({
      csPerMin: perMin((st) => st.cs, gs),
      goldPerMin: perMin((st) => st.gold, gs),
      damagePerMin: perMin((st) => st.damage, gs),
      visionScore: average(gs.map((g) => g.stats?.visionScore)),
      visionPerMin: perMin((st) => st.visionScore ?? null, gs),
      goldDiff15: average(gs.map((g) => g.stats?.goldDiff15)),
      csDiff15: average(gs.map((g) => g.stats?.csDiff15)),
      xpDiff15: average(gs.map((g) => g.stats?.xpDiff15)),
      goldDiff10: average(gs.map((g) => g.stats?.goldDiff10)),
    });
    const averages = averagesOf(games);
    // 勝場與敗場分開平均（使用者 2026-11-23，ADR-509：總覽補「Wins vs Losses」）。
    const splitOf = (gs: typeof games) => ({
      games: gs.length,
      kda: toKdaSummary(sumKda(gs.map((g) => g.stats))),
      averages: averagesOf(gs),
    });
    const winLoss = {
      win: splitOf(games.filter((g) => g.won === true)),
      loss: splitOf(games.filter((g) => g.won === false)),
    };

    return {
      player,
      team: current?.team ?? null,
      role: current?.role ?? null,
      record: rate(games.filter((g) => g.won).length, games.length),
      kda: toKdaSummary(sumKda(games.map((g) => g.stats))),
      averages,
      winLoss,
      champions: [...byChampion.entries()]
        .map(([championId, c]) => ({
          championId,
          name: names.get(championId)?.name ?? null,
          slug: names.get(championId)?.slug ?? null,
          image: imageOf(championId),
          kda: toKdaSummary(sumKda(c.stats)),
          ...rate(c.wins, c.games),
        }))
        .sort((a, b) => b.games - a.games || (b.rate ?? 0) - (a.rate ?? 0)),
      recentGames,
      competitions,
    };
  }

  /** 兩隊在 `before` 之前已結束的交手紀錄（不含當場，避免洩漏結果）。 */
  /**
   * 兩名選手的交手紀錄（比對頁，ADR-188）：歷年所有在對面同場的局；
   * 兩人同位置交手過時，附上對線的 KDA 與分均傷害（a 的視角）。
   */
  playerVersus(
    aId: string,
    bId: string,
  ): {
    meetings: PlayerMeetings;
    lane: LaneMatchup | null;
    /** 交手系列賽的賽事與階段（比對頁交手清單，使用者 2026-11-10，ADR-351）。 */
    seriesInfo: Record<
      string,
      { competition: Competition; stage: string | null; aTeam: Team | null; bTeam: Team | null }
    >;
  } {
    const a = this.esports.playerGames(aId);
    const meetings = playerMeetings(a, this.esports.playerGames(bId));
    const lane =
      meetings.laneGames > 0
        ? (laneMatchups(
            a.filter((g) => g.won !== null),
            this.esports.laneOpponents(aId),
            Number.POSITIVE_INFINITY,
          ).find((x) => x.playerId === bId) ?? null)
        : null;
    const competitionOf = this.competitionLookup();
    const seriesInfo: Record<
      string,
      { competition: Competition; stage: string | null; aTeam: Team | null; bTeam: Team | null }
    > = {};
    const ids = new Set(meetings.series.map((m) => m.seriesId));
    for (const g of a)
      if (ids.has(g.seriesId) && !seriesInfo[g.seriesId])
        seriesInfo[g.seriesId] = {
          competition: competitionOf(null, g.competitionId),
          stage: g.stage,
          // 當時兩人所屬的隊伍（換隊後舊交手仍顯示當年的隊伍，使用者 2026-11-10）。
          aTeam: this.esports.team(g.teamId),
          bTeam: g.opponentId ? this.esports.team(g.opponentId) : null,
        };
    return { meetings, lane, seriesInfo };
  }

  headToHead(team1Id: string, team2Id: string, before?: string): HeadToHead {
    const meetings = this.esports
      .seriesOfTeam(team1Id)
      .filter(
        (s) =>
          s.status === "completed" &&
          (s.team1Id === team2Id || s.team2Id === team2Id) &&
          (!before || s.scheduledAt < before),
      )
      .map((s) => toFormEntry(s, team1Id));
    const sum = (f: (e: FormEntry) => number) => meetings.reduce((acc, e) => acc + f(e), 0);
    return {
      series: {
        team1: meetings.filter((m) => m.result === "W").length,
        team2: meetings.filter((m) => m.result === "L").length,
      },
      games: { team1: sum((m) => m.score?.[0] ?? 0), team2: sum((m) => m.score?.[1] ?? 0) },
      meetings,
    };
  }

  /**
   * 某賽事某年各隊的賽果（隊伍 ID → 系列賽戰績與最終名次），排行頁補官方 GPR 沒有的賽事用（ADR-106）。
   * 名次檔還沒有該屆結果時 placement 為 null，只有戰績。
   */
  eventResults(
    competitionId: string,
    year: number,
  ): Map<
    string,
    { placement: number | null; placeLabel: string | null; wins: number; losses: number }
  > {
    const series = this.esports
      .listSeries({ competitionIds: [competitionId] })
      .filter((s) => s.status === "completed" && s.scheduledAt.startsWith(String(year)));
    const results = readResults();
    const out = new Map<
      string,
      { placement: number | null; placeLabel: string | null; wins: number; losses: number }
    >();
    const add = (team: Team | null, mine: number | null, theirs: number | null) => {
      if (!team || mine === null || theirs === null || mine === theirs) return;
      let entry = out.get(team.id);
      if (!entry) {
        // 名次檔的隊名可能帶括號說明（Team Secret (Vietnamese Team)），比對時去掉；別名有 Team Secret 才對得上。
        const keys = new Set(expandTeamNames([team.name, ...team.aliases], results.renames));
        const row = results.rows.find(
          (r) =>
            r.competitionId === competitionId &&
            r.decisive &&
            r.dateStart.startsWith(String(year)) &&
            [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((name) =>
              keys.has(teamNameKey(name)),
            ),
        );
        entry = {
          placement: row?.placeNumber ?? null,
          placeLabel: row?.place ?? null,
          wins: 0,
          losses: 0,
        };
        out.set(team.id, entry);
      }
      if (mine > theirs) entry.wins++;
      else entry.losses++;
    };
    for (const s of series) {
      add(s.team1, s.team1Score, s.team2Score);
      add(s.team2, s.team2Score, s.team1Score);
    }
    return out;
  }

  /**
   * 比賽前的名單（系列賽頁 Rosters，使用者 2026-11-10）：`before` 當天在隊上的選手，
   * 出場數與 KDA 只算同一年、開賽前的局；同位置出場最多者為先發。比 `profile()` 輕很多（不算戰績表等）。
   */
  rosterBefore(teamId: string, before: string): TeamProfile["roster"] {
    const year = before.slice(0, 4);
    const entries = this.esports
      .roster(teamId, before.slice(0, 10))
      .filter((r) => r.role !== "coach");
    const withGames = entries.map((r) => {
      const played = this.esports
        .playerGames(r.playerId)
        .filter(
          (pg) =>
            pg.teamId === teamId && pg.scheduledAt < before && pg.scheduledAt.startsWith(year),
        );
      return {
        ...r,
        games: played.length,
        kda: toKdaSummary(sumKda(played.map((pg) => pg.stats))),
      };
    });
    const most = new Map<string, number>();
    for (const r of withGames) most.set(r.role, Math.max(most.get(r.role) ?? 0, r.games));
    return withGames.map((r) => ({
      ...r,
      status: (r.games >= (most.get(r.role) ?? 0) ? "starter" : "sub") as "starter" | "sub",
    }));
  }

  /**
   * 交手紀錄依目前陣容（ADR-328）：本場兩隊先發在 `seriesIds`（兩隊過去的交手）裡的出場紀錄，
   * 交給 `coreTally` 判斷哪些局雙方各有 3 名以上先發上場。
   */
  coreHeadToHead(
    team1Id: string,
    team2Id: string,
    starters1: readonly string[],
    starters2: readonly string[],
    seriesIds: ReadonlySet<string>,
  ): CoreTally {
    const side1 = new Set(starters1);
    const side2 = new Set(starters2);
    const hits: CoreHit[] = [];
    for (const r of this.esports.seriesParticipants([...seriesIds])) {
      const side =
        r.teamId === team1Id && side1.has(r.playerId)
          ? "team1"
          : r.teamId === team2Id && side2.has(r.playerId)
            ? "team2"
            : null;
      if (side) hits.push({ gameId: r.gameId, seriesId: r.seriesId, side, won: r.won });
    }
    return coreTally(hits);
  }

  /** 隊伍在 `before` 之前最近已結束的系列賽（新到舊）。 */
  form(teamId: string, before?: string, limit = 8): FormEntry[] {
    return this.esports
      .recentCompletedSeriesOfTeam(teamId, limit, before)
      .map((s) => toFormEntry(s, teamId));
  }

  /** 以系列賽 ID 或賽事 ID 取得賽事（同一次呼叫內快取）。 */
  private competitionLookup(): (seriesId: string | null, competitionId?: string) => Competition {
    const bySeries = new Map<string, string>();
    const byId = new Map<string, Competition>();
    return (seriesId, competitionId) => {
      let id = competitionId;
      if (!id && seriesId) {
        if (!bySeries.has(seriesId)) {
          bySeries.set(seriesId, this.esports.series(seriesId)!.competitionId);
        }
        id = bySeries.get(seriesId)!;
      }
      if (!byId.has(id!)) byId.set(id!, this.esports.competition(id!)!);
      return byId.get(id!)!;
    };
  }
}

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
/** 開賽時間（ISO）的年份；賽事分段依年份區分（ADR-031）。 */
const yearOf = (iso: string) => Number(iso.slice(0, 4));
/** 雷達母體的最低局數。 */
const MIN_RADAR_GAMES = 5;

/** 完整名單：每位選手的場次、平均 K/D/A 與 KDA；依位置、場次排序。 */
function playerLines(
  rows: Array<{
    player: Player;
    role: RosterEntry["role"];
    kills: number | null;
    deaths: number | null;
    assists: number | null;
    gameId?: string;
    damage?: number | null;
    won?: boolean;
  }>,
): TeamPlayerLine[] {
  type Row = (typeof rows)[number];
  // 同局本隊總擊殺、總傷害（參團率與傷害佔比的分母）。
  const teamKills = new Map<string, number>();
  const teamDamage = new Map<string, number>();
  for (const r of rows) {
    if (!r.gameId) continue;
    if (r.kills !== null) teamKills.set(r.gameId, (teamKills.get(r.gameId) ?? 0) + r.kills);
    if (r.damage != null) teamDamage.set(r.gameId, (teamDamage.get(r.gameId) ?? 0) + r.damage);
  }
  const ratio = (num: number, den: number) => (den > 0 ? num / den : null);
  const by = new Map<string, { player: Player; roles: Map<string, number>; rows: Row[] }>();
  for (const r of rows) {
    const e = by.get(r.player.id) ?? {
      player: r.player,
      roles: new Map<string, number>(),
      rows: [] as Row[],
    };
    e.roles.set(r.role, (e.roles.get(r.role) ?? 0) + 1);
    e.rows.push(r);
    by.set(r.player.id, e);
  }
  const order = (role: string) => {
    const i = ROLE_ORDER.indexOf(role);
    return i < 0 ? ROLE_ORDER.length : i;
  };
  return [...by.values()]
    .map((e) => {
      const role = [...e.roles].sort((a, b) => b[1] - a[1])[0][0] as RosterEntry["role"];
      const t = sumKda(e.rows);
      const decided = e.rows.filter((r) => r.won !== undefined);
      let kp = [0, 0];
      let dmg = [0, 0];
      for (const r of e.rows) {
        const tk = r.gameId ? teamKills.get(r.gameId) : undefined;
        if (tk && r.kills !== null && r.assists !== null)
          kp = [kp[0] + r.kills + r.assists, kp[1] + tk];
        const td = r.gameId ? teamDamage.get(r.gameId) : undefined;
        if (td && r.damage != null) dmg = [dmg[0] + r.damage, dmg[1] + td];
      }
      return {
        player: e.player,
        role,
        games: e.rows.length,
        avg:
          t.games > 0
            ? { kills: t.kills / t.games, deaths: t.deaths / t.games, assists: t.assists / t.games }
            : null,
        kda: toKdaSummary(t),
        winRate: ratio(decided.filter((r) => r.won).length, decided.length),
        killParticipation: ratio(kp[0], kp[1]),
        damageShare: ratio(dmg[0], dmg[1]),
      };
    })
    .sort((a, b) => order(a.role) - order(b.role) || b.games - a.games);
}

function toFormEntry(s: SeriesView, teamId: string): FormEntry {
  const isTeam1 = s.team1Id === teamId;
  const mine = isTeam1 ? s.team1Score : s.team2Score;
  const theirs = isTeam1 ? s.team2Score : s.team1Score;
  const known = mine !== null && theirs !== null;
  return {
    series: s,
    opponent: isTeam1 ? s.team2 : s.team1,
    score: known ? [mine, theirs] : null,
    result: !known || mine === theirs ? null : mine > theirs ? "W" : "L",
  };
}

function shareRate(values: Array<boolean | null>): Rate {
  const s = share(values);
  return { wins: s.wins, games: s.games, rate: s.rate };
}

/** 依 key 分組計算勝率，保留第一次出現的順序（輸入為新到舊）。 */
function groupRates<K>(rows: Array<{ key: K; won: boolean }>): Array<Rate & { key: K }> {
  const groups = new Map<K, { wins: number; games: number }>();
  for (const r of rows) {
    const g = groups.get(r.key) ?? { wins: 0, games: 0 };
    g.games++;
    if (r.won) g.wins++;
    groups.set(r.key, g);
  }
  return [...groups.entries()].map(([key, g]) => ({ key, ...rate(g.wins, g.games) }));
}

/** 隊伍資料的短期快取（見 TeamService.profile）：資料庫 → 參數＋分鐘 → 結果。 */
const PROFILE_CACHE = new WeakMap<Database.Database, Map<string, TeamProfile | null>>();

export function getTeamService(): TeamService {
  return new TeamService(getDatabase());
}
