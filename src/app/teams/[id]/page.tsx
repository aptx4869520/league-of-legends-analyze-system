import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PlayerPhoto } from "@/features/common/player-photo";
import { RosterCard, ROSTER_GRID, type RosterEntryView } from "@/features/team/roster-card";
import { coachRank, readStaffTitles, staffTitleKey } from "@/server/services/esports/staff-titles";
import { LogoGlow } from "@/features/common/logo-glow";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { RadarChart } from "@/features/common/charts";
import { pickAxes, TEAM_RADAR_GROUPS } from "@/lib/stats/radar-groups";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { LiveRefresh } from "@/features/common/live-refresh";
import type { SeriesView } from "@/lib/domain/esports";
import { StandingsTable } from "@/features/schedule/standings-table";
import { TeamMark } from "@/features/schedule/team-mark";
import { HonorsCard, PlacementMark } from "@/features/schedule/placement";
import { TeamNews } from "@/features/schedule/team-news";
import { CollapsingHero } from "@/features/player/collapsing-hero";
import { SectionJump, type JumpSection } from "@/features/common/section-jump";
import { CompareJumpLink, CompareLink } from "@/features/compare/compare-select";
import { PageShell, Panel } from "@/features/shell/page-shell";
import {
  formatPct,
  ObjectiveIcon,
  type ObjectiveKind,
  rateTone,
  RateValue,
  resultBorder,
  ResultMark,
  RoleIcon,
  roleName,
  SideRateBar,
  gamesLabel,
} from "@/features/common/viz";
import { formatKda, formatSigned, type Average } from "@/lib/stats/kda";
import { MIN_SAMPLE } from "@/lib/stats/rates";
import type { Rate, TeamProfile, TeamTournament } from "@/server/services/esports/team-service";
import { getTeamService } from "@/server/services/esports/team-service";
import { getLiveScoreService } from "@/server/services/esports/live-score-service";
import {
  ChartColumn,
  Info,
  Medal,
  Radar,
  Trophy,
  UserRound,
  Users,
  CalendarClock,
  History,
  ListOrdered,
  ChevronDown,
  ChartLine,
  Table2,
} from "@/features/common/icons";
import { ViewToggle, ViewToggleIcon, ViewTogglePane } from "@/features/common/view-toggle";
import { TournamentLine } from "@/features/team/tournament-line";
import { findGprTeam, gprYears, readGpr } from "@/server/services/rankings/gpr-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { FitTeamName } from "@/features/common/fit-team-name";
import { ScrollArea } from "@/features/common/scroll-area";
import { FilterMenu } from "@/features/common/filter-menu";
import { ageOn, playerBirthdates } from "@/server/services/esports/player-birthdates";

/**
 * 隊伍頁（參考 Sheep Esports Team Profile）：左欄即將開賽與近期戰績、中間隊伍標頭 → 賽事分段選單 →
 * 現役名單 → 隊伍數據 → 完整名單 → 賽事歷程、右欄全球排行與積分。`?t=lck~Rounds 1-2` 篩選賽事分段。
 */
/** 精簡列的快速圖示：中間欄由上到下，最後是左欄最難找的 Team Profile（使用者 2026-11-06）。 */
const JUMP_ICON = { size: 15, "aria-hidden": true } as const;
const TEAM_SECTIONS: readonly JumpSection[] = [
  { id: "roster-heading", label: "Roster", icon: <Users {...JUMP_ICON} /> },
  { id: "team-stats-heading", label: "Team Stats", icon: <ChartColumn {...JUMP_ICON} /> },
  { id: "players-heading", label: "Player Stats", icon: <UserRound {...JUMP_ICON} /> },
  { id: "history-heading", label: "Tournament Results", icon: <Trophy {...JUMP_ICON} /> },
  { id: "profile-heading", label: "Team Profile", icon: <Radar {...JUMP_ICON} /> },
];

export default function TeamPage(props: PageProps<"/teams/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <TeamProfileView {...props} />
    </Suspense>
  );
}

