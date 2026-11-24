import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { connection } from "next/server";
import { Suspense } from "react";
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
  CircleCheck,
  Radio,
  Trophy,
  ChevronDown,
  ListOrdered,
  Globe,
  Activity,
} from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { NavPending } from "@/features/common/nav-pending";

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
  const competitionId =
    typeof sp.competition === "string" && competitions.some((c) => c.id === sp.competition)
      ? sp.competition
      : null;
  const view: ScheduleView = sp.view === "results" ? "results" : "schedule";
  // 接近開賽或進行中的比賽以 LoL Esports 網站的延遲比分覆蓋（ADR-034）。
  // Results 預設只列最近 RESULTS_PAGE 場（使用者 2026-11-06：切過去卡很久；全部 6000 多場是 60MB 的頁面）。
  const limit =
    view === "results"
      ? Math.max(RESULTS_PAGE, Math.floor(Number(sp.limit)) || RESULTS_PAGE)
      : undefined;
  const raw = service.schedule(view, competitionId, limit);
  // 資料庫還沒更新的已開賽比賽：官方賽事已結束的也列進 Results（使用者 2026-11-06）。
  const pendingStarted =
    view === "results"
      ? service
          .schedule("schedule", competitionId)
          .flatMap((g) => g.series)
          .filter(hasStarted)
      : [];
  const merged = await getLiveScoreService().overlay([
    ...pendingStarted,
    ...raw.flatMap((g) => g.series),
  ]);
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
  // 進行中的賽事排前面（正在比賽的最前），其餘維持設定檔順序。
  const rank = { live: 0, active: 1, finished: 2 } as const;
  const byStatus = [...competitions].sort(
    (a, b) => rank[status.get(a.id) ?? "finished"] - rank[status.get(b.id) ?? "finished"],
  );
  const standingsFor =
    competitionId ?? competitions.find((c) => c.id === "worlds")?.id ?? competitions[0]?.id;
  const standings = standingsFor
    ? service.standings(standingsFor, typeof sp.sp === "string" ? sp.sp : null)
    : null;
  const href = (next: { competition?: string | null; view?: ScheduleView }) => {
    const p = new URLSearchParams();
    const c = next.competition === undefined ? competitionId : next.competition;
    const v = next.view ?? view;
    if (c) p.set("competition", c);
    if (v === "results") p.set("view", "results");
    const q = p.toString();
    return q ? `/?${q}` : "/";
  };

  return (
    <PageShell
      left={
        // 賽事分「進行中」與「已結束」（當屆已全部打完）；進行中的排前面，正在比賽的亮紅點。
        <Panel label="Events" sub="賽事" id="events-heading" icon={Trophy}>
          {competitions.length === 0 ? (
            <NoteTip label="尚無賽事資料" />
          ) : (
            <div className="space-y-3">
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
                .map((grp) => (
                  <section key={grp.key} aria-label={grp.label}>
                    <h3 className="mb-1 flex items-center gap-1.5 px-2 text-xs text-muted">
                      <grp.icon size={12} aria-hidden="true" />
                      {grp.label}
                    </h3>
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
                              <span className="text-xs text-muted tabular-nums">{c.season}</span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
            </div>
          )}
        </Panel>
      }
      right={
        standings && (
          // 戰績只算當屆（不是歷年總和）：標題標出賽事 Logo、年份與分段，國際賽可切換階段。
          <section aria-labelledby="standings-heading" className="motion-rise">
            <h2
              id="standings-heading"
              className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
            >
              <ListOrdered size={14} aria-hidden="true" className="shrink-0" />
              Record<span className="section-sub">戰績</span>
              <span aria-hidden="true">·</span>
              <CompetitionMark competition={standings.competition} size={16} />
              <span className="truncate text-foreground">
                {standings.year} {standings.split ?? standings.competition.code}
              </span>
              <InfoTip
                align="right"
                label={`${standings.year} ${standings.competition.name}${standings.split ? ` ${standings.split}` : ""}（當屆，非歷年總和）。依已匯入的系列賽勝敗計算，非官方積分榜；左側或上方選擇賽事時跟著切換。`}
              />
            </h2>
            <div className="rounded-xl bg-surface p-4">
              {standings.phases.length > 0 && (
                <nav aria-label="階段" className="mb-3 flex flex-wrap justify-center gap-1">
                  {standings.phases.map((ph) => (
                    <Link
                      key={ph.key}
                      href={`${href({ competition: standings.competition.id })}${href({ competition: standings.competition.id }).includes("?") ? "&" : "?"}sp=${ph.key}`}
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

      <nav aria-label="賽事篩選" className="mt-4 overflow-x-auto">
        <ul className="flex items-center gap-1 whitespace-nowrap">
          {[null, ...competitions.map((c) => c.id)].map((id) => {
            const active = competitionId === id;
            const name = id ? competitions.find((c) => c.id === id)!.code : "All";
            return (
              <li key={id ?? "all"}>
                <Link
                  href={href({ competition: id })}
                  aria-current={active ? "page" : undefined}
                  aria-label={name}
                  className={`inline-flex h-9 items-center rounded-full px-2.5 text-sm ${
                    active ? "glow-on" : "text-muted hover-glow hover:text-foreground"
                  }`}
                >
                  {/* 只放 Logo，名稱懸停才展開，和隊伍、轉會頁一樣（使用者 2026-11-06）；「全部」用通用圖示。 */}
                  {id ? (
                    <CompetitionMark competition={{ id }} size={22} />
                  ) : (
                    <Globe size={18} aria-hidden="true" />
                  )}
                  <span aria-hidden="true" className="tip-label">
                    <span>{name}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {groups.length === 0 ? (
        <div className="mt-6 rounded-xl bg-surface p-8 text-center">
          <CalendarDays size={32} aria-hidden="true" className="mx-auto mb-3 text-muted" />
          <NoteTip
            label={`${view === "results" ? "尚無比賽結果" : "目前沒有已排定的比賽"}${competitions.length === 0 ? "。匯入賽程資料，或執行 npm run demo:seed 載入示範資料。" : ""}`}
          />
        </div>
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
                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-surface-raised text-muted"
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
