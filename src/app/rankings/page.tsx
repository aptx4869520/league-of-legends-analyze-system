import { topCoachesByIntlScore } from "@/server/services/esports/coach-score";
import { DASH_TINT, LOSS_TINT, WIN_TINT } from "@/features/common/record-text";
import { TeamLeaders, type TeamLeader } from "@/features/rankings/team-leaders";
import { RoleBp, RoleChampions } from "@/features/rankings/role-champions";
import { getStatsService } from "@/server/services/stats/stats-service";
import { PodiumTable } from "@/features/rankings/podium-table";
import { RoleLeaders } from "@/features/rankings/role-leaders";
import { internationalPodiums } from "@/server/services/esports/international-podiums";
import {
  SoloqLpLeaders,
  SoloqWinLeaders,
  TierMixByServer,
  TierShareTable,
} from "@/features/rankings/tier-mix";
import type { ProSoloqRow } from "@/lib/domain/pro-soloq";
import { playerRating, teamRosterInsight } from "@/server/services/esports/player-profile-extras";
import { midpointTone, topRankTone } from "@/lib/stats/metric-tone";
import { PlayerRatingTable } from "@/features/rankings/player-rating-table";
import {
  TEAM_RATING_VIEWS,
  TeamRatingPanel,
  type ChangeOrder,
  type TeamRatingView,
} from "@/features/rankings/team-rating-view";
import {
  pastRankings,
  ratingHistoryYears,
  teamRankings,
} from "@/server/services/esports/team-rankings";
import { playerRankings } from "@/server/services/esports/player-rankings";
import type { Metadata } from "next";
import { PeriodTabs } from "@/features/common/period-tabs";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment, Suspense } from "react";
import { FilterMenu } from "@/features/common/filter-menu";
import { PageScrollEdges } from "@/features/common/page-scroll-edges";
import {
  CalendarDays,
  CalendarRange,
  House,
  Plane,
  Trophy,
  RankWings,
  CoachHeadsetStar,
  MedalTeam,
  MedalPlayer,
  ShieldScore,
  Table2,
  ChartBarStacked,
  Columns3,
  ChartScatter,
  ArrowDownUp,
} from "@/features/common/icons";
import { ProSoloqTableView, roleKey, type ChampionMeta } from "@/features/rankings/pro-soloq-view";
import { DailyBoardView } from "@/features/rankings/daily-board";
import {
  DAILY_PERIODS,
  proSoloqDaily,
  type DailyPeriod,
} from "@/server/services/soloq/pro-soloq-daily";
import { loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { Activity } from "lucide-react";
import { DEFAULT_LOCALE, getCatalogService } from "@/server/services/catalog/catalog-service";
import { championImageUrl } from "@/lib/catalog/images";
import { proSoloqTable } from "@/server/services/soloq/pro-soloq-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { MiniBar, RoleIcon, roleName } from "@/features/common/viz";
import { AllRegionsMark } from "@/features/schedule/all-regions-mark";
import {
  CoachRatingTable,
  coachRegionTop,
  type CoachRatingMode,
} from "@/features/rankings/coach-rating-view";
import {
  coachCareerRankings,
  coachRatingYears,
  coachSeasonRankings,
} from "@/server/services/esports/coach-rankings";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { MedalTrophy } from "@/features/schedule/placement";
import { TeamMark } from "@/features/schedule/team-mark";
import { TeamSearch, type SearchElsewhere } from "@/features/schedule/team-search";
import { RankRow } from "@/features/rankings/rank-row";
import { CompareToggle, CompareTray } from "@/features/compare/compare-select";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { PageShell } from "@/features/shell/page-shell";
import type { GprInternational, GprLeague, GprSnapshot, GprTeam } from "@/lib/domain/gpr";
import { formatDateTime } from "@/lib/format";
import type { Role, Team } from "@/lib/domain/esports";
import { getTeamService, type FormEntry } from "@/server/services/esports/team-service";
import { RankTrend } from "@/features/rankings/rank-trend";
import { FormStrip } from "@/features/schedule/form-strip";
import { RankMovement } from "@/features/rankings/rank-movement";
import { gprYears, pairGprTeams, readGpr } from "@/server/services/rankings/gpr-service";
import { Missing, orMissing } from "@/features/common/missing";

export const metadata: Metadata = { title: "Rankings · Wardlight" };

/**
 * 全球排行（LoL Esports Global Power Rankings，ADR-029）：名次、升降、分數、勝負、國際賽、近期走勢，
 * 右欄為賽區強度。資料為公開網頁擷取（npm run sync:gpr），非官方 API。
 */
export default function RankingsPage(props: PageProps<"/rankings">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <Rankings {...props} />
    </Suspense>
  );
}

/** 國際賽各占一欄；欄名放表頭，每列只放結果，文字才會上下對齊。 */
const EVENTS: Array<{ key: GprInternational["event"]; label: string; short: string }> = [
  { key: "first_stand", label: "First Stand", short: "FS" },
  { key: "msi", label: "MSI", short: "MSI" },
  { key: "ewc", label: "EWC", short: "EWC" },
  { key: "worlds", label: "Worlds", short: "WLD" },
];

/** GPR 賽區代稱 → 本站賽事 ID（用本機 Logo，和其他頁一樣）；對不到的改用 lolesports 的圖。 */
const LEAGUE_COMPETITION: Record<string, string> = {
  lck: "lck",
  lpl: "lpl",
  lec: "lec",
  lcs: "lcs",
  lcp: "lcp",
  "cblol-brazil": "cblol",
};

