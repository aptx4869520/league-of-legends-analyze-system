import { LOSS_TINT, RecordText, WIN_TINT } from "@/features/common/record-text";
import { historicalCoachesForTeam } from "@/server/services/esports/tournament-coaches";
import { toKdaSummary } from "@/server/services/esports/team-service";
import { sumKda } from "@/lib/stats/kda";
import { latestCoachScore } from "@/server/services/esports/coach-score";
import { coachRoleOn, effectiveStaffTitles } from "@/server/services/esports/coach-careers";
import { RankScopeToggle } from "@/features/team/rank-scope-toggle";
import { leagueRoleRank } from "@/server/services/esports/player-rankings";
import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PlayerPhoto } from "@/features/common/player-photo";
import {
  RosterCard,
  RosterVacancy,
  ROSTER_GRID,
  type RosterEntryView,
} from "@/features/team/roster-card";
import { coachRank, staffTitleKey } from "@/server/services/esports/staff-titles";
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
  probabilityTone,
  ObjectiveIcon,
  type ObjectiveKind,
  rateTone,
  RateValue,
  EdgeLine,
  resultColor,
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
  GlobalCup,
  Medal,
  Minus,
  Radar,
  Trophy,
  UserRound,
  UserPlus,
  Users,
  CalendarClock,
  History,
  Podium,
  ChevronDown,
  ChartLine,
  Table2,
  ArrowLeft,
} from "@/features/common/icons";
import { ViewToggle, ViewToggleIcon, ViewTogglePane } from "@/features/common/view-toggle";
import { TournamentLine } from "@/features/team/tournament-line";
import { findGprTeam, gprYears, readGpr } from "@/server/services/rankings/gpr-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { FitTeamName } from "@/features/common/fit-team-name";
import { ScrollArea } from "@/features/common/scroll-area";
import { FilterMenu } from "@/features/common/filter-menu";
import { ageOn, playerBirthdates } from "@/server/services/esports/player-birthdates";
import { playerRating, teamRosterInsight } from "@/server/services/esports/player-profile-extras";
import { TeamScoreCard, TeamScorePending } from "@/features/team/team-score-card";
import { coachCareers } from "@/server/services/esports/coach-careers";
import { SeasonEventsLine, SeasonIcon, seasonEvents } from "@/features/schedule/season-scope";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import type { RosterMember } from "@/server/services/esports/transfer-insights";
import { offseasonRoster, type OffseasonMember } from "@/server/services/esports/offseason-roster";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { scoreTone, topRankTone } from "@/lib/stats/metric-tone";
import { Missing, orMissing } from "@/features/common/missing";

/**
 * 隊伍頁（參考 Sheep Esports Team Profile）：左欄即將開賽與近期戰績、中間隊伍標頭 → 賽事分段選單 →
 * 現役名單 → 隊伍數據 → 完整名單 → 賽事歷程、右欄全球排行與積分。`?t=lck~Rounds 1-2` 篩選賽事分段。
 */
