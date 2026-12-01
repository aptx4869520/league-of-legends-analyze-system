import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { connection } from "next/server";
import { Suspense } from "react";
import { TeamNews } from "@/features/schedule/team-news";
import { MatchRow } from "@/features/schedule/match-row";
import type { SeriesView } from "@/lib/domain/esports";
import { StandingsTable } from "@/features/schedule/standings-table";
import { PageShell, Panel } from "@/features/shell/page-shell";
import {
  getScheduleService,
  groupByDay,
  type ScheduleView,
} from "@/server/services/esports/schedule-service";
import { getLiveScoreService } from "@/server/services/esports/live-score-service";
import { LiveRefresh } from "@/features/common/live-refresh";
import { getPredictionService } from "@/server/services/predict/prediction-service";
import { getMarketService } from "@/server/services/predict/market-service";
import {
  CalendarDays,
  EventLaurel,
  Minus,
  Plus,
  TrophyCup,
  TrophyMain,
  TrophyStar,
  CircleCheck,
  Radio,
  ChevronDown,
  Podium,
  Activity,
} from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { NavPending } from "@/features/common/nav-pending";
import { NextMatchHero, RecentResults } from "@/features/live/off-season";
import { CompetitionFilterBar } from "@/features/schedule/competition-filter-bar";
import { nextMatchData, recentResultsData } from "@/server/services/esports/off-season";
import {
  recentShowEvents,
  showEventOf,
  showEventShortName,
} from "@/server/services/esports/show-events";

// 例如「Sun, Nov 15」（使用者 2026-11-06：日期是固定格式的標籤，和卡片內其他英文標籤一致）。
const dayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  weekday: "short",
});

/** 開賽時間已過（資料庫可能還沒更新成已結束）。 */
const hasStarted = (x: { scheduledAt: string }) => Date.parse(x.scheduledAt) < Date.now();

/** Results 每次多列的場數。 */
const RESULTS_PAGE = 60;

/** 賽事新聞排除轉會消息（使用者 2026-11-25：這區只放比賽、規則、賽程與討論）。 */
const TRANSFER_TITLE =
  /轉會|轉隊|續約|簽約|加入|離隊|離開|合約|租借|自由球員|陣容|傳聞|transfer|\bjoins?\b|\bsigns?\b|signed|re-sign|depart|part ways|roster|contract|free agent|rumou?r|parts with/i;

/** 賽事新聞的搜尋名稱與標題比對關鍵字（中英常見寫法）。 */
const COMPETITION_NEWS_WORDS: Record<string, string[]> = {
  worlds: ["Worlds", "World Championship", "世界賽", "S賽"],
  msi: ["MSI", "Mid-Season Invitational", "季中賽", "季中冠軍賽"],
  "first-stand": ["First Stand", "FST"],
  ewc: ["EWC", "Esports World Cup", "電競世界盃"],
  lck: ["LCK"],
  lpl: ["LPL"],
  "kespa-cup": ["KeSPA Cup", "KeSPA", "KeSPA盃"],
  "demacia-cup": ["Demacia Cup", "德瑪西亞杯", "德瑪西亞盃", "德玛西亚杯"],
  "asian-games": ["Asian Games", "亞運", "亚运"],
  "lck-opening": ["LCK Season Opening"],
};
const newsKeywordsOf = (c: { id: string; code: string; name: string }) =>
  COMPETITION_NEWS_WORDS[c.id] ?? [c.code, c.name];
const newsNameOf = (c: { id: string; code: string; name: string }) => newsKeywordsOf(c)[0];

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <h1 className="sr-only">賽程</h1>
          <PageSkeleton />
        </PageShell>
      }
    >
      <Schedule searchParams={searchParams} />
    </Suspense>
  );
}

/** 還沒開打的比賽：只看開賽時間還沒到的（本機資料可能還沒把已打完的比賽更新成結束）。 */
function isUpcoming(s: SeriesView) {
  return s.status === "scheduled" && Date.parse(s.scheduledAt) > Date.now();
}

