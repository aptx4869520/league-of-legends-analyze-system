import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PlayerPhoto } from "@/features/common/player-photo";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import {
  BarRow,
  RateValue,
  resultBorder,
  ResultMark,
  RoleBadge,
  RoleIcon,
  roleName,
  gamesLabel,
} from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import { LogoGlow } from "@/features/common/logo-glow";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamNews } from "@/features/schedule/team-news";
import { CollapsingHero } from "@/features/player/collapsing-hero";
import { SectionJump, type JumpSection } from "@/features/common/section-jump";
import { CompareJumpLink, CompareLink } from "@/features/compare/compare-select";
import { PlayerInsightsView, type ChampionPatchLine } from "@/features/player/player-insights";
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
  Trophy,
  Users,
  CalendarClock,
  Timer,
  FileSignature,
  Award,
  LayoutDashboard,
  Lightbulb,
  ChevronDown,
  Gauge,
} from "@/features/common/icons";
import { getCompetitionService } from "@/server/services/esports/competition-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { ScrollArea } from "@/features/common/scroll-area";
import {
  ageOn,
  playerBios,
  playerBirthdates,
  playerContracts,
  playerProfileFetchedAt,
  type PlayerContract,
} from "@/server/services/esports/player-birthdates";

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
function playerSections(tab: TabKey, performanceLabel: string): JumpSection[] {
  if (tab === "history")
    return [
      { id: "upcoming-wide-heading", label: "Next Match", icon: <CalendarClock {...JUMP_ICON} /> },
      { id: "history-heading", label: "Career", icon: <History {...JUMP_ICON} /> },
      { id: "averages-heading", label: "Averages", icon: <ChartColumn {...JUMP_ICON} /> },
    ];
  if (tab === "champions") return [];
  return [
    { id: "contract-heading", label: "Current Contract", icon: <FileSignature {...JUMP_ICON} /> },
    { id: "teammates-heading", label: "Teammates", icon: <Users {...JUMP_ICON} /> },
    { id: "performance-heading", label: performanceLabel, icon: <ChartColumn {...JUMP_ICON} /> },
    { id: "highlights-heading", label: "Highlights", icon: <Lightbulb {...JUMP_ICON} /> },
    { id: "career-honors-heading", label: "Honors", icon: <Award {...JUMP_ICON} /> },
    { id: "career-teams-heading", label: "Team History", icon: <History {...JUMP_ICON} /> },
    { id: "lane-matchups-heading", label: "Lane Matchups", icon: <Swords {...JUMP_ICON} /> },
    { id: "vs-teams-heading", label: "Head-to-Head", icon: <Swords {...JUMP_ICON} /> },
    { id: "trend-heading", label: "Year by Year", icon: <ChartLine {...JUMP_ICON} /> },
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
  if (!p) notFound();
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
  const contract = playerContracts()[p.player.id] ?? null;
  // 整年跨賽事的同位置排名（看板雷達與表現列表共用）；只留有資料的軸（例如 2026 年沒有 15 分鐘差距）。
  const ranking = year ? getCompetitionService().playerYearRanking(id, year) : null;
  const known = ranking?.axes.filter((a) => a.percentile !== null) ?? [];
  const knownMetrics = ranking?.metrics.filter((a) => a.percentile !== null) ?? [];
  const radarReady = known.length >= 3;
  const role = p.role && p.role !== "sub" && p.role !== "coach" ? p.role : null;
  const query = (t: TabKey, y: number | null, tk: string | null = tournament?.key ?? null) => {
    const q = new URLSearchParams();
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
    <header className="group/hero relative overflow-hidden rounded-xl bg-background">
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
        <span className="absolute top-3 left-3 z-10">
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
              // 年齡（Leaguepedia 生日，npm run sync:birthdates）。
              birthdate && `${ageOn(birthdate, today)} y`,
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
        {radarReady && (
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
        sections={playerSections(tab, role ? `${roleName(role, "en")} Performance` : "Performance")}
        // 捲動後也能比對（同隊伍頁，使用者 2026-11-10，ADR-372）。
        trailing={<CompareJumpLink href={`/compare/players?a=${encodeURIComponent(id)}`} />}
      />
      <span className="ml-auto flex shrink-0 items-center gap-4 text-sm tabular-nums">
        <span className="text-muted">{gamesLabel(p.record.games)}</span>
        <RateValue rate={p.record.rate} games={p.record.games} />
        <span className="text-muted">{formatKda(p.kda.ratio, 2)} KDA</span>
      </span>
    </div>
  );

  return (
    <PageShell
      left={<LeftColumn p={p} upcoming={teamProfile?.upcoming ?? null} />}
      right={<RightColumn p={p} id={id} href={href("champions")} />}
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

      {tab === "overview" && (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="space-y-4">
              <ContractCard
                contract={contract}
                team={p.team}
                today={today}
                fetchedAt={playerProfileFetchedAt()}
              />
              {teamProfile && (
                <Teammates
                  roster={teamProfile.roster.filter(
                    (r) => r.status === "starter" && r.player.id !== p.player.id,
                  )}
                  team={p.team}
                />
              )}
            </div>
            <Performance ranking={ranking} axes={knownMetrics} role={role} />
          </div>
          <Highlights p={p} />
          <Participation p={p} year={year} limit={4} more={href("history")} />
          {insights && (
            <PlayerInsightsView
              insights={insights}
              champions={championPatches}
              scopeLabel={tournament ? tournament.label : year ? `${year} 年` : "歷年"}
            />
          )}
        </>
      )}
      {tab === "history" && (
        <>
          {teamProfile?.upcoming && (
            <UpcomingWide s={teamProfile.upcoming} teamId={p.team?.id ?? null} />
          )}
          <Participation p={p} year={year} />
          <Averages p={p} />
        </>
      )}
      {tab === "champions" && <ChampionPool p={p} />}
    </PageShell>
  );
}

function LeftColumn({
  p,
  upcoming,
}: {
  p: PlayerProfile;
  upcoming: NonNullable<ReturnType<ReturnType<typeof getTeamService>["profile"]>>["upcoming"];
}) {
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
      <Panel label="Recent Games" sub="近期對局" id="recent-games-heading" icon={History}>
        {p.recentGames.length === 0 ? (
          <NoteTip label="尚無出賽紀錄" />
        ) : (
          <>
            {/* 近期 KDA 走勢（使用者 2026-11-23，ADR-502）：列表看不出近況升降，先用一條線總覽。 */}
            <div className="-mx-1 mb-3 pt-2">
              <KdaTrend
                games={p.recentGames.map((g) => ({
                  gameId: g.gameId,
                  scheduledAt: g.scheduledAt,
                  result: g.result,
                  opponent: g.opponent?.name ?? null,
                  kills: g.kills,
                  deaths: g.deaths,
                  assists: g.assists,
                }))}
              />
            </div>
            <ul className="-mx-4 -mb-4 divide-y divide-border">
              {p.recentGames.map((g) => (
                <li key={g.gameId}>
                  <Link
                    href={`/series/${g.seriesId}`}
                    className={`flex items-center gap-2.5 border-l px-3 py-2 hover-glow ${resultBorder(g.result)}`}
                  >
                    {g.championImage ? (
                      <ChampionHover src={g.championImage}>
                        <GameImage
                          src={g.championImage}
                          alt=""
                          label={g.championName ?? "?"}
                          size={32}
                        />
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
                        <span className="block text-xs text-muted">
                          {formatKda(kdaRatio(g.kills, g.deaths, g.assists))} KDA
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
}

function RightColumn({ p, id, href }: { p: PlayerProfile; id: string; href: string }) {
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
      {/* 相關新聞（ADR-054 同一管線，以選手 ID 搜尋 Sheep Esports）：另外載入，不拖慢整頁。 */}
      <Suspense fallback={null}>
        <TeamNews
          team={{ id: `player-${id}`, name: p.player.handle }}
          keywords={[p.player.handle]}
          subject="選手 ID"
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
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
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
    <section aria-labelledby="contract-heading">
      {/* 英文小標：全大寫、字距拉開（參考 Sheep Esports 的 CURRENT CONTRACT）。 */}
      <h2
        id="contract-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <FileSignature size={14} aria-hidden="true" />
        Current Contract
        <SubTip
          label={`來源：Leaguepedia 選手頁登記的合約到期日（個人非商用）。${fetchedAt ? `取得時間 ${formatDateTime(fetchedAt)}；` : ""}npm run sync:birthdates 更新。`}
        >
          合約
        </SubTip>
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {contract ? (
          <div className="mt-3 flex items-center gap-3">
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
                  (contract.team ?? "—")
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
          <p className="mt-2 text-sm text-muted">No contract end date on Leaguepedia</p>
        )}
      </div>
    </section>
  );
}

function Teammates({
  roster,
  team,
}: {
  roster: NonNullable<ReturnType<ReturnType<typeof getTeamService>["profile"]>>["roster"];
  team: PlayerProfile["team"];
}) {
  if (roster.length === 0) return null;
  const order = (r: string) => (ROLES.includes(r as Role) ? ROLES.indexOf(r as Role) : 9);
  const list = [...roster].sort((a, b) => order(a.role) - order(b.role));
  return (
    <section aria-labelledby="teammates-heading">
      <h2
        id="teammates-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        {team ? <TeamMark team={team} size={16} /> : <Users size={14} aria-hidden="true" />}
        Teammates
        <span className="section-sub">隊友</span>
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {/* 隊伍與選手只保留點擊進入個人頁（UI_DESIGN 原則 22），不做懸停卡片。 */}
        <ul className="mt-3 grid grid-cols-2 gap-x-1.5 gap-y-3 sm:grid-cols-4">
          {list.map((r) => {
            const g = r.kda.games;
            return (
              <li key={r.player.id}>
                <Link href={`/players/${r.player.id}`} className="group block min-w-0 text-center">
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
                  {/* 一行：場均擊殺／死亡／助攻＋KDA；涵義懸停浮出。 */}
                  {g > 0 && (
                    <Tip
                      label={`場均 擊殺／死亡／助攻 ＋ KDA（(擊殺＋助攻)÷死亡），${g} 局`}
                      mode="float"
                      className="max-w-full justify-center"
                    >
                      {/* 等寬字較寬：字級 10px、不留多餘空白，四欄寬度內放得下一行（例如 1.0/2.8/11.5 4.5）。 */}
                      <span className="block max-w-full overflow-hidden text-[10px] tracking-tight whitespace-nowrap text-muted tabular-nums">
                        {(r.kda.kills / g).toFixed(1)}/{(r.kda.deaths / g).toFixed(1)}/
                        {(r.kda.assists / g).toFixed(1)}
                        <span className="ml-1 font-semibold text-foreground">
                          {formatKda(r.kda.ratio, 1)}
                        </span>
                      </span>
                    </Tip>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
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
};

/** 前三分之一（較好的名次）：名次底色與數值用綠色。 */
const isTop = (a: RadarAxis) => a.rank !== null && a.total > 0 && a.rank <= a.total / 3;

/**
 * 同位置表現（參考 Sheep Esports Midlane Performance）：整年跨賽事、同位置至少 5 局的選手母體，
 * 依名次排序；名次與數值前三分之一綠色，底色長度＝百分位。來源沒有的數據（例如 15 分鐘差距）不列。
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
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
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
                          isTop(a)
                            ? "bg-surface-raised text-win"
                            : "bg-surface-raised text-foreground"
                        }`}
                      >
                        {a.rank === null ? "—" : ordinal(a.rank)}
                      </span>
                    </Tip>
                    <span className="min-w-0 flex-1 truncate text-foreground/85">
                      {METRIC_NAMES[a.key] ?? a.label}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${isTop(a) ? "text-win" : "text-muted"}`}
                    >
                      {a.display}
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

function Highlights({ p }: { p: PlayerProfile }) {
  // 最佳 KDA 英雄：至少 3 局，避免一兩場的極端值。
  const best = p.champions
    .filter((c) => c.kda.games >= 3 && c.kda.ratio !== null)
    .sort((a, b) => kdaValue(b.kda.ratio) - kdaValue(a.kda.ratio))[0];
  return (
    <section aria-labelledby="highlights-heading" className="mt-6">
      <h2
        id="highlights-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <Lightbulb size={14} aria-hidden="true" />
        Highlights
        <span className="section-sub">亮點</span>
      </h2>
      {/* 參考 Sheep Esports Highlights：英文小標在上（全大寫、字距拉開），大數字在下、說明最下方。 */}
      <dl className="grid grid-cols-1 divide-y divide-border/70 rounded-xl bg-surface sm:grid-cols-3 sm:divide-y-0 sm:divide-v-rule">
        <HighlightTile
          label="Games Played"
          value={p.record.games}
          sub={p.record.games > 0 ? `${p.record.wins}W – ${p.record.games - p.record.wins}L` : "—"}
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
        {value}
      </dd>
      {/* 不用 truncate：overflow 隱藏會把懸停浮出的說明裁掉。 */}
      <dd className="mt-2 text-xs whitespace-nowrap text-muted tabular-nums">{sub}</dd>
    </div>
  );
}

function Participation({
  p,
  year,
  limit,
  more,
}: {
  p: PlayerProfile;
  /** 目前選擇的年份（出賽歷程已依年份篩選，顯示年份而非賽事的季別欄位）。 */
  year: number | null;
  limit?: number;
  more?: string;
}) {
  const list = limit ? p.competitions.slice(0, limit) : p.competitions;
  return (
    <section aria-labelledby="history-heading" className="mt-6">
      <h2
        id="history-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <History size={14} aria-hidden="true" />
        Career
        <span className="section-sub">出賽歷程</span>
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
                    {year ?? c.competition.season ?? ""}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted">· {c.teamCode ?? "—"}</span>
                  <span className="w-20 text-right whitespace-nowrap text-muted tabular-nums">
                    {gamesLabel(c.games)}
                  </span>
                  <span className="w-14 text-right">
                    <RateValue rate={c.rate} games={c.games} />
                  </span>
                  <span className="w-20 text-right text-muted tabular-nums">
                    {c.kda && c.kda.ratio !== null ? `${formatKda(c.kda.ratio)} KDA` : "–"}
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

function Averages({ p }: { p: PlayerProfile }) {
  return (
    <section aria-labelledby="averages-heading" className="mt-6">
      {/* 區塊標題改英文（使用者 2026-11-12，ADR-404），比照 Career：英文主標＋淡色中文副標，說明收進副標懸停卡。 */}
      <h2
        id="averages-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <Gauge size={14} aria-hidden="true" />
        Per-Minute &amp; Laning
        <SubTip label="@15 為第 15 分鐘與對位選手相比；正值綠色、負值紅色。">分均與對線</SubTip>
      </h2>
      {p.averages.csPerMin.games === 0 && p.averages.goldDiff15.games === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-sm text-muted">
          需匯入賽後統計（補刀、經濟、傷害、15 分鐘差距）後才會顯示。
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl bg-surface text-sm">
          {(
            [
              ["CS/M", "分均補刀", false, p.averages.csPerMin, (v: number) => v.toFixed(1)],
              [
                "GPM",
                "分均經濟",
                false,
                p.averages.goldPerMin,
                (v: number) => Math.round(v).toString(),
              ],
              [
                "DPM",
                "分均傷害",
                false,
                p.averages.damagePerMin,
                (v: number) => Math.round(v).toString(),
              ],
              ["VS", "視野分數", false, p.averages.visionScore, (v: number) => v.toFixed(1)],
              [
                "GD@15",
                "15 分鐘經濟差（與對位選手相比）",
                true,
                p.averages.goldDiff15,
                (v: number) => formatSigned(v),
              ],
              [
                "CSD@15",
                "15 分鐘補刀差（與對位選手相比）",
                true,
                p.averages.csDiff15,
                (v: number) => formatSigned(v, 1),
              ],
              [
                "XPD@15",
                "15 分鐘經驗差（與對位選手相比）",
                true,
                p.averages.xpDiff15,
                (v: number) => formatSigned(v),
              ],
            ] as const
          ).map(([label, hint, diff, avg, fmt]) => (
            <li key={label} className="flex items-center gap-3 px-4 py-2.5">
              <span className="flex-1">
                <Tip label={hint}>{label}</Tip>
              </span>
              <span className="text-xs text-muted tabular-nums">{gamesLabel(avg.games)}</span>
              <span
                className={`w-16 text-right font-semibold tabular-nums ${
                  avg.value === null
                    ? "text-muted"
                    : diff && avg.value > 0
                      ? "text-win"
                      : diff && avg.value < 0
                        ? "text-loss"
                        : ""
                }`}
              >
                {avg.value === null ? "–" : fmt(avg.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChampionPool({ p }: { p: PlayerProfile }) {
  const maxGames = Math.max(1, ...p.champions.map((c) => c.games));
  return (
    <section aria-labelledby="pool-heading" className="mt-6">
      {/* 英文主標＋淡色中文副標（使用者 2026-11-12，ADR-404）；底部說明收進副標懸停卡。 */}
      <h2
        id="pool-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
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
    <div className="mb-3 flex items-center gap-3">
      {tournament ? (
        <CompetitionMark competition={tournament.competition} size={28} />
      ) : (
        <Trophy size={22} aria-hidden="true" className="text-muted" />
      )}
      <div className="min-w-0">
        <p className="font-semibold">{tournament ? tournament.label : `${year} All Events`}</p>
        <p className="text-xs text-muted tabular-nums">
          {tournament
            ? `${tournament.year} · ${games} games`
            : `All events combined · ${games} games`}
        </p>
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