/** 精簡列的快速圖示：中間欄由上到下，最後是左欄最難找的 Team Profile（使用者 2026-11-06）。 */
const JUMP_ICON = { size: 15, "aria-hidden": true } as const;
const TEAM_SECTIONS: readonly JumpSection[] = [
  { id: "roster-heading", label: "Roster", icon: <Users {...JUMP_ICON} /> },
  { id: "team-score-heading", label: "Roster Score", icon: <Medal {...JUMP_ICON} /> },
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
  // GPR 跟著目前範圍的年份（使用者 2026-11-26：不要固定最新一年）；該年沒有快照（例如下季 2027）時用最新一年。
  const gprYearList = gprYears();
  const gprYear =
    p.scope.year !== null && gprYearList.includes(p.scope.year) ? p.scope.year : gprYearList[0];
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
          // 同賽區在 GPR 榜上的隊伍數（名次寫成「3/10」，使用者 2026-11-25）。
          leagueSize: gprData.snapshot.teams.filter((t) => t.league?.id === gprTeam.league?.id)
            .length,
          // 全球也寫成「1/X」（使用者 2026-11-25），X＝GPR 榜上的總隊數。
          globalSize: gprData.snapshot.teams.length,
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

  // Player Stats 的選手評分年份：範圍的年份（分段用該分段的年份），全部年份時用今年（使用者 2026-11-25）。
  const ratingYear = p.scope.year ?? new Date().getFullYear();
  // 戰隊評分與陣容評分（轉會看板，只有今年）：範圍是今年或歷年全部時才顯示，其他年份隱藏（使用者 2026-11-25）。
  // 休賽季預設看下季（使用者 2026-11-26 選「預設 2027」）：轉會看板有官方確認的下季陣容、新賽季還沒開打時，
  // 年份選單多一個下季年份並預設選它；只顯示名單與戰隊評分（還沒有比賽）。明確選 2026（?t=2026）看上季完整數據，
  // 新賽季第一場比賽匯入後自動回到一般年份（offseason-roster）。
  const offseason = offseasonRoster(p.team.id);
  const nextYear = offseason ? offseason.previousYear + 1 : null;
  const viewNext = !!offseason && (typeof sp.t !== "string" || sp.t === String(nextYear));
  const rosterInsight = teamRosterInsight(p.team.id, viewNext ? "next" : "prev");
  const showRosterScore =
    !!rosterInsight && (viewNext || p.scope.kind === "all" || p.scope.year === rosterInsight.year);
  const nextRoster = viewNext ? offseason : null;
  // 過去的年份或分段沒有教練名單時（教練名單只從同步那天開始），改用 Leaguepedia 各賽事的教練名單
  // （tournament-coaches，使用者 2026-11-26 選 B）。
  const historyCoaches: RosterEntryView[] = (() => {
    if (nextRoster || p.roster.some((r) => r.status === "coach")) return [];
    const range = p.tournament
      ? { from: p.tournament.firstAt.slice(0, 10), to: p.tournament.lastAt.slice(0, 10) }
      : p.scope.kind === "year" && p.scope.year !== null
        ? { from: `${p.scope.year}-01-01`, to: `${p.scope.year}-12-31` }
        : null;
    if (!range) return [];
    return (
      historicalCoachesForTeam(p.team.id, range.from, range.to)
        .map((c) => {
          const id = c.playerId ?? `lpc-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          return {
            teamId: p.team.id,
            playerId: id,
            role: "coach" as const,
            startDate: range.from,
            endDate: range.to,
            player: { id, handle: c.name, realName: null, nationality: null, aliases: [] },
            games: 0,
            kda: toKdaSummary(sumKda([])),
            status: "coach" as const,
            // 賽事名單多半只寫 Coach；本站有任期資料的人改用當時的職稱（例如 Head Coach），主教練才排第一。
            coachTitle: (c.playerId && coachRoleOn(c.playerId, range.to)) || c.role,
            linked: c.playerId !== null,
          };
        })
        // 主教練排第一。
        .sort(
          (a, b) =>
            Number(/head coach/i.test(b.coachTitle)) - Number(/head coach/i.test(a.coachTitle)),
        )
    );
  })();
  const shownRoster: RosterEntryView[] = nextRoster
    ? nextRoster.members
    : [...p.roster, ...historyCoaches];
  // 名單切換用的聯賽（先發選手評分所屬的聯賽），決定切換鈕的 Logo 與名稱。
  const rosterLeagueId = p.roster
    .filter((r) => r.status === "starter")
    .map((r) => leagueRoleRank(r.playerId, ratingYear)?.league)
    .find(Boolean);
  const rosterLeague = rosterLeagueId
    ? (SUPPORTED_COMPETITIONS.find((c) => c.id === rosterLeagueId) ?? null)
    : null;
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
                      className="relative flex items-center gap-2 py-2 pl-3 text-sm hover-glow"
                    >
                      {/* 勝負色線同選手頁近期對局（使用者 2026-11-26，全站共用 EdgeLine）。 */}
                      <EdgeLine color={resultColor(r.result)} />
                      <ResultMark result={r.result} />
                      <span className="text-xs text-muted">vs</span>
                      <TeamMark team={r.opponent} size={18} />
                      {/* 放不下就改顯示隊伍代碼（使用者 2026-11-09），懸停看全名。 */}
                      <FitTeamName name={r.opponent?.name ?? "TBD"} code={r.opponent?.code} />
                      <span className="tabular-nums">
                        {r.score ? `${r.score[0]} – ${r.score[1]}` : <Missing />}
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
                {/* 使用者 2026-11-25 選 B：全球、賽區各一欄（小標在上、大字在下，同 Rating 卡），右邊放積分。 */}
                {/* 三個數字是同等份量的並列資訊：等寬三欄、標頭與數字置中，中間細線分隔（使用者 2026-11-25）。 */}
                <span className="grid grid-cols-3 divide-x divide-border/50">
                  <span className="flex flex-col items-center">
                    <span className="flex items-center gap-1 text-[10px] font-medium tracking-[0.14em] text-muted uppercase">
                      {/* 全球排名圖示（使用者 2026-11-25 選 H6：簡化召喚師盃＋藍寶石），和 Rank 欄的賽區 Logo 對應。 */}
                      <GlobalCup size={12} aria-hidden="true" />
                      Global
                    </span>
                    <span className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-xl leading-none font-bold">
                        <span className={topRankTone(gpr.team.rank)}>{gpr.team.rank}</span>
                        <span className="text-xs font-normal text-muted">/{gpr.globalSize}</span>
                      </span>
                      {gpr.team.previousRank !== null &&
                        gpr.team.previousRank !== gpr.team.rank && (
                          <span
                            className={`ml-0.5 inline-flex items-center gap-px text-[10px] ${gpr.team.previousRank > gpr.team.rank ? "text-win" : "text-loss"}`}
                          >
                            {/* 升降標示縮小（使用者 2026-11-25），三角形再小一號。 */}
                            <span className="text-[8px]">
                              {gpr.team.previousRank > gpr.team.rank ? "▲" : "▼"}
                            </span>
                            {Math.abs(gpr.team.previousRank - gpr.team.rank)}
                          </span>
                        )}
                    </span>
                  </span>
                  {gpr.team.league && (
                    <span className="flex flex-col items-center">
                      <span className="flex items-center gap-1 text-[10px] font-medium tracking-[0.14em] text-muted uppercase">
                        {(() => {
                          const name = gpr.team.league!.name;
                          const comp = SUPPORTED_COMPETITIONS.find(
                            (c) => c.code.toLowerCase() === name.toLowerCase(),
                          );
                          const logo = comp ? competitionLogoSrc(comp.id) : null;
                          return logo ? (
                            // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
                            <img
                              src={logo}
                              alt={name}
                              title={name}
                              className="h-3 w-auto object-contain"
                            />
                          ) : (
                            name
                          );
                        })()}
                        Rank
                      </span>
                      <span className="mt-1.5 text-xl leading-none font-bold tabular-nums">
                        <span className={topRankTone(gpr.leagueRank, "text-foreground")}>
                          {gpr.leagueRank}
                        </span>
                        <span className="text-xs font-normal text-muted">/{gpr.leagueSize}</span>
                      </span>
                    </span>
                  )}
                  {/* 積分：數字與「pts」同一行（使用者 2026-11-25），不另放小標；留一行等高的空白，數字和另外兩欄切齊。 */}
                  <span className="flex flex-col items-center">
                    <span aria-hidden="true" className="invisible text-[10px]">
                      –
                    </span>
                    <span className="mt-1.5 text-xl leading-none font-bold tabular-nums">
                      {gpr.team.score}
                      <span className="ml-1 text-xs font-normal text-muted">pts</span>
                    </span>
                  </span>
                </span>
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
        {/* 中間往上（使用者 2026-11-26，大卡和左右兩欄的第一張卡同高）；返回箭頭移進大卡左上角（同選手頁）。
            這一列 40px（賽季標題兩行）＋下距 4px＝側欄標題 36px＋8px，標頭大卡就從側欄卡片的同一條線開始。 */}
        <div className="mb-1 flex min-h-9 items-center gap-2">
          {/* 賽事分段列右側是比對入口（ADR-188）：本隊放左邊，右邊在比對頁挑。 */}
          <div className="min-w-0 flex-1">
            <TournamentBar
              p={p}
              href={href}
              next={viewNext ? nextYear : null}
              nextYear={nextYear}
            />
          </div>
          <span className="flex">
            <CompareLink href={`/compare/teams?a=${encodeURIComponent(p.team.id)}`} />
          </span>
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
            {/* 順序（使用者 2026-11-25）：戰績在前、評分在後；場數併進勝敗的懸停（W＋L 就是場數）；
                戰隊評分在名次前面（名次是依評分排的）。 */}
            <span className="ml-auto flex shrink-0 items-center gap-4 text-sm tabular-nums">
              {!viewNext && (
                <>
                  <Tip
                    label={`勝場－敗場，目前範圍共 ${p.record.games} 局`}
                    mode="float"
                    align="right"
                    side="bottom"
                    nowrap
                  >
                    <span>
                      <span className={WIN_TINT}>{p.record.wins}W</span> –{" "}
                      <span className={LOSS_TINT}>{p.record.losses}L</span>
                    </span>
                  </Tip>
                  <Tip
                    label="勝率，目前範圍的每一局"
                    mode="float"
                    align="right"
                    side="bottom"
                    nowrap
                  >
                    <RateValue rate={p.record.rate} games={p.record.games} />
                  </Tip>
                </>
              )}
              {/* 賽區名次與戰隊評分（使用者 2026-11-25）：同戰隊評分卡，只在今年或歷年全部時顯示。 */}
              {showRosterScore && rosterInsight!.score !== null && rosterInsight!.rank && (
                <>
                  <Tip
                    label={`戰隊評分（${rosterInsight!.year}）：五個先發的選手評分加上近期成就加分`}
                    mode="float"
                    align="right"
                    side="bottom"
                    nowrap
                  >
                    <span>
                      <span className="font-semibold text-accent">
                        {rosterInsight!.score!.toFixed(0)}
                      </span>
                      <span className="text-muted"> Roster</span>
                    </span>
                  </Tip>
                  <Tip
                    label={`${rosterInsight!.year} 戰隊評分在 ${rosterInsight!.leagueCode} 的名次`}
                    mode="float"
                    align="right"
                    side="bottom"
                    nowrap
                  >
                    <span className="flex items-center gap-1.5">
                      {rosterInsight!.leagueLogo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
                        <img
                          src={rosterInsight!.leagueLogo}
                          alt={rosterInsight!.leagueCode}
                          className="h-3.5 w-auto object-contain"
                        />
                      ) : (
                        <span className="text-muted">{rosterInsight!.leagueCode}</span>
                      )}
                      <span>
                        <span
                          className={`font-semibold ${topRankTone(rosterInsight!.rank.rank, "text-foreground")}`}
                        >
                          {rosterInsight!.rank.rank}
                        </span>
                        <span className="text-xs text-muted">/{rosterInsight!.rank.of}</span>
                      </span>
                    </span>
                  </Tip>
                </>
              )}
            </span>
          </div>
        }
        hero={
          <div>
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
              {/* 返回：大卡最左上角，同選手頁（使用者 2026-11-26）。 */}
              <span className="absolute top-1 left-1 z-10">
                <Tip label="Back to Teams" mode="float" side="bottom">
                  <Link
                    href="/teams"
                    aria-label="返回隊伍列表"
                    className="flex size-8 items-center justify-center text-muted drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] hover-glow"
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                  </Link>
                </Tip>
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
                  {viewNext ? (
                    <p className="mt-2 text-[0.8125rem] text-muted">
                      {nextYear} season not started
                    </p>
                  ) : p.record.games === 0 ? (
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
                        <span className={WIN_TINT}>{p.record.wins}W</span> –{" "}
                        <span className={LOSS_TINT}>{p.record.losses}L</span>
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
                  {!viewNext && p.radar && (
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
                  {!viewNext && <HeaderCharts p={p} />}
                </div>
              </div>
            </header>
          </div>
        }
      />

      {/* group/roster＋data-scope：標題列的切換決定選手卡顯示全球或聯賽內的同路名次（使用者 2026-11-25）。 */}
      <section
        id="roster-section"
        aria-labelledby="roster-heading"
        data-scope="global"
        className="group/roster mt-6"
      >
        <h2
          id="roster-heading"
          className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
        >
          Roster
          {/* 副標固定中文；休賽季時後面是年份數字按鈕（2027 下季／上季完整數據），說明懸停才出現（使用者 2026-11-26）。 */}
          <span className="section-sub">{nextRoster ? "新賽季陣容" : "現役名單"}</span>
          {offseason &&
            (viewNext ||
              (!p.tournament &&
                p.scope.kind === "year" &&
                p.scope.year === offseason.previousYear)) && (
              <span className="flex items-center gap-0.5 text-xs tabular-nums">
                {[
                  {
                    year: offseason.previousYear + 1,
                    Icon: UserPlus,
                    on: viewNext,
                    tip: `${offseason.previousYear + 1} 新賽季陣容：官方確認的陣容（新簽、續約、合約中留隊；不含傳言），戰隊評分也是新賽季陣容。卡片數據是 ${offseason.previousYear} 的成績，新加入的人是在原隊的成績；新賽季第一場比賽匯入後改為實際上場名單。`,
                  },
                  {
                    year: offseason.previousYear,
                    Icon: Users,
                    on: !viewNext,
                    tip: `${offseason.previousYear} 完整數據：當年實際上場的名單，以及隊伍數據、選手表、傷害分配與賽事歷程。`,
                  },
                ].map((b) => (
                  <Tip key={b.year} label={b.tip} mode="float">
                    <Link
                      href={href(String(b.year))}
                      aria-current={b.on ? "page" : undefined}
                      aria-label={`${b.year}`}
                      className={`inline-flex h-6 items-center gap-1 rounded-full px-2 ${b.on ? "glow-on text-foreground" : "text-muted hover:text-foreground"}`}
                    >
                      {/* 圖示＋年份後兩碼（使用者 2026-11-26 選 E）：新陣容 UserPlus、現役 Users；年份隨轉會看板自動更新。 */}
                      <b.Icon size={13} aria-hidden="true" />
                      {String(b.year).slice(-2)}
                    </Link>
                  </Tip>
                ))}
              </span>
            )}
          {showRosterScore && rosterLeague && (
            <RankScopeToggle
              targetId="roster-section"
              globalIcon={<GlobalCup size={14} aria-hidden="true" />}
              leagueIcon={<CompetitionMark competition={{ id: rosterLeague.id }} size={14} />}
              leagueLabel={rosterLeague.code}
            />
          )}
        </h2>
        {shownRoster.length === 0 ? (
          <div className="rounded-xl bg-surface p-6">
            <NoteTip label="尚無名單資料" />
          </div>
        ) : (
          <RosterGroups
            // 教練依職稱排序，總教練排第一（使用者 2026-11-10，ADR-366）。
            roster={sortCoaches(shownRoster, p.team.id)}
            ageOf={ageOf}
            members={showRosterScore ? rosterInsight!.members : []}
            teamId={p.team.id}
            ratingYear={ratingYear}
            vacant={nextRoster?.vacant ?? []}
            // 教練勝率依頁面內容（使用者 2026-11-26）：選了國際賽分段看國際勝率，其他看國內聯賽勝率。
            coachScope={
              p.tournament?.competition.kind === "international" ? "international" : "domestic"
            }
          />
        )}
      </section>

      {/* 戰隊評分放在選手與教練下面（使用者 2026-11-25：先看陣容再看總分，同選手頁 Teammates 在 Rating 上面）。 */}
      {showRosterScore && rosterInsight!.score !== null && (
        <TeamScoreCard s={{ ...rosterInsight!, score: rosterInsight!.score! }} teamId={p.team.id} />
      )}
      {nextRoster && rosterInsight && rosterInsight.score === null && (
        <TeamScorePending
          year={nextRoster.previousYear + 1}
          confirmed={5 - nextRoster.vacant.length}
          unrated={nextRoster.members
            .filter(
              (m) =>
                m.status === "starter" &&
                (!m.linked || !playerRating(m.playerId, nextRoster.previousYear)),
            )
            .map((m) => m.player.handle)}
        />
      )}

      {/* 下季還沒有比賽：數據、選手表、賽事歷程都隱藏，不放空表格。 */}
      {!viewNext && (
        <>
          <TeamStats p={p} />

          {p.players.length > 0 && (
            <section aria-labelledby="players-heading" className="mt-6">
              <h2
                id="players-heading"
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
              >
                Player Stats
                <SubTip label="這個範圍內替本隊出場過的所有選手（含已離隊）；右側依序為場次、參團率（KP）、傷害佔比（DMG%）、平均擊殺／死亡／助攻、KDA、勝率、選手評分，數字懸停有說明。參團率與傷害佔比以同局本隊總擊殺、總傷害為分母。">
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
                            {l.avg ? (
                              `${l.avg.kills.toFixed(1)}/${l.avg.deaths.toFixed(1)}/${l.avg.assists.toFixed(1)}`
                            ) : (
                              <Missing />
                            )}
                          </span>
                        </Tip>
                        <Tip label="KDA：（擊殺＋助攻）÷ 死亡" mode="float" align="right">
                          <span className="w-12 text-center font-semibold tabular-nums">
                            {l.kda.ratio === null ? <Missing /> : formatKda(l.kda.ratio, 2)}
                          </span>
                        </Tip>
                        <Tip label="勝率（WR）" mode="float" align="right">
                          <RateValue
                            rate={l.winRate}
                            games={l.games}
                            className="block w-12 text-center text-xs"
                          />
                        </Tip>
                        {/* 選手評分放最後（使用者 2026-11-25）：範圍的年份（全部年份時用今年）；沒有評分（場數太少、沒收錄）顯示「–」。 */}
                        {(() => {
                          const rt = playerRating(l.player.id, ratingYear);
                          return (
                            <Tip
                              label={
                                rt
                                  ? `選手評分（${rt.year}，0～100，同位置平均約 50）${rt.roleRank ? ` · 同位置第 ${rt.roleRank.rank} 名／${rt.roleRank.of}` : ""}`
                                  : `選手評分（${ratingYear}）：沒有資料`
                              }
                              mode="float"
                              align="right"
                            >
                              <span
                                className={`block w-12 text-center font-semibold tabular-nums ${rt ? transferScoreTone(rt.base) : "text-muted"}`}
                              >
                                {rt ? rt.base.toFixed(1) : <Missing />}
                              </span>
                            </Tip>
                          );
                        })()}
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
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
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
                                <PlacementMark
                                  placement={t.placement}
                                  competitionId={t.competition.id}
                                />
                              </span>
                            </span>
                            <Tip label="勝-敗（以單局計，W-L）" mode="float" align="right">
                              <span className="w-12 text-right text-xs text-muted tabular-nums">
                                <RecordText wins={t.wins} losses={t.games - t.wins} />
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
        </>
      )}
    </PageShell>
  );
}

/** 賽事分段列：目前範圍＋下拉選單（歷年全部、各年份全部、依年份分組的分段，各附場次）。 */
function TournamentBar({
  p,
  href,
  next = null,
  nextYear = null,
}: {
  p: TeamProfile;
  href: (t: string | null) => string;
  /** 正在看休賽季的下季（使用者 2026-11-26）：標題換成下季年份。 */
  next?: number | null;
  /** 有下季陣容可看時的年份，選單最上面多一列。 */
  nextYear?: number | null;
}) {
  const t = next ? null : p.tournament;
  const years = [...new Set(p.tournaments.map((x) => x.year))];
  const yearGames = (y: number) =>
    p.tournaments.filter((x) => x.year === y).reduce((s, x) => s + x.games, 0);
  // 年份／歷年：圖示改主要聯賽 Logo，標題「2026 Season」，副標列參加的賽事 Logo（使用者 2026-11-25）。
  const season = seasonEvents(p.tournaments, p.scope.kind === "year" ? p.scope.year : null);
  return (
    <div className="flex items-center gap-3">
      {t ? (
        <CompetitionMark competition={t.competition} size={28} />
      ) : (
        <SeasonIcon league={season.league} />
      )}
      <div className="min-w-0">
        <p className="font-semibold">
          {next
            ? `${next} Season`
            : t
              ? t.label
              : p.scope.kind === "year"
                ? `${p.scope.year} Season`
                : "All-time"}
        </p>
        {next ? (
          <p className="text-xs text-muted">Next season · Confirmed roster</p>
        ) : t ? (
          <p className="text-xs text-muted tabular-nums">{`${t.year} · ${t.games} games`}</p>
        ) : p.scope.kind === "year" ? (
          <SeasonEventsLine events={season.events} games={p.record.games} />
        ) : (
          <p className="text-xs text-muted tabular-nums">{`${years.length} years · ${p.record.games} Games`}</p>
        )}
      </div>
      {p.tournaments.length > 0 && (
        // key 隨分段改變，切換後選單重新掛載而自動收起。
        <details
          key={next ? `next-${next}` : (t?.key ?? String(p.scope.year ?? "all"))}
          className="group relative ml-auto"
        >
          {/* 不用底色膠囊，和右側比對圖示同樣份量（使用者 2026-11-10：一大一小不協調），同全站篩選選單。 */}
          <summary className="relative flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full px-2 text-sm text-muted hover-glow hover:text-foreground [&::-webkit-details-marker]:hidden">
            {t && <CompetitionMark competition={t.competition} size={16} />}
            {next ?? (t ? t.competition.code : p.scope.kind === "year" ? p.scope.year : "All-time")}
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
              <span>All-time</span>
              <span className="text-xs tabular-nums">{years.length} years</span>
            </Link>
            {nextYear && (
              <Link
                href={href(String(nextYear))}
                aria-current={next ? "page" : undefined}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm hover-glow ${next ? "glow-on" : "text-muted"}`}
              >
                <span className="font-semibold tabular-nums">{nextYear}</span>
                <span className="text-xs">Next season</span>
              </Link>
            )}
            {years.map((y) => {
              const list = p.tournaments.filter((x) => x.year === y);
              const open = !next && (t ? t.year : p.scope.year) === y;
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
                      aria-current={!next && !t && p.scope.year === y ? "page" : undefined}
                      className={`font-semibold tabular-nums hover:text-foreground ${!next && !t && p.scope.year === y ? "text-foreground" : "text-muted"}`}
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
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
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
  members,
  teamId,
  ratingYear,
  vacant = [],
  coachScope = "domestic",
}: {
  roster: RosterEntryView[];
  /** 教練勝率算國內聯賽或國際賽。 */
  coachScope?: "domestic" | "international";
  /** 休賽季下季名單裡還沒有人選的位置，放待定佔位卡。 */
  vacant?: Array<"top" | "jungle" | "mid" | "bot" | "support">;
  ageOf: (playerId: string) => number | null;
  /** 轉會看板的今年陣容（選手評分、成就加分、名次；主教練的勝率與名次）；不顯示時為空陣列。 */
  members: RosterMember[];
  teamId: string;
  ratingYear: number;
}) {
  const titles = effectiveStaffTitles();
  const careers = coachCareers();
  // 教練評分（使用者 2026-11-26，coach-score）：當年的評分；今年還沒有比賽時用去年的。
  // 近兩年沒執教（休息後回鍋，例如 Roach）往回找最近一個有分數的年份，最多回看 4 年，小字標年份（使用者 2026-11-26）。
  const coachScoreOf = (playerId: string) => latestCoachScore(playerId, ratingYear);
  const titleOf = (playerId: string) => titles[staffTitleKey(teamId, playerId)] ?? "Coach";
  // 顯示用的短職稱（使用者 2026-11-25：Interim Head Coach 太常被截斷）：含 Head Coach 的一律寫 Head Coach，完整職稱懸停看。
  // 過去年份的教練（賽事名單）帶自己的職稱（coachTitle），現在的職稱表沒有他。
  const titleFor = (r: RosterEntryView) =>
    (r as { coachTitle?: string }).coachTitle ?? titleOf(r.playerId);
  const shortTitle = (r: RosterEntryView) =>
    /head coach/i.test(titleFor(r)) ? "Head Coach" : titleFor(r);
  const memberOf = (playerId: string) => members.find((m) => m.playerId === playerId) ?? null;
  // 先發用轉會看板的數字；替補不在看板上，改用選手評分本身（同一年、同一套數字）。
  const ratingOf = (playerId: string) => {
    if (members.length === 0) return null;
    const m = memberOf(playerId);
    const leagueRank = leagueRoleRank(playerId, ratingYear);
    if (m && m.rating !== null)
      return { base: m.rating, intl: m.intl, roleRank: m.roleRank, leagueRank };
    const rt = playerRating(playerId, ratingYear);
    return rt ? { base: rt.base, intl: rt.recentHonors, roleRank: rt.roleRank, leagueRank } : null;
  };
  const starters = roster.filter((r) => r.status === "starter");
  const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"] as const;
  // 待定佔位卡插在原本的位置順序上（上中下路依序）。
  const slots = [
    ...starters.map((r) => ({ kind: "card" as const, r })),
    ...vacant.map((role) => ({ kind: "vacant" as const, role })),
  ].sort(
    (a, b) =>
      ROLE_ORDER.indexOf((a.kind === "card" ? a.r.role : a.role) as (typeof ROLE_ORDER)[number]) -
      ROLE_ORDER.indexOf((b.kind === "card" ? b.r.role : b.role) as (typeof ROLE_ORDER)[number]),
  );
  const subs = roster.filter((r) => r.status === "sub");
  const coaches = roster.filter((r) => r.status === "coach");
  return (
    <div className="space-y-3">
      <ul className={ROSTER_GRID}>
        {slots.map((slot) =>
          slot.kind === "vacant" ? (
            <RosterVacancy key={`vacant-${slot.role}`} role={slot.role} />
          ) : (
            <RosterCard
              key={`${slot.r.playerId}-${slot.r.startDate}`}
              r={slot.r}
              age={ageOf(slot.r.playerId)}
              rating={ratingOf(slot.r.playerId)}
              incoming={(slot.r as Partial<OffseasonMember>).incoming ?? null}
              linked={(slot.r as Partial<OffseasonMember>).linked ?? true}
            />
          ),
        )}
      </ul>
      {subs.length > 0 && (
        <details className="group">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full px-3 py-1 text-sm text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">+{subs.length} subs</span>
            {/* 收合前面加減號圖示（使用者 2026-11-25）。 */}
            <span className="hidden items-center gap-1 group-open:inline-flex">
              <Minus size={13} aria-hidden="true" />
              Show less
            </span>
          </summary>
          <ul className={`${ROSTER_GRID} mt-2`}>
            {subs.map((r) => (
              <RosterCard
                key={`${r.playerId}-${r.startDate}`}
                r={r}
                age={ageOf(r.playerId)}
                rating={ratingOf(r.playerId)}
              />
            ))}
          </ul>
        </details>
      )}
      {coaches.length > 0 && (
        <div>
          {/* 和其他區塊標題一樣有右側細線（section-label，使用者 2026-11-25）。 */}
          <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-xs text-muted">
            Coaches<span className="section-sub">教練</span>
          </h3>
          {/* 使用者 2026-11-25：三位教練都顯示生涯勝率與最好的三項成績（coach-careers，Leaguepedia 教練任期）。
              三張等寬卡：上排照片、名字、職稱，右邊大字生涯勝率與局數；下排最好的三項成績（賽事 Logo＋年份＋名次）。
              名字與職稱在每張卡同一個高度。 */}
          <ul className="grid gap-2 sm:grid-cols-3">
            {coaches.map((r) => {
              const cc = careers.get(r.playerId);
              const cs = coachScoreOf(r.playerId);
              return (
                <li key={`${r.playerId}-${r.startDate}`}>
                  <MaybeLink
                    href={
                      (r as { linked?: boolean }).linked === false ? null : `/players/${r.playerId}`
                    }
                    className="flex h-full flex-col rounded-lg bg-surface px-3 py-2.5 hover-glow"
                  >
                    <span className="flex items-center gap-3">
                      {/* 照片放大（使用者 2026-11-25：教練的圖大一點）。 */}
                      <PlayerPhoto playerId={r.playerId} size={48} cutout />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {r.player.handle}
                        </span>
                        <span className="block truncate text-[11px] text-muted" title={titleFor(r)}>
                          {shortTitle(r)}
                        </span>
                        {/* 勝率與局數讓位到職稱下面的小字（使用者 2026-11-26：大字改放教練評分）。 */}
                        {cc && cc[coachScope].rate !== null && (
                          <Tip
                            label={`教練生涯${coachScope === "international" ? "國際賽" : "國內聯賽"}勝率 ${formatPct(cc[coachScope].rate!)}（${cc[coachScope].wins}／${cc[coachScope].games} 局，${cc.since?.slice(0, 4) ?? ""} 年起；本機比賽資料從 2015 年開始）`}
                            mode="float"
                          >
                            <span className="mt-0.5 flex items-baseline gap-1.5 text-[11px] tabular-nums">
                              <span
                                className={`font-semibold ${probabilityTone(cc[coachScope].rate!)}`}
                              >
                                {Math.round(cc[coachScope].rate! * 100)}%
                              </span>
                              <span className="text-muted">{cc[coachScope].games} G</span>
                            </span>
                          </Tip>
                        )}
                      </span>
                      {/* 右邊大字：教練評分（coach-score），下面小字是成就加分；沒有評分（當年沒執教）顯示「–」。 */}
                      {cs ? (
                        <Tip
                          label={`${cs.year} 教練評分 ${cs.base.toFixed(1)}（聯賽 ${cs.league?.toFixed(1) ?? "–"}、國際 ${cs.international?.toFixed(1) ?? "–"}）：執教隊伍各賽段的單局勝率加權（同選手評分的賽段權重），主教練時期全額、其他教練時期算一半；${cs.games} 局。成就加分 +${cs.intl}（執教期間國際賽名次）`}
                          mode="float"
                          align="right"
                        >
                          <span className="flex shrink-0 flex-col items-end tabular-nums">
                            {/* 跟著名單標題列的全球／聯賽切換（使用者 2026-11-26：教練也和選手一樣分）：
                                全球＝教練評分（所有賽段）；聯賽＝只算聯賽賽段（S1／S2／S3）。 */}
                            <span
                              className={`text-xl leading-none font-bold group-data-[scope=league]/roster:hidden ${scoreTone(cs.base)}`}
                            >
                              {cs.base.toFixed(1)}
                            </span>
                            <span
                              className={`hidden text-xl leading-none font-bold group-data-[scope=league]/roster:inline ${cs.league === null ? "text-muted/50" : scoreTone(cs.league)}`}
                            >
                              {cs.league === null ? <Missing /> : cs.league.toFixed(1)}
                            </span>
                            <span className="mt-1 text-[10px] text-muted">
                              {/* 用較早那年的分數時，小字前面標年份（例如 '24）。 */}
                              {cs.year < ratingYear - 1 && (
                                <span className="mr-1">&apos;{String(cs.year).slice(2)}</span>
                              )}
                              {cs.intl > 0 ? (
                                <span className="text-accent">+{Math.round(cs.intl)}</span>
                              ) : (
                                "Rating"
                              )}
                            </span>
                          </span>
                        </Tip>
                      ) : (
                        <Tip label="近五年沒有執教紀錄，沒有教練評分" mode="float" align="right">
                          <span className="flex shrink-0 flex-col items-end tabular-nums">
                            {/* 細線取代粗體「–」（使用者 2026-11-26：改細一點），高度同評分大字。 */}
                            <span className="flex h-5 items-center">
                              <span aria-label="無" className="block h-px w-4 bg-muted/60" />
                            </span>
                            <span className="mt-1 text-[10px] text-muted">Rating</span>
                          </span>
                        </Tip>
                      )}
                    </span>
                    {cc && cc.best.length > 0 && (
                      <span className="mt-2 flex flex-col gap-1 border-t border-border/50 pt-2 text-[11px] text-muted tabular-nums">
                        {cc.best.map((b, i) => (
                          <span key={i} className="flex items-center gap-1.5">
                            <CompetitionMark competition={{ id: b.competitionId }} size={12} />
                            <span className="truncate">
                              {b.year}{" "}
                              {SUPPORTED_COMPETITIONS.find((c) => c.id === b.competitionId)?.code ??
                                b.competitionId.toUpperCase()}
                              {b.split ? ` ${b.split}` : ""}
                            </span>
                            <span
                              className={`ml-auto whitespace-nowrap ${b.place.replace("#", "") === "1" ? "font-semibold text-accent rank-first" : "text-foreground/85"}`}
                            >
                              {b.place.startsWith("#") ? b.place : `#${b.place}`}
                            </span>
                          </span>
                        ))}
                      </span>
                    )}
                  </MaybeLink>
                </li>
              );
            })}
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
        {orMissing(side(s.team1), true)}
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
        {orMissing(side(s.team2), true)}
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
  if (rate === null) return <Missing />;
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
  const side = (v: Rate) => (v.rate === null ? "–" : formatPct(v.rate, 0));
  return (
    // 上下留白與左側雷達圖的頂端標籤、底端標籤切齊（雷達文字約在 160px 方框的 7–154px）。
    <div className="flex h-40 w-full flex-col justify-between py-2 text-[0.6875rem] text-muted">
      <div>
        <p className="mb-1 flex justify-between">
          Last {form.length || 10} Series
          {/* 勝敗之間用短橫線並左右留白（使用者 2026-11-25：數字太擠、破折號太長）。 */}
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            {form.filter((f) => f.result === "W").length}
            <span aria-hidden="true">-</span>
            <span className="sr-only">勝，</span>
            {form.filter((f) => f.result === "L").length}
          </span>
        </p>
        <span className="flex gap-1">
          {Array.from({ length: 10 }, (_, i) => {
            // 由左往右排（左舊右新），不足 10 場時空格留在右側。
            const f = form[i];
            if (!f) return <span key={i} className="flex-1" />;
            const won = f.result === "W";
            const label = `${won ? "Won" : f.result === "L" ? "Lost" : "–"}${f.score ? ` ${f.score[0]}–${f.score[1]}` : ""} vs ${f.opponent?.code ?? "TBD"} · ${formatDateTime(f.series.scheduledAt)}`;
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
                      {f.result ?? <Missing />}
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
            <span className="font-semibold text-foreground">
              {orMissing(side(p.blueSide), true)}
            </span>
          </span>
          <span>
            <span className="font-semibold text-foreground">
              {orMissing(side(p.redSide), true)}
            </span>{" "}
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
              {minutes === null ? <Missing inline /> : `${minutes.toFixed(1)} min`}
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
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Podium size={14} aria-hidden="true" className="shrink-0" />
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
        <StandingsTable
          rows={st.rows}
          highlightTeamId={p.team.id}
          knockout={st.phase === "knockout"}
          competitionId={st.competition.id}
        />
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
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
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
        {value === null ? <Missing /> : formatPct(value)}
      </span>
    </Tip>
  );
}

/** 教練依 Leaguepedia 職稱排序（總教練最前），選手順序不變（ADR-366）。 */
function sortCoaches(roster: RosterEntryView[], teamId: string): RosterEntryView[] {
  const titles = effectiveStaffTitles();
  const rank = (r: RosterEntryView) => coachRank(titles[staffTitleKey(teamId, r.playerId)]);
  const coaches = roster.filter((r) => r.status === "coach").sort((a, b) => rank(a) - rank(b));
  return [...roster.filter((r) => r.status !== "coach"), ...coaches];
}

/** 有選手頁時是連結，沒有時（本站沒有紀錄的過去教練）是一般區塊，外觀相同。 */
function MaybeLink({
  href,
  className,
  children,
}: {
  href: string | null;
  className: string;
  children: React.ReactNode;
}) {
  return href ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}
