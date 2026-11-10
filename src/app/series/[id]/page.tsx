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
import type { Team } from "@/lib/domain/esports";
import { formatDateTime } from "@/lib/format";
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
import { formatPct, SplitBar, probabilityTone } from "@/features/common/viz";
import { getTeamService } from "@/server/services/esports/team-service";
import { Database, Percent } from "@/features/common/icons";
import { archiveForSeries } from "@/server/services/esports/match-archive-store";
import { readPreGame } from "@/server/services/esports/pregame-odds";
import { refreshArchiveHupu } from "@/server/services/esports/match-archive";
import { ArchiveSection, SeriesTabs, seriesTabOf } from "./archive-sections";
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
import { CompetitionMark } from "@/features/schedule/competition-mark";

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
  const teamService = getTeamService();
  // 交手與近況只看本場開賽前，避免洩漏本場結果。
  const h2h =
    s.team1 && s.team2 ? teamService.headToHead(s.team1.id, s.team2.id, s.scheduledAt) : null;
  const form1 = s.team1 ? teamService.form(s.team1.id, s.scheduledAt) : [];
  const form2 = s.team2 ? teamService.form(s.team2.id, s.scheduledAt) : [];
  // 賽後存檔（ADR-072）：分析、盤口、虎撲分類；沒有存檔時只有總覽。
  const saved = archiveForSeries(s.id);
  const archive = saved ? await refreshArchiveHupu(saved) : null;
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
                />
              </Panel>
            )}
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
                className=""
              />
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <TeamMark team={s.team1} size={20} />
                <span className="truncate">{s.team1?.code ?? "TBD"}</span>
                <span className="px-1 font-bold whitespace-nowrap tabular-nums">
                  {s.team1Score ?? "–"} <span className="text-muted">:</span> {s.team2Score ?? "–"}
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
              {/* 比照下一場卡片（使用者 2026-11-06）：兩隊 Logo 主色混黑後由左右兩側暈開，平常暗、滑鼠移上變亮。 */}
              <header className="group relative isolate mt-2 overflow-hidden rounded-xl bg-surface p-5">
                <LogoGlow
                  src={s.team1 ? teamLogoSrc(s.team1.id) : null}
                  at="0% 75%"
                  strength={45}
                  reach={60}
                  tone="dark"
                  dim="opacity-60"
                  className="-z-10"
                />
                <LogoGlow
                  src={s.team2 ? teamLogoSrc(s.team2.id) : null}
                  at="100% 75%"
                  strength={45}
                  reach={60}
                  tone="dark"
                  dim="opacity-60"
                  className="-z-10"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                  <span className="flex min-w-0 items-center gap-2">
                    <CompetitionMark competition={s.competition} size={20} />
                    <span className="text-foreground/80">{s.competition.code}</span>
                    {s.stage && <span className="truncate">{s.stage}</span>}
                    <span className="shrink-0 text-muted/70">Bo{s.bestOf}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="tabular-nums">{formatDateTime(s.scheduledAt)}</span>
                    <StatusBadge status={s.status} dataMode={s.dataMode} />
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
                  <TeamHeader team={s.team1} />
                  <div className="text-center">
                    {s.team1Score === null && s.team2Score === null ? (
                      <p className="text-sm font-semibold text-muted/70">VS</p>
                    ) : (
                      <p className="text-4xl font-bold tabular-nums">
                        {s.team1Score ?? "–"} <span className="text-muted">:</span>{" "}
                        {s.team2Score ?? "–"}
                      </p>
                    )}
                    {s.live?.currentGame && (
                      <p className="mt-1 text-xs text-win">Game {s.live.currentGame} · Live</p>
                    )}
                  </div>
                  <TeamHeader team={s.team2} />
                </div>
                {prediction?.sufficient && s.team1 && s.team2 && (
                  <div className="mt-5 border-t border-border pt-4">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                      <p
                        className={`text-3xl font-bold tabular-nums ${probabilityTone(prediction.team1SeriesProbability)}`}
                      >
                        {formatPct(prediction.team1SeriesProbability, 0)}
                      </p>
                      <p className="text-center text-xs text-muted">模型估計勝率</p>
                      <p
                        className={`text-right text-3xl font-bold tabular-nums ${probabilityTone(1 - prediction.team1SeriesProbability)}`}
                      >
                        {formatPct(1 - prediction.team1SeriesProbability, 0)}
                      </p>
                    </div>
                    <div className="mt-2">
                      <SplitBar
                        left={prediction.team1SeriesProbability}
                        right={1 - prediction.team1SeriesProbability}
                        leftClass="bg-blue-side"
                        rightClass="bg-red-side"
                      />
                    </div>
                    <p className="mt-2 text-center text-xs text-muted">
                      非預言，詳見右欄說明與比分分布。
                    </p>
                  </div>
                )}
              </header>

              <SeriesTabs seriesId={s.id} active={tab} archive={archive} hasDrafts={hasDrafts} />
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
                <HeadToHeadSummary h2h={h2h} team1={s.team1} team2={s.team2} />
              </section>
            )}

            {s.team1 && s.team2 && (form1.length > 0 || form2.length > 0) && (
              <section aria-labelledby="form-heading" className="mt-8">
                <h2
                  id="form-heading"
                  className="section-label mb-3 flex items-center gap-1.5 text-sm text-muted"
                >
                  Recent Form<span className="section-sub">本場之前</span>
                </h2>
                <RecentForm team1={s.team1} team2={s.team2} form1={form1} form2={form2} />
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

            <section aria-labelledby="games-heading" className="mt-8">
              <h2
                id="games-heading"
                className="section-label mb-1 flex items-center gap-1.5 text-sm text-muted"
              >
                Games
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