async function Schedule({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const service = getScheduleService();
  const competitions = service.competitions();
  const cups = service.cupCompetitions();
  // Show 組列各表演賽活動（使用者 2026-11-25：抓 Logo 與賽事名稱）；還沒同步活動資料時退回整個 Showmatch。
  // 活動用 competition=event:<slug> 篩選，排程仍查 showmatch，再依系列賽所屬活動過濾。
  const showEventList = recentShowEvents();
  const shows: Array<{
    id: string;
    code: string;
    name: string;
    season: string | null;
    logo?: string | null;
    finished?: boolean;
  }> =
    showEventList.length > 0
      ? showEventList.map((e) => ({
          id: `event:${e.slug}`,
          code: showEventShortName(e),
          name: e.name,
          season: e.start.slice(0, 4),
          logo: e.logoId,
          finished: e.finished,
        }))
      : service.showCompetitions();
  const competitionId =
    typeof sp.competition === "string" &&
    [...competitions, ...cups, ...shows].some((c) => c.id === sp.competition)
      ? sp.competition
      : null;
  const eventSlug = competitionId?.startsWith("event:") ? competitionId.slice(6) : null;
  const toScope = (id: string) => (id.startsWith("event:") ? "showmatch" : id);
  // 篩選列分組（使用者 2026-11-25：All／Main／Other／Show，組內再放個別 Logo）；選了單一賽事時不看分組。
  const filterGroups = [
    { key: "main", label: "Main", list: competitions },
    { key: "cups", label: "Cups", list: cups },
    { key: "show", label: "Show", list: shows },
  ].filter((g) => g.list.length > 0);
  const groupKey =
    !competitionId && typeof sp.group === "string"
      ? (filterGroups.find((g) => g.key === sp.group)?.key ?? null)
      : null;
  const scope = competitionId
    ? toScope(competitionId)
    : (() => {
        const ids = filterGroups.find((g) => g.key === groupKey)?.list.map((c) => toScope(c.id));
        return ids ? [...new Set(ids)] : null;
      })();
  const view: ScheduleView = sp.view === "results" ? "results" : "schedule";
  // 接近開賽或進行中的比賽以 LoL Esports 網站的延遲比分覆蓋（ADR-034）。
  // Results 預設只列最近 RESULTS_PAGE 場（使用者 2026-11-06：切過去卡很久；全部 6000 多場是 60MB 的頁面）。
  const limit =
    view === "results"
      ? Math.max(RESULTS_PAGE, Math.floor(Number(sp.limit)) || RESULTS_PAGE)
      : undefined;
  const raw = service.schedule(view, scope, limit);
  // 資料庫還沒更新的已開賽比賽：官方賽事已結束的也列進 Results（使用者 2026-11-06）。
  const pendingStarted =
    view === "results"
      ? service
          .schedule("schedule", scope)
          .flatMap((g) => g.series)
          .filter(hasStarted)
      : [];
  const merged = (
    await getLiveScoreService().overlay([...pendingStarted, ...raw.flatMap((g) => g.series)])
  ).filter((x) => !eventSlug || showEventOf(x.id)?.slug === eventSlug);
  const groups =
    view === "results"
      ? groupByDay(
          merged
            .filter((x) => x.status === "completed")
            .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)),
        )
      : groupByDay(merged);
  // 下一場：最早一場還沒開始的系列賽，時間旁顯示相對倒數（使用者 2026-11-05）。
  const nextId =
    groups
      .flatMap((g) => g.series)
      .filter(isUpcoming)
      .sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt))[0]?.id ?? null;
  const anyLive = groups.some((g) => g.series.some((x) => x.live && x.status === "in_progress"));
  const predictions =
    view === "schedule"
      ? getPredictionService().predictMany(groups.flatMap((g) => g.series))
      : new Map();
  const probabilityOf = (id: string) => {
    const p = predictions.get(id);
    return p?.sufficient ? p.team1SeriesProbability : null;
  };
  // Polymarket 盤口：每個賽事只取最近一場還沒開打的比賽（使用者 2026-11-10，ADR-342），
  // 取不到（功能關閉、對不上、連不上）時那場維持「–」。
  const nearest = new Map<string, SeriesView>();
  if (view === "schedule")
    for (const x of groups.flatMap((g) => g.series).filter(isUpcoming)) {
      const cur = nearest.get(x.competitionId);
      if (!cur || x.scheduledAt < cur.scheduledAt) nearest.set(x.competitionId, x);
    }
  const marketService = getMarketService();
  const markets = new Map(
    await Promise.all(
      [...nearest.values()].map(async (x) => {
        const m = await marketService.forSeries(x).catch(() => null);
        return [
          x.id,
          m
            ? {
                team1: m.team1Probability,
                team2: m.team2Probability,
                fetchedAt: m.fetchedAt,
                lowVolume: m.lowVolume,
              }
            : null,
        ] as const;
      }),
    ),
  );
  const status = service.competitionStatus();
  for (const g of groups)
    for (const x of g.series) if (x.status === "in_progress") status.set(x.competitionId, "live");
  for (const e of showEventList) status.set(`event:${e.slug}`, e.finished ? "finished" : "active");
  // 進行中的賽事排前面（正在比賽的最前），其餘維持設定檔順序。
  const rank = { live: 0, active: 1, finished: 2 } as const;
  const byStatus = [...competitions].sort(
    (a, b) => rank[status.get(a.id) ?? "finished"] - rank[status.get(b.id) ?? "finished"],
  );
  const standingsFor =
    competitionId ?? competitions.find((c) => c.id === "worlds")?.id ?? competitions[0]?.id;
  const standings = standingsFor
    ? service.standings(
        standingsFor,
        typeof sp.sp === "string" ? sp.sp : null,
        typeof sp.ed === "string" ? sp.ed : null,
      )
    : null;
  const href = (next: {
    competition?: string | null;
    group?: string | null;
    view?: ScheduleView;
  }) => {
    const p = new URLSearchParams();
    const c = next.competition === undefined ? competitionId : next.competition;
    const g =
      next.group === undefined ? (next.competition === undefined ? groupKey : null) : next.group;
    const v = next.view ?? view;
    if (c) p.set("competition", c);
    else if (g) p.set("group", g);
    if (v === "results") p.set("view", "results");
    const q = p.toString();
    return q ? `/?${q}` : "/";
  };

  return (
    <PageShell
      left={
        <>
          {/* 賽事分「進行中」與「已結束」（當屆已全部打完）；進行中的排前面，正在比賽的亮紅點。 */}
          <Panel label="Events" sub="賽事" id="events-heading" icon={EventLaurel} iconSize={18}>
            {competitions.length === 0 ? (
              <NoteTip label="尚無賽事資料" />
            ) : (
              <div className="space-y-3">
                {/* 主賽區也有分區表頭、可收合（使用者 2026-11-25），預設展開。 */}
                <SectionFold
                  label="Main"
                  icon={TrophyMain}
                  info="主要賽事：國際賽與各賽區聯賽，算進所有統計"
                  open
                >
                  <div className="mt-4 space-y-3">
                    {(
                      [
                        {
                          key: "on",
                          label: "Active",
                          icon: Activity,
                          list: byStatus.filter((c) => status.get(c.id) !== "finished"),
                        },
                        {
                          key: "done",
                          label: "Finished",
                          icon: CircleCheck,
                          list: byStatus.filter((c) => status.get(c.id) === "finished"),
                        },
                      ] as const
                    )
                      .filter((grp) => grp.list.length > 0)
                      .map((grp, _i, shown) => {
                        // 這一區沒有進行中的賽事時，Finished 自動展開（使用者 2026-11-25：休賽期卡片才不會只剩收合列）。
                        const noActive = shown.length === 1;
                        return (
                          <StatusGroup
                            key={grp.key}
                            done={grp.key === "done"}
                            label={grp.label}
                            ariaLabel={grp.label}
                            icon={grp.icon}
                            count={grp.list.length}
                            live={grp.list.some((c) => status.get(c.id) === "live")}
                            open={grp.list.some((c) => c.id === competitionId) || noActive}
                          >
                            <ul className="space-y-0.5">
                              {grp.list.map((c) => (
                                <li key={c.id}>
                                  <Link
                                    href={href({ competition: c.id })}
                                    aria-current={competitionId === c.id ? "page" : undefined}
                                    className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover-glow ${competitionId === c.id ? "bg-surface-raised" : ""} ${grp.key === "done" ? "text-muted" : ""}`}
                                  >
                                    <span className="inline-flex items-center gap-2">
                                      <CompetitionMark competition={c} size={16} />
                                      {c.code}
                                    </span>
                                    {status.get(c.id) === "live" ? (
                                      <Tip
                                        label="比賽進行中"
                                        mode="float"
                                        align="right"
                                        className="text-loss"
                                      >
                                        <Radio size={14} className="glow-live" />
                                      </Tip>
                                    ) : (
                                      <span className="text-xs text-muted tabular-nums">
                                        {c.season}
                                      </span>
                                    )}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </StatusGroup>
                        );
                      })}
                  </div>
                </SectionFold>
                {/* 盃賽（使用者 2026-11-25：併回同一張卡片）：第三組 Other，預設收合，右側＋／－；
                    說明懸停、名稱用短名（全名懸停）。只列賽程與名次、不算統計。 */}
                {[
                  {
                    key: "cups",
                    label: "Cups",
                    icon: TrophyCup,
                    list: cups,
                    info: "盃賽：KeSPA Cup、德瑪西亞盃、亞運、LCK Season Opening，只列賽程與名次，不算任何統計",
                  },
                  {
                    key: "show",
                    label: "Show",
                    icon: TrophyStar,
                    list: shows,
                    info: "表演賽：全明星、Showmatch、亞運國家隊評估賽、Red Bull 活動、傳奇選手賽，只列賽程，不算任何統計",
                  },
                ]
                  .filter((sec) => sec.list.length > 0)
                  .map((sec) => (
                    // 和主賽區之間一條細線分隔；展開後一樣分 Active／Finished，小標和 Other 標題拉開距離（使用者 2026-11-25）。
                    <SectionFold
                      key={sec.key}
                      label={sec.label}
                      icon={sec.icon}
                      info={sec.info}
                      open={sec.list.some((c) => c.id === competitionId)}
                    >
                      <div className="mt-4 space-y-3">
                        {(
                          [
                            {
                              key: "on",
                              label: "Active",
                              icon: Activity,
                              list: sec.list.filter((c) => status.get(c.id) !== "finished"),
                            },
                            {
                              key: "done",
                              label: "Finished",
                              icon: CircleCheck,
                              list: sec.list.filter((c) => status.get(c.id) === "finished"),
                            },
                          ] as const
                        )
                          .filter((grp) => grp.list.length > 0)
                          .map((grp, _i, shown) => {
                            // 這一區沒有進行中的賽事時，Finished 自動展開（使用者 2026-11-25：休賽期卡片才不會只剩收合列）。
                            const noActive = shown.length === 1;
                            return (
                              <StatusGroup
                                key={grp.key}
                                done={grp.key === "done"}
                                label={grp.label}
                                ariaLabel={`${sec.label} ${grp.label}`}
                                icon={grp.icon}
                                count={grp.list.length}
                                live={grp.list.some((c) => status.get(c.id) === "live")}
                                open={grp.list.some((c) => c.id === competitionId) || noActive}
                              >
                                <ul className="space-y-0.5">
                                  {grp.list.map((c) => (
                                    <li key={c.id}>
                                      <Link
                                        href={href({ competition: c.id })}
                                        aria-current={competitionId === c.id ? "page" : undefined}
                                        className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover-glow ${competitionId === c.id ? "bg-surface-raised" : ""} ${grp.key === "done" ? "text-muted" : ""}`}
                                      >
                                        <span className="inline-flex items-center gap-2">
                                          <CompetitionMark
                                            competition={{ id: ("logo" in c && c.logo) || c.id }}
                                            size={16}
                                          />
                                          <Tip label={c.name} mode="float" nowrap>
                                            <span className="inline-block text-balance">
                                              {c.code}
                                            </span>
                                          </Tip>
                                        </span>
                                        <span className="text-xs text-muted tabular-nums">
                                          {c.season}
                                        </span>
                                      </Link>
                                    </li>
                                  ))}
                                </ul>
                              </StatusGroup>
                            );
                          })}
                      </div>
                    </SectionFold>
                  ))}
              </div>
            )}
          </Panel>
          {/* 最近結束的比賽（使用者 2026-12-01：從 Live 頁搬來，B 版標日期與階段）。 */}
          <RecentResults recent={recentResultsData()} />
        </>
      }
      right={
        standings && (
          <div className="space-y-6">
            {/* 戰績只算當屆（不是歷年總和）：標題標出賽事 Logo、年份與分段，國際賽可切換階段。 */}
            <section aria-labelledby="standings-heading" className="motion-rise">
              <h2
                id="standings-heading"
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
              >
                {/* 戰績標題用頒獎台（使用者 2026-11-26）：和淘汰賽的金銀銅獎盃呼應。 */}
                <Podium size={14} aria-hidden="true" className="shrink-0" />
                Record<span className="section-sub">戰績</span>
                <InfoTip
                  align="right"
                  label={`${standings.year} ${standings.competition.name}${standings.split ? ` ${standings.split}` : ""}（當屆，非歷年總和）。依已匯入的系列賽勝敗計算，非官方積分榜；左側或上方選擇賽事時跟著切換，右側可切換歷屆。`}
                />
                {/* 賽事標題靠右（排在分隔線之後），點開切換歷屆（使用者 2026-11-25）。 */}
                <details
                  key={`${standings.competition.id}-${standings.edition}`}
                  className="group/ed relative order-1 ml-2 shrink-0"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full px-1.5 py-0.5 text-foreground hover-glow [&::-webkit-details-marker]:hidden">
                    <CompetitionMark competition={standings.competition} size={16} />
                    <span className="truncate">
                      {standings.year} {standings.split ?? standings.competition.code}
                    </span>
                    {standings.editions.length > 1 && (
                      <ChevronDown
                        size={12}
                        aria-hidden="true"
                        className="text-muted transition group-open/ed:rotate-180"
                      />
                    )}
                  </summary>
                  {standings.editions.length > 1 && (
                    <ul className="absolute right-0 z-30 mt-1 max-h-72 w-44 overflow-y-auto rounded-xl bg-surface-raised p-1 text-xs shadow-xl ring-1 ring-border">
                      {standings.editions.map((e) => {
                        const base = href({ competition: standings.competition.id });
                        return (
                          <li key={e.key}>
                            <Link
                              href={`${base}${base.includes("?") ? "&" : "?"}ed=${encodeURIComponent(e.key)}`}
                              aria-current={standings.edition === e.key ? "page" : undefined}
                              className={`flex items-center justify-between rounded-lg px-2 py-1.5 tabular-nums hover-glow ${standings.edition === e.key ? "text-foreground" : "text-muted"}`}
                            >
                              <span>{e.year}</span>
                              <span>{e.split ?? standings.competition.code}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </details>
              </h2>
              <div className="rounded-xl bg-surface p-4">
                {standings.phases.length > 0 && (
                  <nav aria-label="階段" className="mb-3 flex flex-wrap justify-center gap-1">
                    {standings.phases.map((ph) => (
                      <Link
                        key={ph.key}
                        href={`${href({ competition: standings.competition.id })}${href({ competition: standings.competition.id }).includes("?") ? "&" : "?"}sp=${ph.key}&ed=${encodeURIComponent(standings.edition)}`}
                        aria-current={standings.phase === ph.key ? "page" : undefined}
                        className={`rounded-full px-2.5 py-1 text-xs ${standings.phase === ph.key ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
                      >
                        {ph.label}
                      </Link>
                    ))}
                  </nav>
                )}
                <StandingsTable rows={standings.rows} />
              </div>
            </section>
            {/* 賽事新聞（使用者 2026-11-25）：和隊伍、選手頁同一個新聞區（EN／中／PTT），以賽事名稱搜尋，
              只留比賽、規則、賽程與討論，排除轉會消息。另外載入，不拖慢首頁。 */}
            <Suspense fallback={null}>
              <TeamNews
                team={{
                  id: `competition-${standings.competition.id}`,
                  name: newsNameOf(standings.competition),
                  code: standings.competition.code,
                }}
                keywords={newsKeywordsOf(standings.competition)}
                subject="賽事名稱"
                exclude={TRANSFER_TITLE}
              />
            </Suspense>
          </div>
        )
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {anyLive && <LiveRefresh />}
        <h1 className="sr-only">賽程</h1>
        <div role="group" aria-label="檢視" className="flex rounded-full p-0.5">
          {(["schedule", "results"] as const).map((v) => (
            <Link
              key={v}
              href={href({ view: v })}
              aria-current={view === v ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm ${
                view === v ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              <Tip label={v === "schedule" ? "Schedule" : "Results"}>
                <NavPending>
                  {v === "schedule" ? <CalendarDays size={16} /> : <CircleCheck size={16} />}
                </NavPending>
              </Tip>
            </Link>
          ))}
        </div>
      </div>

      {/* 篩選列（使用者 2026-11-25 選 A：左邊分組切換，右邊列該組 Logo）。 */}
      <CompetitionFilterBar
        groups={filterGroups}
        competitionId={competitionId}
        groupKey={groupKey}
        allHref={href({ competition: null, group: null })}
        groupHref={(k) => href({ competition: null, group: k })}
        competitionHref={(id) => href({ competition: id })}
      />

      {groups.length === 0 ? (
        view !== "results" && competitions.length > 0 ? (
          // 即將開賽沒有比賽（使用者 2026-11-25）：和 Live 頁同一個「下一場比賽倒數」，休賽期標 Off-season。
          <div className="mt-6 rounded-xl bg-surface p-8">
            <NextMatchHero
              {...nextMatchData({
                competitionIds: scope === null ? null : typeof scope === "string" ? [scope] : scope,
                eventSlug,
              })}
            />
          </div>
        ) : (
          <div className="mt-6 rounded-xl bg-surface p-8 text-center">
            <CalendarDays size={32} aria-hidden="true" className="mx-auto mb-3 text-muted" />
            <NoteTip
              label={`${view === "results" ? "尚無比賽結果" : "目前沒有已排定的比賽"}${competitions.length === 0 ? "。匯入賽程資料，或執行 npm run demo:seed 載入示範資料。" : ""}`}
            />
          </div>
        )
      ) : (
        <div className="mt-6 space-y-6">
          {groups.map((g) => (
            <section key={g.date} aria-labelledby={`day-${g.date}`}>
              <h2
                id={`day-${g.date}`}
                className="mb-2 flex items-center gap-2 text-sm font-semibold"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-4 items-center justify-center text-muted"
                >
                  <CalendarDays size={14} />
                </span>
                {dayLabel.format(new Date(`${g.date}T00:00:00Z`))}
                <span className="text-xs font-normal text-muted">
                  {g.series.length} {g.series.length === 1 ? "match" : "matches"}
                </span>
              </h2>
              {/* 不用 overflow-hidden 裁圓角：會把卡片頂端的懸停說明（狀態、賽事名稱）裁掉；改由首末列自己帶圓角。 */}
              <ul className="divide-y divide-border rounded-xl bg-surface [&>li:first-child>div]:rounded-t-xl [&>li:last-child>div]:rounded-b-xl">
                {g.series.map((s, i) => (
                  <li
                    key={s.id}
                    className="motion-rise"
                    style={{ "--i": i } as React.CSSProperties}
                  >
                    <MatchRow
                      series={s}
                      team1Probability={probabilityOf(s.id)}
                      next={s.id === nextId}
                      market={markets.get(s.id) ?? null}
                    />
                  </li>
                ))}
                {view === "results" && raw.flatMap((g) => g.series).length >= (limit ?? 0) && (
                  <Link
                    href={`${href({})}${href({}).includes("?") ? "&" : "?"}limit=${(limit ?? 0) + RESULTS_PAGE}`}
                    scroll={false}
                    className="mx-auto flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs text-muted hover-glow hover:text-foreground"
                  >
                    <ChevronDown size={14} aria-hidden="true" />
                    Older
                  </Link>
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageShell>
  );
}

/**
 * Events 卡片的 Active／Finished 分組。Finished 收成一列「Finished · N」，右側＋／－展開
 * （使用者 2026-11-25 選 C：休賽期幾乎全部結束，不要整串灰字）；目前選中的賽事在裡面時預設展開。
 */
function StatusGroup({
  done,
  label,
  ariaLabel,
  icon: Icon,
  count,
  open,
  live = false,
  children,
}: {
  done: boolean;
  /** 這一組有正在進行的比賽。 */
  live?: boolean;
  label: string;
  ariaLabel: string;
  icon: React.ComponentType<{
    size?: number;
    "aria-hidden"?: boolean | "true";
    className?: string;
  }>;
  count: number;
  open: boolean;
  children: React.ReactNode;
}) {
  if (!done)
    return (
      <section aria-label={ariaLabel}>
        <h3 className="mb-1 flex items-center gap-1.5 px-2 text-xs text-muted">
          {/* Active 圖示紅色；有比賽正在打時變深並以紅色高光呼吸（使用者 2026-11-25，共用 glow-live）。 */}
          <Icon
            size={12}
            aria-hidden="true"
            className={live ? "text-loss glow-live" : "text-loss/60"}
          />
          {label}
        </h3>
        {/* 子項和 Finished 一樣縮排 12px，兩個狀態小標底下對齊（使用者 2026-11-25）。 */}
        <div className="pl-3">{children}</div>
      </section>
    );
  return (
    // 收合主標（使用者 2026-11-25 選 F3）：子項縮排；標題下的細線後來拿掉（使用者 2026-11-25）。
    <details className="group/fin" open={open} aria-label={ariaLabel}>
      <summary
        className={`flex cursor-pointer list-none items-center justify-between px-2 py-1 text-xs text-muted hover-glow hover:text-foreground [&::-webkit-details-marker]:hidden`}
      >
        <span className="flex items-center gap-1.5">
          {/* 勾勾綠色（使用者 2026-11-25）；標題維持靠左，和 Active 同一層級。 */}
          <Icon size={12} aria-hidden="true" className="text-win" />
          {label}
          <span className="tabular-nums">· {count}</span>
        </span>
        <span aria-hidden="true">
          <Plus size={12} className="group-open/fin:hidden" />
          <Minus size={12} className="hidden group-open/fin:block" />
        </span>
      </summary>
      <div className="mt-2 pl-3">{children}</div>
    </details>
  );
}

/** Events 卡片的分區表頭（Main／Other／Show）：細線中間放英文標籤＋懸停說明，右側＋／－收合。 */
function SectionFold({
  label,
  icon: Icon,
  info,
  open,
  children,
}: {
  label: string;
  /** 分組獎盃圖示（使用者 2026-11-25：表頭前面放對應的 Logo）。 */
  icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean | "true" }>;
  info: string;
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group/other pt-1" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-2 text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
        <span className="flex items-center gap-1.5 text-[10px] font-medium tracking-[0.18em] uppercase">
          <Icon size={14} aria-hidden="true" />
          {label}
          <InfoTip label={info} />
        </span>
        <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
        <span aria-hidden="true">
          <Plus size={12} className="group-open/other:hidden" />
          <Minus size={12} className="hidden group-open/other:block" />
        </span>
      </summary>
      {children}
    </details>
  );
}