/** lolesports 圖片網址是 http，換成 https 避免混合內容。 */
const httpsImage = (src: string | null) => src?.replace(/^http:\/\//, "https://") ?? null;

async function Rankings({ searchParams }: PageProps<"/rankings">) {
  await connection();
  const sp = await searchParams;
  const years = gprYears();
  const year = years.includes(Number(sp.year)) ? Number(sp.year) : years[0];
  const data = year ? readGpr(year) : null;
  if (!data) {
    return (
      <PageShell>
        <h1 className="sr-only">Rankings</h1>
        <div className="mt-6 rounded-xl bg-surface p-6">
          <NoteTip label="尚未下載全球排行。執行 npm run sync:gpr（可加 -- --year 2025）。" />
        </div>
      </PageShell>
    );
  }
  const s = data.snapshot;
  const league = typeof sp.league === "string" ? sp.league : null;
  // Pro SoloQ 分頁（ADR-181）：職業選手個人單排，本地／International（海外伺服器、對到國際賽，ADR-186）分開。
  // 舊網址的 scope=abroad、scope=event 也視同 International；內部仍以 abroad 表示「非本地伺服器」。
  const view =
    sp.view === "soloq"
      ? "soloq"
      : sp.view === "daily"
        ? "daily"
        : sp.view === "players"
          ? "players"
          : sp.view === "rating"
            ? "rating"
            : sp.view === "coach"
              ? "coach"
              : "teams";
  // Team Rating 的檢視（使用者 2026-11-28：A 表格＋B／C／D 切換＋去年→今年）。
  const tv: TeamRatingView = TEAM_RATING_VIEWS.includes(sp.tv as TeamRatingView)
    ? (sp.tv as TeamRatingView)
    : "table";
  const changeOrder: ChangeOrder = sp.order === "fall" ? "fall" : "rise";
  // 年份選單（使用者 2026-11-28，先做「去年陣容」切換鈕，再改成可看過去各年的下拉選單）：
  // 選過去的年份時整份換成那年的先發陣容與分數，比較欄改成 vs 今年（最新）。
  const ratingYear = Number(sp.ry) || null;
  // Coach Rating（使用者 2026-11-28，A 表格＋C 今年／生涯切換＋D 右欄各賽區前五）。
  const coachMode: CoachRatingMode = sp.cm === "career" ? "career" : "season";
  const coachYears = coachRatingYears();
  const coachYear = coachYears.includes(Number(sp.cy)) ? Number(sp.cy) : coachYears[0];
  // 每日戰況（ADR-218）：近 1／3／7／14 天，預設 7 天；賽事篩選看國際賽期間的海外單排。
  const days: DailyPeriod = DAILY_PERIODS.includes(Number(sp.days) as DailyPeriod)
    ? (Number(sp.days) as DailyPeriod)
    : 7;
  // 每日戰況的賽區選單也有國際賽（使用者 2026-11-08）：值含「:」時是國際賽（例如 worlds:2026）。
  const dailyCompetition = view === "daily" && league?.includes(":") ? league : null;
  const dailyEvent = null;
  const scope = ["international", "abroad", "event"].includes(String(sp.scope)) ? "abroad" : "home";
  // International 依國際賽篩選（ADR-184）：賽事 key（例如 worlds:2026）或 other（沒對到賽事）。
  const event = scope === "abroad" && typeof sp.event === "string" ? sp.event : null;
  const role = typeof sp.role === "string" && ROLES.includes(sp.role) ? sp.role : null;
  const rows = league ? s.teams.filter((t) => t.league?.slug === league) : s.teams;
  const leagues = [
    ...new Map(s.teams.flatMap((t) => (t.league ? [[t.league.slug, t.league]] : []))).values(),
  ] as GprLeague[];
  const local = pairGprTeams(s, getTeamService().teams());
  // 官方 GPR 沒有 EWC：這一欄用本站賽果（ADR-106）。
  const ewcResults = getTeamService().eventResults("ewc", year);
  const ewcOf = (t: GprTeam): GprInternational | undefined => {
    const team = local.get(t.id);
    const r = team && ewcResults.get(team.id);
    if (!r) return undefined;
    return {
      event: "ewc",
      name: "Esports World Cup",
      state: "completed",
      placement: r.placement,
      placeLabel: r.placeLabel ?? undefined,
      record: { wins: r.wins, losses: r.losses },
    };
  };
  const href = (p: {
    year?: number;
    league?: string | null;
    view?: "teams" | "soloq" | "daily" | "players" | "rating" | "coach";
    cm?: CoachRatingMode;
    cy?: number;
    tv?: TeamRatingView;
    order?: ChangeOrder;
    ry?: number | null;
    scope?: "home" | "abroad";
    role?: string | null;
    event?: string | null;
    days?: DailyPeriod;
  }) => {
    const q = new URLSearchParams();
    const v = p.view ?? view;
    if (v === "daily") {
      q.set("view", "daily");
      const d = p.days ?? days;
      if (d !== 7) q.set("days", String(d));
      const r = p.role === undefined ? role : p.role;
      if (r) q.set("role", r);
      const e = p.event === undefined ? (p.view ? null : dailyEvent) : p.event;
      if (e) q.set("event", e);
    } else if (v === "soloq") {
      q.set("view", "soloq");
      const sc = p.scope ?? scope;
      if (sc === "abroad") q.set("scope", "international");
      const r = p.role === undefined ? role : p.role;
      if (r) q.set("role", r);
      // 換分類時清掉賽事篩選。
      const e = p.event === undefined ? (p.scope ? null : event) : p.event;
      if (sc === "abroad" && e) q.set("event", e);
    } else if (v === "coach") {
      q.set("view", "coach");
      const m = p.cm ?? (p.view ? "season" : coachMode);
      if (m === "career") q.set("cm", "career");
      const y = p.cy ?? (p.view ? coachYears[0] : coachYear);
      if (m === "season" && y !== coachYears[0]) q.set("cy", String(y));
    } else if (v === "rating") {
      q.set("view", "rating");
      const t = p.tv ?? (p.view ? "table" : tv);
      if (t !== "table") q.set("tv", t);
      const o = p.order ?? (p.tv || p.view ? "rise" : changeOrder);
      if (t === "change" && o === "fall") q.set("order", "fall");
      const ry = p.ry === undefined ? (p.view ? null : ratingYear) : p.ry;
      if (ry) q.set("ry", String(ry));
    } else {
      if (v === "players") {
        q.set("view", "players");
        const r = p.role === undefined ? role : p.role;
        if (r) q.set("role", r);
      }
      const y = p.year ?? year;
      if (y !== years[0]) q.set("year", String(y));
    }
    const l = p.league === undefined ? league : p.league;
    if (l) q.set("league", l);
    const qs = q.toString();
    return qs ? `/rankings?${qs}` : "/rankings";
  };
  // 長條用本表的最低到最高（使用者 2026-11-08：以最高分為基準時長度幾乎一樣，看不出差距）。
  const rangeOf = (values: number[]) =>
    values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };
  const scoreRange = rangeOf(rows.map((t) => t.score));
  // 本站戰隊評分（使用者 2026-11-25）：只在隊伍排行、今年的表讀（評分是今年的轉會看板）。
  const oursCache = new Map<string, number | null>();
  const oursOf = (t: GprTeam): number | null => {
    const lt = local.get(t.id);
    if (!lt || view !== "teams" || year !== years[0]) return null;
    if (!oursCache.has(lt.id)) oursCache.set(lt.id, teamRosterInsight(lt.id)?.score ?? null);
    return oursCache.get(lt.id)!;
  };
  // 本站評分在這張表裡的名次：前三黃、第一名流光（評分是五人合計，不適用 0～100 色階）。
  const oursSorted = rows
    .map((t) => oursOf(t))
    .filter((v): v is number => v !== null)
    .sort((a, b) => b - a);
  const oursRankOf = (t: GprTeam) => {
    const v = oursOf(t);
    return v === null ? null : oursSorted.indexOf(v) + 1;
  };
  // 右欄的隊伍前五（使用者 2026-11-26）：戰隊評分前五、單局勝率前五，跟著目前的賽區篩選。
  const ratingLeaders: TeamLeader[] =
    view === "teams"
      ? rows
          .flatMap((t) => {
            const v = oursOf(t);
            const lt = local.get(t.id) ?? null;
            return v === null
              ? []
              : [
                  {
                    key: t.id,
                    team: lt,
                    name: lt?.code ?? t.code ?? t.name,
                    v,
                  },
                ];
          })
          .sort((a, b) => b.v - a.v)
          .slice(0, 5)
          .map((x) => ({
            key: x.key,
            team: x.team,
            name: x.name,
            value: String(Math.round(x.v)),
            tone: "text-foreground",
            tip: `戰隊評分 ${x.v.toFixed(1)}（五個先發的選手評分＋近期成就加分）`,
          }))
      : [];
  const winLeaders: TeamLeader[] =
    view === "teams"
      ? rows
          .flatMap((t) => {
            const g = t.gameRecord.wins + t.gameRecord.losses;
            return g >= 20 ? [{ t, g, rate: t.gameRecord.wins / g }] : [];
          })
          .sort((a, b) => b.rate - a.rate || b.g - a.g)
          .slice(0, 5)
          .map(({ t, rate }) => {
            const lt = local.get(t.id) ?? null;
            const pct = Math.round(rate * 100);
            return {
              key: t.id,
              team: lt,
              name: lt?.code ?? t.code ?? t.name,
              value: `${pct}%`,
              tone: midpointTone(pct, 50, 15),
              tip: `單局 ${t.gameRecord.wins}-${t.gameRecord.losses}、系列賽 ${t.matchRecord.wins}-${t.matchRecord.losses}`,
            };
          })
      : [];
  // 近 5 場系列賽（本機賽程）；只在隊伍排行讀。
  const formById = new Map(
    view === "teams"
      ? rows.flatMap((t) => {
          const lt = local.get(t.id);
          return lt ? [[t.id, getTeamService().form(lt.id, undefined, 5)] as const] : [];
        })
      : [],
  );

  // 選手評分排行只在 Players 分頁讀（使用者 2026-11-25）。
  const playerRows =
    view === "players"
      ? playerRankings(year, { role: (role as Role | null) ?? null, leagueSlug: league })
      : [];
  // 戰隊評分排行只在 Team Rating 分頁讀。
  const ratingAll = view === "rating" ? teamRankings() : null;
  const coachRows =
    view === "coach"
      ? coachMode === "career"
        ? coachCareerRankings()
        : coachSeasonRankings(coachYear)
      : [];
  const coachTop = view === "coach" ? coachRegionTop(coachRows, coachMode) : [];
  const ratingYears = ratingAll ? [ratingAll.year, ...ratingHistoryYears()] : [];
  // 選的年份沒有陣容檔（還沒跑 sync:team-ratings -- --all）時退回本季。
  const teamRating =
    ratingAll && ratingYear && ratingYear !== ratingAll.year
      ? (pastRankings(ratingYear) ?? ratingAll)
      : ratingAll;
  // 右欄各賽區前五（使用者 2026-11-28）；rows 已依分數排序，賽區順序即各賽區最高分的順序。
  const regionTop: Array<{ league: string; code: string; items: TeamLeader[] }> = [];
  for (const r of teamRating?.rows ?? []) {
    if (league && r.league !== league && !league.startsWith(`${r.league}-`)) continue;
    let g = regionTop.find((x) => x.league === r.league);
    if (!g) regionTop.push((g = { league: r.league, code: r.leagueCode, items: [] }));
    if (g.items.length >= 5) continue;
    g.items.push({
      key: r.teamId,
      team: r.team,
      name: r.code,
      value: r.score.toFixed(1),
      tone: "text-foreground",
      tip: `戰隊評分 ${r.score.toFixed(1)}（全球第 ${r.rank}、賽區第 ${r.leagueRank}）`,
    });
  }
  // Pro SoloQ 的資料只在這個分頁讀。
  const soloq = view === "soloq" ? proSoloqTable(scope, { event }) : null;
  const board =
    view === "daily"
      ? proSoloqDaily({
          days,
          league: dailyCompetition ? null : league,
          role,
          competition: dailyCompetition,
        })
      : null;
  // 右欄「各路熱門 BP」用最近有職業比賽資料的年份（休賽季跨年時仍顯示上一季）。
  const bpYear = getStatsService().years()[0] ?? new Date().getFullYear();
  // 每日戰況的隊伍卡片依隊伍強度排名（全球排行 GPR 名次）排序（使用者 2026-11-09）；沒有名次的排在後面，
  // 維持原本的場數多到少。
  const gprRank = new Map(s.teams.map((t) => [t.id, t.rank]));
  const dailyTeams = board
    ? [...board.teams].sort(
        (a, b) => (gprRank.get(a.gprTeamId) ?? Infinity) - (gprRank.get(b.gprTeamId) ?? Infinity),
      )
    : [];
  const soloqRows = (soloq?.rows ?? []).filter(
    (r) => (!league || r.leagueSlug === league) && (!role || roleKey(r.position) === role),
  );

  // 搜尋找不到時提示在哪裡（使用者 2026-11-08）：目前篩選下看不到、但其他賽區／路線／分類有的列。
  const leagueName = new Map(leagues.map((l) => [l.slug, l.name]));
  const elsewhere: SearchElsewhere[] = [];
  if (soloq) {
    const rowKey = (r: { gprTeamId: string | null; teamName: string; playerName: string }) =>
      `${r.gprTeamId ?? r.teamName}|${r.playerName}`;
    const visible = new Set(soloqRows.map(rowKey));
    for (const sc of ["home", "abroad"] as const) {
      const table = sc === scope && !event ? soloq : proSoloqTable(sc);
      for (const r of table.rows) {
        if (sc === scope && visible.has(rowKey(r))) continue;
        const rk = roleKey(r.position);
        elsewhere.push({
          search: [r.playerName, r.teamName, ...r.accounts.map((a) => a.gameName)]
            .join(" ")
            .toLowerCase(),
          label: r.playerName,
          where: [
            r.teamName,
            r.leagueSlug ? leagueName.get(r.leagueSlug) : null,
            rk ? roleName(rk, "en") : null,
            sc === "abroad" ? "International" : "Home Server",
          ]
            .filter(Boolean)
            .join(" · "),
          href: href({ scope: sc, league: r.leagueSlug, role: rk }),
        });
      }
    }
  } else if (league) {
    for (const t of s.teams) {
      if (t.league?.slug === league) continue;
      const lt = local.get(t.id);
      elsewhere.push({
        search: [t.name, t.code, t.league?.name, lt?.name, lt?.code, ...(lt?.aliases ?? [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase(),
        label: lt?.name ?? t.name,
        where: t.league?.name ?? "–",
        href: href({ league: t.league?.slug ?? null }),
      });
    }
  }
  const teamById: Record<string, Team> = {};
  const logoById: Record<string, string | null> = {};
  const championMeta: Record<string, ChampionMeta> = {};
  const runeInfo: Record<number, { name: string; icon: string }> = {};
  if (soloq || board) {
    for (const t of getTeamService().teams()) {
      teamById[t.id] = t;
      logoById[t.id] = teamLogoSrc(t.id);
    }
    const catalog = getCatalogService();
    const version = catalog.resolveVersion().version;
    if (version && board) {
      const runes = await loadRuneCatalog(version, DEFAULT_LOCALE).catch(() => null);
      for (const [id, r] of Object.entries(runes?.runes ?? {})) runeInfo[Number(id)] = r;
    }
    if (version)
      for (const c of catalog.champions(version))
        championMeta[c.id] = {
          slug: c.slug,
          version: c.version,
          image: championImageUrl(c.version, c.image),
          name: c.name,
        };
  }

  const regionLink = "inline-flex h-9 items-center rounded-full px-2.5";
  return (
    <PageShell
      right={
        <LeagueStrength
          snapshot={s}
          // 段位組成只在 Pro SoloQ 分頁顯示（使用者 2026-11-26）：本地與海外兩類合併，才有各伺服器的帳號。
          // 跟著主表的篩選（使用者 2026-11-26：切換本地／國際伺服器、賽區、路線、賽事時右欄也要跟著變）。
          tierRows={view === "soloq" ? soloqRows : null}
          leagues={leagues}
          teams={teamById}
          extra={
            view === "teams" ? (
              <>
                {/* 順序（使用者 2026-11-26 交由我決定）：先看現在的實力（戰隊評分、勝率），再看歷史（國際賽獎盃）。 */}
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Rating
                  <SubTip
                    align="right"
                    label="本站戰隊評分前五：五個先發的選手評分加上近期成就加分（同轉會頁），跟著上方的賽區篩選。"
                  >
                    戰隊評分前五
                  </SubTip>
                </h2>
                <TeamLeaders items={ratingLeaders} />
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Win Rate
                  <SubTip
                    align="right"
                    label="今年單局勝率前五（GPR 統計的所有正式比賽，至少 20 局），跟著上方的賽區篩選；懸停看單局與系列賽戰績。"
                  >
                    勝率前五
                  </SubTip>
                </h2>
                <TeamLeaders items={winLeaders} />
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Podiums
                  <SubTip
                    align="right"
                    label="各賽區戰隊在 Worlds、MSI、First Stand、EWC 拿過幾次冠、亞、季軍（Leaguepedia 最終名次，3-4 並列算季軍；改名前的隊名併入現在的隊伍，例如 SK Telecom T1 → T1）。上方用賽區 Logo 切換；每格依序為冠、亞、季次數。"
                  >
                    國際賽獎盃
                  </SubTip>
                </h2>
                <PodiumTable regions={internationalPodiums()} />
              </>
            ) : view === "coach" && coachTop.length > 0 ? (
              <>
                {/* 各賽區教練前五（D，使用者 2026-11-28），跟著上方的賽區篩選。 */}
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Region Top 5
                  <SubTip
                    align="right"
                    label={
                      coachMode === "season"
                        ? `各賽區 ${coachYear} 教練評分前五（隊伍取那一年最後執教的隊伍），跟著上方的賽區篩選。`
                        : "各賽區生涯成就分前五（隊伍取最後一段任期），跟著上方的賽區篩選。"
                    }
                  >
                    各賽區前五
                  </SubTip>
                </h2>
                <div className="space-y-3">
                  {coachTop
                    .filter(
                      (g) => !league || g.league === league || league.startsWith(`${g.league}-`),
                    )
                    .map((g) => (
                      <div key={g.league}>
                        <p className="mb-2 flex items-center gap-1.5 px-1 text-xs text-muted">
                          <CompetitionMark competition={{ id: g.league }} size={14} />
                          {g.league.toUpperCase()}
                        </p>
                        <TeamLeaders items={g.items} />
                      </div>
                    ))}
                </div>
              </>
            ) : view === "rating" && teamRating ? (
              <>
                {/* 各賽區戰隊評分前五（使用者 2026-11-28）：賽區依最高分排序，跟著上方的賽區篩選。 */}
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Region Top 5
                  <SubTip
                    align="right"
                    label="各賽區戰隊評分前五：五個先發的選手評分加上成就加分（和左邊主表同一個分數），跟著上方的賽區篩選。"
                  >
                    各賽區前五
                  </SubTip>
                </h2>
                <div className="space-y-3">
                  {regionTop.map((g) => (
                    <div key={g.league}>
                      <p className="mb-2 flex items-center gap-1.5 px-1 text-xs text-muted">
                        <CompetitionMark competition={{ id: g.league }} size={14} />
                        {g.code}
                      </p>
                      <TeamLeaders items={g.items} />
                    </div>
                  ))}
                </div>
              </>
            ) : view === "players" ? (
              <>
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Role Leaders
                  <SubTip
                    align="right"
                    label="各路線選手評分前五名，跟著目前的賽區與年份篩選（出賽 20 局以上才列入）；最後是國際分數最高的五位現役教練（當年教練評分裡的國際賽賽段，主教練時期全額、其他教練算一半）。"
                  >
                    各路前五
                  </SubTip>
                </h2>
                <RoleLeaders
                  rows={playerRankings(year, { role: null, leagueSlug: league })}
                  coaches={topCoachesByIntlScore(year, 5)}
                />
              </>
            ) : view === "daily" && board ? (
              <>
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Hot Picks
                  <SubTip
                    align="right"
                    label="每條路線選用多、勝率也高的英雄：期間內職業選手（本站有選手紀錄的人）的單排對局合計，跟著上方的天數與賽區篩選；先取場數前 12 名，再依勝率取前五，至少 3 場才列入。懸停英雄看選用率。"
                  >
                    各路熱門英雄
                  </SubTip>
                </h2>
                <RoleChampions board={board} champions={championMeta} />
                <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
                  Pro BP
                  <SubTip
                    align="right"
                    label={`職業比賽各路線 BP% 前五（${bpYear} 年）：被選、被禁或被 Fearless 鎖定的局數占總局數的比例；每隻英雄歸到它最常被選的路線。第一行 BP%，第二行選用勝率。`}
                  >
                    各路熱門 BP
                  </SubTip>
                </h2>
                <RoleBp
                  stats={getStatsService().championStats({ year: bpYear }).champions}
                  champions={championMeta}
                />
              </>
            ) : null
          }
        />
      }
    >
      {/* 暗角從固定表頭的下緣開始（頂部列 3.5rem＋表頭），否則會被表頭蓋住。每日戰況沒有固定表頭，
          要貼齊頂部列（使用者 2026-11-09：多空 2rem 時隊名列沒被霧化、暗角從下面才開始）。 */}
      <PageScrollEdges />
      <h1 className="sr-only">Rankings</h1>
      {/* 勾選兩列後從底部進比對頁（ADR-188）。 */}
      <CompareTray />
      <div id="ranking-directory" className="space-y-4">
        {/* 賽區只放 Logo、名稱懸停才出現，年份用選單、搜尋在最右側（UI_DESIGN 原則 21、26）。 */}
        {/* 下距 8px（Tailwind 4 的 space-y 是加在前一個元素的下距，這裡直接蓋掉 16px）：篩選列 36px＋8px＝側欄標題 36px＋8px，表格和右欄第一張卡切齊（使用者 2026-11-26）。 */}
        <nav aria-label="Region" className="mb-2! flex flex-wrap items-center gap-1">
          {/* 檢視切換：隊伍排行（GPR）／職業選手個人單排（ADR-181）。 */}
          {/* 順序（使用者 2026-11-28）：三個排行（Player／Team Rankings、Rating，使用者 2026-11-28 調成 Player 在前）放一起，細線後接單排相關的 Pro SoloQ、Daily。
              大小依視覺份量微調：獎牌線條密、縮成 16，盾牌較窄、放大成 18，其餘 17（使用者 2026-11-28）。
              Team／Player Rankings 用同一條緞帶的獎牌，墜子是盾牌（隊伍）或人像（選手）。 */}
          <span role="group" aria-label="View" className="mr-2 flex items-center gap-1">
            {(
              [
                // 選手評分排行（使用者 2026-11-25）。
                [
                  "players",
                  "Player Rankings",
                  <MedalPlayer key="p" size={16} aria-hidden="true" />,
                ],
                ["teams", "Team Rankings", <MedalTeam key="t" size={16} aria-hidden="true" />],
                // 本站戰隊評分排行（使用者 2026-11-28）；Team Rankings 是 Riot 官方的全球排行（GPR）。
                ["rating", "Rating", <ShieldScore key="r" size={18} aria-hidden="true" />],
                // 教練排行（使用者 2026-11-28）：和其他排行放一起，用單色教練圖示。
                [
                  "coach",
                  "Coach Rating",
                  <CoachHeadsetStar key="c" size={17} aria-hidden="true" />,
                ],
                ["soloq", "Pro SoloQ", <RankWings key="s" size={17} aria-hidden="true" />],
                ["daily", "Daily", <Activity key="d" size={17} aria-hidden="true" />],
              ] as const
            ).map(([v, label, icon]) => (
              <Fragment key={v}>
                {v === "soloq" && <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-border" />}
                <Link
                  href={href({ view: v })}
                  aria-current={view === v ? "page" : undefined}
                  aria-label={label}
                  className={`${regionLink} ${view === v ? "glow-on" : "hover-glow"}`}
                >
                  {icon}
                  <span aria-hidden="true" className="tip-label">
                    <span>{label}</span>
                  </span>
                </Link>
              </Fragment>
            ))}
          </span>
          {/* 賽區收成下拉選單（使用者 2026-11-08）：按鈕顯示目前賽區的 Logo 與名稱。 */}
          <FilterMenu
            label="Region"
            icon={<AllRegionsMark size={16} />}
            plain
            items={[
              {
                key: "all",
                label: "All Regions",
                href: href({ league: null }),
                active: !league || !!dailyCompetition,
                icon: <AllRegionsMark size={16} />,
              },
              ...leagues.map((l) => ({
                key: l.slug,
                label: l.name,
                href: href({ league: l.slug }),
                active: league === l.slug,
                icon: <LeagueMark league={l} size={18} />,
              })),
            ]}
          />
          {/* 每日戰況：國際賽另成一個選單（使用者 2026-11-08：賽區和國際賽分開），選了只列參賽隊伍。 */}
          {view === "daily" && (
            <FilterMenu
              label="International"
              icon={<Trophy size={16} aria-hidden="true" />}
              plain
              items={[
                {
                  key: "all",
                  label: "All Events",
                  // 選了賽區時保留賽區；選了國際賽時回到全部。
                  href: href({ league: dailyCompetition ? null : league }),
                  active: !dailyCompetition,
                  icon: <Trophy size={16} aria-hidden="true" />,
                },
                ...(board?.internationals ?? []).map((w) => ({
                  key: w.key,
                  label: `${w.code} ${w.year}`,
                  href: href({ league: w.key }),
                  active: league === w.key,
                  icon: <CompetitionMark competition={{ id: w.competitionId }} size={18} />,
                })),
              ]}
            />
          )}
          {view === "daily" ? (
            <InfoTip
              label={`近期單排戰況：職業選手近 ${days === 1 ? "1 天" : `${days} 天`}的單排（本地與海外帳號都算），依隊伍分組；英雄依場數、勝場排序，圖示右下是場數、下方是勝敗，懸停看 KDA、GD@15、常遇對位與基石。範圍：各一級聯賽全部隊伍、GPR 前段與國際賽隊伍。LP 變化和${board?.lpBaseDate ? ` ${board.lpBaseDate} ` : "當天"}的快照比${board?.lpBaseDate ? "" : "（快照還沒累積到這麼多天，先不顯示）"}；GD@15、對位與基石只有 2026-11-08 之後同步的對局才有。${board?.syncedAt ? `最後同步 ${formatDateTime(board.syncedAt)}。` : "尚未同步。"}`}
            />
          ) : view === "soloq" ? (
            <InfoTip
              label={`帳號對應：OP.GG 職業選手清單（公開網頁擷取，非官方 API），只列今年有替該隊出賽的選手。牌位與對局：Riot API（本機個人金鑰）。範圍：各一級聯賽全部隊伍、GPR 前段與今年參加過國際賽的隊伍（與每日戰況同一份名單）。點近期場數可跳到該選手的每日戰況。本地＝選手所屬賽區的伺服器（LPL 的國服不在 Riot API 範圍內，以韓服為本地）；International＝國際賽期間在當地用的帳號：其他伺服器的對局，時間在賽程前 10 天到結束後 2 天、在推定的主辦伺服器（參賽選手海外對局最集中的伺服器）、隊伍有參賽；其他伺服器上沒對到賽事的帳號放在 Event 選單的 Other。這些帳號只在國際賽期間同步，其他時間沿用上次的資料。每位選手取牌位最高的帳號，其他帳號懸停在牌位上可看。${soloq?.syncedAt ? `最後同步 ${formatDateTime(soloq.syncedAt)}。` : "尚未同步。"}`}
            />
          ) : (
            <InfoTip
              label={`來源：LoL Esports Global Power Rankings（公開網頁擷取，非官方 API）。計算時間 ${s.calculatedAt ? formatDateTime(s.calculatedAt) : "未知"}，取得時間 ${formatDateTime(data.meta.fetchedAt)}。分數綜合對戰強度、近期表現、遊戲內表現與對手強度，公式未公開。FS＝First Stand、WLD＝Worlds；國際賽欄位為最終名次，進行中顯示目前戰績。`}
            />
          )}
          <span className="ml-auto flex items-center gap-1">
            {view === "daily" && (
              <>
                {/* 期間：收成橫向展開（使用者 2026-11-08）。平常只顯示目前的期間，滑過或鍵盤移入時其他期間往橫向展開。 */}
                <PeriodTabs
                  className="mr-1"
                  icon={<CalendarDays size={13} aria-hidden="true" />}
                  items={DAILY_PERIODS.map((d) => ({
                    key: String(d),
                    label: `${d}D`,
                    href: href({ days: d }),
                    active: days === d,
                  }))}
                />
                <FilterMenu
                  label="Role"
                  icon={<RoleIcon role="all" size={16} />}
                  align="right"
                  plain
                  items={[
                    {
                      key: "all",
                      label: "All Roles",
                      href: href({ role: null }),
                      active: !role,
                      icon: <RoleIcon role="all" size={16} />,
                    },
                    ...ROLES.map((r) => ({
                      key: r,
                      label: roleName(r, "en"),
                      href: href({ role: r }),
                      active: role === r,
                      icon: <RoleIcon role={r} size={16} />,
                    })),
                  ]}
                />
              </>
            )}
            {view === "soloq" && (
              <>
                {/* 本地／International（使用者 2026-11-08：國際賽期間當地的帳號另列一類，ADR-186）。 */}
                {(
                  [
                    ["home", "Home Server", <House key="h" size={16} aria-hidden="true" />],
                    ["abroad", "International", <Trophy key="a" size={16} aria-hidden="true" />],
                  ] as const
                ).map(([sc, label, icon]) => (
                  <Link
                    key={sc}
                    href={href({ scope: sc })}
                    aria-current={scope === sc ? "page" : undefined}
                    aria-label={label}
                    className={`${regionLink} ${scope === sc ? "glow-on" : "hover-glow"}`}
                  >
                    {icon}
                    <span aria-hidden="true" className="tip-label">
                      <span>{label}</span>
                    </span>
                  </Link>
                ))}
                {/* International 依國際賽篩選（ADR-184）；Other 只在有沒對到賽事的選手時出現。 */}
                {scope === "abroad" &&
                  soloq &&
                  (soloq.events.length > 0 || soloq.otherCount > 0) && (
                    <FilterMenu
                      label="Event"
                      icon={<CalendarRange size={14} aria-hidden="true" />}
                      align="right"
                      plain
                      items={[
                        {
                          key: "all",
                          label: "All Events",
                          href: href({ event: null }),
                          active: !event,
                          icon: <CalendarRange size={14} aria-hidden="true" />,
                        },
                        ...soloq.events.map((w) => ({
                          key: w.key,
                          label: `${w.code} ${w.year}`,
                          href: href({ event: w.key }),
                          active: event === w.key,
                          icon: <CompetitionMark competition={{ id: w.competitionId }} size={16} />,
                        })),
                        ...(soloq.otherCount > 0 || event === "other"
                          ? [
                              {
                                key: "other",
                                label: `Other (${soloq.otherCount})`,
                                href: href({ event: "other" }),
                                active: event === "other",
                                icon: <Plane size={14} aria-hidden="true" />,
                              },
                            ]
                          : []),
                      ]}
                    />
                  )}
                {/* 路線收成下拉選單（使用者 2026-11-08）。 */}
                <FilterMenu
                  label="Role"
                  icon={<RoleIcon role="all" size={16} />}
                  align="right"
                  plain
                  items={[
                    {
                      key: "all",
                      label: "All Roles",
                      href: href({ role: null }),
                      active: !role,
                      icon: <RoleIcon role="all" size={16} />,
                    },
                    ...ROLES.map((r) => ({
                      key: r,
                      label: roleName(r, "en"),
                      href: href({ role: r }),
                      active: role === r,
                      icon: <RoleIcon role={r} size={16} />,
                    })),
                  ]}
                />
              </>
            )}
            {view === "players" && (
              <FilterMenu
                label="Role"
                icon={<RoleIcon role="all" size={16} />}
                align="right"
                plain
                items={[
                  {
                    key: "all",
                    label: "All Roles",
                    href: href({ role: null }),
                    active: !role,
                    icon: <RoleIcon role="all" size={16} />,
                  },
                  ...ROLES.map((r) => ({
                    key: r,
                    label: roleName(r, "en"),
                    href: href({ role: r }),
                    active: role === r,
                    icon: <RoleIcon role={r} size={16} />,
                  })),
                ]}
              />
            )}
            {view === "coach" && (
              // 今年評分／生涯成就切換（C），今年模式才有年份選單。
              <>
                {coachMode === "season" && (
                  <FilterMenu
                    label="Year"
                    icon={<CalendarDays size={13} aria-hidden="true" />}
                    align="right"
                    plain
                    items={coachYears.map((y) => ({
                      key: String(y),
                      label: `'${String(y).slice(2)}`,
                      href: href({ cy: y }),
                      active: y === coachYear,
                    }))}
                  />
                )}
                <span role="group" aria-label="Coach rating mode" className="flex gap-1">
                  {(
                    [
                      [
                        "season",
                        "Season",
                        "當年的教練評分（聯賽／國際分欄）",
                        <CalendarDays key="s" size={16} aria-hidden="true" />,
                      ],
                      [
                        "career",
                        "Career",
                        "生涯成就分與冠軍數",
                        <Trophy key="c" size={16} aria-hidden="true" />,
                      ],
                    ] as const
                  ).map(([m, label, note, icon]) => (
                    <Tip
                      key={m}
                      label={`${label}：${note}`}
                      mode="float"
                      align="right"
                      side="above"
                    >
                      <Link
                        href={href({ cm: m })}
                        aria-current={coachMode === m ? "page" : undefined}
                        aria-label={label}
                        className={`${regionLink} ${coachMode === m ? "glow-on" : "hover-glow"}`}
                      >
                        {icon}
                      </Link>
                    </Tip>
                  ))}
                </span>
              </>
            )}
            {view === "rating" && ratingAll && ratingYears.length > 1 && teamRating && (
              // 年份選單：放篩選列而不是 Team Score 表頭，因為五種檢視都跟著換（使用者 2026-11-28）。
              <FilterMenu
                label="Year"
                icon={<CalendarDays size={13} aria-hidden="true" />}
                align="right"
                plain
                items={ratingYears.map((y) => ({
                  key: String(y),
                  label: `'${String(y).slice(2)}`,
                  href: href({ ry: y === ratingAll.year ? null : y }),
                  active: y === teamRating.year,
                }))}
              />
            )}
            {view === "rating" && (
              // 檢視切換（使用者 2026-11-28）：表格為主，組成長條／賽區分欄／散點圖／去年→今年。
              <span role="group" aria-label="Rating view" className="flex gap-1">
                {(
                  [
                    ["table", "Table", <Table2 key="a" size={16} aria-hidden="true" />],
                    [
                      "stack",
                      "Composition",
                      <ChartBarStacked key="b" size={16} aria-hidden="true" />,
                    ],
                    ["league", "By Region", <Columns3 key="c" size={16} aria-hidden="true" />],
                    [
                      "scatter",
                      "Rating × Honors",
                      <ChartScatter key="d" size={16} aria-hidden="true" />,
                    ],
                    [
                      "change",
                      "vs Last Year",
                      <ArrowDownUp key="e" size={16} aria-hidden="true" />,
                    ],
                  ] as const
                ).map(([v, label, icon]) => (
                  <Link
                    key={v}
                    href={href({ tv: v })}
                    aria-current={tv === v ? "page" : undefined}
                    aria-label={label}
                    className={`${regionLink} ${tv === v ? "glow-on" : "hover-glow"}`}
                  >
                    {icon}
                    <span aria-hidden="true" className="tip-label">
                      <span>{label}</span>
                    </span>
                  </Link>
                ))}
              </span>
            )}
            {(view === "teams" || view === "players") && (
              <FilterMenu
                label="Year"
                icon={<CalendarDays size={13} aria-hidden="true" />}
                align="right"
                plain
                items={years.map((y) => ({
                  key: String(y),
                  label: String(y),
                  href: href({ year: y, league: null }),
                  active: y === year,
                }))}
              />
            )}
            {/* 換年份或賽區時清單會重新產生：重設搜尋，輸入框才不會和結果不一致。 */}
            <TeamSearch
              key={`${view}-${scope}-${event ?? ""}-${dailyEvent ?? ""}-${days}-${role ?? ""}-${year}-${league ?? "all"}`}
              rootId="ranking-directory"
              label={view !== "teams" && view !== "rating" ? "Search players" : "Search teams"}
              placeholder={
                view !== "teams" && view !== "rating" ? "Search players" : "Search teams"
              }
              emptyText={
                view !== "teams" && view !== "rating" ? "No players found" : "No teams found"
              }
              elsewhere={elsewhere}
            />
          </span>
        </nav>

        {view === "coach" ? (
          <CoachRatingTable
            rows={
              league
                ? coachRows.filter((r) => r.league === league || league.startsWith(`${r.league}-`))
                : coachRows
            }
            mode={coachMode}
            year={coachYear}
          />
        ) : view === "rating" ? (
          teamRating ? (
            <TeamRatingPanel
              data={teamRating}
              view={tv}
              league={league}
              order={changeOrder}
              orderHref={(o) => href({ order: o })}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip label="目前沒有轉會看板資料，算不出戰隊評分。" />
            </div>
          )
        ) : view === "players" ? (
          playerRows.length > 0 ? (
            <PlayerRatingTable rows={playerRows} year={year} />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip label="這個篩選沒有出賽 20 局以上的選手。" />
            </div>
          )
        ) : view === "daily" ? (
          board && board.teams.length > 0 ? (
            <DailyBoardView
              board={{ ...board, teams: dailyTeams }}
              champions={championMeta}
              teams={teamById}
              runes={runeInfo}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip
                label={
                  board?.syncedAt
                    ? "這段期間、這個篩選沒有單排紀錄。"
                    : "尚未同步職業選手單排。執行 npm run sync:pro-soloq（需要 Riot 金鑰）。"
                }
              />
            </div>
          )
        ) : view === "soloq" ? (
          soloq && soloq.rows.length > 0 ? (
            <ProSoloqTableView
              rows={soloqRows}
              ratings={Object.fromEntries(
                soloqRows.flatMap((r) => {
                  if (!r.playerId) return [];
                  // 今年還沒有評分（新賽季剛開始）時用去年的。
                  const y = new Date().getFullYear();
                  const rt = playerRating(r.playerId, y) ?? playerRating(r.playerId, y - 1);
                  return rt
                    ? [[r.playerId, { base: rt.base, year: rt.year, roleRank: rt.roleRank }]]
                    : [];
                }),
              )}
              champions={championMeta}
              teams={teamById}
              logos={logoById}
              scopeLabel={scope === "abroad" ? "International" : "Home Server"}
              showEvents={scope === "abroad"}
              eventFilter={event}
              days={soloq.days}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip
                label={
                  soloq?.syncedAt
                    ? "這一類目前沒有資料（例如目前沒有對到國際賽的單排）。"
                    : "尚未同步職業選手單排。執行 npm run sync:pro-soloq（需要 Riot 金鑰）。"
                }
              />
            </div>
          )
        ) : (
          // overflow 會讓 sticky 只黏在這個容器裡：放得下表格的寬度（1280px 以上）就不捲動，表頭才能固定在頁面上。
          <div
            data-region
            className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
          >
            {/* 固定欄寬：每一欄的內容和表頭都用同一條線對齊。 */}
            <table className="w-full min-w-[64rem] table-fixed text-sm">
              <caption className="sr-only">{year} Global Power Rankings</caption>
              <colgroup>
                <col className="w-10" />
                <col className="w-9" />
                {/* 隊名欄固定寬（近況方塊出現的寬度再加寬），多出來的空間給 Score 長條（使用者 2026-11-25：
                    近況區往左靠，讓出長條的長度）。 */}
                <col className="w-36 min-[1280px]:w-[13.5rem]" />
                <col />
                <col className="w-16" />
                {/* Series 與 Games 都是勝敗＋勝率（使用者 2026-11-26），隊名欄再收窄 16px 讓位。 */}
                <col className="w-[6.5rem]" />
                <col className="w-28" />
                <col className="w-14" />
                {/* Trend 的走勢圖是固定 176px 寬，欄寬不能小於它（使用者 2026-11-25：縮成 144px 時壓到 FS 欄）。 */}
                <col className="w-44" />
                {/* 國際賽四欄各 48px（格子 px-1，#13-16 放得下），多的空間給 Score 長條。 */}
                <col className="w-12" />
                <col className="w-12" />
                <col className="w-12" />
                <col className="w-12" />
              </colgroup>
              <thead className="sticky top-14 z-20">
                <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
                  <th scope="col" className={`${HEAD} text-right`}>
                    {/* 名次欄不放「#」（使用者 2026-11-26，全站留白）。 */}
                    <span className="sr-only">名次</span>
                  </th>
                  <th scope="col" className={HEAD}>
                    <span className="sr-only">Rank change</span>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    {/* Form 對齊下方 5 格近況方塊（16px＋間距 2px），只在方塊有顯示的寬度出現（使用者 2026-11-08）。 */}
                    <span className="flex items-center">
                      <span className="flex-1">Team</span>
                      <span className="hidden w-[5.5rem] justify-center min-[1280px]:flex">
                        <Tip label="近 5 場系列賽，左舊右新；點方塊進系列賽頁" mode="float">
                          <span>Form</span>
                        </Tip>
                      </span>
                    </span>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Score
                  </th>
                  {/* 本站戰隊評分（使用者 2026-11-25）：和 GPR 官方分數並列，方便對照。 */}
                  <th scope="col" className={`${HEAD} text-center`}>
                    <Tip
                      label="本站戰隊評分：五位先發的選手評分（含成就加分）合計換算，同隊伍頁 Team Score；只有今年、對得到本站隊伍時才有"
                      mode="float"
                    >
                      <span>Rating</span>
                    </Tip>
                  </th>
                  <th scope="col" className={`${HEAD} text-center`}>
                    <Tip label="系列賽戰績與勝率（BO1／BO3／BO5 一場算一次）" mode="float">
                      <span>Series</span>
                    </Tip>
                  </th>
                  <th scope="col" className={`${HEAD} text-center`}>
                    <Tip label="單局戰績與勝率（每一局都算）" mode="float">
                      <span>Games</span>
                    </Tip>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    <Tip
                      label="賽程強度：交手過的對手平均 GPR 分數；越高代表打的對手越強"
                      mode="float"
                    >
                      <span>Opp.</span>
                    </Tip>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    <Tip
                      label="今年每次更新的全球名次；點是今年最好名次，懸停看日期與分數"
                      mode="float"
                    >
                      <span>Trend</span>
                    </Tip>
                  </th>
                  {EVENTS.map((e) => (
                    <th key={e.key} scope="col" className={`${HEAD} text-center`}>
                      <span title={e.label}>{e.short}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <Row
                    key={t.id}
                    t={t}
                    local={local.get(t.id) ?? null}
                    scoreRange={scoreRange}
                    form={formById.get(t.id) ?? []}
                    ewc={ewcOf(t)}
                    ours={oursOf(t)}
                    oursRank={oursRankOf(t)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}

const HEAD = "px-2 py-0 font-normal";
const ROLES: readonly string[] = ["top", "jungle", "mid", "bot", "support"];

/** 賽區標誌：本站有的賽事用本機 Logo，其餘（LTA 等舊賽區）用 lolesports 的圖。 */
function LeagueMark({ league, size }: { league: GprLeague; size: number }) {
  const id = LEAGUE_COMPETITION[league.slug];
  if (id) return <CompetitionMark competition={{ id }} size={size} />;
  if (!league.image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- lolesports 外部小縮圖
    <img
      src={httpsImage(league.image)!}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

function Row({
  t,
  local,
  scoreRange,
  form,
  ewc,
  ours,
  oursRank,
}: {
  oursRank: number | null;
  t: GprTeam;
  /** 本站戰隊評分（teamRosterInsight），沒有時為 null。 */
  ours: number | null;
  local: Team | null;
  scoreRange: { min: number; max: number };
  form: FormEntry[];
  ewc: GprInternational | undefined;
}) {
  const td = "px-2 py-1.5";
  const name = (
    <>
      {local ? (
        <TeamMark team={local} size={26} />
      ) : t.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- lolesports 外部小縮圖，對不到本機隊伍時才用
        <img
          src={httpsImage(t.image)!}
          alt=""
          aria-hidden="true"
          width={26}
          height={26}
          loading="lazy"
          className="shrink-0 object-contain"
          style={{ width: 26, height: 26 }}
        />
      ) : (
        <TeamMark team={null} size={26} />
      )}
      <span className="min-w-0">
        {/* 隊名用縮寫（使用者 2026-11-26），全名在搜尋與隊伍頁。 */}
        <span className="block truncate">{local?.code ?? t.code ?? t.name}</span>
        <span className="block text-[0.6875rem] text-muted">{t.league?.name ?? <Missing />}</span>
      </span>
    </>
  );
  return (
    <RankRow
      logo={local ? teamLogoSrc(local.id) : null}
      search={[t.name, t.code, t.league?.name, local?.name, local?.code, ...(local?.aliases ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()}
    >
      <td className={`${td} text-right text-base font-semibold tabular-nums`}>
        {/* 前三名暗黃、第一名金色流光（使用者 2026-11-26，全站名次同一套）。 */}
        <span className={topRankTone(t.rank)}>{t.rank}</span>
      </td>
      <td className="px-0.5 py-1.5">
        <RankMovement rank={t.rank} previous={t.previousRank} />
      </td>
      <td className={td}>
        {local ? (
          <span className="flex items-center gap-1">
            <Link
              href={`/teams/${local.id}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-accent"
            >
              {name}
            </Link>
            <CompareToggle kind="team" id={local.id} label={local.name} />
            <FormStrip form={form} className="ml-auto hidden shrink-0 pl-2 min-[1280px]:flex" />
          </span>
        ) : (
          <span className="flex items-center gap-2.5">{name}</span>
        )}
      </td>
      <td className={`${td} tabular-nums`}>
        <span className="grid grid-cols-[2.5rem_1.75rem_minmax(0,1fr)] items-center gap-1">
          <span className="font-semibold">{t.score}</span>
          <ScoreDelta t={t} />
          <MiniBar ratio={spread(t.score, scoreRange)} className="bg-accent" width="w-full" />
        </span>
      </td>
      <td className={`${td} text-center font-semibold tabular-nums`}>
        {ours === null ? (
          <Missing className="font-normal" />
        ) : (
          <span className={topRankTone(oursRank ?? 99, "text-foreground/85")}>
            {Math.round(ours)}
          </span>
        )}
      </td>
      <td className={`${td} tabular-nums`}>
        {/* 一行就好（使用者 2026-11-25）；固定格線對著連字號排齊（使用者 2026-11-26），單局戰績另一欄。 */}
        <Tip
          label={`系列賽 ${t.matchRecord.wins}-${t.matchRecord.losses}${t.matchRecord.wins + t.matchRecord.losses > 0 ? `，勝率 ${Math.round((t.matchRecord.wins / (t.matchRecord.wins + t.matchRecord.losses)) * 100)}%` : ""}`}
          mode="float"
          className="flex w-full justify-center"
        >
          <RecordGrid
            wins={t.matchRecord.wins}
            losses={t.matchRecord.losses}
            cols="grid-cols-[1.25rem_0.5rem_1.25rem_2.25rem]"
          />
        </Tip>
      </td>
      <td className={`${td} tabular-nums`}>
        <RecordGrid
          wins={t.gameRecord.wins}
          losses={t.gameRecord.losses}
          cols="grid-cols-[1.5rem_0.5rem_1.5rem_2.25rem]"
        />
      </td>
      <td className={`${td} tabular-nums`}>
        {t.averageOpponentScore === null ? (
          <Missing />
        ) : (
          // 只留數字（使用者 2026-11-25：長條差距小、看不出意義，拿掉讓出空間給隊名）。
          <span>{t.averageOpponentScore}</span>
        )}
      </td>
      <td className={td}>
        <RankTrend points={t.history} />
      </td>
      {EVENTS.map((e) => (
        <EventCell
          key={e.key}
          event={e}
          r={e.key === "ewc" ? ewc : t.international.find((i) => i.event === e.key)}
        />
      ))}
    </RankRow>
  );
}

/** 長條比例：本表最低到最高之間，最低仍留一小段（不會整條消失）。 */
const spread = (v: number, r: { min: number; max: number }) =>
  r.max === r.min ? 1 : 0.08 + 0.92 * ((v - r.min) / (r.max - r.min));

function ScoreDelta({ t }: { t: GprTeam }) {
  if (t.previousScore === null || t.previousScore === t.score) return <span />;
  const d = t.score - t.previousScore;
  return (
    <span className={`text-xs ${d > 0 ? "text-win" : "text-loss"}`}>
      {d > 0 ? "+" : ""}
      {d}
    </span>
  );
}

function EventCell({
  event,
  r,
}: {
  event: (typeof EVENTS)[number];
  r: GprInternational | undefined;
}) {
  const text = !r
    ? "–"
    : r.placement !== null
      ? `#${r.placeLabel ?? r.placement}`
      : `${r.record.wins}-${r.record.losses}`;
  const label = !r
    ? `${event.label}: Did not attend`
    : `${event.label}: ${r.placement !== null ? `#${r.placeLabel ?? r.placement}, ` : event.key === "ewc" ? "" : "Active, "}${r.record.wins}-${r.record.losses}${event.key === "ewc" ? "（本站賽果，不計入官方 GPR）" : ""}`;
  const tone = !r
    ? "text-muted/60"
    : r.placement !== null && r.placement <= 4
      ? "text-foreground"
      : "text-muted";
  return (
    <td
      className={`px-0.5 py-1.5 text-center text-xs tracking-tight whitespace-nowrap tabular-nums ${tone}`}
    >
      <Tip label={label} mode="float">
        {/* 只有冠軍用金獎盃（使用者 2026-11-08：金、銀、銅在小尺寸分不清，三欄擠滿獎盃效益不大）；其餘名次一律文字。 */}
        {r?.placement === 1 ? (
          <MedalTrophy place={1} size={15} competitionId={event.key} />
        ) : (
          <span>{orMissing(text)}</span>
        )}
      </Tip>
    </td>
  );
}

/** 右欄：賽區強度（依國際賽戰績計算的賽區分數）。 */
function LeagueStrength({
  snapshot,
  tierRows,
  leagues,
  teams,
  extra,
}: {
  snapshot: GprSnapshot;
  tierRows: ProSoloqRow[] | null;
  leagues: GprLeague[];
  /** 隊伍 ID → 隊伍（單排勝率前五的隊伍 Logo）。 */
  teams: Record<string, Team>;
  /** 依分頁加在賽區強度下面的區塊（Teams：國際賽獎盃；Players：各路前三）。 */
  extra?: React.ReactNode;
}) {
  if (snapshot.leagues.length === 0) return null;
  const mixLeagues = leagues.map((l) => ({
    slug: l.slug,
    name: l.name,
    mark: <LeagueMark league={l} size={18} />,
  }));
  const max = Math.max(...snapshot.leagues.map((l) => l.score));
  return (
    // 標題放卡片外（與其他頁面的側欄區塊一致），頂端與主欄第一行切齊。
    <section aria-labelledby="league-strength">
      <h2
        id="league-strength"
        // 高度與主欄篩選列相同（h-9）、下距同為 8px：標題與篩選列置中對齊，卡片頂端與表格頂端切齊。
        className="section-label mb-2 flex h-9 items-center gap-1.5 text-sm text-muted"
      >
        Region Strength
        <SubTip
          align="right"
          label="依各賽區隊伍在國際賽的戰績計算；長條右側為今年／去年的國際賽系列賽勝負。"
        >
          賽區強度
        </SubTip>
      </h2>
      <ul className="space-y-2.5 rounded-xl bg-surface p-4">
        {snapshot.leagues.map((l) => (
          <li key={l.league.id} className="text-sm">
            <span className="flex items-center gap-2">
              <LeagueMark league={l.league} size={18} />
              <span className="flex-1">{l.league.name}</span>
              <Tip
                label={`賽區分數 ${l.score}：依這個賽區的隊伍在國際賽的戰績計算，長條是和最高分賽區的比例`}
                mode="float"
                align="right"
                nowrap
              >
                <span className="font-semibold tabular-nums">{l.score}</span>
              </Tip>
            </span>
            <span className="mt-1 flex items-center gap-2">
              <MiniBar ratio={l.score / max} className="bg-accent" width="w-full" />
              {/* 今年／去年的國際賽系列賽戰績（使用者 2026-11-26：原本「20 - 8 / 26 - 3」看不出哪個是哪年）：
                  兩格固定寬度、前面標年份後兩碼，勝場亮、敗場灰；懸停看完整說明與勝率。 */}
              <Tip
                label={[
                  [snapshot.year, l.currentYear] as const,
                  [snapshot.year - 1, l.previousYear] as const,
                ]
                  .map(([y, r]) => {
                    const g = r.wins + r.losses;
                    return `${y} 國際賽系列賽 ${r.wins} 勝 ${r.losses} 敗${g > 0 ? `（勝率 ${Math.round((r.wins / g) * 100)}%）` : ""}`;
                  })
                  .join("\n")}
                mode="float"
                align="right"
              >
                <span className="grid w-[7.5rem] shrink-0 grid-cols-2 gap-1 text-[0.6875rem] tabular-nums">
                  {[
                    [snapshot.year, l.currentYear] as const,
                    [snapshot.year - 1, l.previousYear] as const,
                  ].map(([y, r]) => (
                    <span key={y} className="flex items-baseline justify-end gap-1">
                      <span className="text-[0.625rem] text-muted/70">
                        &apos;{String(y).slice(-2)}
                      </span>
                      <span className={WIN_TINT}>{r.wins}</span>
                      <span className={LOSS_TINT}>
                        <span className={DASH_TINT}>-</span>
                        {r.losses}
                      </span>
                    </span>
                  ))}
                </span>
              </Tip>
            </span>
          </li>
        ))}
      </ul>
      {tierRows && tierRows.length > 0 && (
        <>
          <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
            LP
            <SubTip
              align="right"
              label="段位與 LP 最高的五位職業選手（牌位最高的帳號，先比段位再比 LP），跟著主表的篩選。懸停看帳號與伺服器。"
            >
              LP 前五
            </SubTip>
          </h2>
          <SoloqLpLeaders rows={tierRows} teams={teams} />
          <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
            Win Rate
            <SubTip
              align="right"
              label="本季單排勝率最高的五位職業選手（牌位最高的帳號，本季至少 100 場），跟著主表的篩選（本地／國際伺服器、賽區、路線、賽事）。懸停勝率看勝敗與帳號。"
            >
              勝率前五
            </SubTip>
          </h2>
          <SoloqWinLeaders rows={tierRows} teams={teams} />
          <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
            Tier Mix
            <SubTip
              align="right"
              label="各賽區職業選手的單排段位組成，依伺服器分開（各伺服器的段位門檻不同，只比較同一個伺服器上的賽區）。每位選手取他在該伺服器上段位最高的帳號；少於 3 人的賽區不列；跟著主表的篩選（本地／國際伺服器、賽區、路線、賽事）。懸停徽章看人數與比例。"
            >
              段位組成
            </SubTip>
          </h2>
          <TierMixByServer rows={tierRows} leagues={mixLeagues} />
          <h2 className="section-label mt-6 mb-2 flex h-9 items-center gap-1.5 text-sm text-muted">
            Tier Share
            <SubTip
              align="right"
              label="各賽區有多少比例的職業選手在各段位；每位選手取所有伺服器裡段位最高的帳號。跨伺服器的段位門檻不同，僅供參考；每欄最高的比例暗黃；跟著主表的篩選。"
            >
              段位比例
            </SubTip>
          </h2>
          <TierShareTable rows={tierRows} leagues={mixLeagues} />
        </>
      )}
      {extra}
    </section>
  );
}

/**
 * 戰績＋勝率的固定格線（使用者 2026-11-26）：勝場靠右、「-」置中、敗場靠左、勝率固定寬度靠右，
 * 整欄對著連字號排齊；勝率以 50% 為中間值上紅綠。Series 與 Games 兩欄共用。
 */
function RecordGrid({
  wins,
  losses,
  cols,
  showRate = true,
}: {
  wins: number;
  losses: number;
  cols: string;
  showRate?: boolean;
}) {
  const games = wins + losses;
  const rate = games > 0 ? wins / games : null;
  return (
    <span className={`mx-auto grid w-fit ${cols} items-baseline whitespace-nowrap`}>
      <span className={`text-right ${WIN_TINT}`}>{wins}</span>
      <span aria-hidden="true" className={`text-center ${DASH_TINT}`}>
        -
      </span>
      <span className="sr-only">勝，</span>
      <span className={`text-left ${LOSS_TINT}`}>{losses}</span>
      {showRate && (
        <span
          className={`text-right text-xs ${rate === null ? "text-muted" : midpointTone(Math.round(rate * 100), 50, 15)}`}
        >
          {rate === null ? <Missing /> : `${Math.round(rate * 100)}%`}
        </span>
      )}
    </span>
  );
}
