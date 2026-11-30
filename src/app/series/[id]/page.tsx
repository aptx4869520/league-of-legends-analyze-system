import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { CollapsingHero } from "@/features/player/collapsing-hero";
import { LiveRefresh } from "@/features/common/live-refresh";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { dataModeLabel } from "@/lib/domain/data-mode";
import { ROLES, type Role, type Team } from "@/lib/domain/esports";
import { formatDateTime } from "@/lib/format";
import { ScheduledFor } from "@/features/schedule/scheduled-for";
import { getScheduleService, type GameDetail } from "@/server/services/esports/schedule-service";
import { getLiveScoreService } from "@/server/services/esports/live-score-service";
import { cancelEmptyGameAction, startNextGameAction } from "./actions";
import { getMatchService, manualStartOpen } from "@/server/services/match/match-service";
import {
  GameRow,
  HeadToHeadSummary,
  LastMeeting,
  RecentForm,
} from "@/features/match/series-overview";
import { SeriesGameJump } from "@/features/match/series-game-jump";
import { PredictionPanel } from "@/features/predict/prediction-panel";
import { getPredictionService } from "@/server/services/predict/prediction-service";
import { formatPct } from "@/features/common/viz";
import { SubTip, Tip } from "@/features/common/tip";
import { getTeamService } from "@/server/services/esports/team-service";
import { ChartLine, Database, Percent } from "@/features/common/icons";
import { findTeamSeed, teamSeeds, type TeamSeed } from "@/server/services/esports/team-seeds";
import { archiveForSeries } from "@/server/services/esports/match-archive-store";
import { readPreGame } from "@/server/services/esports/pregame-odds";
import { refreshArchiveHupu } from "@/server/services/esports/match-archive";
import { ArchiveSection, SeriesTabs, seriesTabOf } from "./archive-sections";
import { SeriesOdds } from "./series-odds";
import { liveCatalog, liveHupuPeople, seriesDraftGames } from "@/app/live/live-data";
import { SeriesDrafts } from "@/features/draft/series-drafts";
import { HupuScoreCard } from "@/features/live/hupu-score-card";
import { MarketTimelineView } from "@/features/live/market-timeline-view";
import { SeriesGameProvider } from "@/features/live/series-game-context";
import { SeriesMarketCard } from "@/features/live/series-market-card";
import { gameWindows, marketTimeline } from "@/lib/live/market-timeline";
import { bpChampions, bpTeams, bpVersion } from "@/server/services/draft/bp-data";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { LogoGlow } from "@/features/common/logo-glow";
import { IdleGlowLayer } from "@/features/common/idle-glow-layer";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamStatsCompare } from "@/features/match/team-stats-compare";
import { SeriesRosters } from "@/features/match/series-rosters";
import { ViewToggle, ViewToggleButton, ViewTogglePane } from "@/features/common/view-toggle";
import {
  SeriesPoolCompare,
  type LanePoolRow,
  type PoolChampionView,
} from "@/features/match/series-pool-compare";
import { splitLanePools, type PoolChampionCount } from "@/lib/draft/lane-pool-compare";
import {
  MATCH_SERVER_DAYS,
  matchServerPool,
  matchServers,
  serverLabel,
} from "@/server/services/soloq/match-server-pool";
import { getDraftPredictor } from "@/server/services/draft/draft-predictor";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { championImageUrl } from "@/lib/catalog/images";
import { ageOn, playerBirthdates } from "@/server/services/esports/player-birthdates";
import { getStatsService } from "@/server/services/stats/stats-service";
import { Missing } from "@/features/common/missing";

export default function SeriesPage(props: PageProps<"/series/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <SeriesDetail {...props} />
    </Suspense>
  );
}

