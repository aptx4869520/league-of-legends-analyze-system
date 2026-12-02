import { getStatsService } from "@/server/services/stats/stats-service";
import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { ScheduledFor } from "@/features/schedule/scheduled-for";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  Database,
  Radio,
  CircleCheck,
  CalendarDays,
  CalendarClock,
  ChartLine,
} from "@/features/common/icons";
import { LiveRefresh } from "@/features/common/live-refresh";
import { NoteTip } from "@/features/common/tip";
import { formatPct } from "@/features/common/viz";
import { Presence, PresenceList } from "@/features/common/presence";
import { LiveBadge } from "@/features/live/live-badge";
import { LiveGamePanel } from "@/features/live/live-game-panel";
import { HupuScoreCard } from "@/features/live/hupu-score-card";
import { PredictionCard } from "@/features/live/prediction-card";
import { SeriesGameProvider } from "@/features/live/series-game-context";
import { SeriesMarketCard } from "@/features/live/series-market-card";
import { gameWindows, marketTimeline } from "@/lib/live/market-timeline";
import { ScheduleToggle } from "@/features/live/schedule-toggle";
import { COMPS_SLOT_ID } from "@/features/draft/comps-slot";
import { HeroGlowLayer } from "@/features/live/hero-glow-layer";
import { SeriesKills } from "@/features/live/series-kills";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { Tip } from "@/features/common/tip";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { LogoGlow } from "@/features/common/logo-glow";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { archiveInBackground } from "@/server/services/esports/match-archive";
import { capturePreGameInBackground, readPreGame } from "@/server/services/esports/pregame-odds";
import { bpChampions, bpPlayedPatch, bpTeams } from "@/server/services/draft/bp-data";
import {
  liveCatalog,
  liveDraftFinal,
  liveDraftFor,
  liveHupuPeople,
  liveLocalLogos,
  liveTeamHrefs,
  postGameExtras,
} from "./live-data";
import { formatDateTime } from "@/lib/format";
import { httpsImage, type LiveScheduleItem } from "@/lib/live/live-game";
import {
  competitionIdForLeague,
  getLiveGameService,
  type LiveGameSummary,
} from "@/server/services/esports/live-game-service";
import {
  getMarketService,
  marketFallback,
  marketSlugFor,
} from "@/server/services/predict/market-service";
import { readArchive } from "@/server/services/esports/match-archive-store";
import { getBilibiliGuessService } from "@/server/services/predict/bilibili-guess-service";
import { getKalshiService } from "@/server/services/predict/kalshi-service";
import { getBookmakerOddsService } from "@/server/services/predict/bookmaker-odds-service";
import { getHupuScoreService } from "@/server/services/predict/hupu-score-service";
import { getPredictionService } from "@/server/services/predict/prediction-service";
import { getScheduleService } from "@/server/services/esports/schedule-service";
import { OffSeason } from "@/features/live/off-season";
import { offSeasonData } from "@/server/services/esports/off-season";
import { findTeamSeed, teamSeeds, type TeamSeed } from "@/server/services/esports/team-seeds";

export const metadata: Metadata = { title: "即時 · Wardlight" };

export default function LivePage(props: PageProps<"/live">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <h1 className="sr-only">即時</h1>
          <PageSkeleton />
        </PageShell>
      }
    >
      <LiveContent {...props} />
    </Suspense>
  );
}

const INITIAL_GAME_WAIT_MS = 1_500;
// Polymarket 市場清單第一次讀取較慢（之後快取 60 秒），多等一點。
const MARKET_WAIT_MS = 4_000;
const SOON_MS = 60 * 60_000;

/**
 * 沒有比賽時的整頁空狀態（ADR-308）：英文主標＋淡色中文副標，置中在畫面中間。
 * 來源連不上時改說明連不上，不和「真的沒比賽」混在一起（AGENTS 第 10 條）。
 */
function NoMatches({ unavailable }: { unavailable: boolean }) {
  return (
    <PageShell className="live-shell">
      <h1 className="sr-only">即時</h1>
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <p className="text-3xl font-semibold tracking-tight text-foreground/85 sm:text-4xl">
          {unavailable ? "Schedule Unavailable" : "No Matches Scheduled"}
        </p>
        <p className="text-sm text-muted">
          {unavailable
            ? "LoL Esports 網站暫時無法取得，稍後重新整理"
            : "前 3 天到後 10 天沒有支援賽事的比賽"}
        </p>
      </div>
    </PageShell>
  );
}

