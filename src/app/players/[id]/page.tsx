import { RankScopeToggle } from "@/features/team/rank-scope-toggle";
import { leagueRoleRank } from "@/server/services/esports/player-rankings";
import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PlayerPhoto } from "@/features/common/player-photo";
import { notFound, permanentRedirect } from "next/navigation";
import { mergedPlayerId } from "@/server/services/esports/player-merge";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import {
  BarRow,
  RateValue,
  EdgeLine,
  resultColor,
  ResultMark,
  RoleBadge,
  RoleIcon,
  roleName,
  gamesLabel,
} from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { LogoGlow } from "@/features/common/logo-glow";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamNews } from "@/features/schedule/team-news";
import { CollapsingHero } from "@/features/player/collapsing-hero";
import { SectionJump, type JumpSection } from "@/features/common/section-jump";
import { CompareJumpLink, CompareLink } from "@/features/compare/compare-select";
import {
  ChampionPatches,
  PlayerInsightsView,
  type ChampionPatchLine,
  type PomSummary,
} from "@/features/player/player-insights";
import { KdaTrend } from "@/features/player/kda-trend";
import { patchVerdict } from "@/lib/catalog/patch-tone";
import { championPatchHistory } from "@/server/services/catalog/patch-notes-service";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { formatDateTime, ordinal } from "@/lib/format";
import { formatKda, formatSigned, kdaRatio } from "@/lib/stats/kda";
import { ROLES, type Role } from "@/lib/domain/esports";
import { countryFlag } from "@/lib/esports/country-flag";
import { playerCutoutSrc } from "@/server/services/media/player-cutouts";
import type { RadarAxis } from "@/lib/stats/radar";
import { getTeamService, type PlayerProfile } from "@/server/services/esports/team-service";
import { RadarChart } from "@/features/common/charts";
import {
  ArrowLeft,
  ChartColumn,
  ChartLine,
  Crown,
  History,
  ScrollText,
  Swords,
  Users,
  CalendarClock,
  Timer,
  FileSignature,
  Award,
  LayoutDashboard,
  Lightbulb,
  ChevronDown,
  Gauge,
  GlobalCup,
  CoachHeadset,
  UserRound,
} from "@/features/common/icons";
import {
  getCompetitionService,
  type PlayerYearRanking,
} from "@/server/services/esports/competition-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { ScrollArea } from "@/features/common/scroll-area";
import {
  ageOn,
  playerBios,
  playerBirthdates,
  playerContracts,
  playerProfileFetchedAt,
  type PlayerContract,
} from "@/server/services/esports/player-birthdates";
import { pomTallies } from "@/server/services/esports/match-mvps";
import {
  playerCareerRecord,
  playerRating,
  playerTransferCard,
} from "@/server/services/esports/player-profile-extras";
import { CareerHonorsList, PlayerRatingSection } from "@/features/player/player-rating";
import { CoachHeroScore, CoachHonors, CoachLeft, CoachMain } from "@/features/player/coach-view";
import { coachProfile } from "@/server/services/esports/coach-profile";
import { coachTenureKey } from "@/server/services/esports/coach-careers";
import { SeasonEventsLine, SeasonIcon, seasonEvents } from "@/features/schedule/season-scope";
import { STATUS as TRANSFER_STATUS } from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES } from "@/features/transfers/transfer-role-icon";
import { monthsBetween } from "@/server/services/esports/player-debuts";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { topRankTone } from "@/lib/stats/metric-tone";
import { Missing, orMissing } from "@/features/common/missing";

/** 頁內分頁（使用者 2026-11-04：參考 Sheep Esports，點分頁切換下方內容）。 */
const TABS = [
  { key: "overview", label: "Overview" },
  { key: "history", label: "History" },
  { key: "champions", label: "Champion Pool" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
const TAB_ICONS = { overview: LayoutDashboard, history: History, champions: Crown } as const;

const JUMP_ICON = { size: 15, "aria-hidden": true } as const;

/** 精簡列的快速圖示（比照隊伍頁，使用者 2026-11-06）：目前分頁中間欄由上到下，圖示與該區塊標題相同。 */
function playerSections(tab: TabKey): JumpSection[] {
  if (tab === "history")
    return [
      { id: "upcoming-wide-heading", label: "Next Match", icon: <CalendarClock {...JUMP_ICON} /> },
      { id: "history-heading", label: "Career", icon: <History {...JUMP_ICON} /> },
      { id: "career-score-heading", label: "Career Honors", icon: <Award {...JUMP_ICON} /> },
      { id: "career-honors-heading", label: "Honors", icon: <Award {...JUMP_ICON} /> },
      { id: "career-teams-heading", label: "Team History", icon: <History {...JUMP_ICON} /> },
      { id: "trend-heading", label: "Year by Year", icon: <ChartLine {...JUMP_ICON} /> },
    ];
  if (tab === "champions") return [];
  return [
    { id: "contract-heading", label: "Current Contract", icon: <FileSignature {...JUMP_ICON} /> },
    { id: "tenure-heading", label: "Tenure", icon: <History {...JUMP_ICON} /> },
    { id: "teammates-heading", label: "Teammates", icon: <Users {...JUMP_ICON} /> },
    { id: "rating-heading", label: "Rating", icon: <Award {...JUMP_ICON} /> },
    { id: "highlights-heading", label: "Highlights", icon: <Lightbulb {...JUMP_ICON} /> },
    { id: "events-heading", label: "Events", icon: <History {...JUMP_ICON} /> },
    { id: "averages-heading", label: "Averages", icon: <ChartColumn {...JUMP_ICON} /> },
    { id: "lane-matchups-heading", label: "Lane Matchups", icon: <Swords {...JUMP_ICON} /> },
    { id: "vs-teams-heading", label: "Head-to-Head", icon: <Swords {...JUMP_ICON} /> },
    { id: "match-style-heading", label: "Sides & Duration", icon: <Timer {...JUMP_ICON} /> },
    { id: "champion-patches-heading", label: "Patch Notes", icon: <ScrollText {...JUMP_ICON} /> },
  ];
}

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <PlayerView {...props} />
    </Suspense>
  );
}

/**
 * 選手頁（使用者 2026-11-04，參考 Sheep Esports Player Profile）：
 * 左欄下一場比賽與近期對局；中間大看板（照片、隊伍、位置、雷達，往下捲收合成精簡標頭）＋分頁；
 * 右欄英雄表現與相關新聞。
 */