async function SeriesDetail({ params, searchParams }: PageProps<"/series/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const actionError = typeof sp.error === "string" ? sp.error : null;
  const cancellable = getMatchService().cancellableGame(id);
  const detail = getScheduleService().seriesDetail(id, { english: true });
  if (!detail) notFound();
  const { games, updatedAt } = detail;
  // 進行中的比分以 LoL Esports 網站的延遲資料覆蓋（ADR-034），不寫入資料庫。
  const [s] = await getLiveScoreService().overlay([detail.series]);
  const teams = new Map([s.team1, s.team2].filter((t): t is Team => !!t).map((t) => [t.id, t]));
  const prediction =
    s.status !== "completed" && s.team1 && s.team2
      ? getPredictionService().predictSeries(s.id)
      : null;
  // 看板上兩隊 Logo 下方的勝率（樣本不足或隊伍未定不顯示）。
  const seriesProb =
    prediction?.sufficient && s.team1 && s.team2 ? prediction.team1SeriesProbability : null;
  // 種子序（Leaguepedia 參賽名單，data/team-seeds.json），比照 LIVE 看板寫在隊名下方。
  const seedList = teamSeeds(s.competition.id, s.scheduledAt.slice(0, 4));
  const seedOf = (t: Team | null) =>
    t ? findTeamSeed(seedList, { code: t.code, name: t.name }) : null;
  const seed1 = seedOf(s.team1);
  const seed2 = seedOf(s.team2);
  const teamService = getTeamService();
  // 交手與近況只看本場開賽前，避免洩漏本場結果。
  const h2h =
    s.team1 && s.team2 ? teamService.headToHead(s.team1.id, s.team2.id, s.scheduledAt) : null;
  const form1 = s.team1 ? teamService.form(s.team1.id, s.scheduledAt) : [];
  const form2 = s.team2 ? teamService.form(s.team2.id, s.scheduledAt) : [];
  // 雙方先發（使用者 2026-11-10，比照隊伍頁 Roster）：開賽前的名單、今年的出場數與 KDA。
  const roster1 = s.team1 ? teamService.rosterBefore(s.team1.id, s.scheduledAt) : [];
  const roster2 = s.team2 ? teamService.rosterBefore(s.team2.id, s.scheduledAt) : [];
  // 交手紀錄的主數字只算雙方各有 3 名以上本場先發上場的局（ADR-328）。
  const starterIds = (r: typeof roster1) =>
    r.filter((x) => x.status === "starter").map((x) => x.playerId);
  const coreH2H =
    h2h && s.team1 && s.team2 && h2h.meetings.length > 0
      ? teamService.coreHeadToHead(
          s.team1.id,
          s.team2.id,
          starterIds(roster1),
          starterIds(roster2),
          new Set(h2h.meetings.map((m) => m.series.id)),
        )
      : null;
  const birthdates = playerBirthdates();
  const today = new Date().toISOString().slice(0, 10);
  const ageOf = (playerId: string) =>
    birthdates[playerId] ? ageOn(birthdates[playerId], today) : null;
  // 雙方 Pro Stats 對比（使用者 2026-11-10）：同年份所有賽事、算到開賽前一天，避免含本場。
  const statsYear = new Date(s.scheduledAt).getUTCFullYear();
  const statsTo = new Date(Date.parse(s.scheduledAt) - 86_400_000).toISOString().slice(0, 10);
  const teamRows =
    s.team1 && s.team2 ? getStatsService().teamTable({ year: statsYear, to: statsTo }).rows : [];
  const statsRow1 = s.team1 ? teamRows.find((r) => r.teamId === s.team1!.id) : undefined;
  const statsRow2 = s.team2 ? teamRows.find((r) => r.teamId === s.team2!.id) : undefined;
  // 角色池對比兩種範圍（ADR-453、454）：近半年、本賽事（聯賽＋年份）開賽前的選用；本賽事沒有資料就不提供切換。
  // 角色池對比三種範圍（ADR-453、454、456）：本賽事、近半年、比賽伺服器近 14 天單排；沒有資料的範圍不列。
  const poolBefore = Date.parse(s.scheduledAt);
  const poolPredictor = getDraftPredictor();
  const poolEventKey = `${s.competition.id}|${s.scheduledAt.slice(0, 4)}`;
  const servers = matchServers(s.competition, s.scheduledAt);
  const poolViews =
    s.team1 && s.team2
      ? [
          {
            label: `${s.scheduledAt.slice(0, 4)} ${s.competition.code}`,
            note: `${s.scheduledAt.slice(0, 4)} ${s.competition.name} 開賽前的職業賽選用`,
            data: lanePools(
              roster1,
              roster2,
              (p) => poolPredictor.pools([p], poolBefore, Infinity, poolEventKey)[0].champions,
            ),
          },
          {
            label: "Last 6 Months",
            note: "近半年所有職業賽的選用（算到開賽前）",
            data: lanePools(
              roster1,
              roster2,
              (p) => poolPredictor.pools([p], poolBefore, Infinity)[0].champions,
            ),
          },
          {
            label: `${serverLabel(servers)} SoloQ · ${MATCH_SERVER_DAYS}D`,
            note: `比賽伺服器（${serverLabel(servers)}）開賽前 ${MATCH_SERVER_DAYS} 天的單排積分選用，只算本位置、補位不算`,
            data: lanePools(roster1, roster2, (p) =>
              matchServerPool(p.playerId, p.role, servers, poolBefore),
            ),
          },
        ].flatMap((v) => (v.data ? [{ ...v, data: v.data }] : []))
      : [];
  // 各範圍共用欄寬（ADR-458）：獨有欄取三種範圍、左右兩側最多的圖示數，名字欄取最長的選手名。
  const poolLayout = {
    uniqueIcons: Math.max(
      0,
      ...poolViews.flatMap((v) =>
        v.data.rows.flatMap((r) => [r.split.leftOnly.length, r.split.rightOnly.length]),
      ),
    ),
    nameChars: Math.max(
      0,
      ...poolViews.flatMap((v) =>
        v.data.rows.flatMap((r) => [r.left?.handle.length ?? 1, r.right?.handle.length ?? 1]),
      ),
    ),
  };
  // 賽後存檔（ADR-072）：分析、盤口、虎撲分類；沒有存檔時只有總覽。
  const saved = archiveForSeries(s.id);
  const archive = saved ? await refreshArchiveHupu(saved) : null;
  // 分類列的隊伍比對連結（使用者 2026-11-10，ADR-361）：用這場的年份。
  const compareHref =
    s.team1 && s.team2
      ? `/compare/teams?a=${encodeURIComponent(s.team1.id)}&b=${encodeURIComponent(s.team2.id)}&y=${s.scheduledAt.slice(0, 4)}`
      : null;
  const hasDrafts =
    !!archive ||
    games.some((g) => g.teamStats.length > 0 || g.participants.some((p) => p.championId));
  const wanted = seriesTabOf(sp.tab);
  const tab = wanted === "bp" ? (hasDrafts ? "bp" : "overview") : archive ? wanted : "overview";
  // BP 分頁的資料只在打開時準備。
  const bpData =
    tab === "bp"
      ? await (async () => {
          const version = bpVersion();
          if (!version) return null;
          const { champions } = await liveCatalog();
          const code = (id: string | null) => (id ? (teams.get(id)?.code ?? null) : null);
          return {
            champions: bpChampions(version),
            teams: bpTeams(),
            games: seriesDraftGames(
              games,
              archive?.games ?? {},
              code,
              champions,
              Object.fromEntries(
                (archive?.summaries ?? [])
                  .filter((g) => g.winner)
                  .map((g) => [g.number, g.winner!]),
              ),
            ),
          };
        })()
      : null;
  // 盤口各時間點由價格歷史回推（右欄與 Odds 分類共用）。
  const marketWindows = archive ? gameWindows(archive.games) : [];
  const marketHistory = archive?.market?.history ?? [];
  const marketScheduledMs = archive ? Date.parse(archive.item.startTime) : 0;
  const marketPoints = marketTimeline(marketHistory, marketScheduledMs, marketWindows);
  const hupuLast = archive
    ? archive.games[
        Object.keys(archive.games)
          .map(Number)
          .sort((a, b) => a - b)
          .at(-1) ?? ""
      ]
    : null;

  // 精簡列的局數：總覽列出已開打的局，BP 列出有資料的局。
  const jumpGames =
    tab === "bp"
      ? (bpData?.games.map((g) => g.number) ?? [])
      : games.filter((g) => g.status !== "scheduled").map((g) => g.ordinal);

  return (
    <SeriesGameProvider>
      <PageShell
        right={
          <>
            {prediction && s.team1 && s.team2 && (
              <Panel label="Win Probability" sub="勝率估計" id="prediction-heading" icon={Percent}>
                <PredictionPanel
                  prediction={prediction}
                  context={getPredictionService().context(s.id)}
                  team1={s.team1.code}
                  team2={s.team2.code}
                  marks={{ team1: s.team1, team2: s.team2 }}
                />
              </Panel>
            )}
            {/* 市場賠率（同 LIVE 頁，使用者 2026-11-10，ADR-358）：外部來源慢時先顯示頁面，賠率晚一點補上。 */}
            <Suspense fallback={null}>
              <SeriesOdds seriesId={s.id} team1Code={s.team1?.code ?? null} />
            </Suspense>
            <Panel label="Sources" sub="資料來源" id="provenance-heading" icon={Database}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted">Mode</dt>
                <dd>{dataModeLabel(s.dataMode, s.status)}</dd>
                {s.live && (
                  <>
                    <dt className="text-muted">Score</dt>
                    <dd>LoL Esports site</dd>
                  </>
                )}
                <dt className="text-muted">Updated</dt>
                <dd className="tabular-nums">{formatDateTime(s.live?.fetchedAt ?? updatedAt)}</dd>
                <dt className="text-muted">Delay</dt>
                <dd>{s.live ? "~2 min" : "Unknown"}</dd>
              </dl>
              {s.dataMode === "simulated" && (
                <p className="mt-3 text-xs text-muted">此為模擬資料，不代表真實比賽。</p>
              )}
            </Panel>
            {/* 盤口顯示賽前的時間點（跟著 BP 的局數，使用者 2026-11-06）；沒有盤口資料時卡片不顯示。 */}
            {archive && (
              <SeriesMarketCard
                item={{ ...archive.item, localSeriesId: archive.localSeriesId }}
                market={archive.market}
                kalshi={archive.kalshi}
                bookmaker={archive.bookmaker}
                bilibili={archive.bilibili}
                points={marketPoints}
                preGame={readPreGame(archive.eventId)?.games}
              />
            )}
            {archive?.hupu && (
              <HupuScoreCard
                item={{ ...archive.item, localSeriesId: archive.localSeriesId }}
                scores={archive.hupu}
                people={liveHupuPeople(games, hupuLast?.players ?? [])}
              />
            )}
          </>
        }
      >
        {s.live && s.status === "in_progress" && <LiveRefresh />}
        {/* 比照選手頁（使用者 2026-11-06）：一往下捲，看板與分類列收成導覽列下方的精簡列。 */}
        <CollapsingHero
          edges
          compact={
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-x-3">
              {/* 三區都待在展開時的位置（使用者 2026-11-06）：分頁在左、比分置中、狀態在右。 */}
              <SeriesTabs
                seriesId={s.id}
                active={tab}
                archive={archive}
                hasDrafts={hasDrafts}
                compareHref={compareHref}
                className=""
              />
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <TeamMark team={s.team1} size={20} />
                <span className="truncate">{s.team1?.code ?? "TBD"}</span>
                <span className="px-1 font-bold whitespace-nowrap tabular-nums">
                  {s.team1Score ?? <Missing inline />} <span className="text-muted">:</span>{" "}
                  {s.team2Score ?? <Missing inline />}
                </span>
                <span className="truncate">{s.team2?.code ?? "TBD"}</span>
                <TeamMark team={s.team2} size={20} />
              </span>
              <span className="flex w-full min-w-0 items-center justify-end gap-3 sm:w-auto">
                {(tab === "overview" || tab === "bp") && (
                  <SeriesGameJump numbers={jumpGames} tab={tab} />
                )}
                <StatusBadge status={s.status} dataMode={s.dataMode} />
              </span>
            </div>
          }
          hero={
            <>
              <Link
                href="/"
                className="flex h-9 w-fit items-center text-sm text-muted hover:text-foreground"
              >
                ← Schedule
              </Link>
              {/* 比照 LIVE 看板的黑色基底（使用者 2026-11-10，ADR-314）：平常黑，每隔一段時間兩隊 Logo 主色緩慢亮起再暗下。 */}
              <header className="group relative isolate mt-2 overflow-hidden rounded-xl bg-surface p-5">
                <IdleGlowLayer>
                  <LogoGlow
                    src={s.team1 ? teamLogoSrc(s.team1.id) : null}
                    at="0% 75%"
                    strength={45}
                    reach={60}
                    tone="dark"
                    dim="opacity-100"
                    bright=""
                  />
                  <LogoGlow
                    src={s.team2 ? teamLogoSrc(s.team2.id) : null}
                    at="100% 75%"
                    strength={45}
                    reach={60}
                    tone="dark"
                    dim="opacity-100"
                    bright=""
                  />
                </IdleGlowLayer>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                  <span className="flex min-w-0 items-center gap-2">
                    <CompetitionMark
                      competition={s.event?.logoId ? { id: s.event.logoId } : s.competition}
                      size={20}
                    />
                    <span className="text-foreground/80">
                      {s.event?.name ?? s.competition.code}
                    </span>
                    {s.stage && <span className="truncate">{s.stage}</span>}
                    <span className="shrink-0 text-muted/70">Bo{s.bestOf}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="tabular-nums">{formatDateTime(s.scheduledAt)}</span>
                    <StatusBadge status={s.status} dataMode={s.dataMode} />
                  </span>
                </div>
                {/* 比照 LIVE 看板（使用者 2026-11-10，ADR-315）：隊名下方寫種子序；勝率另起一列、與隊伍空開，
                  中間用預測圖示（說明懸停），領先方白色、落後方灰。 */}
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
                  <TeamColumn team={s.team1} seed={seed1} />
                  <div className="text-center">
                    {/* 即將開打：中間上方標示開賽時間（使用者 2026-11-10）。 */}
                    {s.status === "scheduled" && (
                      <ScheduledFor at={s.scheduledAt} className="mb-3" />
                    )}
                    {s.team1Score === null && s.team2Score === null ? (
                      <p className="text-sm font-semibold text-muted/70">VS</p>
                    ) : (
                      <p className="text-4xl font-bold tabular-nums">
                        {s.team1Score ?? <Missing inline />} <span className="text-muted">:</span>{" "}
                        {s.team2Score ?? <Missing inline />}
                      </p>
                    )}
                    {s.live?.currentGame && (
                      <p className="mt-1 text-xs text-win">Game {s.live.currentGame} · Live</p>
                    )}
                  </div>
                  <TeamColumn team={s.team2} seed={seed2} />
                  {seriesProb !== null && (
                    <div className="col-span-3 mt-2 grid grid-cols-subgrid items-center justify-items-center pt-3 pb-1">
                      <WinProb value={seriesProb} lead={seriesProb >= 0.5} />
                      <Tip
                        label="模型估計的系列賽勝率（Elo，只用賽前資料），非預言；詳見右欄說明與比分分布。"
                        mode="float"
                      >
                        <ChartLine size={20} aria-hidden="true" className="text-muted" />
                      </Tip>
                      <WinProb value={1 - seriesProb} lead={seriesProb < 0.5} />
                    </div>
                  )}
                </div>
              </header>

              <SeriesTabs
                seriesId={s.id}
                active={tab}
                archive={archive}
                hasDrafts={hasDrafts}
                compareHref={compareHref}
              />
            </>
          }
        />
        {bpData && (
          <SeriesDrafts
            eventId={archive?.eventId ?? null}
            games={bpData.games}
            bestOf={s.bestOf ?? archive?.item.bestOf ?? null}
            champions={bpData.champions}
            teams={bpData.teams}
            competitionLogo={competitionLogoSrc(s.competition.id)}
            competitionId={s.competition.id}
          />
        )}
        {archive && tab === "market" && (
          <MarketTimelineView
            item={{ ...archive.item, localSeriesId: archive.localSeriesId }}
            history={marketHistory}
            windows={marketWindows}
            points={marketPoints}
            scheduledMs={marketScheduledMs}
            kalshi={archive.kalshi}
            bookmaker={archive.bookmaker}
            bilibili={archive.bilibili}
          />
        )}
        {archive && tab === "analysis" && (
          <ArchiveSection
            archive={archive}
            localGames={games}
            local={{ team1: s.team1, team2: s.team2 }}
          />
        )}
        {tab === "overview" && (
          <>
            {h2h && s.team1 && s.team2 && (
              <section aria-labelledby="h2h-heading" className="mt-6">
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2
                    id="h2h-heading"
                    className="section-label flex flex-auto items-center gap-1.5 text-sm text-muted"
                  >
                    Head to Head<span className="section-sub">本場之前</span>
                  </h2>
                  <LastMeeting h2h={h2h} />
                </div>
                <HeadToHeadSummary h2h={h2h} team1={s.team1} team2={s.team2} core={coreH2H} />
              </section>
            )}

            {s.team1 && s.team2 && (roster1.length > 0 || roster2.length > 0) && (
              <section aria-labelledby="rosters-heading" className="mt-8">
                <h2
                  id="rosters-heading"
                  className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
                >
                  Rosters<span className="section-sub">先發名單</span>
                </h2>
                <SeriesRosters
                  team1={s.team1}
                  team2={s.team2}
                  roster1={roster1}
                  roster2={roster2}
                  ageOf={ageOf}
                />
              </section>
            )}

            {s.team1 && s.team2 && (form1.length > 0 || form2.length > 0) && (
              <section aria-labelledby="form-heading" className="mt-8">
                {/* 副標與下方空間加大（使用者 2026-11-10，ADR-314）。 */}
                <h2
                  id="form-heading"
                  className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
                >
                  Recent Form<span className="section-sub">本場之前</span>
                </h2>
                <RecentForm team1={s.team1} team2={s.team2} form1={form1} form2={form2} />
              </section>
            )}

            {s.team1 && s.team2 && statsRow1 && statsRow2 && (
              <section aria-labelledby="team-stats-heading" className="mt-10">
                <h2
                  id="team-stats-heading"
                  className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
                >
                  Team Stats<span className="section-sub">本場之前</span>
                </h2>
                <TeamStatsCompare
                  team1={s.team1}
                  team2={s.team2}
                  row1={statsRow1}
                  row2={statsRow2}
                  scopeLabel={`${statsYear} All Events`}
                  compareHref={`/compare/teams?a=${s.team1.id}&b=${s.team2.id}&y=${statsYear}`}
                />
              </section>
            )}

            {/* 誤按開始、還沒記錄任何事件：可以放棄這一局，系列賽改回未開打（使用者 2026-11-10，ADR-306）。 */}
            {cancellable && (
              <form
                action={cancelEmptyGameAction}
                className="mt-6 flex flex-wrap items-center gap-3 rounded-xl bg-surface p-4 text-sm"
              >
                <input type="hidden" name="seriesId" value={s.id} />
                <span className="text-muted">
                  Game {cancellable.ordinal} 已開始手動記錄，但還沒有任何事件。
                </span>
                <button type="submit" className="hover-glow h-9 rounded-md px-4 text-muted">
                  放棄 Game {cancellable.ordinal}
                </button>
              </form>
            )}
            {canStartNextGame(s, games) && s.team1 && s.team2 && (
              <form
                action={startNextGameAction}
                className="mt-6 flex flex-wrap items-end gap-3 rounded-xl bg-surface p-4 text-sm"
              >
                <input type="hidden" name="seriesId" value={s.id} />
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Game {games.length + 1} · Blue</span>
                  <select
                    name="blueTeamId"
                    className="h-9 rounded-md border border-border bg-background px-2"
                  >
                    <option value={s.team1.id}>{s.team1.code}</option>
                    <option value={s.team2.id}>{s.team2.code}</option>
                  </select>
                </label>
                <button type="submit" className="glow-on h-9 rounded-md px-4">
                  Start Game {games.length + 1}（手動記錄）
                </button>
              </form>
            )}
            {actionError && (
              <p role="alert" className="mt-3 text-sm text-loss">
                {actionError}
              </p>
            )}

            {s.team1 && s.team2 && poolViews.length > 0 && (
              <section aria-labelledby="pools-heading" className="mt-10">
                <h2
                  id="pools-heading"
                  className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
                >
                  Champion Pools
                  <SubTip label="雙方本場先發、同一路兩人用過的英雄，算到開賽前。左右兩欄是只有這位會的，中間是兩人都用過的；依場數排序，最常用的貼近選手名字。懸停英雄看兩人的場數與勝場，點擊進英雄頁。">
                    角色池對比
                  </SubTip>
                </h2>
                {/* 範圍切換放在 Shared 欄正上方（使用者 2026-11-14，ADR-456）：依序輪流切換，字樣跟著內容一起進場。 */}
                <ViewToggle storageKey="series-pool-scope-v3" count={poolViews.length}>
                  {poolViews.map((v, i) => (
                    <ViewTogglePane key={v.label} index={i} spread>
                      <SeriesPoolCompare
                        team1={s.team1!}
                        team2={s.team2!}
                        rows={v.data.rows}
                        champions={v.data.champions}
                        layout={poolLayout}
                        caption={
                          poolViews.length > 1 ? (
                            <Tip
                              mode="float"
                              label={`${v.note}。點擊切換到 ${poolViews[(i + 1) % poolViews.length].label}。`}
                            >
                              <ViewToggleButton
                                label={
                                  <span className="text-xs font-medium tracking-[0.14em] whitespace-nowrap text-foreground/80 uppercase">
                                    {v.label}
                                  </span>
                                }
                                names={poolViews.map((x) => x.label)}
                                className="px-2 py-0.5"
                              />
                            </Tip>
                          ) : (
                            <Tip mode="float" label={v.note}>
                              <span className="text-xs font-medium tracking-[0.14em] whitespace-nowrap text-muted uppercase">
                                {v.label}
                              </span>
                            </Tip>
                          )
                        }
                      />
                    </ViewTogglePane>
                  ))}
                </ViewToggle>
              </section>
            )}

            <section aria-labelledby="games-heading" className="mt-8">
              <h2
                id="games-heading"
                className="section-label mb-1 flex items-center gap-1.5 text-sm text-muted"
              >
                Games<span className="section-sub">各局</span>
              </h2>
              {games.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">Not started</p>
              ) : (
                <ol>
                  {games.map((g) => (
                    <GameRow key={g.id} game={g} teams={teams} />
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </PageShell>
    </SeriesGameProvider>
  );
}

/** 看板上 Logo 下方的系列賽勝率（白色，使用者 2026-11-10）。 */
/** 看板上的系列賽勝率：領先方白色、落後方灰（比照 LIVE 看板）。 */
function WinProb({ value, lead }: { value: number; lead: boolean }) {
  return (
    <span
      className={`text-center text-2xl font-bold tabular-nums ${lead ? "text-foreground" : "text-muted"}`}
    >
      {formatPct(value, 0)}
    </span>
  );
}

/** 一隊：Logo、隊名，下方種子序（比照 LIVE 看板）。 */
function TeamColumn({ team, seed }: { team: Team | null; seed: TeamSeed | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2">
      <TeamHeader team={team} />
      {seed && (
        <Tip label="賽區種子序（Leaguepedia 參賽名單）" mode="float">
          <span className="text-xs text-muted tabular-nums">
            {seed.league} #{seed.seed}
          </span>
        </Tip>
      )}
    </div>
  );
}

function TeamHeader({ team }: { team: Team | null }) {
  const className = "flex min-w-0 flex-col items-center gap-2 text-center";
  const body = (
    <>
      <TeamMark team={team} size={64} lit />
      <p className="max-w-full truncate text-lg font-semibold">{team?.name ?? "TBD"}</p>
    </>
  );
  return team ? (
    <Link href={`/teams/${team.id}`} className={`${className} hover:opacity-80`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function canStartNextGame(
  s: { status: string; bestOf: number; scheduledAt: string },
  games: GameDetail[],
): boolean {
  return (
    // 第一局要到預定開賽前 30 分鐘才顯示（ADR-306），避免還沒打就被標成 LIVE。
    (games.length > 0 || manualStartOpen(s.scheduledAt, new Date())) &&
    s.status !== "completed" &&
    s.status !== "cancelled" &&
    games.length < s.bestOf &&
    games.every((g) => g.status === "completed")
  );
}

/**
 * 角色池對比的資料（使用者 2026-11-14）：每一路取出場最多的先發，算到開賽前近半年的完整英雄池，
 * 再分成左邊獨有、兩邊都會、右邊獨有。雙方都沒有資料時回傳 null，整塊不顯示。
 */
function lanePools(
  roster1: ReadonlyArray<{
    playerId: string;
    role: string;
    status: string;
    games: number;
    player: { handle: string };
  }>,
  roster2: ReadonlyArray<{
    playerId: string;
    role: string;
    status: string;
    games: number;
    player: { handle: string };
  }>,
  /** 一位選手的英雄場數（不同範圍：本賽事、近半年、比賽伺服器單排）。 */
  poolOf: (p: { playerId: string; handle: string; role: Role }) => PoolChampionCount[],
): { rows: LanePoolRow[]; champions: Map<string, PoolChampionView> } | null {
  const starters = (roster: typeof roster1) => {
    const best = new Map<Role, { playerId: string; handle: string; role: Role; games: number }>();
    for (const r of roster) {
      if (r.status !== "starter" || !(ROLES as readonly string[]).includes(r.role)) continue;
      const cur = best.get(r.role as Role);
      if (!cur || r.games > cur.games)
        best.set(r.role as Role, {
          playerId: r.playerId,
          handle: r.player.handle,
          role: r.role as Role,
          games: r.games,
        });
    }
    return best;
  };
  const left = starters(roster1);
  const right = starters(roster2);
  const pool = (p: { playerId: string; handle: string; role: Role } | undefined) =>
    p ? poolOf(p) : [];
  const rows: LanePoolRow[] = ROLES.flatMap((role) => {
    const l = left.get(role);
    const r = right.get(role);
    if (!l && !r) return [];
    return [
      {
        role,
        left: l ? { handle: l.handle } : null,
        right: r ? { handle: r.handle } : null,
        split: splitLanePools(pool(l), pool(r)),
      },
    ];
  });
  const ids = new Set(
    rows.flatMap((r) => [
      ...r.split.leftOnly.map((c) => c.championId),
      ...r.split.shared.map((c) => c.championId),
      ...r.split.rightOnly.map((c) => c.championId),
    ]),
  );
  if (ids.size === 0) return null;
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  if (!version) return null;
  const champions = new Map<string, PoolChampionView>();
  for (const c of catalog.champions(version))
    if (ids.has(c.id))
      champions.set(c.id, {
        slug: c.slug,
        name: c.name,
        src: championImageUrl(version, c.image),
        version,
      });
  return { rows, champions };
}