/** 進行中，或一小時內開賽（含已過開賽時間但來源仍標示未開始）的比賽要定期更新頁面。 */
function refreshes(item: LiveScheduleItem) {
  if (item.state === "inProgress") return true;
  return item.state === "unstarted" && Date.parse(item.startTime) - Date.now() < SOON_MS;
}

const GROUPS = [
  { state: "inProgress", label: "Live", icon: Radio },
  { state: "unstarted", label: "Upcoming", icon: CalendarClock },
  { state: "completed", label: "Recent", icon: CircleCheck },
] as const;

async function LiveContent({ searchParams }: PageProps<"/live">) {
  await connection();
  const sp = await searchParams;
  const service = getLiveGameService();
  const schedule = await service.schedule();
  const items = schedule?.items ?? [];
  const byState = (s: LiveScheduleItem["state"]) => {
    const list = items.filter((i) => i.state === s);
    return s === "completed" ? list.reverse() : list;
  };
  const selected =
    items.find((i) => i.eventId === sp.match) ??
    byState("inProgress")[0] ??
    byState("unstarted")[0] ??
    byState("completed")[0] ??
    null;
  // 沒有可看的比賽：側欄、資料模式標示都收起，畫面中央只留一句大字（使用者 2026-11-10，ADR-308）。
  if (!selected) {
    if (!schedule) return <NoMatches unavailable />;
    // 沒有比賽（使用者 2026-11-25 選 B＋A）：下一場倒數或 Off-season，加上最近結束的比賽與轉會動態。
    return (
      <PageShell className="live-shell">
        <OffSeason {...offSeasonData()} />
      </PageShell>
    );
  }
  // 第一次查看某局要補齊經濟走勢（數十次請求），不讓整頁等它：逾時就交給面板在瀏覽器端載入。
  // 單局資料、英雄目錄、盤口、各局摘要彼此無關，同時開始、最後一起等（LIVE 提速，使用者 2026-11-09）：
  // 原本依序等待，最差要加總約 7 秒，現在取最慢的一項（約 4 秒）。
  const gamePromise = selected
    ? Promise.race([
        service.game(selected.eventId, null, { stale: true }).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), INITIAL_GAME_WAIT_MS)),
      ])
    : Promise.resolve(null);
  const catalogPromise = liveCatalog();
  // 賽程列的光暈要取色，只能用本機 Logo（外部圖片瀏覽器不讓讀像素）；BP 區也用同一份，不多查一次。
  const activeTeamList = bpTeams();
  const scheduleLogos = Object.fromEntries(
    activeTeamList.flatMap((t) => (t.logo ? [[t.code.toLowerCase(), t.logo] as const] : [])),
  );
  // 有打完的局就在背景存檔（ADR-072），比賽結束後系列賽頁仍能看到這些資料。
  if (selected) archiveInBackground(selected);
  // 開賽前與局與局之間記下三個盤口來源的「下一局賽前」快照（ADR-280）。
  if (selected) capturePreGameInBackground(selected);
  const detail = selected?.localSeriesId
    ? getScheduleService().seriesDetail(selected.localSeriesId)
    : null;
  const local = detail?.series ?? null;
  const teamHrefs = liveTeamHrefs(selected, local);
  const extras = postGameExtras(detail?.games ?? []);
  // 賽前勝率只用開賽前的對局計算，已結束的系列賽也顯示當時的預測。
  const prediction = local ? getPredictionService().predictSeries(local.id) : null;
  // 賽前勝率依 lolesports 的隊伍順序排列（本機 team1 可能是對方）。
  const odds: [number, number] | null =
    prediction?.sufficient && local && selected
      ? (() => {
          const p1 = prediction.team1SeriesProbability;
          const firstIsTeam1 =
            local.team1?.code?.toLowerCase() === selected.teams[0].code.toLowerCase();
          return firstIsTeam1 ? [p1, 1 - p1] : [1 - p1, p1];
        })()
      : null;
  const marketSlug = selected ? marketSlugFor([selected.eventId, selected.localSeriesId]) : null;
  // 市場勝率（Polymarket）與 B 站預測：預設關閉，使用者在 .env.local 設 MARKET_ODDS=on 才會連線；兩者並行取得。
  const marketsPromise = Promise.all([
    selected && selected.state !== "completed"
      ? Promise.race([
          getMarketService()
            .forLiveEvent({
              slug: marketSlug,
              startTime: selected.startTime,
              teams: selected.teams,
            })
            .catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), MARKET_WAIT_MS)),
        ])
      : null,
    // Kalshi 結算後市場消失，快照保留最後價格，所以已結束的比賽也顯示。
    selected
      ? Promise.race([
          getKalshiService()
            .forLiveEvent({ startTime: selected.startTime, teams: selected.teams })
            .catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), MARKET_WAIT_MS)),
        ])
      : null,
    // Pinnacle 賠率（OddsPapi，需 ODDSPAPI_KEY；每月額度有限，服務端控管請求次數）。
    selected
      ? Promise.race([
          getBookmakerOddsService()
            .forLiveEvent({ startTime: selected.startTime, teams: selected.teams })
            .catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), MARKET_WAIT_MS)),
        ])
      : null,
    // B 站開賽後預測截止，快照仍保留截止前賠率，所以已結束的比賽也顯示。
    selected
      ? Promise.race([
          getBilibiliGuessService()
            .forLiveEvent({ startTime: selected.startTime, teams: selected.teams })
            .catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), MARKET_WAIT_MS)),
        ])
      : null,
    // 虎撲評分在開賽後才有節點；第一次要往前補近期比賽，逾時就下次重新整理再顯示。
    selected
      ? Promise.race([
          getHupuScoreService()
            .forLiveEvent({ startTime: selected.startTime, teams: selected.teams })
            .catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), MARKET_WAIT_MS)),
        ])
      : null,
  ]);
  // 種子序（Leaguepedia 匯入時寫入 data/team-seeds.json），依 lolesports 隊伍順序。
  const seedList =
    selected && competitionIdForLeague(selected.leagueSlug)
      ? teamSeeds(competitionIdForLeague(selected.leagueSlug)!, selected.startTime.slice(0, 4))
      : [];
  const seeds = selected ? selected.teams.map((t) => findTeamSeed(seedList, t)) : [];
  const summariesPromise = selected
    ? Promise.race([
        service.gameSummaries(selected.eventId, { stale: true }).catch(() => []),
        new Promise<LiveGameSummary[]>((r) => setTimeout(() => r([]), INITIAL_GAME_WAIT_MS)),
      ])
    : Promise.resolve([] as LiveGameSummary[]);
  const [
    game,
    { version, champions, runes, spells },
    [liveMarket, kalshi, bookmaker, bilibili, hupu],
    summaries,
  ] = await Promise.all([gamePromise, catalogPromise, marketsPromise, summariesPromise]);
  // 結算後 Polymarket 從進行中清單消失（已結束的比賽也不再查詢），改用比賽存檔的最後一筆，不讓這一列消失（ADR-277）。
  const market =
    liveMarket ??
    (selected
      ? marketFallback(readArchive(selected.eventId)?.market, selected.state === "completed")
      : null);
  const hupuPeople = liveHupuPeople(detail?.games ?? [], game?.players ?? []);
  const winners: Record<number, string> = Object.fromEntries(
    summaries.filter((g) => g.winner).map((g) => [g.number, g.winner!]),
  );

  // 已結束的系列賽：盤口跟著目前看的局顯示「該局開始前」的價格（與系列賽頁相同，使用者 2026-11-09）。
  const archived = selected?.state === "completed" ? readArchive(selected.eventId) : null;
  const marketPoints =
    archived && market?.history
      ? marketTimeline(
          market.history,
          Date.parse(archived.item.startTime),
          gameWindows(archived.games),
        )
      : [];

  return (
    // 局數分頁通知右欄的盤口與虎撲卡目前看第幾局（之前 LIVE 頁沒有 Provider，切局右欄不會變）。
    <SeriesGameProvider>
      <PageShell
        className="live-shell"
        left={
          <Panel label="Schedule" sub="賽程" id="live-schedule-heading" icon={CalendarDays}>
            {!schedule ? (
              <NoteTip label="LoL Esports 網站暫時無法取得，稍後重新整理" />
            ) : items.length === 0 ? (
              <NoteTip label="前後幾天沒有支援賽事的比賽" />
            ) : (
              <div className="space-y-4">
                {GROUPS.map(({ state, label, icon: Icon }) => {
                  const list = byState(state);
                  // 比賽換組（開賽、結束）時各自滑進滑出，組別空了整組收起（使用者 2026-11-08）。
                  return (
                    <Presence key={state} show={list.length > 0}>
                      {state === "inProgress" ? (
                        <p className="mb-1.5">
                          <LiveBadge />
                        </p>
                      ) : (
                        <p className="mb-1 flex items-center gap-1.5 text-xs text-muted">
                          <Icon size={12} />
                          {label}
                        </p>
                      )}
                      <PresenceList className="space-y-0.5">
                        {list.map((i) => (
                          <ScheduleRow
                            key={i.eventId}
                            item={i}
                            active={i.eventId === selected?.eventId}
                            logos={scheduleLogos}
                          />
                        ))}
                      </PresenceList>
                    </Presence>
                  );
                })}
              </div>
            )}
          </Panel>
        }
        right={
          // 三欄第一行切齊同一條線（UI_DESIGN 原則 25），右欄不再往下推去對齊主欄的系列賽標頭。
          <div className="space-y-6">
            {/* 賽前預測（Polymarket 盤口與走勢、B 站預測合成一張，ADR-049）→ 各局擊殺 → 虎撲評分。 */}
            <Presence show={!!selected}>
              {selected &&
                (archived ? (
                  <SeriesMarketCard
                    item={selected}
                    market={market}
                    kalshi={kalshi}
                    bookmaker={bookmaker}
                    bilibili={bilibili}
                    points={marketPoints}
                    preGame={readPreGame(selected.eventId)?.games}
                  />
                ) : (
                  <PredictionCard
                    title
                    item={selected}
                    market={market}
                    kalshi={kalshi}
                    bookmaker={bookmaker}
                    bilibili={bilibili}
                  />
                ))}
            </Presence>
            <Presence show={!!selected}>
              {selected && (
                <SeriesKills
                  item={selected}
                  games={summaries}
                  teamHrefs={teamHrefs}
                  logos={liveLocalLogos(selected, local)}
                />
              )}
            </Presence>
            {/* BP 時的陣容預測由 BP 看板放進來（使用者 2026-11-08）；沒內容時不佔間距。 */}
            <div id={COMPS_SLOT_ID} className="empty:hidden" />
            <Presence show={!!(selected && hupu)}>
              {selected && hupu && (
                <HupuScoreCard item={selected} scores={hupu} people={hupuPeople} />
              )}
            </Presence>
          </div>
        }
      >
        {selected && refreshes(selected) && <LiveRefresh />}
        {/* 頁面標題只給螢幕閱讀器（導覽列已標示所在頁，使用者 2026-11-05）；資料來源與「延遲」標示仍顯示在右上
          （dataMode 不隱藏），懸停看詳細。 */}
        <h1 className="sr-only">即時</h1>
        <div className="flex h-5 items-center justify-end">
          <ScheduleToggle />
          <Tip
            label={`資料來源：LoL Esports 網站 · 模式：延遲 · 延遲：賽程約 2 分鐘、局內約 1 分鐘 · 賽程取得：${formatDateTime(schedule?.fetchedAt ?? null)}`}
            mode="float"
            focusable
            className="text-base font-normal"
          >
            <span className="flex items-center gap-1 text-xs text-muted">
              <Database size={14} />
              Delayed
            </span>
          </Tip>
        </div>
        {selected ? (
          <div className="mt-2 space-y-4">
            <SeriesHeader
              item={selected}
              odds={odds}
              seeds={seeds}
              teamHrefs={teamHrefs}
              localLogos={liveLocalLogos(selected, local)}
            />

            <LiveGamePanel
              key={selected.eventId}
              item={selected}
              initial={game}
              champions={champions}
              runes={runes}
              spells={spells}
              extras={extras}
              scoreScale={getStatsService().gameScoreScale()}
              winners={winners}
              winnerLogos={scheduleLogos}
              itemVersion={version}
              teamHrefs={teamHrefs}
              // BP 區（使用者 2026-11-06）：開賽前到這一局有局內資料之間顯示，由面板決定退場時機。
              bp={
                version
                  ? {
                      draft: liveDraftFor(selected, game, local),
                      final: liveDraftFinal(selected, game, local, champions),
                      champions: bpChampions(version),
                      teams: activeTeamList,
                      version: bpPlayedPatch(version),
                      // 跟頁面定期更新同一個時機：倒數進入一小時內時，下一次更新就會收起左欄。
                      imminent: refreshes(selected),
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted">沒有可分析的比賽。</p>
        )}
      </PageShell>
    </SeriesGameProvider>
  );
}

function TeamLogo({ src, size = 20 }: { src: string | null; size?: number }) {
  const url = httpsImage(src);
  if (!url)
    return (
      <span
        className="inline-block shrink-0 rounded bg-surface-raised"
        style={{ width: size, height: size }}
      />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- lolesports 隊伍小圖
    <img
      src={url}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

function ScheduleRow({
  item,
  active,
  logos,
}: {
  item: LiveScheduleItem;
  active: boolean;
  /** 小寫隊伍代碼 → 本機 Logo（本機與來源大小寫可能不同，例如 iG／IG）；對不到的隊伍（例如 TBD）沒有光暈。 */
  logos: Record<string, string>;
}) {
  const [a, b] = item.teams;
  const started = item.state !== "unstarted";
  return (
    <>
      <Link
        href={`/live?match=${item.eventId}`}
        aria-current={active ? "true" : undefined}
        className={`group/row relative isolate -mx-4 flex items-center gap-1 overflow-hidden px-6 py-1.5 text-sm hover-glow ${active ? "glow-on" : ""}`}
      >
        {/*
          滑過這一場：兩隊 Logo 主色由兩側慢慢亮起並呼吸（使用者 2026-11-06）；外層管淡入，內層管呼吸。
          整列延伸到面板兩側、上下淡出，像背景不像卡片（列用 -mx-4 抵銷面板 p-4，px-6 維持內容位置）。
        */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 [mask-image:linear-gradient(to_bottom,transparent,#000_30%,#000_70%,transparent)] group-hover/row:opacity-100"
        >
          {(["0% 50%", "100% 50%"] as const).map((at, i) => (
            <LogoGlow
              key={at}
              src={logos[item.teams[i]?.code.toLowerCase() ?? ""]}
              at={at}
              strength={30}
              reach={65}
              dim="opacity-100"
              bright=""
              className="row-breathe"
            />
          ))}
        </span>
        {/* 日期在上、時間在下，跨天的比賽才分得清；與隊伍之間多留一點距離。 */}
        <span className="mr-6 flex w-10 shrink-0 flex-col text-[10px] leading-tight text-muted tabular-nums">
          <span>{formatDateTime(item.startTime).slice(0, 5)}</span>
          <span className="text-xs">{formatDateTime(item.startTime).slice(-5)}</span>
        </span>
        <TeamLogo src={a.image} size={16} />
        <span className="w-11 truncate">{a.code}</span>
        <span className="w-8 shrink-0 text-center text-xs tabular-nums text-muted">
          {started ? `${a.gameWins}:${b.gameWins}` : "vs"}
        </span>
        <span className="w-11 truncate text-right">{b.code}</span>
        <TeamLogo src={b.image} size={16} />
      </Link>
    </>
  );
}

/** 系列賽標頭：賽事 Logo＋名稱、LIVE 標章、兩隊大 Logo 與比分，下方為賽前 Elo 勝率。 */
function SeriesHeader({
  item,
  odds,
  seeds,
  teamHrefs,
  localLogos,
}: {
  item: LiveScheduleItem;
  /** 依 item.teams 順序的賽前系列賽勝率；沒有預測時為 null。 */
  odds: [number, number] | null;
  /** 依 item.teams 順序的賽區種子序；沒有資料時為 null。 */
  seeds: Array<TeamSeed | null>;
  /** lolesports 隊伍代碼 → 本機隊伍頁網址。 */
  teamHrefs: Record<string, string>;
  /** lolesports 隊伍代碼 → 本機 Logo；有才能加立體光影（lolesports 的圖不能當遮罩）。 */
  localLogos: Record<string, string>;
}) {
  const [a, b] = item.teams;
  const logo = (t: (typeof item.teams)[number]) =>
    localLogos[t.code] ? (
      <AdaptiveLogo src={localLogos[t.code]} size={56} lit />
    ) : (
      <TeamLogo src={t.image} size={56} />
    );
  const competitionId = competitionIdForLeague(item.leagueSlug);
  const team = (t: (typeof item.teams)[number]) => {
    const seed = seeds[item.teams.indexOf(t)];
    return (
      <span className="flex min-w-0 flex-col items-center gap-2">
        {/* Logo 與隊名連到本機隊伍頁（對得到時）。 */}
        {teamHrefs[t.code] ? (
          <Link
            href={teamHrefs[t.code]}
            className="flex max-w-full flex-col items-center gap-2 hover:opacity-80 focus-visible:opacity-80 focus-visible:outline-none"
          >
            {logo(t)}
            <span className="max-w-full truncate text-center text-sm font-semibold tracking-wide uppercase">
              {t.name}
            </span>
          </Link>
        ) : (
          <>
            {logo(t)}
            <span className="max-w-full truncate text-center text-sm font-semibold tracking-wide uppercase">
              {t.name}
            </span>
          </>
        )}
        <span className="flex max-w-full flex-col items-center gap-0.5">
          {/* 賽區種子序（例如 LPL #3），取自 Leaguepedia 參賽名單。 */}
          {seed && (
            <Tip label="賽區種子序（Leaguepedia 參賽名單）" mode="float">
              <span className="text-xs text-muted tabular-nums">
                {seed.league} #{seed.seed}
              </span>
            </Tip>
          )}
        </span>
      </span>
    );
  };
  return (
    <header className="group/hero relative isolate overflow-hidden rounded-xl bg-surface p-4">
      {/*
        滑過時兩隊 Logo 主色由左右兩側慢慢暈開，出現後呼吸（使用者 2026-11-06，比照下一場卡片與隊伍列）；
        外層管淡入，內層管呼吸。對不到本機 Logo 的隊伍沒有光暈（外部圖片讀不到顏色）。
        開賽前 1 分鐘起自動亮起，倒數收起後恢復懸停才亮（ADR-264）。
      */}
      <HeroGlowLayer at={item.startTime} waiting={item.state === "unstarted"}>
        {(["0% 75%", "100% 75%"] as const).map((at, i) => (
          <LogoGlow
            key={at}
            src={localLogos[item.teams[i]?.code ?? ""]}
            at={at}
            strength={45}
            reach={60}
            tone="dark"
            dim="opacity-100"
            bright=""
            className="row-breathe"
          />
        ))}
      </HeroGlowLayer>
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-3">
          {competitionId && <CompetitionMark competition={{ id: competitionId }} size={32} />}
          <span className="min-w-0">
            <span className="block text-base font-bold tracking-wide uppercase">
              {item.leagueSlug}
            </span>
            <span className="block truncate text-xs text-muted">
              {[item.blockName, item.bestOf && `BO${item.bestOf}`, formatDateTime(item.startTime)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </span>
        {item.localSeriesId && (
          <Link
            href={`/series/${item.localSeriesId}`}
            className="shrink-0 text-xs text-muted hover:text-foreground"
          >
            Series →
          </Link>
        )}
      </div>
      <Presence show={item.state === "inProgress"}>
        <div className="mt-3 flex justify-center">
          <LiveBadge />
        </div>
      </Presence>
      {/* 兩隊與上方賽事資訊多留一點距離（使用者 2026-11-10：GEN Logo 太靠近日期）。 */}
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        {team(a)}
        <span className="text-5xl font-bold tabular-nums">
          {item.state === "unstarted" ? (
            // 即將開打：VS 上方標示開賽時間，與系列賽看板相同（使用者 2026-11-10）。
            <span className="flex flex-col items-center gap-3">
              <ScheduledFor at={item.startTime} />
              <span className="text-base text-muted">VS</span>
            </span>
          ) : (
            <>
              {/* 比分一律白色，落後方稍暗（UI_DESIGN 原則 16）。 */}
              <span className={a.gameWins >= b.gameWins ? "text-foreground" : "text-muted"}>
                {a.gameWins}
              </span>
              <span className="mx-3 text-2xl text-muted">:</span>
              <span className={b.gameWins >= a.gameWins ? "text-foreground" : "text-muted"}>
                {b.gameWins}
              </span>
            </>
          )}
        </span>
        {team(b)}
        {/* 勝率列沿用上方欄線（subgrid），百分比才會在隊名正下方，不受比分寬度影響（使用者 2026-11-06）。 */}
        {odds && (
          // 不包底色也不畫線（使用者 2026-11-06：底色會擋住滑過時的隊伍光暈），靠留白和隊伍區分開。
          <div className="col-span-3 mt-2 grid grid-cols-subgrid items-center justify-items-center pt-3 pb-1">
            <span
              className={`text-center text-2xl font-bold tabular-nums ${odds[0] >= odds[1] ? "text-foreground" : "text-muted"}`}
            >
              {formatPct(odds[0], 0)}
            </span>
            <Tip label="賽前勝率（Elo 系列賽勝率，只用賽前資料，不隨局內數據更新）" mode="float">
              {/* 只顯示圖示，「賽前勝率」懸停才出現（原則 11）；和導覽列 Analysis 同一個預測圖示（使用者 2026-11-07）。 */}
              <ChartLine size={20} aria-hidden="true" className="text-muted" />
            </Tip>
            <span
              className={`text-center text-2xl font-bold tabular-nums ${odds[1] >= odds[0] ? "text-foreground" : "text-muted"}`}
            >
              {formatPct(1 - Math.round(odds[0] * 100) / 100, 0)}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}