async function TeamProfileView({ params, searchParams }: PageProps<"/teams/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const p = getTeamService().profile(
    id,
    typeof sp.t === "string" ? sp.t : null,
    typeof sp.sp === "string" ? sp.sp : null,
    typeof sp.st === "string" ? sp.st : null,
  );
  if (!p) notFound();
  const gprYear = gprYears()[0];
  const gprData = gprYear ? readGpr(gprYear) : null;
  const gprTeam = gprData ? findGprTeam(gprData.snapshot, p.team) : null;
  const gpr =
    gprData && gprTeam
      ? {
          year: gprYear,
          team: gprTeam,
          leagueRank:
            gprData.snapshot.teams.filter(
              (t) => t.league?.id === gprTeam.league?.id && t.rank < gprTeam.rank,
            ).length + 1,
        }
      : null;
  // 年齡（Leaguepedia 生日，npm run sync:birthdates）；未同步或未公開時不顯示。
  const birthdates = playerBirthdates();
  const today = new Date().toISOString().slice(0, 10);
  const ageOf = (playerId: string) =>
    birthdates[playerId] ? ageOn(birthdates[playerId], today) : null;
  const href = (t: string | null) =>
    t ? `/teams/${p.team.id}?t=${encodeURIComponent(t)}` : `/teams/${p.team.id}`;

  const [upcoming] = p.upcoming ? await getLiveScoreService().overlay([p.upcoming]) : [null];

  // 賽事歷程跟著目前範圍：選了分段時列同一賽事的歷年分段，選了年份時列該年的分段，歷年全部時全列。
  const history = p.tournament
    ? {
        label: p.tournament.competition.code,
        rows: p.tournaments.filter((t) => t.competition.id === p.tournament!.competition.id),
      }
    : p.scope.kind === "year"
      ? {
          label: `${p.scope.year}`,
          rows: p.tournaments.filter((t) => t.year === p.scope.year),
        }
      : { label: null, rows: p.tournaments };
  return (
    <PageShell
      left={
        <>
          {upcoming?.live && upcoming.status === "in_progress" && <LiveRefresh />}
          <Panel
            label={upcoming?.status === "in_progress" ? "Live Now" : "Next Match"}
            sub={upcoming?.status === "in_progress" ? "進行中" : "下一場"}
            id="upcoming-heading"
            icon={CalendarClock}
          >
            {upcoming ? (
              <UpcomingCard s={upcoming} />
            ) : (
              // 沒有下一場：中間一句英文，不放警示圖示（使用者 2026-11-10，ADR-367）。
              <p className="py-3 text-center text-sm text-muted">No Upcoming Matches</p>
            )}
          </Panel>
          <Panel label="Recent Results" sub="近期戰績" id="recent-heading" icon={History}>
            {p.recent.length === 0 ? (
              <NoteTip label="尚無已結束的系列賽" />
            ) : (
              <ul className="-my-1 divide-y divide-border">
                {p.recent.map((r) => (
                  <li key={r.series.id}>
                    <Link
                      href={`/series/${r.series.id}`}
                      className={`flex items-center gap-2 border-l py-2 pl-2 text-sm hover-glow ${resultBorder(r.result)}`}
                    >
                      <ResultMark result={r.result} />
                      <span className="text-xs text-muted">vs</span>
                      <TeamMark team={r.opponent} size={18} />
                      {/* 放不下就改顯示隊伍代碼（使用者 2026-11-09），懸停看全名。 */}
                      <FitTeamName name={r.opponent?.name ?? "TBD"} code={r.opponent?.code} />
                      <span className="tabular-nums">
                        {r.score ? `${r.score[0]} – ${r.score[1]}` : "–"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {p.radarDetail && p.radar && (
            <Panel label="Team Profile" sub="對戰輪廓" id="profile-heading" icon={Radar}>
              <div className="relative">
                <RadarChart
                  axes={p.radarDetail}
                  size={128}
                  pad={44}
                  padX={60}
                  labelRatio={1.26}
                  labelCenterBand={28}
                  labelSize={12}
                  medianLabel={false}
                  className="h-auto w-full"
                  color="var(--foreground)"
                  subject="本隊"
                />
                <span className="absolute right-0 bottom-0 flex">
                  <InfoTip
                    label={`與${p.tournament ? ` ${p.tournament.label} ` : "本隊參加過的賽事中"}的 ${p.radar.peers} 隊比較百分位，懸停看名次。Champs 用過的英雄數、FT 首塔、FD 首龍、FB 首巴龍、Grubs 每場平均巢蟲數、Herald 拿到預示者的局數比例、VSPM 每分鐘視野；– 為沒有資料`}
                  />
                </span>
              </div>
              {/* 分類雷達（同隊伍比對頁，使用者 2026-11-10，ADR-368）：綜合在上，資源與經濟兩張小圖並排。 */}
              <div className="mt-4 grid grid-cols-2 gap-x-2 gap-y-4">
                {TEAM_RADAR_GROUPS.filter((g) => g.keys !== null).map((g) => {
                  const axes = pickAxes(p.radarDetail!, g.keys);
                  if (axes.length < 3) return null;
                  return (
                    <section key={g.title} aria-label={g.sub}>
                      <h3 className="mb-0.5 flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-muted">
                        <span>{g.title}</span>
                        <span className="section-sub">{g.sub}</span>
                      </h3>
                      <RadarChart
                        axes={axes}
                        size={110}
                        pad={34}
                        padX={52}
                        labelRatio={1.24}
                        labelSize={10}
                        medianLabel={false}
                        values={false}
                        className="h-auto w-full"
                        color="var(--foreground)"
                        subject="本隊"
                      />
                    </section>
                  );
                })}
              </div>
            </Panel>
          )}
        </>
      }
      right={
        <>
          {gpr && (
            // 全球排行摘要（ADR-029）；點了到排行榜並篩出同賽區。標題放卡片外（與左欄「即將開賽」同一條線）。
            <Panel label={`GPR · ${gpr.year}`} sub="全球排行" id="gpr-heading" icon={Medal}>
              <Link
                href={`/rankings${gpr.team.league ? `?league=${gpr.team.league.slug}` : ""}`}
                className="-m-4 block rounded-xl p-4 text-sm hover-glow"
              >
                <span className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums">#{gpr.team.rank}</span>
                  {gpr.team.previousRank !== null && gpr.team.previousRank !== gpr.team.rank && (
                    <span
                      className={`text-xs tabular-nums ${gpr.team.previousRank > gpr.team.rank ? "text-win" : "text-loss"}`}
                    >
                      {gpr.team.previousRank > gpr.team.rank ? "▲" : "▼"}
                      {Math.abs(gpr.team.previousRank - gpr.team.rank)}
                    </span>
                  )}
                  <span className="ml-auto tabular-nums">
                    <span className="font-semibold">{gpr.team.score}</span>
                    <span className="ml-1 text-xs text-muted">pts</span>
                  </span>
                </span>
                {gpr.team.league && (
                  <span className="mt-1 block text-xs text-muted tabular-nums">
                    #{gpr.leagueRank} in {gpr.team.league.name}
                  </span>
                )}
              </Link>
            </Panel>
          )}
          {p.honors.length > 0 && <HonorsCard honors={p.honors} href={href} />}
          {p.standings && <StandingsPanel p={p} standings={p.standings} />}
          {/* 新聞（ADR-054）：另外載入，不讓外部連線拖慢整頁。 */}
          <Suspense fallback={null}>
            <TeamNews
              team={{ id: p.team.id, name: p.team.name, code: p.team.code }}
              keywords={[
                p.team.name,
                p.team.code,
                ...p.team.aliases,
                ...p.roster.filter((r) => r.status !== "coach").map((r) => r.player.handle),
              ]}
            />
          </Suspense>
        </>
      }
    >
      {/* 與左右欄的區塊標題同高（20px 行高）且置中，三欄第一行切齊同一條線。 */}
      {/* 一往下捲，返回連結、賽事分段列與標頭都收起來，換成導覽列下方的精簡列（比照選手頁，使用者 2026-11-06）。 */}
      <div className="hero-collapsible hero-overflow">
        <div>
          <Link
            href="/teams"
            className="flex h-9 w-fit items-center text-sm text-muted hover:text-foreground"
          >
            ← Teams
          </Link>
          {/* 賽事分段列放在標頭上方，不加外框，作為標頭的範圍說明。 */}
          {/* 賽事分段列右側是比對入口（ADR-188）：本隊放左邊，右邊在比對頁挑。 */}
          <div className="mt-4 flex items-start gap-0">
            <div className="min-w-0 flex-1">
              <TournamentBar p={p} href={href} />
            </div>
            {/* 賽事分段列上方有 4px 留白，比對圖示一起下移，兩者中心對齊（使用者 2026-11-10）。 */}
            <span className="mt-1 flex">
              <CompareLink href={`/compare/teams?a=${encodeURIComponent(p.team.id)}`} />
            </span>
          </div>
        </div>
      </div>
      <CollapsingHero
        edges
        compact={
          <div className="flex items-center gap-3 py-2.5">
            <TeamMark team={p.team} size={20} />
            <span className="min-w-0 truncate font-semibold">{p.team.name}</span>
            <SectionJump
              sections={TEAM_SECTIONS}
              // 捲動後標頭的比對入口跟著收起，精簡列也放一個，放在最後面（使用者 2026-11-10，ADR-373）。
              trailing={
                <CompareJumpLink href={`/compare/teams?a=${encodeURIComponent(p.team.id)}`} />
              }
            />
            <span className="ml-auto flex shrink-0 items-center gap-4 text-sm tabular-nums">
              <span className="text-foreground">
                {p.record.wins}W – {p.record.losses}L
              </span>
              <RateValue rate={p.record.rate} games={p.record.games} />
              <span className="text-muted">{gamesLabel(p.record.games)}</span>
            </span>
          </div>
        }
        hero={
          <div className="mt-3">
            {/* 固定高度（176px，內容 160px、上下各留 8px）：有沒有雷達圖標頭都一樣高，不會因為載入雷達而撐大。 */}
            <header className="group/hero relative isolate flex h-44 items-center gap-4 overflow-hidden rounded-2xl bg-background px-4 min-[1500px]:gap-8 min-[1500px]:px-6">
              {/* 背景比照選手頁看板：隊伍 Logo 主色混黑，從 Logo 一側漸層到黑。 */}
              <LogoGlow
                src={teamLogoSrc(p.team.id)}
                at="12% 40%"
                strength={34}
                reach={70}
                tone="dark"
                dim="opacity-100"
                bright=""
                className="-z-10"
              />
              {/* 滑過標頭：疊一層隊伍色光暈淡入並呼吸（比照 LIVE 卡片）；外層管淡入，內層管呼吸。 */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-1000 group-hover/hero:opacity-100"
              >
                <LogoGlow
                  src={teamLogoSrc(p.team.id)}
                  at="12% 40%"
                  strength={45}
                  reach={85}
                  tone="dark"
                  dim="opacity-100"
                  bright=""
                  className="row-breathe"
                />
              </span>
              {/* Logo 對齊「隊名＋戰績」整塊的垂直中線（部分 Logo 圖檔下方有贊助商字樣，對齊單行隊名反而看起來偏低）。 */}
              <div className="flex min-w-0 flex-[3] items-center gap-3 min-[1500px]:gap-5">
                <TeamMark team={p.team} size={64} lit />
                <div className="min-w-0 flex-1">
                  {/* 長隊名不截斷：依字數縮小字級，最多兩行（使用者 2026-11-05：LGD Gami… 被截掉）。 */}
                  <h1
                    className={`font-bold leading-tight tracking-tight ${
                      p.team.name.length > 16
                        ? "line-clamp-3 text-lg min-[1500px]:line-clamp-2 min-[1500px]:text-2xl"
                        : p.team.name.length > 10
                          ? "line-clamp-2 text-2xl min-[1500px]:text-3xl"
                          : "line-clamp-2 text-4xl"
                    }`}
                  >
                    {p.team.name}
                  </h1>
                  {p.record.games === 0 ? (
                    <NoteTip className="mt-2" label="此範圍尚無已結束的對局" />
                  ) : (
                    // 戰績一行小字（不用紅綠長條）。勝率環形圖放在最前面、與戰績綁成一組不拆行
                    // （使用者 2026-11-23：放最右側時常被擠到下一行，單獨一個圈又貼太近），顏色同勝率數字。
                    <p className="mt-2 flex flex-wrap items-center gap-x-1 text-[0.8125rem] text-muted tabular-nums">
                      <span className="flex items-center gap-1.5 whitespace-nowrap text-foreground">
                        <WinRing
                          rate={p.record.rate}
                          color={rateColor(p.record.rate)}
                          size="size-4"
                        />
                        {p.record.wins}W – {p.record.losses}L
                      </span>
                      <span aria-hidden="true">·</span>
                      <RateValue
                        rate={p.record.rate}
                        games={p.record.games}
                        className="font-semibold"
                      />
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{gamesLabel(p.record.games)}</span>
                    </p>
                  )}
                </div>
              </div>
              {/*
            三欄依 3:2:2 平均分配（隊名、雷達、小圖），雷達與小圖本身固定寬度置中，沒有資料時保留空位。
            三欄都保留（使用者 2026-11-06）：視窗 1500px 以下收緊內距、右側小圖與長隊名字級，戰績可換行，才不會壓到雷達。
          */}
              <div className="hidden flex-[2] justify-center md:flex">
                <div className="relative flex h-40 w-40 shrink-0 items-center justify-center">
                  {p.radar && (
                    <>
                      <TeamRadar radar={p.radar} />
                      {/* 比較對象的說明收成雷達右下角的資訊圖示，懸停才顯示。 */}
                      <span className="absolute right-0 bottom-2 flex">
                        <Tip
                          label={`與${p.tournament ? ` ${p.tournament.label} ` : "本隊參加過的賽事中"}的 ${p.radar.peers} 隊比較百分位（只計至少 5 局有賽後數據的隊伍），懸停圓點看數值`}
                          mode="float"
                          nowrap
                          align="right"
                          focusable
                          className="text-muted/70"
                        >
                          <Info size={12} />
                        </Tip>
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="hidden flex-[2] justify-center lg:flex">
                <div className="w-44 shrink-0 min-[1500px]:w-56">
                  <HeaderCharts p={p} />
                </div>
              </div>
            </header>
          </div>
        }
      />

      <section aria-labelledby="roster-heading" className="mt-6">
        <h2
          id="roster-heading"
          className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
        >
          Roster<span className="section-sub">現役名單</span>
        </h2>
        {p.roster.length === 0 ? (
          <div className="rounded-xl bg-surface p-6">
            <NoteTip label="尚無名單資料" />
          </div>
        ) : (
          <RosterGroups
            // 教練依職稱排序，總教練排第一（使用者 2026-11-10，ADR-366）。
            roster={sortCoaches(p.roster, p.team.id)}
            ageOf={ageOf}
          />
        )}
      </section>

      <TeamStats p={p} />

      {p.players.length > 0 && (
        <section aria-labelledby="players-heading" className="mt-6">
          <h2
            id="players-heading"
            className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
          >
            Player Stats
            <SubTip label="這個範圍內替本隊出場過的所有選手（含已離隊）；右側依序為場次、參團率（KP）、傷害佔比（DMG%）、平均擊殺／死亡／助攻、KDA、勝率，數字懸停有說明。參團率與傷害佔比以同局本隊總擊殺、總傷害為分母。">
              完整名單
            </SubTip>
          </h2>
          {/* 整張表共用欄線（subgrid，使用者 2026-11-09）：名字欄＝這張表最長的名字，年齡對齊成一欄、前面留間距。 */}
          <ul className="grid grid-cols-[auto_minmax(0,max-content)_auto_minmax(0,1fr)] divide-y divide-border/60 rounded-xl [&>li:first-child>*]:rounded-t-xl [&>li:last-child>*]:rounded-b-xl bg-surface">
            {p.players.map((l) => (
              <li key={l.player.id} className="col-span-full grid grid-cols-subgrid">
                <Link
                  href={`/players/${l.player.id}`}
                  className="col-span-full grid grid-cols-subgrid items-center gap-x-3 px-4 py-2 text-sm hover-glow"
                >
                  {/* 路線只用圖示（名稱懸停出現，使用者 2026-11-05：文字與圖示重複）。 */}
                  <Tip label={roleName(l.role, "en")} mode="float">
                    <RoleIcon role={l.role} size={16} />
                  </Tip>
                  <span className="max-w-48 truncate font-medium" title={l.player.handle}>
                    {l.player.handle}
                  </span>
                  <span className="pl-1 text-xs text-muted tabular-nums">
                    {ageOf(l.player.id) !== null ? `${ageOf(l.player.id)}y` : ""}
                  </span>
                  <span className="flex min-w-0 items-center justify-end gap-3">
                    <Tip label="出場局數" mode="float">
                      <span className="w-20 text-center text-xs text-muted tabular-nums whitespace-nowrap">
                        {gamesLabel(l.games)}
                      </span>
                    </Tip>
                    <ShareCell label="參團率（KP）" value={l.killParticipation} />
                    <ShareCell label="傷害佔比（DMG%）" value={l.damageShare} />
                    {/* K/D/A 緊接在 KDA 前面、勝率放最後（使用者 2026-11-09）。 */}
                    <Tip label="平均擊殺／死亡／助攻（K/D/A）" mode="float" align="right">
                      <span className="w-24 text-center text-xs text-muted tabular-nums">
                        {l.avg
                          ? `${l.avg.kills.toFixed(1)}/${l.avg.deaths.toFixed(1)}/${l.avg.assists.toFixed(1)}`
                          : "—"}
                      </span>
                    </Tip>
                    <Tip label="KDA：（擊殺＋助攻）÷ 死亡" mode="float" align="right">
                      <span className="w-12 text-center font-semibold tabular-nums">
                        {l.kda.ratio === null ? "—" : formatKda(l.kda.ratio, 2)}
                      </span>
                    </Tip>
                    <Tip label="勝率（WR）" mode="float" align="right">
                      <RateValue
                        rate={l.winRate}
                        games={l.games}
                        className="block w-12 text-center text-xs"
                      />
                    </Tip>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* 傷害分配獨立成區塊、放在名單下方（使用者 2026-11-23：DMG Split 改成主標＋副標的獨立區塊）。 */}
      {p.players.length > 0 && <DamageSplit players={p.players} />}

      <ViewToggle storageKey="team-history-view">
        <section aria-labelledby="history-heading" className="mt-6">
          <h2
            id="history-heading"
            className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
          >
            Tournament Results<span className="section-sub">賽事歷程</span>
            {history.label && <span className="text-foreground">· {history.label}</span>}
            <InfoTip label="依賽事分段（盃賽、例行賽各輪、季後賽、國際賽）計算單局勝率；點一列篩選整頁數據。賽事名稱後為最終名次（Leaguepedia，npm run import:results），前三名以金銀銅獎盃標示；「例行」為例行賽排名。右側依序為勝–敗、總局數與勝率。列表跟著上方範圍：選年份列該年賽事，選賽事分段列同一賽事的歷年分段。右側圖示可切換成折線，由舊到新看各分段勝率起伏（點的大小＝局數）。" />
            {/* 表格／折線切換（使用者 2026-11-23，ADR-505，UI 原則 42）：放標題列最右側。 */}
            {history.rows.length > 1 && (
              <span className="order-last ml-2">
                <ViewToggleIcon
                  icons={[
                    <Table2 key="t" size={15} aria-hidden="true" />,
                    <ChartLine key="c" size={15} aria-hidden="true" />,
                  ]}
                  names={["表格", "折線"]}
                />
              </span>
            )}
          </h2>
          {history.rows.length === 0 ? (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip label="尚無已結束的對局" />
            </div>
          ) : (
            <>
              <ViewTogglePane index={1}>
                <div className="rounded-xl bg-surface p-3">
                  <TournamentLine
                    points={[...history.rows]
                      .sort((a, b) => a.firstAt.localeCompare(b.firstAt))
                      .map((t) => ({
                        key: t.key,
                        label: t.split ?? t.competition.code,
                        code: t.competition.code,
                        year: t.year,
                        wins: t.wins,
                        games: t.games,
                        rate: t.rate,
                        place: t.placement
                          ? t.placement.placeNumber === null
                            ? t.placement.place
                            : `${t.placement.decisive ? "" : "Reg "}#${t.placement.place}`
                          : null,
                        medal:
                          t.placement?.decisive &&
                          t.placement.placeNumber !== null &&
                          t.placement.placeNumber <= 3
                            ? (t.placement.placeNumber as 1 | 2 | 3)
                            : null,
                        href: href(t.key),
                      }))}
                  />
                </div>
              </ViewTogglePane>
              <ViewTogglePane index={0}>
                <ul className="divide-y divide-border/60 rounded-xl [&>li:first-child>*]:rounded-t-xl [&>li:last-child>*]:rounded-b-xl bg-surface">
                  {history.rows.map((t) => (
                    <li key={t.key}>
                      <Link
                        href={href(t.key)}
                        aria-current={p.tournament?.key === t.key ? "page" : undefined}
                        className={`flex items-center gap-3 px-4 py-2.5 text-sm hover-glow ${p.tournament?.key === t.key ? "bg-surface-raised/60" : ""}`}
                      >
                        <CompetitionMark competition={t.competition} size={18} />
                        <span className="w-16 font-semibold">{t.competition.code}</span>
                        {/* 名次緊接在賽事名稱後面（使用者 2026-11-04 指定）。 */}
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="truncate text-muted">
                            {t.year} {t.split ?? ""}
                          </span>
                          <span className="flex shrink-0 text-xs">
                            <PlacementMark placement={t.placement} />
                          </span>
                        </span>
                        <Tip label="勝–敗（以單局計，W–L）" mode="float" align="right">
                          <span className="w-12 text-right text-xs text-muted tabular-nums">
                            {t.wins}–{t.games - t.wins}
                          </span>
                        </Tip>
                        <Tip label="總局數" mode="float" align="right">
                          <span className="w-20 text-right text-xs text-muted tabular-nums whitespace-nowrap">
                            {gamesLabel(t.games)}
                          </span>
                        </Tip>
                        <Tip label="單局勝率（WR）" mode="float" align="right">
                          <span className="flex w-20 items-center justify-end gap-1.5">
                            <WinRing rate={t.rate} color={rateColor(t.rate)} size="size-4" />
                            <span className="w-12 text-right">
                              <HistoryRate rate={t.rate} games={t.games} />
                            </span>
                          </span>
                        </Tip>
                      </Link>
                    </li>
                  ))}
                </ul>
              </ViewTogglePane>
            </>
          )}
        </section>
      </ViewToggle>
    </PageShell>
  );
}

/** 賽事分段列：目前範圍＋下拉選單（歷年全部、各年份全部、依年份分組的分段，各附場次）。 */
function TournamentBar({ p, href }: { p: TeamProfile; href: (t: string | null) => string }) {
  const t = p.tournament;
  const years = [...new Set(p.tournaments.map((x) => x.year))];
  const yearGames = (y: number) =>
    p.tournaments.filter((x) => x.year === y).reduce((s, x) => s + x.games, 0);
  return (
    <div className="flex items-center gap-3">
      {t ? (
        <CompetitionMark competition={t.competition} size={28} />
      ) : (
        <Trophy size={22} aria-hidden="true" className="text-muted" />
      )}
      <div className="min-w-0">
        <p className="font-semibold">
          {t ? t.label : p.scope.kind === "year" ? `${p.scope.year} All Events` : "All-time"}
        </p>
        <p className="text-xs text-muted tabular-nums">
          {t
            ? `${t.year} · ${t.games} games`
            : p.scope.kind === "year"
              ? `All events combined · ${p.record.games} games`
              : `${years.length} years combined · ${p.record.games} games`}
        </p>
      </div>
      {p.tournaments.length > 0 && (
        // key 隨分段改變，切換後選單重新掛載而自動收起。
        <details key={t?.key ?? String(p.scope.year ?? "all")} className="group relative ml-auto">
          {/* 不用底色膠囊，和右側比對圖示同樣份量（使用者 2026-11-10：一大一小不協調），同全站篩選選單。 */}
          <summary className="relative flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full px-2 text-sm text-muted hover-glow hover:text-foreground [&::-webkit-details-marker]:hidden">
            {t && <CompetitionMark competition={t.competition} size={16} />}
            {t ? t.competition.code : p.scope.kind === "year" ? p.scope.year : "歷年"}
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
          {/* 年份收合：只展開目前範圍所在的年份，其餘年份收成一列（年份、局數、賽事 Logo 疊放預覽）。 */}
          <ScrollArea
            snap="proximity"
            className="absolute right-0 z-40 mt-2 max-h-[min(32rem,70vh)] w-[min(24rem,calc(100vw-2rem))] origin-top-right scroll-py-2 rounded-xl bg-surface-raised p-2 shadow-xl shadow-black/40 ring-1 ring-border"
          >
            <Link
              href={href("all")}
              aria-current={p.scope.kind === "all" ? "page" : undefined}
              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm hover-glow ${p.scope.kind === "all" ? "glow-on" : "text-muted"}`}
            >
              <span>歷年全部</span>
              <span className="text-xs tabular-nums">{years.length} 年</span>
            </Link>
            {years.map((y) => {
              const list = p.tournaments.filter((x) => x.year === y);
              const open = (t ? t.year : p.scope.year) === y;
              const marks = [
                ...new Map(list.map((x) => [x.competition.id, x.competition])).values(),
              ];
              return (
                <details key={y} open={open} className="group/year">
                  <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover-glow [&::-webkit-details-marker]:hidden">
                    <span className="text-[0.625rem] text-muted transition group-open/year:rotate-90">
                      ▶
                    </span>
                    {/* 年份文字可點：該年全部賽事；點其他地方展開／收合。 */}
                    <Link
                      href={href(String(y))}
                      aria-current={!t && p.scope.year === y ? "page" : undefined}
                      className={`font-semibold tabular-nums hover:text-foreground ${!t && p.scope.year === y ? "text-foreground" : "text-muted"}`}
                    >
                      {y}
                    </Link>
                    <span className="flex -space-x-1">
                      {marks.map((c) => (
                        <span key={c.id} className="rounded-full bg-surface-raised p-0.5">
                          <CompetitionMark competition={c} size={14} />
                        </span>
                      ))}
                    </span>
                    <span className="ml-auto text-xs text-muted tabular-nums whitespace-nowrap">
                      {gamesLabel(yearGames(y))}
                    </span>
                  </summary>
                  <ul className="mb-1 grid grid-cols-2 gap-0.5 pl-5">
                    {list.map((x) => (
                      <TournamentTile key={x.key} t={x} current={t?.key === x.key} href={href} />
                    ))}
                  </ul>
                </details>
              );
            })}
          </ScrollArea>
        </details>
      )}
    </div>
  );
}

function TournamentTile({
  t,
  current,
  href,
}: {
  t: TeamTournament;
  current: boolean;
  href: (t: string | null) => string;
}) {
  return (
    <li>
      <Link
        href={href(t.key)}
        aria-current={current ? "page" : undefined}
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs hover-glow ${current ? "glow-on" : "text-muted"}`}
      >
        <CompetitionMark competition={t.competition} size={16} />
        <span className="min-w-0 flex-1 truncate">{t.split ?? t.competition.code}</span>
        <span className="tabular-nums opacity-70">{t.games}</span>
      </Link>
    </li>
  );
}

/** 隊伍數據：時長、物件平均、首物件勝率、藍紅方。 */
function TeamStats({ p }: { p: TeamProfile }) {
  const o = p.objectives;
  return (
    <section aria-labelledby="team-stats-heading" className="mt-6">
      <h2
        id="team-stats-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        Team Stats<span className="section-sub">隊伍數據</span>
        {o.games > 0 && (
          <InfoTip
            label={`物件數據來自 ${o.games} 局有賽後統計的對局；首龍／首巴龍／首塔勝率＝拿到該物件那幾局的勝率（首物件來自 Oracle's Elixir，npm run enrich:oracles）。首殺率 ${o.firstBlood.rate === null ? "無資料" : `${formatPct(o.firstBlood.rate)}（${o.firstBlood.wins}/${o.firstBlood.games} 局）`}；15 分鐘平均經濟差 ${o.goldDiff15.value === null ? "無資料" : formatSigned(o.goldDiff15.value)}。`}
          />
        )}
      </h2>
      {/* 時長與藍紅方勝率改放在標頭圖表；這裡是物件平均＋首物件勝率。首物件需要 Oracle's Elixir 資料。 */}
      <dl className="grid grid-cols-2 divide-x divide-y divide-border/60 overflow-hidden rounded-xl bg-surface sm:grid-cols-4">
        {(
          [
            ["Avg Dragons", o.dragons, "dragon"],
            ["Avg Barons", o.barons, "baron"],
            ["Avg Towers", o.towers, "tower"],
            ["Avg Heralds", o.heralds, "herald"],
            ["Avg Kills", o.kills, "kill"],
          ] as const
        )
          .filter(([, v]) => v.value !== null)
          .map(([label, v, kind]) => (
            <AvgStat key={label} label={label} value={v} kind={kind} />
          ))}
        {(
          [
            ["First Dragon Win%", o.firstDragonWin, "dragon"],
            ["First Baron Win%", o.firstBaronWin, "baron"],
            ["First Tower Win%", o.firstTowerWin, "tower"],
          ] as const
        ).map(([label, v, kind]) =>
          v.games > 0 ? (
            <SideStat key={label} label={label} value={v} kind={kind} />
          ) : (
            <Stat key={label} label={label}>
              <NoteTip label="目前匯入的 Leaguepedia 資料沒有首龍／首巴龍／首塔紀錄；下載 Oracle's Elixir CSV 後執行 npm run import:oracles 即可顯示。" />
            </Stat>
          ),
        )}
      </dl>
    </section>
  );
}

function Stat({
  label,
  sub,
  children,
}: {
  label: string;
  sub?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-3 py-4 text-center">
      <dd className="text-2xl font-semibold">{children}</dd>
      <dt className="mt-1 text-xs tracking-wide text-muted">{label}</dt>
      {sub && <dd className="text-[0.6875rem] text-muted tabular-nums">{sub}</dd>}
    </div>
  );
}

/** 首物件勝率：物件圖示＋勝率（紅綠色），與上排平均數同一種排版；不另畫比例條（使用者 2026-11-05）。 */
function SideStat({ label, value, kind }: { label: string; value: Rate; kind: ObjectiveKind }) {
  return (
    <Stat label={label} sub={value.games > 0 ? `${value.wins} / ${gamesLabel(value.games)}` : null}>
      {value.rate === null ? (
        <NoteTip label="無資料" />
      ) : (
        <span
          className={`inline-flex items-center gap-2 tabular-nums ${rateTone(value.rate, value.games)}`}
        >
          <ObjectiveIcon kind={kind} size={20} />
          {formatPct(value.rate)}
        </span>
      )}
    </Stat>
  );
}

function AvgStat({ label, value, kind }: { label: string; value: Average; kind: ObjectiveKind }) {
  return (
    <Stat label={label} sub={value.games > 0 ? `${gamesLabel(value.games)}` : null}>
      {value.value === null ? (
        <NoteTip label="無資料" />
      ) : (
        <span className="inline-flex items-center gap-2 tabular-nums">
          <ObjectiveIcon kind={kind} size={20} />
          {value.value.toFixed(1)}
        </span>
      )}
    </Stat>
  );
}

/** 名單：先發顯示、替補收合（＋展開／－收合）、教練一列小卡（Leaguepedia，npm run sync:staff）。 */
function RosterGroups({
  roster,
  ageOf,
}: {
  roster: RosterEntryView[];
  ageOf: (playerId: string) => number | null;
}) {
  const starters = roster.filter((r) => r.status === "starter");
  const subs = roster.filter((r) => r.status === "sub");
  const coaches = roster.filter((r) => r.status === "coach");
  return (
    <div className="space-y-3">
      <ul className={ROSTER_GRID}>
        {starters.map((r) => (
          <RosterCard key={`${r.playerId}-${r.startDate}`} r={r} age={ageOf(r.playerId)} />
        ))}
      </ul>
      {subs.length > 0 && (
        <details className="group">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full px-3 py-1 text-sm text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">+{subs.length} subs</span>
            <span className="hidden group-open:inline">Show less</span>
          </summary>
          <ul className={`${ROSTER_GRID} mt-2`}>
            {subs.map((r) => (
              <RosterCard key={`${r.playerId}-${r.startDate}`} r={r} age={ageOf(r.playerId)} />
            ))}
          </ul>
        </details>
      )}
      {coaches.length > 0 && (
        <div>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-xs text-muted">
            Coaches<span className="section-sub">教練</span>
          </h3>
          <ul className="flex flex-wrap gap-2">
            {coaches.map((r) => (
              <li key={`${r.playerId}-${r.startDate}`}>
                <Link
                  href={`/players/${r.playerId}`}
                  className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-sm hover-glow"
                >
                  <PlayerPhoto playerId={r.playerId} size={28} cutout />
                  {r.player.handle}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 即將開賽（參考 Sheep）：賽事標誌與賽制、時間；兩隊大 Logo 與名稱，中間 VS。 */
function UpcomingCard({ s }: { s: SeriesView }) {
  const side = (team: SeriesView["team1"]) => (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-2">
      <TeamMark team={team} size={44} lit />
      <span className="w-full truncate text-center text-sm">{team?.name ?? "TBD"}</span>
    </span>
  );
  // 延遲比分（ADR-034）：開賽後以 LoL Esports 網站的比分取代「VS」，領先綠、落後紅。
  const scored = s.live && s.team1Score !== null && s.team2Score !== null;
  const tone = (a: number, b: number) =>
    a > b ? "text-win" : a < b ? "text-loss" : "text-foreground";
  return (
    // 比照選手頁看板：兩隊 Logo 主色混黑後由左右兩側暈開到黑，平常暗、滑鼠移上變亮。
    <Link
      href={`/series/${s.id}`}
      className="group relative -m-4 block overflow-hidden rounded-xl p-4"
    >
      <LogoGlow
        src={s.team1 ? teamLogoSrc(s.team1.id) : null}
        at="0% 75%"
        strength={45}
        reach={60}
        tone="dark"
        dim="opacity-60"
      />
      <LogoGlow
        src={s.team2 ? teamLogoSrc(s.team2.id) : null}
        at="100% 75%"
        strength={45}
        reach={60}
        tone="dark"
        dim="opacity-60"
      />
      <span className="relative flex items-center gap-1.5 text-xs text-muted">
        <CompetitionMark competition={s.competition} size={16} />
        <span className="text-foreground/80">{s.competition.code}</span>
        <span>Bo{s.bestOf}</span>
        {scored ? (
          <span className="mr-2 ml-auto">
            <Tip
              label={`LoL Esports 網站，約 2 分鐘延遲 · ${formatDateTime(s.live!.fetchedAt)} 取得`}
              mode="float"
              align="right"
            >
              <StatusBadge status={s.status} dataMode={s.dataMode} />
            </Tip>
          </span>
        ) : (
          <span className="mr-2 ml-auto tabular-nums">{formatDateTime(s.scheduledAt)}</span>
        )}
      </span>
      <span className="relative mt-4 flex items-center gap-2">
        {side(s.team1)}
        {scored ? (
          <span className="flex flex-col items-center">
            <span className="text-2xl font-bold tabular-nums">
              <span className={tone(s.team1Score!, s.team2Score!)}>{s.team1Score}</span>
              <span className="mx-1 text-muted">:</span>
              <span className={tone(s.team2Score!, s.team1Score!)}>{s.team2Score}</span>
            </span>
            {s.live!.currentGame && (
              <span className="text-xs text-muted">Game {s.live!.currentGame}</span>
            )}
          </span>
        ) : (
          <span className="text-xs font-semibold text-muted">VS</span>
        )}
        {side(s.team2)}
      </span>
    </Link>
  );
}

/** 標頭右側：與同範圍隊伍比較的百分位雷達（懸停看數值）。 */
function TeamRadar({ radar }: { radar: NonNullable<TeamProfile["radar"]> }) {
  // 填滿外層固定的 160px 方框，圖形外框縮小讓多角形放大；比較對象的說明放在賽事分段列。
  return (
    <RadarChart
      axes={radar.axes}
      size={124}
      pad={44}
      medianLabel={false}
      className="h-full w-full py-1"
      // 隊伍頁雷達改白色（使用者 2026-11-04）。
      color="var(--foreground)"
      subject="本隊"
    />
  );
}

/** 勝率環形小圖：環的長度＝勝率（主題色），百分比在左側文字，圖內不放字。 */
function WinRing({
  rate,
  color = "var(--accent)",
  size = "size-5",
}: {
  rate: number | null;
  color?: string;
  size?: string;
}) {
  const R = 8;
  const C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 20 20" className={`${size} shrink-0 -rotate-90`} aria-hidden="true">
      {/* 底環用前景色低透明度，在深色標頭上也看得出整圈。 */}
      <circle
        cx={10}
        cy={10}
        r={R}
        fill="none"
        stroke="var(--foreground)"
        strokeOpacity={0.18}
        strokeWidth={3}
      />
      {rate !== null && (
        <circle
          cx={10}
          cy={10}
          r={R}
          fill="none"
          stroke={color}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={`${rate * C} ${C}`}
        />
      )}
    </svg>
  );
}

/** 賽事歷程勝率環的顏色：全勝金色、過半綠、未過半紅、五成為前景色（與 HistoryRate 文字一致）。 */
function rateColor(rate: number | null): string {
  if (rate === null) return "var(--foreground)";
  if (rate >= 1) return "var(--kw-gold)";
  return rate > 0.5 ? "var(--win)" : rate < 0.5 ? "var(--loss)" : "var(--foreground)";
}

/**
 * 賽事歷程的勝率：全勝金色、過半綠、未過半紅；未滿 MIN_SAMPLE 局仍上色但調淡，
 * 表示方向可參考、樣本不足（全站其他地方的 RateValue 樣本不足時是灰色）。
 */
function HistoryRate({ rate, games }: { rate: number | null; games: number }) {
  if (rate === null) return <span className="text-muted">—</span>;
  const tone = rate >= 1 ? "text-kw-gold" : rate > 0.5 ? "text-win" : rate < 0.5 ? "text-loss" : "";
  return (
    <span
      className={`tabular-nums ${tone} ${games < MIN_SAMPLE ? "opacity-60" : ""}`}
      title={games < MIN_SAMPLE ? `樣本不足（${games} 局）` : undefined}
    >
      {formatPct(rate)}
    </span>
  );
}

/**
 * 標頭雷達圖右側三個小圖（補雷達圖看不到的面向）：
 * 近 10 場系列賽走勢（舊→新；對手 Logo，贏的原色、輸的灰階調暗，下方 W／L 字母，懸停看比數與日期，使用者 2026-11-05）、藍紅方勝率對稱條（從中間空隙往外，越長勝率越高）、
 * 平均時長：本隊（圓點）與同賽事平均（條上方三角）的對比（20–60 分鐘軸，每 10 分鐘一個刻度）。固定寬度，沒有資料的項目留白不收合。
 */
function HeaderCharts({ p }: { p: TeamProfile }) {
  const form = p.recent.slice(0, 10).reverse();
  const minutes = p.avgGameMinutes.value;
  const peer = p.peerMinutes.value;
  const MIN = 20;
  const MAX = 60;
  const at = (m: number) => `${((Math.min(MAX, Math.max(MIN, m)) - MIN) / (MAX - MIN)) * 100}%`;
  const side = (v: Rate) => (v.rate === null ? "—" : formatPct(v.rate, 0));
  return (
    // 上下留白與左側雷達圖的頂端標籤、底端標籤切齊（雷達文字約在 160px 方框的 7–154px）。
    <div className="flex h-40 w-full flex-col justify-between py-2 text-[0.6875rem] text-muted">
      <div>
        <p className="mb-1 flex justify-between">
          Last {form.length || 10} Series
          <span className="tabular-nums">
            {form.filter((f) => f.result === "W").length}–
            {form.filter((f) => f.result === "L").length}
          </span>
        </p>
        <span className="flex gap-1">
          {Array.from({ length: 10 }, (_, i) => {
            // 由左往右排（左舊右新），不足 10 場時空格留在右側。
            const f = form[i];
            if (!f) return <span key={i} className="flex-1" />;
            const won = f.result === "W";
            const label = `${won ? "Won" : f.result === "L" ? "Lost" : "—"}${f.score ? ` ${f.score[0]}–${f.score[1]}` : ""} vs ${f.opponent?.code ?? "TBD"} · ${formatDateTime(f.series.scheduledAt)}`;
            return (
              <Link
                key={i}
                href={`/series/${f.series.id}`}
                aria-label={label}
                className="flex flex-1 justify-center"
              >
                <Tip label={label} mode="float">
                  <span
                    className={`flex flex-col items-center gap-0.5 transition ${won ? "" : "opacity-40 grayscale hover:opacity-80"}`}
                  >
                    <TeamMark team={f.opponent} size={16} />
                    <span
                      className={`text-[0.5625rem] leading-none font-semibold ${won ? "text-foreground/85" : "text-muted"}`}
                    >
                      {f.result ?? "–"}
                    </span>
                  </span>
                </Tip>
              </Link>
            );
          })}
        </span>
      </div>
      <div>
        <p className="mb-1.5 flex justify-between tabular-nums">
          <span>
            <span className="text-blue-side">Blue</span>{" "}
            <span className="font-semibold text-foreground">{side(p.blueSide)}</span>
          </span>
          <span>
            <span className="font-semibold text-foreground">{side(p.redSide)}</span>{" "}
            <span className="text-red-side">Red</span>
          </span>
        </p>
        <SideRateBar blue={p.blueSide.rate} red={p.redSide.rate} />
      </div>
      <div>
        {/* 本隊（金色圓點）與同賽事所有隊伍的平均（條上方的小三角，懸停看數值）分開標示，數值接近時也不會疊在一起。 */}
        <p className="mb-2.5 flex justify-between tabular-nums">
          Avg. Length
          <span>
            <span className="inline-block size-1.5 rounded-full bg-accent align-middle" />{" "}
            <span className="font-semibold text-foreground">
              {minutes === null ? "—" : `${minutes.toFixed(1)} min`}
            </span>
          </span>
        </p>
        <span className="relative block h-1.5 rounded-full bg-foreground/10">
          {peer !== null && (
            // 同賽事平均只在懸停小三角時顯示數值。
            <span className="absolute -top-2.5 flex -translate-x-1/2" style={{ left: at(peer) }}>
              <Tip
                label={`同賽事 ${p.peerMinutes.teams} 隊平均 ${peer.toFixed(1)} 分`}
                mode="float"
                nowrap
                align="right"
                focusable
                className="text-[0.5rem] leading-none text-muted"
              >
                ▼
              </Tip>
            </span>
          )}
          {minutes !== null && (
            <span
              title={`本隊平均 ${minutes.toFixed(1)} 分`}
              className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
              style={{ left: at(minutes) }}
            />
          )}
        </span>
        <span className="relative mt-0.5 block h-3 text-[0.5625rem] text-muted/70 tabular-nums">
          {[20, 30, 40, 50, 60].map((m) => (
            <span
              key={m}
              // 每個刻度數字都置中對齊自己的位置（單位寫在上方「平均時長」的數值）。
              className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
              style={{ left: at(m) }}
            >
              {m}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

/**
 * 側欄戰績表：標題標出是哪一屆的哪個賽事（Logo＋年份＋分段），國際賽可切換階段（入圍賽、小組／瑞士輪、淘汰賽）。
 * 跟著上方範圍：選分段時為該分段，選年份時為該年最後參加的賽事，歷年全部時為最近一場的賽事。
 */
function StandingsPanel({
  p,
  standings: st,
}: {
  p: TeamProfile;
  standings: NonNullable<TeamProfile["standings"]>;
}) {
  // 切換戰績賽事或階段時保留目前範圍（分段鍵、年份或歷年）。
  const scopeKey =
    p.tournament?.key ??
    (p.scope.kind === "year" ? String(p.scope.year) : p.scope.kind === "all" ? "all" : null);
  const query = (extra: Record<string, string>) => {
    const q = new URLSearchParams();
    if (scopeKey) q.set("t", scopeKey);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return `/teams/${p.team.id}?${q.toString()}`;
  };
  const phaseHref = (phase: string) => query({ st: st.tournamentKey, sp: phase });
  // 戰績賽事下拉選單：本隊參加過的所有賽事分段（新到舊），預設為最近的賽事。
  const options = p.tournaments.map((t) => ({
    key: t.key,
    label: `${t.year} ${t.label}`,
    href: query({ st: t.key }),
    active: t.key === st.tournamentKey,
  }));
  const why = p.tournament
    ? "目前選定的賽事分段"
    : p.scope.kind === "year"
      ? `${p.scope.year} 年最後參加的賽事`
      : "最近一場比賽所屬的賽事";
  return (
    <section aria-labelledby="standings-heading" className="motion-rise">
      <h2
        id="standings-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <ListOrdered size={14} aria-hidden="true" className="shrink-0" />
        Record<span className="section-sub">戰績</span>
        <span aria-hidden="true">·</span>
        {options.length > 1 ? (
          <FilterMenu
            label="戰績賽事"
            icon={<CompetitionMark competition={st.competition} size={14} />}
            items={options}
          />
        ) : (
          // 只參加過一個賽事時沒有可選的，直接顯示賽事名稱。
          <>
            <CompetitionMark competition={st.competition} size={16} />
            <span className="truncate text-foreground">
              {st.year} {st.label}
            </span>
          </>
        )}
        <InfoTip
          align="right"
          label={`顯示${why}（${st.year} ${st.label}）；依已匯入的系列賽勝敗計算，非官方積分榜。可用下拉選單改看其他賽事，預設為最近的賽事；上方切換賽事分段時也跟著變。`}
        />
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {st.phases.length > 0 && (
          <nav aria-label="階段" className="mb-3 flex flex-wrap gap-1">
            {st.phases.map((ph) => (
              <Link
                key={ph.key}
                href={phaseHref(ph.key)}
                aria-current={st.phase === ph.key ? "page" : undefined}
                className={`rounded-full px-2.5 py-1 text-xs ${st.phase === ph.key ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
              >
                {ph.label}
              </Link>
            ))}
          </nav>
        )}
        <StandingsTable rows={st.rows} highlightTeamId={p.team.id} />
      </div>
    </section>
  );
}

/**
 * 全隊傷害分配（使用者 2026-11-23，ADR-502）：每個位置取出場最多的選手，一條 100% 堆疊條看傷害由誰打出來。
 * 表格每格的小條之前嫌雜拿掉了（ADR-369），這裡改成整隊一條總覽；最高的一段暗黃色（原則 16），其他灰階。
 * 寬度依各人傷害佔比換算成五人合計的比例；任一位置沒有資料就不畫。
 */
function DamageSplit({ players }: { players: TeamProfile["players"] }) {
  const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
  const picks = ROLES.map(
    (role) =>
      players
        .filter((l) => l.role === role && l.damageShare !== null)
        .sort((a, b) => b.games - a.games)[0],
  );
  if (picks.some((x) => !x)) return null;
  const total = picks.reduce((sum, x) => sum + x!.damageShare!, 0);
  if (total <= 0) return null;
  const top = Math.max(...picks.map((x) => x!.damageShare!));
  return (
    <section aria-labelledby="dmg-split-heading" className="mt-6">
      <h2
        id="dmg-split-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        DMG Split
        <SubTip label="各位置主力選手（該位置出場最多的人）的傷害佔比，以同局本隊總傷害為分母，五人合計換算成一整條；最高的一段暗黃色。">
          傷害分配
        </SubTip>
      </h2>
      {/* 比例條懸停時有數據的段發光（UI 原則 43）。 */}
      <span className="mark-track block px-1 py-1">
        <span className="mark-glow-layer flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full">
          {picks.map((x, i) => (
            <span
              key={x!.role}
              className={`motion-grow-x h-full ${x!.damageShare === top ? "bg-kw-gold/80" : i % 2 ? "bg-foreground/30" : "bg-foreground/20"}`}
              style={{ width: `${(x!.damageShare! / total) * 100}%`, ["--i" as string]: i }}
            />
          ))}
        </span>
      </span>
      <div className="mt-1.5 flex gap-0.5 px-1 text-xs tabular-nums">
        {picks.map((x) => (
          <span
            key={x!.role}
            className="flex min-w-0 items-center justify-center gap-1"
            style={{ width: `${(x!.damageShare! / total) * 100}%` }}
          >
            <Tip label={`${x!.player.handle}（${roleName(x!.role, "en")}）`} mode="float">
              <RoleIcon role={x!.role} size={12} />
            </Tip>
            <span className={x!.damageShare === top ? "text-kw-gold" : "text-muted"}>
              {formatPct(x!.damageShare!, 0)}
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** 完整名單的比例欄：只顯示百分比（使用者 2026-11-10，ADR-369：拿掉下方細比例條），懸停顯示欄名。 */
function ShareCell({ label, value }: { label: string; value: number | null }) {
  return (
    <Tip label={label} mode="float">
      <span className="hidden w-14 justify-center text-xs text-muted tabular-nums sm:flex">
        {value === null ? "—" : formatPct(value)}
      </span>
    </Tip>
  );
}

/** 教練依 Leaguepedia 職稱排序（總教練最前），選手順序不變（ADR-366）。 */
function sortCoaches(roster: RosterEntryView[], teamId: string): RosterEntryView[] {
  const titles = readStaffTitles();
  const rank = (r: RosterEntryView) => coachRank(titles[staffTitleKey(teamId, r.playerId)]);
  const coaches = roster.filter((r) => r.status === "coach").sort((a, b) => rank(a) - rank(b));
  return [...roster.filter((r) => r.status !== "coach"), ...coaches];
}