async function PlayerView({ params, searchParams }: PageProps<"/players/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === sp.tab) ? (sp.tab as TabKey) : "overview";
  const service = getTeamService();
  // 年份分類（比照隊伍頁）：預設最近一年；排名、雷達、亮點、出賽歷程、英雄池都跟著年份切換。
  const years = service.playerYears(id);
  // 賽事分段（?t=，比照隊伍頁）優先；選了分段時年份跟著分段。
  const tournaments = service.playerTournaments(id);
  const tournament = tournaments.find((t) => t.key === sp.t) ?? null;
  const year = tournament
    ? tournament.year
    : years.some((y) => String(y.year) === sp.y)
      ? Number(sp.y)
      : (years[0]?.year ?? null);
  const p = service.player(id, year, tournament?.key);
  if (!p) {
    // 重複選手紀錄合併後（player-merge.ts），舊的 oe-player-… 網址轉到保留的那筆。
    const merged = mergedPlayerId(id);
    if (merged) permanentRedirect(`/players/${encodeURIComponent(merged)}`);
    notFound();
  }
  const insights = service.playerInsights(id, year, tournament?.key);
  // 常用英雄（此範圍前 5）在近 12 個版本最近一次的官方改動。
  const championPatches: ChampionPatchLine[] = p.champions
    .filter((c) => c.slug)
    .slice(0, 5)
    .map((c) => {
      const latest = championPatchHistory(c.slug!)[0];
      return {
        slug: c.slug!,
        name: c.name ?? c.slug!,
        image: c.image,
        games: c.games,
        latest: latest ? { version: latest.version, verdict: patchVerdict(latest.change) } : null,
      };
    });
  const teamProfile = p.team ? service.profile(p.team.id) : null;
  const today = new Date().toISOString().slice(0, 10);
  const birthdate = playerBirthdates()[p.player.id] ?? null;
  const pomTally = pomTallies().get(p.player.id) ?? null;
  const pomYears = Object.keys(pomTally?.byYear ?? {}).sort((a, b) => b.localeCompare(a));
  const pom: PomSummary | null = pomTally
    ? {
        total: pomTally.total,
        years: pomYears.map((y) => ({
          year: y,
          count: pomTally.byYear[y],
          events: Object.entries(pomTally.byEvent)
            .filter(([k]) => k.startsWith(`${y}|`))
            .map(([k, count]) => {
              const id = k.split("|")[1];
              return { code: SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id, count };
            })
            .sort((a, b) => b.count - a.count),
        })),
      }
    : null;
  const contract = playerContracts()[p.player.id] ?? null;
  // 選手評分（使用者 2026-11-24 選 C：獨立的 Rating 區塊）：今年沒有資料就用去年。
  const thisYear = Number(today.slice(0, 4));
  const rating = playerRating(p.player.id, thisYear) ?? playerRating(p.player.id, thisYear - 1);
  // 本季轉會期的狀態、來自／去向與在隊期間（放在合約區，使用者 2026-11-24）。
  const transfer = playerTransferCard(p.player.id, p.player.handle);
  // 整年跨賽事的同位置排名（看板雷達與表現列表共用）；只留有資料的軸（例如 2026 年沒有 15 分鐘差距）。
  const ranking = year ? getCompetitionService().playerYearRanking(id, year) : null;
  const known = ranking?.axes.filter((a) => a.percentile !== null) ?? [];
  const knownMetrics = ranking?.metrics.filter((a) => a.percentile !== null) ?? [];
  const radarReady = known.length >= 3;
  // 同位置母體的中位數（原始值），勝敗對比標記用；只有整年範圍有排名。
  const medians = Object.fromEntries(
    [...(ranking?.axes ?? []), ...(ranking?.metrics ?? [])]
      .filter((a) => a.range)
      .map((a) => [a.key, a.range!.median]),
  );
  const role = p.role && p.role !== "sub" && p.role !== "coach" ? p.role : null;
  // 教練頁（使用者 2026-11-26）：目前是教練（名單職位或在任的教練任期）就改用教練版面；
  // 曾經是選手的教練可用 ?view=player 切回選手時期的資料。
  const coachKey = coachTenureKey(p.player.id, p.player.handle);
  const coach = coachKey ? coachProfile(coachKey) : null;
  // 已卸任的教練（例如 kkOma、Mata）也算：最後一次執教不早於最後一次出賽，或本站沒有他的出賽紀錄。
  const lastCoachYear = coach ? Number((coach.stints[0]?.to ?? today).slice(0, 4)) : 0;
  const isCoach =
    !!coach &&
    (p.role === "coach" ||
      coach.current !== null ||
      years.length === 0 ||
      lastCoachYear >= years[0].year);
  const coachView = isCoach && sp.view !== "player";
  const query = (t: TabKey, y: number | null, tk: string | null = tournament?.key ?? null) => {
    const q = new URLSearchParams();
    if (sp.view === "player") q.set("view", "player");
    if (t !== "overview") q.set("tab", t);
    if (tk) q.set("t", tk);
    else if (y !== null && y !== years[0]?.year) q.set("y", String(y));
    const str = q.toString();
    return `/players/${id}${str ? `?${str}` : ""}`;
  };
  const href = (t: TabKey) => query(t, year);

  const cutout = playerCutoutSrc(p.player.id);
  const bio = playerBios()[p.player.id] ?? null;
  const flag = countryFlag(bio?.country ?? p.player.nationality);
  const hero = (
    // 沒有隊伍（已卸任的教練、自由球員）就沒有隊伍色光暈，改用卡片底色，看得出大卡的邊（使用者 2026-11-26）。
    <header
      className={`group/hero relative overflow-hidden rounded-xl ${p.team ? "bg-background" : "bg-surface"}`}
    >
      {/* 背景依隊伍 Logo 主色暈開（使用者 2026-11-04）；取不到顏色時維持素色。 */}
      {p.team && (
        <LogoGlow
          src={teamLogoSrc(p.team.id)}
          at="28% 32%"
          strength={34}
          reach={70}
          tone="dark"
          dim="opacity-100"
          bright=""
        />
      )}
      {/* 滑過標頭：疊一層隊伍色光暈淡入並呼吸（比照隊伍頁，使用者 2026-11-06）；外層管淡入，內層管呼吸。 */}
      {p.team && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-1000 group-hover/hero:opacity-100"
        >
          <LogoGlow
            src={teamLogoSrc(p.team.id)}
            at="28% 32%"
            strength={45}
            reach={85}
            tone="dark"
            dim="opacity-100"
            bright=""
            className="row-breathe"
          />
        </span>
      )}
      {/* 返回：看板框的最左上角；不畫底色，懸停浮出「Back to 隊名」（使用者 2026-11-05）。 */}
      {p.team && (
        <span className="absolute top-1 left-1 z-10">
          <Tip label={`Back to ${p.team.name}`} mode="float" side="bottom">
            <Link
              href={`/teams/${p.team.id}`}
              aria-label={`Back to ${p.team.name}`}
              className="flex size-8 items-center justify-center text-muted drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] hover-glow"
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </Link>
          </Tip>
        </span>
      )}
      {/* 教練頁切回選手時期：大卡內右上角（使用者 2026-11-28，原本在大卡上方那一列的右側），和左上角的返回對稱。 */}
      {coachView && years.length > 0 && (
        <span className="absolute top-1 right-1 z-10">
          <Tip label="選手時期的數據" mode="float" align="right" side="bottom" nowrap>
            <Link
              href={`/players/${id}?view=player`}
              aria-label="選手時期"
              className="flex size-8 items-center justify-center text-muted drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] hover-glow"
            >
              <UserRound size={16} aria-hidden="true" />
            </Link>
          </Tip>
        </span>
      )}
      <div className="relative grid min-h-60 md:grid-cols-[16rem_minmax(14rem,1fr)_minmax(0,17rem)] md:items-end">
        {/* 照片：官網去背照（ADR-058）佔滿看板高度、貼齊底部（參考 Sheep Esports，頭頂接近看板上緣）；
            去背照左右是透明的，欄寬比圖窄時只裁到透明處。沒有時沿用 Leaguepedia 照片。 */}
        <div className="relative flex h-60 items-end justify-center overflow-hidden md:h-72">
          {cutout ? (
            // eslint-disable-next-line @next/next/no-img-element -- 本機快取的去背照
            <img
              src={cutout}
              alt=""
              className="h-full w-auto max-w-none object-contain object-bottom [mask-image:linear-gradient(to_bottom,black_78%,transparent)]"
            />
          ) : (
            <PlayerPhoto
              playerId={p.player.id}
              size={168}
              height={196}
              shape="rect"
              className="mb-6"
            />
          )}
        </div>
        {/* 名字與資訊靠看板底部，與照片之間留一段距離。 */}
        <div className="min-w-0 px-5 pb-5 md:pr-2 md:pl-6">
          {p.team && (
            <Link
              href={`/teams/${p.team.id}`}
              className="flex w-fit items-center gap-2 text-sm text-muted hover:text-foreground"
            >
              <TeamMark team={p.team} size={20} lit />
              {p.team.code}
            </Link>
          )}
          <h1
            className={`mt-2 flex items-center gap-3 font-bold tracking-tight ${nameSize(p.player.handle)}`}
          >
            {role && <RoleBadge role={role} size={28} className="text-foreground" lang="en" />}
            <span className="min-w-0 break-words">{p.player.handle}</span>
          </h1>
          {/* 固定一行（使用者 2026-11-06：年齡單獨換行很怪）：空間不夠時只截短本名，位置與年齡不動。 */}
          <p className="mt-3 flex items-center gap-x-1.5 text-sm whitespace-nowrap text-muted">
            {flag && (
              <span className="shrink-0 text-lg leading-none" title={bio?.country ?? undefined}>
                {flag}
              </span>
            )}
            {(bio?.name ?? p.player.realName) && (
              <span
                className="min-w-0 truncate"
                title={bio?.name ?? p.player.realName ?? undefined}
              >
                {bio?.name ?? p.player.realName}
              </span>
            )}
            {[
              role && roleName(role, "en"),
              coachView && coach?.current?.role,
              // 年齡（Leaguepedia 生日，npm run sync:birthdates）。
              birthdate && `${ageOn(birthdate, today)} y`,
              // POM 移到 Rating 區塊（使用者 2026-11-24）；明細在經歷分頁的 Honors。
            ]
              .filter(Boolean)
              .map((v, i) => (
                <span key={i} className="flex shrink-0 items-center gap-1.5">
                  <span aria-hidden="true">·</span>
                  {v}
                </span>
              ))}
          </p>
        </div>
        {coachView && coach && <CoachHeroScore profile={coach} />}
        {!coachView && radarReady && (
          <div className="hidden px-2 py-2 md:block">
            {/* 與隊伍頁相同：白色圖形、吸附最近的軸並以緩慢跟隨的資訊卡顯示數值、名次、中位數。 */}
            <RadarChart
              axes={known}
              size={170}
              pad={60}
              className="h-auto w-full"
              medianLabel={false}
              color="var(--foreground)"
              subject={p.player.handle}
              values={false}
              labelSize={11}
              gridFill={0.008}
              gridStrength={0.5}
            />
          </div>
        )}
      </div>
    </header>
  );

  // 收合後的精簡標頭：隊伍、位置、名字，右側局數、勝率、KDA。
  const compact = (
    <div className="flex items-center gap-3 py-2.5">
      {p.team && <TeamMark team={p.team} size={20} />}
      {role && <RoleIcon role={role} size={18} className="text-foreground" />}
      <span className="min-w-0 truncate font-semibold">{p.player.handle}</span>
      {p.team && <span className="text-xs text-muted">{p.team.code}</span>}
      <SectionJump
        sections={playerSections(tab)}
        // 捲動後也能比對（同隊伍頁，使用者 2026-11-10，ADR-372）。
        trailing={<CompareJumpLink href={`/compare/players?a=${encodeURIComponent(id)}`} />}
      />
      {/* 加上 Rating 後 1024px 寬會超出右緣：間距縮小，1280px 以下隱藏局數（頁面內各區塊都有局數）。 */}
      <span className="ml-auto flex shrink-0 items-center gap-3.5 text-sm tabular-nums">
        <Tip
          label="出賽局數，目前篩選範圍"
          mode="float"
          align="right"
          side="bottom"
          nowrap
          className="max-xl:hidden"
        >
          <span className="text-muted">{gamesLabel(p.record.games)}</span>
        </Tip>
        <Tip label="勝率，目前篩選範圍" mode="float" align="right" side="bottom" nowrap>
          <RateValue rate={p.record.rate} games={p.record.games} />
        </Tip>
        <Tip label="KDA：（擊殺＋助攻）÷ 死亡" mode="float" align="right" side="bottom" nowrap>
          <span className="text-muted">{formatKda(p.kda.ratio, 2)} KDA</span>
        </Tip>
        {/* 使用者 2026-11-24：補上選手評分（放最後、和 KDA 一樣數字＋標籤），每個數字懸停說明是什麼。 */}
        {rating && (
          <Tip
            label={`${rating.year} 選手評分，0～100，同位置平均約 50`}
            mode="float"
            align="right"
            side="bottom"
            nowrap
          >
            <span>
              <span className={`font-semibold ${transferScoreTone(rating.base)}`}>
                {rating.base.toFixed(1)}
              </span>
              <span className="text-muted"> Rating</span>
            </span>
          </Tip>
        )}
      </span>
    </div>
  );

  if (coachView && coach) {
    const latest = coach.years.find((y) => y.score)?.score ?? null;
    const coachCompact = (
      <div className="flex items-center gap-3 py-2.5">
        {p.team && <TeamMark team={p.team} size={20} />}
        <span className="min-w-0 truncate font-semibold">{p.player.handle}</span>
        <span className="text-xs text-muted">{coach.current?.role ?? "Coach"}</span>
        <SectionJump
          sections={[
            ...(coach?.career
              ? [
                  {
                    id: "career-score-heading",
                    label: "Career Honors",
                    icon: <Award {...JUMP_ICON} />,
                  },
                ]
              : []),
            {
              id: "coach-career-heading",
              label: "Coaching Career",
              icon: <History {...JUMP_ICON} />,
            },
            {
              id: "coach-years-heading",
              label: "Rating by Year",
              icon: <ChartLine {...JUMP_ICON} />,
            },
            {
              id: "coach-players-heading",
              label: "Players Coached",
              icon: <Users {...JUMP_ICON} />,
            },
          ]}
        />
        {latest && (
          <span className="ml-auto text-sm tabular-nums">
            <span className={`font-semibold ${transferScoreTone(latest.base)}`}>
              {latest.base.toFixed(1)}
            </span>
            <span className="text-muted"> Rating</span>
          </span>
        )}
      </div>
    );
    return (
      <PageShell
        left={<CoachLeft profile={coach} />}
        right={
          <>
            <CoachHonors profile={coach} />
            <Suspense fallback={null}>
              <TeamNews
                team={{ id: `player-${id}`, name: p.player.handle }}
                keywords={[p.player.handle]}
                subject="選手 ID"
                playerId={id}
              />
            </Suspense>
          </>
        }
      >
        {/* 和選手頁範圍列同高（40px＋下距 4px），大卡和左右兩欄的第一張卡切齊；切回選手時期的入口移到大卡內右上角。 */}
        <div className="mb-1 flex min-h-10 items-center gap-3">
          <CoachHeadset size={20} aria-hidden="true" className="shrink-0 text-muted" />
          <div className="min-w-0">
            <p className="font-semibold">Coach</p>
            <p className="text-xs text-muted">
              {coach.current
                ? `${coach.current.role} · ${coach.current.teamRef?.code ?? coach.current.team} · since ${coach.current.from.slice(0, 7).replace("-", "/")}`
                : "目前未在任"}
            </p>
          </div>
        </div>
        <CollapsingHero hero={hero} compact={coachCompact} />
        <CoachMain profile={coach} />
      </PageShell>
    );
  }

  return (
    <PageShell
      left={
        <LeftColumn
          p={p}
          upcoming={teamProfile?.upcoming ?? null}
          shown={RECENT_SHOWN_BY_TAB[tab]}
          // 同位置表現各分頁都放在近期對局下方（使用者 2026-11-23）。
          bottom={<Performance ranking={ranking} axes={knownMetrics} role={role} />}
        />
      }
      right={
        <RightColumn
          p={p}
          id={id}
          href={href("champions")}
          // 英雄改版各分頁都放在右欄（使用者 2026-11-23：總覽也從中間欄搬過來）。
          patches={championPatches}
          newsShown={tab === "history" ? 3 : undefined}
        />
      }
    >
      {/* 範圍列右側是比對入口（ADR-188）：本人放左邊，右邊在比對頁挑。 */}
      <div className="flex items-start gap-0">
        <div className="min-w-0 flex-1">
          {year !== null && (
            <ScopeBar
              years={years}
              tournaments={tournaments}
              year={year}
              tournament={tournament}
              games={p.record.games}
              yearHref={(y) => query(tab, y, null)}
              tournamentHref={(k) => query(tab, null, k)}
            />
          )}
        </div>
        {/* 範圍列上方有 4px 留白，比對圖示一起下移，兩者中心對齊（使用者 2026-11-10）。 */}
        <span className="mt-1 flex">
          {/* 教練看選手時期時，回教練頁的入口（使用者 2026-11-26）。 */}
          {isCoach && (
            <Tip label="教練頁" mode="float" align="right" nowrap>
              <Link
                href={`/players/${id}`}
                aria-label="教練頁"
                className="flex size-8 items-center justify-center rounded-full text-muted hover-glow hover:text-foreground"
              >
                <CoachHeadset size={16} aria-hidden="true" />
              </Link>
            </Tip>
          )}
          <CompareLink href={`/compare/players?a=${encodeURIComponent(id)}`} />
        </span>
      </div>
      <CollapsingHero hero={hero} compact={compact} />

      {/* 分頁：細線底線標示目前分頁（不畫按鈕框）；換分頁不捲回頂端。 */}
      {/* 分頁：圖示，名稱滑鼠移上時展開（Tip expand，UI_DESIGN 原則 11）；目前分頁用文字微光標示，不用底線（ADR-063）。 */}
      <nav aria-label="選手頁分頁" className="mt-4 flex gap-5 text-sm">
        {TABS.map((t) => {
          const Icon = TAB_ICONS[t.key];
          return (
            <Link
              key={t.key}
              href={href(t.key)}
              scroll={false}
              aria-current={t.key === tab ? "page" : undefined}
              className={`flex items-center py-2.5 transition-colors ${
                t.key === tab ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              <Tip label={t.label}>
                <Icon size={16} aria-hidden="true" />
              </Tip>
            </Link>
          );
        })}
      </nav>

      {/* 總覽＝表現、出賽歷程＝經歷（使用者 2026-11-23 選方案 A，ADR-509）：同一組名次只出現一次。 */}
      {tab === "overview" && (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* 左欄：合約卡＋在隊卡（使用者 2026-11-24 選 H2），合起來和右邊隊友卡同高。 */}
            <div className="flex flex-col gap-4">
              <ContractCard
                contract={contract}
                team={p.team}
                today={today}
                fetchedAt={playerProfileFetchedAt()}
              />
              <TenureCard contract={contract} today={today} transfer={transfer} team={p.team} />
            </div>
            {teamProfile && (
              <Teammates
                roster={teamProfile.roster.filter(
                  (r) => r.status === "starter" && r.player.id !== p.player.id,
                )}
                team={p.team}
                ratingYear={rating?.year ?? thisYear}
              />
            )}
          </div>
          {rating && (
            <PlayerRatingSection
              rating={rating}
              // 「年份 Results」每列懸停的場數、勝率、KDA：只在頁面年份和評分同一年、沒選分段時提供。
              eventStats={
                year === rating.year && !tournament
                  ? Object.fromEntries(
                      p.competitions.map((c) => [
                        c.competition.id,
                        { games: c.games, rate: c.rate, kda: c.kda?.ratio ?? null },
                      ]),
                    )
                  : undefined
              }
            />
          )}
          <Highlights p={p} pom={rating?.pom ?? null} pomYear={rating?.year ?? null} />
          {/* 當年各賽事的出賽數據（使用者 2026-11-25：經歷分頁改成生涯總和後，原本跟著年份的這張表搬到概覽）。 */}
          <Participation
            p={p}
            year={year}
            headingId="events-heading"
            label="Events"
            sub="賽事出賽"
          />
          <Averages p={p} ranking={tournament ? null : ranking} rating={rating} />
          {insights && (
            <PlayerInsightsView
              insights={insights}
              champions={championPatches}
              scopeLabel={tournament ? tournament.label : year ? `${year} 年` : "歷年"}
              only="performance"
              winLoss={p.winLoss}
              overall={{ games: p.record.games, kda: p.kda, averages: p.averages }}
              medians={medians}
            />
          )}
        </>
      )}
      {tab === "history" && (
        <>
          {teamProfile?.upcoming && (
            <UpcomingWide s={teamProfile.upcoming} teamId={p.team?.id ?? null} />
          )}
          {/* 經歷分頁的出賽歷程改成生涯總和（使用者 2026-11-25：原本跟著年份只顯示 2026；當年的數據移到概覽
              「年份 Results」每列懸停）：不篩年份的各賽事合計，加上參賽年份範圍與屆數。 */}
          <Participation
            p={{ ...p, competitions: service.player(id, null)?.competitions ?? p.competitions }}
            year={null}
            careerYears={careerYears(tournaments)}
          />
          {/* 生涯成就逐項清單（使用者 2026-11-25 選 C：從概覽的 Honors 卡移過來，那裡改列當年成績）。 */}
          {rating && (
            <CareerHonorsList
              career={rating.career}
              cups={rating.cups}
              record={playerCareerRecord(id)}
            />
          )}
          {insights && (
            <PlayerInsightsView
              insights={insights}
              champions={championPatches}
              scopeLabel={tournament ? tournament.label : year ? `${year} 年` : "歷年"}
              only="history"
              pom={pom}
            />
          )}
        </>
      )}
      {tab === "champions" && <ChampionPool p={p} />}
    </PageShell>
  );
}

function LeftColumn({
  p,
  upcoming,
  bottom,
  shown = RECENT_SHOWN,
}: {
  p: PlayerProfile;
  upcoming: NonNullable<ReturnType<ReturnType<typeof getTeamService>["profile"]>>["upcoming"];
  /** 左欄最下方的區塊（總覽與英雄池分頁放同位置表現）。 */
  bottom?: React.ReactNode;
  /** 列表先顯示幾場（出賽歷程分頁中間欄較短，少顯示兩場讓三欄底部切齊）；走勢圖固定畫 RECENT_SHOWN 場。 */
  shown?: number;
}) {
  const renderGame = (g: PlayerProfile["recentGames"][number]) => (
    <li key={g.gameId}>
      <Link
        href={`/series/${g.seriesId}`}
        className="relative flex items-center gap-2.5 px-3 py-2 hover-glow"
      >
        {/* 勝負色線（使用者 2026-11-23：更細緻，處理好頭尾與相鄰列的交接；2026-11-26 抽成全站共用 EdgeLine）。 */}
        <EdgeLine color={resultColor(g.result)} />
        {g.championImage ? (
          <ChampionHover src={g.championImage}>
            <GameImage src={g.championImage} alt="" label={g.championName ?? "?"} size={32} />
          </ChampionHover>
        ) : (
          <span className="h-8 w-8 shrink-0 rounded bg-surface-raised" />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm">
            <ResultMark result={g.result} />
            <span className="text-xs text-muted">vs</span>
            <span className="truncate">{g.opponent?.name ?? "TBD"}</span>
          </span>
          <span className="block text-xs text-muted tabular-nums">
            {formatDateTime(g.scheduledAt)}
            {g.minutes !== null && ` · ${g.minutes}min`}
          </span>
        </span>
        {g.kills !== null && g.deaths !== null && g.assists !== null && (
          <span className="shrink-0 text-right text-sm tabular-nums">
            <span className="block">
              {g.kills}/<span className="text-loss">{g.deaths}</span>/{g.assists}
            </span>
            {/* Perfect（零死亡）用暗黃色標出（使用者 2026-11-23）。 */}
            <span
              className={`block text-xs ${g.deaths === 0 ? "mark-text text-kw-gold" : "text-muted"}`}
            >
              {formatKda(kdaRatio(g.kills, g.deaths, g.assists))} KDA
            </span>
          </span>
        )}
      </Link>
    </li>
  );
  return (
    <div className="space-y-6">
      {upcoming && (
        <Panel label="Next Match" sub="下一場" id="upcoming-heading" icon={CalendarClock}>
          {/* 參考 Sheep Esports Upcoming Match：兩隊各自的 Logo 主色在左右兩側暈開，滑鼠移上變亮。 */}
          <Link
            href={`/series/${upcoming.id}`}
            className="group relative -m-4 block overflow-hidden rounded-xl p-4"
          >
            <LogoGlow
              src={upcoming.team1 ? teamLogoSrc(upcoming.team1.id) : null}
              at="0% 75%"
              strength={45}
              reach={60}
              tone="dark"
              dim="opacity-60"
            />
            <LogoGlow
              src={upcoming.team2 ? teamLogoSrc(upcoming.team2.id) : null}
              at="100% 75%"
              strength={45}
              reach={60}
              tone="dark"
              dim="opacity-60"
            />
            <span className="relative flex items-center justify-between gap-2 text-xs text-muted">
              <span className="flex min-w-0 items-center gap-1.5">
                <CompetitionMark competition={upcoming.competition} size={16} />
                <span className="truncate text-foreground/80">{upcoming.competition.code}</span>
                <span className="shrink-0 text-muted/70">Bo{upcoming.bestOf}</span>
              </span>
              <span className="shrink-0 tabular-nums">{matchTime(upcoming.scheduledAt)}</span>
            </span>
            <span className="relative mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
              {[upcoming.team1, null, upcoming.team2].map((t, i) =>
                i === 1 ? (
                  <span key="vs" className="text-xs font-semibold text-muted/70">
                    VS
                  </span>
                ) : (
                  <span key={i} className="flex min-w-0 flex-col items-center gap-2">
                    <TeamMark team={t} size={44} lit />
                    <span className="max-w-full truncate font-medium">{t?.name ?? "TBD"}</span>
                  </span>
                ),
              )}
            </span>
          </Link>
        </Panel>
      )}
      <Panel label="Recent Games" sub="近期對局" id="recent-games-heading" icon={History} bare>
        {p.recentGames.length === 0 ? (
          <div className="rounded-xl bg-surface p-4">
            <NoteTip label="尚無出賽紀錄" />
          </div>
        ) : (
          <>
            {/* 近期 KDA 走勢（使用者 2026-11-23，ADR-502）：列表看不出近況升降，先用一條線總覽；
                走勢與列表是兩張卡片、中間空一格（使用者 2026-11-23：中間空一格分開成兩區）。 */}
            <div className="mb-3 rounded-xl bg-surface px-3 pt-4 pb-2">
              <KdaTrend
                games={p.recentGames.slice(0, RECENT_SHOWN).map((g) => ({
                  gameId: g.gameId,
                  scheduledAt: g.scheduledAt,
                  result: g.result,
                  // 隊伍代碼（KOI），資訊卡才放得進一行（使用者 2026-11-23：Avg 不要跑到第二行）。
                  opponent: g.opponent?.code ?? g.opponent?.name ?? null,
                  kills: g.kills,
                  deaths: g.deaths,
                  assists: g.assists,
                }))}
              />
            </div>
            {/* 先顯示最近 15 場，其餘收進「+N more」（使用者 2026-11-23：仍要有 more 可以載入更多），寫法比照新聞。 */}
            <div className="overflow-hidden rounded-xl bg-surface">
              <ul className="divide-y divide-border">
                {p.recentGames.slice(0, shown).map(renderGame)}
              </ul>
              {p.recentGames.length > shown && (
                <details className="group/games border-t border-border">
                  <summary className="flex cursor-pointer list-none items-center justify-center py-2 text-xs text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                    <span className="tabular-nums group-open/games:hidden">
                      +{p.recentGames.length - shown} more
                    </span>
                    <span className="hidden group-open/games:inline">Show less</span>
                  </summary>
                  <ul className="divide-y divide-border border-t border-border">
                    {p.recentGames.slice(shown).map(renderGame)}
                  </ul>
                </details>
              )}
            </div>
          </>
        )}
      </Panel>
      {bottom}
    </div>
  );
}

/** 表現列表的完整名稱（參考 Sheep Esports）。 */
const METRIC_NAMES: Record<string, string> = {
  kda: "KDA",
  csm: "CS / min",
  gpm: "Gold / min",
  dpm: "DMG / min",
  kp: "Kill Participation",
  vspm: "Vision / min",
  dmgShare: "DMG Share",
  goldShare: "Gold Share",
  dpg: "DMG / Gold",
  deaths: "Deaths / game",
  csd15: "CS Diff @ 15",
  xpd15: "XP Diff @ 15",
  gd15: "Gold Diff @ 15",
  // 與上方三項同一種寫法（使用者 2026-11-23）。
  gd10: "Gold Diff @ 10",
};

/** 前三分之一（較好的名次）：名次底色與數值用綠色。 */
const isTop = (a: RadarAxis) => a.rank !== null && a.total > 0 && a.rank <= a.total / 3;

/**
 * 同位置表現（參考 Sheep Esports Midlane Performance）：整年跨賽事、同位置至少 5 局的選手母體，
 * 依名次排序；名次與數值前三分之一綠色，底色長度＝百分位。來源沒有的數據（例如 15 分鐘差距）不列。
 * 方案 A 後從總覽中間欄移到左欄最下方（使用者 2026-11-23：「原本的同位置表現可以塞在左邊下方」）。
 */
function Performance({
  ranking,
  axes,
  role,
}: {
  ranking: ReturnType<ReturnType<typeof getCompetitionService>["playerYearRanking"]>;
  axes: RadarAxis[];
  role: Role | null;
}) {
  const sorted = [...axes].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  return (
    // 區塊小標移到卡片外（使用者 2026-11-05）；人數與局數已在卡片底部，標題不再重複。
    <section aria-labelledby="performance-heading">
      <h2
        id="performance-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        {role && <RoleIcon role={role} size={14} />}
        {role ? `${roleName(role, "en")} Performance` : "Performance"}
        <span className="section-sub">同位置表現</span>
      </h2>
      <div className="overflow-hidden rounded-xl bg-surface">
        {!ranking || sorted.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted">
            樣本不足：同位置需有足夠的賽後數據才能排名。
          </p>
        ) : (
          <>
            <ul className="bar-list">
              {sorted.map((a) => (
                <li key={a.key}>
                  <BarRow
                    ratio={a.percentile ?? 0}
                    className="flex items-center gap-3 px-3 py-1.5 text-sm"
                  >
                    <Tip
                      label={`${ranking.year} 年同位置 ${a.total} 人中第 ${a.rank} 名（第 1 最好）`}
                      mode="float"
                    >
                      <span
                        className={`inline-block w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-xs font-semibold tabular-nums ${
                          // 前三名暗黃、第一名流光（使用者 2026-11-26，全站名次同一套）；其他前段綠色。
                          a.rank !== null && a.rank <= 3
                            ? `bg-surface-raised ${topRankTone(a.rank)}`
                            : isTop(a)
                              ? "bg-surface-raised text-win"
                              : "bg-surface-raised text-foreground"
                        }`}
                      >
                        {a.rank === null ? <Missing /> : ordinal(a.rank)}
                      </span>
                    </Tip>
                    <span className="min-w-0 flex-1 truncate text-foreground/85">
                      {METRIC_NAMES[a.key] ?? a.label}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${isTop(a) ? "text-win" : "text-muted"}`}
                    >
                      {orMissing(a.display)}
                    </span>
                  </BarRow>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t border-border/60 px-4 py-2.5 font-mono text-xs text-muted tabular-nums">
              <span>
                {ranking.games} games · {ranking.peers} players
              </span>
              {ranking.rate !== null && <span>{(ranking.rate * 100).toFixed(1)}% WR</span>}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

/** 近期對局一開始顯示的場數；其餘收進 more。走勢圖固定畫這個場數。 */
const RECENT_SHOWN = 19;
/**
 * 各分頁列表先顯示幾場（使用者 2026-11-23：英雄池、出賽歷程收起多一點，下面接同位置表現），
 * 依 1440px 實測讓左欄底部與中間欄接近。
 */
const RECENT_SHOWN_BY_TAB: Record<TabKey, number> = { overview: 19, history: 6, champions: 13 };

function RightColumn({
  p,
  id,
  href,
  patches,
  newsShown,
}: {
  p: PlayerProfile;
  id: string;
  href: string;
  /** 右欄英雄池下方的常用英雄近期改版（使用者 2026-11-23）。 */
  patches?: ChampionPatchLine[] | null;
  /** 新聞先顯示幾則；出賽歷程分頁 3 則（使用者 2026-11-23：讓三欄底部切齊）。 */
  newsShown?: number;
}) {
  const top = p.champions.slice(0, 10);
  const maxGames = Math.max(1, ...top.map((c) => c.games));
  return (
    <div className="space-y-6">
      <Panel label="Champion Pool" sub="英雄池" id="champion-performance-heading" icon={Crown}>
        {top.length === 0 ? (
          <NoteTip label="尚無出賽英雄資料" />
        ) : (
          <div className="-m-4">
            <div className="flex justify-between px-4 pt-3 pb-1.5 text-xs text-muted">
              <span>Champion</span>
              {/* 場數、勝率欄置中（使用者 2026-11-12）：表頭與數字同寬同中線。 */}
              <span className="flex gap-3">
                <span className="w-10 text-center">
                  <Tip label="場數">Games</Tip>
                </span>
                <span className="w-12 text-center">
                  <Tip label="勝率">WR</Tip>
                </span>
              </span>
            </div>
            <ul className="bar-list">
              {top.map((c) => (
                <li key={c.championId}>
                  <BarRow
                    ratio={c.games / maxGames}
                    className="flex items-center gap-2.5 px-4 py-2"
                  >
                    {c.image ? (
                      <ChampionHover src={c.image}>
                        <GameImage src={c.image} alt="" label={c.name ?? "?"} size={26} />
                      </ChampionHover>
                    ) : (
                      <span className="size-[26px] shrink-0 rounded bg-surface-raised" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {c.slug ? (
                        <Link href={`/champions/${c.slug}`} className="hover:text-warn">
                          {c.name}
                        </Link>
                      ) : (
                        <span className="text-muted">英雄 #{c.championId}</span>
                      )}
                    </span>
                    <span className="w-10 text-center text-sm text-muted tabular-nums">
                      {c.games}
                    </span>
                    <span className="w-12 text-center text-sm">
                      <RateValue rate={c.rate} games={c.games} />
                    </span>
                  </BarRow>
                </li>
              ))}
            </ul>
            {p.champions.length > top.length && (
              <Link
                href={href}
                scroll={false}
                className="block border-t border-border/60 py-2.5 text-center text-xs text-muted hover:text-foreground"
              >
                +{p.champions.length - top.length} more
              </Link>
            )}
          </div>
        )}
      </Panel>
      {/* 英雄改版緊接英雄池（使用者 2026-11-23：與新聞對調）；最多列 5 隻，其他用 +N more 連到英雄分頁（使用者 2026-11-24）。 */}
      {patches && (
        <ChampionPatches
          rows={patches.slice(0, 5)}
          more={{ count: p.champions.filter((c) => c.slug).length - 5, href }}
        />
      )}
      {/* 相關新聞（ADR-054 同一管線，以選手 ID 搜尋 Sheep Esports）：另外載入，不拖慢整頁。 */}
      <Suspense fallback={null}>
        <TeamNews
          team={{ id: `player-${id}`, name: p.player.handle }}
          keywords={[p.player.handle]}
          subject="選手 ID"
          shown={newsShown}
          playerId={id}
        />
      </Suspense>
    </div>
  );
}

/** 名字字級依長度縮小，長 ID（例如 kyeahoo）完整顯示、不被截斷。 */
const nameSize = (name: string) =>
  name.length <= 6
    ? "text-3xl sm:text-[2.75rem] sm:leading-none"
    : name.length <= 9
      ? "text-3xl sm:text-4xl"
      : "text-2xl sm:text-3xl";

/**
 * 出賽歷程上方的即將比賽面板（參考 Sheep Esports Upcoming Match 寬版）：英文小標、賽事與時間一列，
 * 兩隊大 Logo 分在左右四分之一處、中間 VS；本隊放左邊。兩隊 Logo 主色混黑後從兩側暈開，滑鼠移上變亮。
 */
function UpcomingWide({
  s,
  teamId,
}: {
  s: NonNullable<NonNullable<ReturnType<ReturnType<typeof getTeamService>["profile"]>>["upcoming"]>;
  teamId: string | null;
}) {
  const [left, right] = s.team2?.id === teamId ? [s.team2, s.team1] : [s.team1, s.team2];
  return (
    <section aria-labelledby="upcoming-wide-heading" className="mt-6">
      <h2
        id="upcoming-wide-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <CalendarClock size={14} aria-hidden="true" />
        Next Match
        <span className="section-sub">下一場</span>
      </h2>
      <Link
        href={`/series/${s.id}`}
        className="group relative isolate block overflow-hidden rounded-xl bg-surface px-5 py-4"
      >
        <LogoGlow
          src={left ? teamLogoSrc(left.id) : null}
          at="8% 70%"
          strength={45}
          reach={45}
          tone="dark"
          dim="opacity-60"
          className="-z-10"
        />
        <LogoGlow
          src={right ? teamLogoSrc(right.id) : null}
          at="92% 70%"
          strength={45}
          reach={45}
          tone="dark"
          dim="opacity-60"
          className="-z-10"
        />
        <span className="flex items-center justify-between gap-2 text-sm text-muted">
          <span className="flex min-w-0 items-center gap-2">
            <CompetitionMark competition={s.competition} size={18} />
            <span className="text-foreground/80">{s.competition.code}</span>
            <span className="text-muted/70">Bo{s.bestOf}</span>
          </span>
          <span className="shrink-0 tabular-nums">{matchTime(s.scheduledAt)}</span>
        </span>
        <span className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center pb-2">
          {[left, null, right].map((t, i) =>
            i === 1 ? (
              <span key="vs" className="text-sm font-semibold text-muted/70">
                VS
              </span>
            ) : (
              <span key={i} className="flex min-w-0 flex-col items-center gap-2">
                <TeamMark team={t} size={48} lit />
                <span className="max-w-full truncate text-sm font-medium">{t?.name ?? "TBD"}</span>
              </span>
            ),
          )}
        </span>
      </Link>
    </section>
  );
}

/** 比賽時間（台北時間，英文短格式）：Nov 7, 6:00 AM。 */
const matchTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Taipei",
  });

/** 合約剩餘時間（以月計，英文縮寫）：「3y 1m」；已到期回傳 null。 */
function remaining(until: string, today: string): string | null {
  const [uy, um] = until.split("-").map(Number);
  const [ty, tm] = today.split("-").map(Number);
  const months = (uy - ty) * 12 + (um - tm);
  if (until < today) return null;
  if (months <= 0) return "<1m";
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y > 0 && `${y}y`, m > 0 && `${m}m`].filter(Boolean).join(" ");
}

/** 2029-11-19 → Nov 19, 2029。 */
const formatContractDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** 2013-04 或 2013-04-06 → Apr 2013。 */
const monthYear = (d: string) =>
  new Date(`${d.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** 月數 → 「13y 7m」。 */
const monthsText = (m: number) => {
  const y = Math.floor(m / 12);
  const r = m % 12;
  return y === 0 ? `${r}m` : r === 0 ? `${y}y` : `${y}y ${r}m`;
};

/**
 * 合約卡（使用者 2026-11-24 選 H2）：維持最初的「Logo＋兩行字」，只放合約本身（隊名、Active、到期日、剩餘）；
 * 在隊起點、期間與轉會期狀態移到下方的 Tenure 卡。高度依內容，和 Tenure 卡合起來與右邊隊友卡同高。
 */
function ContractCard({
  contract,
  team,
  today,
  fetchedAt,
}: {
  contract: PlayerContract | null;
  team: PlayerProfile["team"];
  today: string;
  fetchedAt: string | null;
}) {
  const left = contract ? remaining(contract.until, today) : null;
  return (
    <section aria-labelledby="contract-heading" className="flex flex-col">
      {/* 英文小標：全大寫、字距拉開（參考 Sheep Esports 的 CURRENT CONTRACT）。 */}
      <h2
        id="contract-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <FileSignature size={14} aria-hidden="true" />
        Current Contract
        <SubTip
          label={`來源：Leaguepedia 選手頁登記的合約到期日（個人非商用）。${fetchedAt ? `取得時間 ${formatDateTime(fetchedAt)}；` : ""}npm run sync:birthdates 更新。`}
        >
          合約
        </SubTip>
      </h2>
      <div className="rounded-xl bg-surface px-4 py-3.5">
        {contract ? (
          <div className="flex items-center gap-3">
            {/* Logo 與隊名點擊進入隊伍頁（UI_DESIGN 原則 22：隊伍只保留點擊，不做懸停卡片）。 */}
            {team && (
              <Link href={`/teams/${team.id}`} aria-label={team.name} className="shrink-0">
                <TeamMark team={team} size={32} lit />
              </Link>
            )}
            <div className="min-w-0 text-sm">
              <p>
                {team ? (
                  <Link href={`/teams/${team.id}`} className="transition-colors hover:text-accent">
                    {contract.team ?? team.name}
                  </Link>
                ) : (
                  (contract.team ?? <Missing inline />)
                )}
                <span className="ml-1.5 text-xs text-muted">Player</span>
              </p>
              {/* 日期與剩餘時間用文字字型（Geist）＋等寬數字，不用 Fira Code（參考站同樣做法）。 */}
              <p className="mt-0.5 text-muted [font-variant-numeric:tabular-nums]">
                <span className={left ? "text-win" : "text-muted"}>
                  {left ? "Active" : "Expired"}
                </span>
                {" · "}
                {formatContractDate(contract.until)}
                {left && ` · ${left} remaining`}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">No contract end date on Leaguepedia</p>
        )}
      </div>
    </section>
  );
}

/**
 * 在隊卡（使用者 2026-11-24 選 H2「時間軸版」）：在這隊多久與本季轉會期狀態，
 * 下面一條細時間軸從在隊起點到合約到期，綠色是已經過的部分、白點是今天；有來自／去向的隊伍時另起一行。
 * 起點是在這隊連續效力的開始（依出賽紀錄，2015 年前以出道日補正）；Leaguepedia 沒有簽約日。
 */
function TenureCard({
  contract,
  today,
  transfer,
  team,
}: {
  contract: PlayerContract | null;
  today: string;
  transfer: ReturnType<typeof playerTransferCard>;
  /** 目前所屬隊伍（還在隊時顯示 Logo）。 */
  team: PlayerProfile["team"];
}) {
  const tenure = transfer?.tenure ?? null;
  const status = transfer ? TRANSFER_STATUS[transfer.status] : null;
  if (!tenure && !status) return null;
  const since = tenure ? tenure.from : null;
  const teamName = transfer?.teamName ?? "";
  // 已在隊多久：還在隊上算到今天；已離開算到最後一場。
  const served = tenure ? tenure.months : null;
  const until = contract && tenure?.open ? contract.until : null;
  const total = since && until ? monthsBetween(`${since}-01`, until) : null;
  const done =
    since && until && total
      ? Math.max(0, Math.min(1, monthsBetween(`${since}-01`, today) / total))
      : null;
  const other = transfer?.from ?? transfer?.to ?? null;
  return (
    <section aria-labelledby="tenure-heading" className="flex flex-1 flex-col">
      <h2
        id="tenure-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <History size={14} aria-hidden="true" />
        Tenure
        <SubTip label="起點是在這隊連續效力的開始（依出賽紀錄，2015 年前以出道日補正）；Leaguepedia 沒有簽約日，所以時間軸畫到合約到期日。右上是本季轉會期的狀態，與轉會頁相同。">
          在隊
        </SubTip>
      </h2>
      <div className="flex flex-1 flex-col justify-center gap-2 rounded-xl bg-surface px-4 py-3.5 text-sm [font-variant-numeric:tabular-nums]">
        <p className="flex items-center gap-2">
          {/* 使用者 2026-11-25 選 D：時間大字（數字大、單位小，同 Rating 卡），後接隊伍 Logo＋隊名，去掉「with」。 */}
          {served !== null ? (
            <span className="flex items-center gap-2">
              <span className="text-lg leading-none font-semibold">
                {`${monthsText(served)}${tenure?.capped ? "+" : ""}`
                  .split(/(\d+)/)
                  .filter(Boolean)
                  .map((part, i) =>
                    /\d/.test(part) ? (
                      <span key={i}>{part}</span>
                    ) : (
                      <span key={i} className="text-xs font-normal text-muted">
                        {part}
                      </span>
                    ),
                  )}
              </span>
              <span className="flex items-center gap-1.5 text-muted">
                {team && tenure?.open && <TeamMark team={team} size={16} />}
                {teamName}
              </span>
            </span>
          ) : (
            <span className="text-muted">{teamName}</span>
          )}
          {status && (
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${status.cls}`}>
              {status.label}
            </span>
          )}
        </p>
        {done !== null && (
          <span
            aria-hidden="true"
            className="relative block h-[3px] rounded-full bg-foreground/[0.08]"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,color-mix(in_oklab,var(--win)_35%,transparent),var(--win))]"
              style={{ width: `${done * 100}%` }}
            />
            <span
              className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-[0_0_0_3px_var(--surface)]"
              style={{ left: `${done * 100}%` }}
            />
          </span>
        )}
        {since && (
          // 兩端同一種寫法（使用者 2026-11-24：一邊 2013/04、一邊 Nov 19, 2029 很怪）：都寫「Apr 2013」到月；
          // 合約的確切到期日在上面的合約卡。
          <p className="flex justify-between text-xs text-muted">
            <span>{monthYear(since)}</span>
            <span>
              {until
                ? `${monthYear(until)}${total !== null ? ` · ${monthsText(total)}` : ""}`
                : tenure && !tenure.open
                  ? monthYear(tenure.to)
                  : ""}
            </span>
          </p>
        )}
        {other && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            {transfer?.from ? "From" : "Joined"}
            <span className="inline-flex items-center gap-1 text-foreground/90">
              {other.logo && (
                // eslint-disable-next-line @next/next/no-img-element -- 本機快取的隊伍 Logo，小圖
                <img src={other.logo} alt="" className="size-3.5 object-contain" />
              )}
              {other.name}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

function Teammates({
  roster,
  team,
  ratingYear,
}: {
  roster: NonNullable<ReturnType<ReturnType<typeof getTeamService>["profile"]>>["roster"];
  team: PlayerProfile["team"];
  /** 和這位選手的 Rating 卡同一年。 */
  ratingYear: number;
}) {
  if (roster.length === 0) return null;
  const leagueId = roster.map((r) => leagueRoleRank(r.player.id, ratingYear)?.league).find(Boolean);
  const league = leagueId ? (SUPPORTED_COMPETITIONS.find((c) => c.id === leagueId) ?? null) : null;
  const order = (r: string) => (ROLES.includes(r as Role) ? ROLES.indexOf(r as Role) : 9);
  const list = [...roster].sort((a, b) => order(a.role) - order(b.role));
  return (
    // 和隊伍頁名單同一套「全球／聯賽」切換（使用者 2026-11-25）：預設沿用隊伍頁上次的選擇，這裡也能改。
    <section
      id="teammates-section"
      aria-labelledby="teammates-heading"
      data-scope="global"
      className="group/roster"
    >
      <h2
        id="teammates-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        {team ? <TeamMark team={team} size={16} /> : <Users size={14} aria-hidden="true" />}
        Teammates
        <span className="section-sub">隊友</span>
        {league && (
          <RankScopeToggle
            targetId="teammates-section"
            globalIcon={<GlobalCup size={14} aria-hidden="true" />}
            leagueIcon={<CompetitionMark competition={{ id: league.id }} size={14} />}
            leagueLabel={league.code}
          />
        )}
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {/* 隊伍與選手只保留點擊進入個人頁（UI_DESIGN 原則 22），不做懸停卡片。 */}
        <ul
          // 隊友通常 4 人（先發扣掉自己）；替補或教練看到的是 5 位先發，改 5 欄維持一行，
          // 否則第 5 人掉到第二行、左欄在隊卡跟著拉長（使用者 2026-11-28「版面很怪」）。
          className={`mt-3 grid grid-cols-2 gap-x-1.5 gap-y-3 ${roster.length >= 5 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}
        >
          {list.map((r) => {
            const g = r.kda.games;
            return (
              <li key={r.player.id}>
                <Link
                  href={`/players/${r.player.id}`}
                  data-rank-card
                  className="group block min-w-0 text-center"
                >
                  {/* 去背照直接放在面板上、底部淡出，不做成卡片（使用者 2026-11-04）。 */}
                  <span className="relative block">
                    <PlayerPhoto
                      playerId={r.player.id}
                      size={96}
                      height={104}
                      shape="rect"
                      cutout
                      className="mx-auto w-full! rounded-none! [mask-image:linear-gradient(to_bottom,black_70%,transparent)] transition group-hover:scale-105"
                    />
                    {ROLES.includes(r.role as Role) && (
                      <span className="absolute top-0 left-0">
                        <RoleIcon role={r.role} size={14} />
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 block truncate text-sm font-semibold group-hover:text-warn">
                    {r.player.handle}
                  </span>
                  {/* 使用者 2026-11-25：參考轉會頁陣容卡，改成評分、同位置名次、KDA 三行置中；
                      原本的場均擊殺／死亡／助攻太密、跨位置也不好比。懸停元件是行內元素，
                      外層用直排容器，避免寬畫面時兩個懸停元件排到同一行（使用者 2026-11-25：太擠）。 */}
                  {(() => {
                    const rt = playerRating(r.player.id, ratingYear);
                    // 聯賽模式的數字（只算聯賽賽段的評分、聯賽內同路名次、聯賽 KDA）。
                    const lg = leagueRoleRank(r.player.id, ratingYear);
                    return (
                      <span className="mt-1 flex flex-col items-center gap-1 whitespace-nowrap tabular-nums">
                        {rt && (
                          <Tip
                            label={`選手評分（${rt.year}，0～100，同位置平均約 50）`}
                            mode="float"
                          >
                            <span className="text-base leading-none font-semibold">
                              <span
                                data-num="score"
                                className={`group-data-[scope=league]/roster:hidden ${transferScoreTone(rt.base)}`}
                              >
                                {rt.base.toFixed(1)}
                              </span>
                              <span
                                data-num="score"
                                className={`hidden group-data-[scope=league]/roster:inline ${transferScoreTone(lg?.score ?? null)}`}
                              >
                                {lg?.score != null ? lg.score.toFixed(1) : <Missing inline />}
                              </span>
                            </span>
                          </Tip>
                        )}
                        {rt?.roleRank && (
                          <Tip
                            label={`同位置第 ${rt.roleRank.rank} 名，共 ${rt.roleRank.of} 人（出賽 20 局以上）`}
                            mode="float"
                          >
                            {/* 位置圖示＋名次（使用者 2026-11-25：不用 #、位置名稱換成圖示；文字在 1024px 寬會超出欄寬）。 */}
                            <span className="inline-flex items-center gap-1 text-xs leading-none">
                              {ROLES.includes(r.role as Role) && (
                                <RoleIcon role={r.role} size={12} />
                              )}
                              <span className="inline-flex items-baseline gap-1 group-data-[scope=league]/roster:hidden">
                                <span
                                  data-num="rank"
                                  className={topRankTone(rt.roleRank.rank, "text-foreground")}
                                >
                                  {rt.roleRank.rank}
                                </span>
                                <span className="text-[10px] text-muted">
                                  /<span data-num="of">{rt.roleRank.of}</span>
                                </span>
                              </span>
                              <span className="hidden items-baseline gap-1 group-data-[scope=league]/roster:inline-flex">
                                {lg ? (
                                  <>
                                    <span
                                      data-num="rank"
                                      className={topRankTone(lg.rank, "text-foreground")}
                                    >
                                      {lg.rank}
                                    </span>
                                    <span className="text-[10px] text-muted">
                                      /<span data-num="of">{lg.of}</span>
                                    </span>
                                  </>
                                ) : (
                                  <Missing />
                                )}
                              </span>
                            </span>
                          </Tip>
                        )}
                        {g > 0 && (
                          <Tip label={`KDA：（擊殺＋助攻）÷ 死亡，${g} 局`} mode="float">
                            <span className="text-xs leading-none text-muted">
                              <span
                                data-num="kda"
                                className="group-data-[scope=league]/roster:hidden"
                              >
                                {formatKda(r.kda.ratio, 1)}
                              </span>
                              <span
                                data-num="kda"
                                className="hidden group-data-[scope=league]/roster:inline"
                              >
                                {lg?.kda == null ? <Missing inline /> : formatKda(lg.kda, 1)}
                              </span>{" "}
                              KDA
                            </span>
                          </Tip>
                        )}
                      </span>
                    );
                  })()}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Highlights({
  p,
  pom,
  pomYear,
}: {
  p: PlayerProfile;
  /** 今年的 POM 次數（使用者 2026-11-24：Highlights 第四格）；沒有評分資料時不顯示。 */
  pom: number | null;
  pomYear: number | null;
}) {
  // 最佳 KDA 英雄：至少 3 局，避免一兩場的極端值。
  const best = p.champions
    .filter((c) => c.kda.games >= 3 && c.kda.ratio !== null)
    .sort((a, b) => kdaValue(b.kda.ratio) - kdaValue(a.kda.ratio))[0];
  return (
    <section aria-labelledby="highlights-heading" className="mt-6">
      <h2
        id="highlights-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Lightbulb size={14} aria-hidden="true" />
        Highlights
        <span className="section-sub">亮點</span>
      </h2>
      {/* 參考 Sheep Esports Highlights：英文小標在上（全大寫、字距拉開），大數字在下、說明最下方。 */}
      <dl
        className={`grid grid-cols-1 divide-y divide-border/70 rounded-xl bg-surface sm:divide-y-0 sm:divide-v-rule ${pom !== null ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}
      >
        <HighlightTile
          label="Games Played"
          value={p.record.games}
          sub={p.record.games > 0 ? `${p.record.wins}W – ${p.record.games - p.record.wins}L` : "–"}
        />
        <HighlightTile
          label="Champions"
          value={p.champions.length}
          sub={
            p.champions[0]?.name ? (
              <>
                unique picks · {/* 最常用英雄只放名稱，說明懸停浮出。 */}
                <Tip label={`最常用英雄（${p.champions[0].games} 局）`} mode="float">
                  <span className="text-foreground/80">{p.champions[0].name}</span>
                </Tip>
              </>
            ) : (
              "unique picks"
            )
          }
        />
        <HighlightTile
          label="Best KDA"
          value={best ? formatKda(best.kda.ratio, 2) : "–"}
          tone={best ? "text-win" : "text-muted"}
          sub={
            best ? (
              // 只放英雄名，局數懸停浮出。
              <Tip label={`${best.kda.games} 局`} mode="float">
                <span className="text-foreground/80">{best.name ?? "?"}</span>
              </Tip>
            ) : (
              "需同一英雄至少 3 局"
            )
          }
          note="同一英雄至少 3 局、有賽後統計"
        />
        {pom !== null && (
          <HighlightTile
            label="POM"
            value={pom}
            sub={`${pomYear}`}
            note="Player of the Match：單場最佳選手次數（Leaguepedia），整年合計，不跟範圍篩選"
          />
        )}
      </dl>
    </section>
  );
}

const kdaValue = (r: number | "perfect" | null) => (r === "perfect" ? Infinity : (r ?? -1));

/** 亮點格：英文小標（全大寫、字距拉開）→ 大數字 → 灰色說明。 */
function HighlightTile({
  label,
  value,
  sub,
  tone = "text-foreground",
  note,
}: {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  tone?: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col px-4 py-3.5">
      <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
        {label}
        {note && <InfoTip label={note} />}
      </dt>
      <dd className={`mt-4 text-3xl leading-none font-bold tracking-tight tabular-nums ${tone}`}>
        {orMissing(value)}
      </dd>
      {/* 不用 truncate：overflow 隱藏會把懸停浮出的說明裁掉。 */}
      <dd className="mt-2 text-xs whitespace-nowrap text-muted tabular-nums">{orMissing(sub)}</dd>
    </div>
  );
}

/** 各賽事參加過的年份（新到舊），經歷分頁的生涯出賽歷程用。 */
function careerYears(tournaments: Array<{ competition: { id: string }; year: number }>) {
  const out = new Map<string, number[]>();
  for (const t of tournaments) {
    const ys = out.get(t.competition.id) ?? [];
    if (!ys.includes(t.year)) ys.push(t.year);
    out.set(t.competition.id, ys);
  }
  return out;
}

function Participation({
  p,
  year,
  careerYears,
  headingId = "history-heading",
  label = "Career",
  sub,
  limit,
  more,
}: {
  p: PlayerProfile;
  /** 目前選擇的年份（出賽歷程已依年份篩選，顯示年份而非賽事的季別欄位）。 */
  year: number | null;
  /** 生涯模式：各賽事參加過的年份；有傳時顯示「首年–末年 · N 屆」，標題副標改成生涯。 */
  careerYears?: Map<string, number[]>;
  /** 標題（概覽與經歷分頁各一份，id 不同）。 */
  headingId?: string;
  label?: string;
  sub?: string;
  limit?: number;
  more?: string;
}) {
  const list = limit ? p.competitions.slice(0, limit) : p.competitions;
  // 隊伍改用 Logo（使用者 2026-11-24）；全部都是同一隊就不放，只要有一筆不同就每列都標。
  const oneTeam = new Set(p.competitions.map((c) => c.teamId ?? c.teamCode)).size <= 1;
  return (
    <section aria-labelledby={headingId} className="mt-6">
      <h2
        id={headingId}
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <History size={14} aria-hidden="true" />
        {label}
        <span className="section-sub">
          {sub ?? (careerYears ? "生涯出賽歷程" : "出賽歷程")}
          {!careerYears && year ? ` · ${year}` : ""}
        </span>
      </h2>
      {p.competitions.length === 0 ? (
        <div className="rounded-xl bg-surface p-6">
          <NoteTip label="尚無出賽紀錄" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-surface">
          <ul className="bar-list">
            {list.map((c) => (
              <li key={`${c.competition.id}-${c.teamCode}`}>
                <BarRow ratio={c.rate ?? 0} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <CompetitionMark competition={c.competition} size={18} />
                  <span className="w-14 font-semibold">{c.competition.code}</span>
                  <span className="text-muted tabular-nums">
                    {(() => {
                      const ys = careerYears?.get(c.competition.id);
                      // 年份模式：年份已在副標（「賽事出賽 · 2026」），每列不再重複。
                      if (!careerYears && year) return null;
                      if (!ys || ys.length === 0) return year ?? c.competition.season ?? "";
                      const lo = Math.min(...ys);
                      const hi = Math.max(...ys);
                      return (
                        <Tip
                          label={`參加過 ${ys.length} 年：${[...ys].sort((a, b) => b - a).join("、")}`}
                          mode="float"
                        >
                          <span>
                            {lo === hi ? lo : `${lo}–${hi}`}
                            <span className="ml-1.5 text-xs text-muted/70">{ys.length}×</span>
                          </span>
                        </Tip>
                      );
                    })()}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center">
                    {!oneTeam &&
                      (c.teamId ? (
                        <Tip label={c.teamCode ?? ""} mode="float">
                          {teamLogoSrc(c.teamId) ? (
                            <AdaptiveLogo src={teamLogoSrc(c.teamId)!} size={18} />
                          ) : (
                            <span className="text-muted">{c.teamCode ?? <Missing />}</span>
                          )}
                        </Tip>
                      ) : (
                        <span className="truncate text-muted">{c.teamCode ?? <Missing />}</span>
                      ))}
                  </span>
                  <span className="w-20 text-right whitespace-nowrap text-muted tabular-nums">
                    {gamesLabel(c.games)}
                  </span>
                  <span className="w-14 text-right">
                    <RateValue rate={c.rate} games={c.games} />
                  </span>
                  <span className="w-20 text-right text-muted tabular-nums">
                    {c.kda && c.kda.ratio !== null ? `${formatKda(c.kda.ratio)} KDA` : <Missing />}
                  </span>
                </BarRow>
              </li>
            ))}
          </ul>
          {more && p.competitions.length > list.length && (
            <Link
              href={more}
              scroll={false}
              className="block border-t border-border/60 py-2.5 text-center text-xs text-muted hover:text-foreground"
            >
              +{p.competitions.length - list.length} more
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * 分均與對線（使用者 2026-11-23：每列都寫同樣的局數沒有意義，重新設計）：
 * 分成「分均」與「對線 @15」兩組並排，局數每組只寫一次（同一組通常同一批對局）；
 * 每列右側是整年同位置的名次（前三分之一綠、後三分之一紅，懸停看位置中位數）。
 * 選了單一賽事時，排名是整年資料、範圍對不上，不顯示名次；VS 是每局視野分，排名沒有對應項目，也不顯示。
 */
function Averages({
  p,
  ranking,
  rating,
}: {
  p: PlayerProfile;
  ranking: PlayerYearRanking | null;
  /** 選手評分與同位置名次（使用者 2026-11-24：標題列右側也標一次，詳見 Rating 區塊）。 */
  rating: ReturnType<typeof playerRating>;
}) {
  const metric = (key: string | null) =>
    key ? (ranking?.metrics.find((m) => m.key === key && m.rank !== null) ?? null) : null;
  const roleLabel = ranking ? roleName(ranking.role, "en") : "";
  type Row = {
    label: string;
    hint: string;
    diff: boolean;
    avg: { value: number | null; games: number };
    fmt: (v: number) => string;
    rankKey: string | null;
  };
  const groups: Array<{ title: string; sub: string; rows: Row[] }> = [
    {
      title: "Per Minute",
      sub: "分均",
      rows: [
        {
          label: "CS/M",
          hint: "分均補刀",
          diff: false,
          avg: p.averages.csPerMin,
          fmt: (v) => v.toFixed(1),
          rankKey: "csm",
        },
        {
          label: "GPM",
          hint: "分均經濟",
          diff: false,
          avg: p.averages.goldPerMin,
          fmt: (v) => Math.round(v).toString(),
          rankKey: "gpm",
        },
        {
          label: "DPM",
          hint: "分均傷害",
          diff: false,
          avg: p.averages.damagePerMin,
          fmt: (v) => Math.round(v).toString(),
          rankKey: "dpm",
        },
        {
          label: "VSPM",
          hint: "分均視野分數",
          diff: false,
          avg: p.averages.visionPerMin,
          fmt: (v) => v.toFixed(2),
          rankKey: "vspm",
        },
      ],
    },
    {
      title: "Laning",
      sub: "對線",
      rows: [
        {
          label: "GD@10",
          hint: "10 分鐘經濟差（與對位選手相比）",
          diff: true,
          avg: p.averages.goldDiff10,
          fmt: (v) => formatSigned(v),
          rankKey: "gd10",
        },
        {
          label: "GD@15",
          hint: "15 分鐘經濟差（與對位選手相比）",
          diff: true,
          avg: p.averages.goldDiff15,
          fmt: (v) => formatSigned(v),
          rankKey: "gd15",
        },
        {
          label: "CSD@15",
          hint: "15 分鐘補刀差（與對位選手相比）",
          diff: true,
          avg: p.averages.csDiff15,
          fmt: (v) => formatSigned(v, 1),
          rankKey: "csd15",
        },
        {
          label: "XPD@15",
          hint: "15 分鐘經驗差（與對位選手相比）",
          diff: true,
          avg: p.averages.xpDiff15,
          fmt: (v) => formatSigned(v),
          rankKey: "xpd15",
        },
      ],
    },
  ];
  // 隊內占比、團戰與生存（使用者 2026-11-23：補上更多數據，讓中間欄和左欄底部對齊）：
  // 數值取自整年同位置排名，只在整年範圍（有 ranking）時顯示。
  if (ranking) {
    const fromRank = (
      label: string,
      hint: string,
      key: string,
      fmt: (v: number) => string,
    ): Row => ({
      label,
      hint,
      diff: false,
      avg: { value: metric(key)?.value ?? null, games: ranking.games },
      fmt,
      rankKey: key,
    });
    const share = (v: number) => `${(v * 100).toFixed(1)}%`;
    groups.push(
      {
        title: "Team Share",
        sub: "隊內占比",
        rows: [
          fromRank("DMG%", "傷害佔全隊比例", "dmgShare", share),
          fromRank("Gold%", "經濟佔全隊比例", "goldShare", share),
          fromRank("DPG", "每單位經濟打出的傷害", "dpg", (v) => v.toFixed(2)),
        ],
      },
      {
        title: "Fighting",
        sub: "團戰與生存",
        rows: [
          fromRank("KDA", "（擊殺＋助攻）÷ 死亡", "kda", (v) =>
            Number.isFinite(v) ? v.toFixed(2) : "Perfect",
          ),
          fromRank("KP%", "參團率", "kp", (v) => `${Math.round(v * 100)}%`),
          // 排名裡死亡數以負值比較（越少越好），顯示時取絕對值。
          fromRank("Deaths", "場均死亡（越少越好）", "deaths", (v) => Math.abs(v).toFixed(1)),
        ],
      },
    );
  }
  return (
    <section aria-labelledby="averages-heading" className="mt-6">
      {/* 區塊標題改英文（使用者 2026-11-12，ADR-404），比照 Career：英文主標＋淡色中文副標，說明收進副標懸停卡。 */}
      <h2
        id="averages-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Gauge size={14} aria-hidden="true" />
        Averages
        <SubTip
          label={`@15 為第 15 分鐘與對位選手相比；正值綠色、負值紅色。${ranking ? `右側是 ${ranking.year} 年同位置（${roleLabel}，至少 5 局）${ranking.peers} 人中的名次，前三分之一綠、後三分之一紅，懸停看中位數。` : ""}`}
        >
          平均數據
        </SubTip>
        {rating && (
          <a
            href="#rating-heading"
            className="ml-1 text-xs tracking-normal normal-case hover:text-foreground"
          >
            Rating{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {rating.base.toFixed(1)}
            </span>
            {rating.roleRank && (
              <>
                {" · "}
                {TRANSFER_ROLE_NAMES[rating.role] ?? rating.role}{" "}
                <span
                  className={`font-semibold tabular-nums ${topRankTone(rating.roleRank.rank, "text-foreground")}`}
                >
                  {rating.roleRank.rank}
                </span>
                <span className="text-[10px]">/{rating.roleRank.of}</span>
              </>
            )}
          </a>
        )}
      </h2>
      {p.averages.csPerMin.games === 0 && p.averages.goldDiff15.games === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-sm text-muted">
          需匯入賽後統計（補刀、經濟、傷害、15 分鐘差距）後才會顯示。
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => {
            const games = Math.max(...g.rows.map((r) => r.avg.games));
            return (
              <div key={g.title} className="rounded-xl bg-surface text-sm">
                {/* 局數放在組別標題旁（使用者 2026-11-23：放右側會被當成名次欄的表頭）。 */}
                <p className="flex items-baseline gap-1.5 px-4 pt-3 pb-1 text-xs text-muted">
                  {g.title}
                  <span className="text-muted/70">{g.sub}</span>
                  <span className="text-muted/70 tabular-nums">· {gamesLabel(games)}</span>
                </p>
                <ul className="divide-y divide-border/60">
                  {g.rows.map((r) => {
                    const m = metric(r.rankKey);
                    const tier =
                      m && m.rank !== null
                        ? // 前三名金色優先，其餘照三等分（使用者 2026-11-24）。
                          m.rank <= 3
                          ? "text-accent"
                          : m.rank <= m.total / 3
                            ? "text-win"
                            : m.rank > (m.total * 2) / 3
                              ? "text-loss"
                              : "text-foreground/80"
                        : "";
                    return (
                      <li key={r.label} className="flex items-center gap-3 px-4 py-2">
                        {/* 欄寬固定，說明改成浮出（使用者 2026-11-23：展開式會壓到旁邊）。 */}
                        <span className="w-16 shrink-0">
                          <Tip label={r.hint} mode="float">
                            <span>{r.label}</span>
                          </Tip>
                        </span>
                        <span
                          className={`w-16 text-center font-semibold tabular-nums ${
                            r.avg.value === null
                              ? "text-muted"
                              : r.diff && r.avg.value > 0
                                ? "text-win"
                                : r.diff && r.avg.value < 0
                                  ? "text-loss"
                                  : ""
                          }`}
                        >
                          {/* 數字的浮出說明（使用者 2026-11-23）：是什麼、依幾局算。 */}
                          {r.avg.value === null ? (
                            <Missing inline />
                          ) : (
                            <Tip
                              label={`${r.hint}：${r.fmt(r.avg.value)}（${r.avg.games} 局平均${r.diff ? "，正值領先對位選手、負值落後" : ""}）`}
                              mode="float"
                            >
                              <span>{r.fmt(r.avg.value)}</span>
                            </Tip>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          {m?.range && m.value !== null && (
                            <RangeBar
                              value={m.value}
                              range={m.range}
                              tone={tier}
                              medianLabel={`${roleLabel} 中位數 ${m.median}`}
                            />
                          )}
                        </span>
                        {ranking && (
                          <span className="flex w-20 justify-center text-xs tabular-nums">
                            {m ? (
                              <Tip
                                label={`${ranking.year} 年同位置 ${m.total} 人中第 ${m.rank} 名；${roleLabel} 中位數 ${m.median}`}
                                mode="float"
                                align="right"
                              >
                                <span className={tier}>
                                  #{m.rank}
                                  <span className="text-muted"> / {m.total}</span>
                                </span>
                              </Tip>
                            ) : null}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {games !== Math.min(...g.rows.map((r) => r.avg.games)) && (
                  <p className="px-4 pb-2 text-[10px] text-muted">部分項目局數較少（缺賽後統計）</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * 同位置的區間條（使用者 2026-11-23：中間用線條圖標位置與中位數，頭尾標最高與最低，中位數放箭頭）：
 * 細線是同位置最低到最高，兩端是紡錘形端點並寫數值；線上方懸空的小箭頭是中位數（懸停看數值）；圓點是本人，顏色同名次色階。
 */
function RangeBar({
  value,
  range,
  tone,
  medianLabel,
}: {
  value: number;
  range: NonNullable<RadarAxis["range"]>;
  tone: string;
  medianLabel: string;
}) {
  const span = range.max - range.min || 1;
  const pos = (v: number) => `${Math.max(0, Math.min(1, (v - range.min) / span)) * 100}%`;
  return (
    <span className="relative block h-8 text-[10px] text-muted tabular-nums">
      {/* 線放在上半部，數值標在線下方兩端。 */}
      <span aria-hidden="true" className="absolute inset-x-0 top-3 h-px bg-foreground/20" />
      {/* 兩端：短的紡錘形端點（中間粗、上下收細），和陣容對照、Rating 同一套（使用者 2026-11-24）。 */}
      {[0, 100].map((x) => (
        <span
          key={x}
          aria-hidden="true"
          className="absolute top-3 block h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-foreground/60 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
          style={{ left: `${x}%` }}
        />
      ))}
      {/* 中位數只用線上方懸空的小箭頭，不畫刻度線（使用者 2026-11-24）。 */}
      <span className="absolute -top-1.5 -translate-x-1/2" style={{ left: pos(range.median) }}>
        <Tip label={medianLabel} mode="float">
          <span aria-hidden="true" className="text-xs leading-none text-foreground/70">
            ▾
          </span>
        </Tip>
      </span>
      <span
        aria-hidden="true"
        className={`mark-dot absolute top-3 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-[var(--surface)] ${tone || "text-foreground"}`}
        style={{ left: pos(value) }}
      />
      <span className="absolute bottom-0 left-0">{range.minText}</span>
      <span className="absolute right-0 bottom-0">{range.maxText}</span>
    </span>
  );
}

function ChampionPool({ p }: { p: PlayerProfile }) {
  const maxGames = Math.max(1, ...p.champions.map((c) => c.games));
  return (
    <section aria-labelledby="pool-heading" className="mt-6">
      {/* 英文主標＋淡色中文副標（使用者 2026-11-12，ADR-404）；底部說明收進副標懸停卡。 */}
      <h2
        id="pool-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Crown size={14} aria-hidden="true" />
        Champion Pool
        <SubTip label="底色長度代表使用場數；KDA 只計入有賽後統計的局。單排資料待 Riot key（ADR-015）。">
          英雄池
        </SubTip>
      </h2>
      {p.champions.length === 0 ? (
        <div className="rounded-xl bg-surface p-6">
          <NoteTip label="尚無出賽英雄資料" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-surface text-sm">
          <div className="flex justify-between px-4 py-2 text-xs text-muted">
            <span>Champion</span>
            <span className="flex gap-3">
              <span className="w-20 text-right">KDA</span>
              <span className="w-12 text-center">
                <Tip label="場數">Games</Tip>
              </span>
              <span className="w-14 text-center">
                <Tip label="勝率">WR</Tip>
              </span>
            </span>
          </div>
          <ul className="bar-list border-t border-border">
            {p.champions.map((c) => (
              <li key={c.championId}>
                <BarRow ratio={c.games / maxGames} className="flex items-center gap-3 px-4 py-2">
                  {c.image ? (
                    <ChampionHover src={c.image}>
                      <GameImage src={c.image} alt="" label={c.name ?? "?"} size={28} />
                    </ChampionHover>
                  ) : (
                    <span className="h-7 w-7 shrink-0 rounded bg-surface-raised" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {c.slug ? (
                      <Link href={`/champions/${c.slug}`} className="hover:text-warn">
                        {c.name}
                      </Link>
                    ) : (
                      <span className="text-muted">英雄 #{c.championId}</span>
                    )}
                  </span>
                  {/* KDA 懸停顯示 K/D/A 總計；零死亡顯示 Perfect 並說明原因（使用者 2026-11-12，ADR-406）。不換行。 */}
                  <span className="w-20 text-right text-xs whitespace-nowrap text-muted tabular-nums">
                    {c.kda.ratio !== null ? (
                      <Tip
                        mode="float"
                        label={`${c.kda.games} 局有賽後統計：擊殺 ${c.kda.kills}／死亡 ${c.kda.deaths}／助攻 ${c.kda.assists}${
                          c.kda.ratio === "perfect"
                            ? "。這些局全部零死亡，KDA＝（擊殺＋助攻）÷ 死亡無法計算，圈內稱 Perfect KDA。"
                            : ""
                        }`}
                      >
                        {formatKda(c.kda.ratio)} KDA
                      </Tip>
                    ) : (
                      ""
                    )}
                  </span>
                  <span className="w-12 text-center text-muted tabular-nums">{c.games}</span>
                  <span className="w-14 text-center">
                    <RateValue rate={c.rate} games={c.games} />
                  </span>
                </BarRow>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * 年份／賽事分段選單（使用者 2026-11-05：比照隊伍頁）：目前範圍＋下拉選單；只展開目前範圍所在的年份，
 * 年份文字可點（該年全部賽事），展開後列出各賽事分段（賽事 Logo、名稱、局數）。
 */
function ScopeBar({
  years,
  tournaments,
  year,
  tournament,
  games,
  yearHref,
  tournamentHref,
}: {
  years: Array<{ year: number; games: number; competitions: Array<{ id: string; code: string }> }>;
  tournaments: Array<{
    key: string;
    competition: { id: string; code: string };
    label: string;
    split: string | null;
    year: number;
    games: number;
  }>;
  year: number;
  tournament: { key: string; competition: { id: string }; label: string; year: number } | null;
  games: number;
  yearHref: (y: number) => string;
  tournamentHref: (key: string) => string;
}) {
  return (
    // 下距 4px（使用者 2026-11-26）：這一列 40px＋4px＝側欄標題 36px＋8px，大卡和左右兩欄的第一張卡切齊（同隊伍頁）。
    <div className="mb-1 flex items-center gap-3">
      {/* 年份範圍：圖示改主要聯賽 Logo，標題「2026 Season」，副標列參加的賽事 Logo（使用者 2026-11-25）。 */}
      {tournament ? (
        <CompetitionMark competition={tournament.competition} size={28} />
      ) : (
        <SeasonIcon league={seasonEvents(tournaments, year).league} />
      )}
      <div className="min-w-0">
        <p className="font-semibold">{tournament ? tournament.label : `${year} Season`}</p>
        {tournament ? (
          <p className="text-xs text-muted tabular-nums">{`${tournament.year} · ${games} games`}</p>
        ) : (
          <SeasonEventsLine events={seasonEvents(tournaments, year).events} games={games} />
        )}
      </div>
      {/* key 隨範圍改變，切換後選單重新掛載而自動收起。 */}
      <details key={tournament?.key ?? String(year)} className="group relative ml-auto">
        <summary className="relative flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full px-2 text-sm text-muted hover-glow hover:text-foreground [&::-webkit-details-marker]:hidden">
          {tournament && <CompetitionMark competition={tournament.competition} size={16} />}
          {tournament ? tournament.label : year}
          {/* 箭頭平常收起，滑過或展開時往右彈出（使用者 2026-11-10，ADR-374）；浮在右側空隙、不推動文字，動畫同全站 tip-label。 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-full z-10 -ml-1.5 flex max-w-0 -translate-y-1/2 overflow-hidden opacity-0 transition-[max-width,opacity] duration-[380ms] ease-[cubic-bezier(0.3,1.35,0.5,1)] group-hover:max-w-4 group-hover:opacity-100 group-open:max-w-4 group-open:opacity-100"
          >
            <span className="flex shrink-0 items-center">
              <ChevronDown
                size={14}
                aria-hidden="true"
                className="shrink-0 transition group-open:rotate-180"
              />
            </span>
          </span>
        </summary>
        <ScrollArea
          snap="proximity"
          className="absolute right-0 z-40 mt-2 max-h-[min(32rem,70vh)] w-[min(24rem,calc(100vw-2rem))] origin-top-right scroll-py-2 rounded-xl bg-surface-raised p-2 shadow-xl shadow-black/40 ring-1 ring-border"
        >
          {years.map((y) => {
            const list = tournaments.filter((t) => t.year === y.year);
            return (
              <details key={y.year} open={y.year === year} className="group/year">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover-glow [&::-webkit-details-marker]:hidden">
                  <span className="text-[0.625rem] text-muted transition group-open/year:rotate-90">
                    ▶
                  </span>
                  {/* 年份文字可點：該年全部賽事；點其他地方展開／收合。 */}
                  <Link
                    href={yearHref(y.year)}
                    scroll={false}
                    aria-current={!tournament && y.year === year ? "page" : undefined}
                    className={`font-semibold tabular-nums hover:text-foreground ${!tournament && y.year === year ? "text-foreground" : "text-muted"}`}
                  >
                    {y.year}
                  </Link>
                  <span className="flex -space-x-1">
                    {y.competitions.map((c) => (
                      <span key={c.id} className="rounded-full bg-surface-raised p-0.5">
                        <CompetitionMark competition={c} size={14} />
                      </span>
                    ))}
                  </span>
                  <span className="ml-auto text-xs text-muted tabular-nums whitespace-nowrap">
                    {gamesLabel(y.games)}
                  </span>
                </summary>
                <ul className="mb-1 grid grid-cols-2 gap-0.5 pl-5">
                  {list.map((t) => (
                    <li key={t.key}>
                      <Link
                        href={tournamentHref(t.key)}
                        scroll={false}
                        aria-current={tournament?.key === t.key ? "page" : undefined}
                        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover-glow ${tournament?.key === t.key ? "glow-on" : "text-muted"}`}
                      >
                        <CompetitionMark competition={t.competition} size={16} />
                        <span className="min-w-0 flex-1 truncate">
                          {t.split ?? t.competition.code}
                        </span>
                        <span className="text-xs tabular-nums">{t.games}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </ScrollArea>
      </details>
    </div>
  );
}
