import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MatchRow } from "@/features/schedule/match-row";
import { StandingsTable } from "@/features/schedule/standings-table";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { getScheduleService, type ScheduleView } from "@/server/services/esports/schedule-service";
import { getPredictionService } from "@/server/services/predict/prediction-service";

const dayLabel = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
  weekday: "short",
});

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <h1 className="text-3xl font-bold tracking-tight">賽程</h1>
          <p className="mt-6 text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <Schedule searchParams={searchParams} />
    </Suspense>
  );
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
  const groups = service.schedule(view, competitionId);
  const predictions =
    view === "schedule"
      ? getPredictionService().predictMany(groups.flatMap((g) => g.series))
      : new Map();
  const probabilityOf = (id: string) => {
    const p = predictions.get(id);
    return p?.sufficient ? p.team1SeriesProbability : null;
  };
  const ongoing = service.ongoingCompetitionIds();
  const standingsFor =
    competitionId ?? competitions.find((c) => c.id === "worlds")?.id ?? competitions[0]?.id;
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
        <Panel label="賽事" id="events-heading">
          {competitions.length === 0 ? (
            <p className="text-sm text-muted">尚無賽事資料</p>
          ) : (
            <ul className="space-y-1">
              {competitions.map((c) => (
                <li key={c.id}>
                  <Link
                    href={href({ competition: c.id })}
                    className="flex items-center justify-between rounded px-2 py-1.5 text-sm hover:bg-surface-raised"
                  >
                    <span>{c.code}</span>
                    {ongoing.has(c.id) ? (
                      <span className="text-xs text-win">● 進行中</span>
                    ) : (
                      <span className="text-xs text-muted">{c.season}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      }
      right={
        standingsFor && (
          <Panel
            label={`戰績 · ${competitions.find((c) => c.id === standingsFor)?.code ?? ""}`}
            id="standings-heading"
          >
            <StandingsTable rows={service.standings(standingsFor)} />
            <p className="mt-3 text-xs text-muted">依已匯入的系列賽勝敗計算，非官方積分榜。</p>
          </Panel>
        )
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">賽程</h1>
        <div
          role="group"
          aria-label="檢視"
          className="flex rounded-full border border-border p-0.5"
        >
          {(["schedule", "results"] as const).map((v) => (
            <Link
              key={v}
              href={href({ view: v })}
              aria-current={view === v ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm ${
                view === v ? "bg-foreground text-background" : "text-muted hover:text-foreground"
              }`}
            >
              {v === "schedule" ? "賽程" : "結果"}
            </Link>
          ))}
        </div>
      </div>

      <nav aria-label="賽事篩選" className="mt-4 overflow-x-auto">
        <ul className="flex gap-2 whitespace-nowrap">
          {[null, ...competitions.map((c) => c.id)].map((id) => {
            const active = competitionId === id;
            return (
              <li key={id ?? "all"}>
                <Link
                  href={href({ competition: id })}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-9 items-center rounded-full px-4 text-sm ${
                    active
                      ? "bg-foreground text-background"
                      : "border border-border text-muted hover:text-foreground"
                  }`}
                >
                  {id ? competitions.find((c) => c.id === id)!.code : "全部"}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {groups.length === 0 ? (
        <div className="mt-6 rounded-lg border border-border bg-surface p-8 text-center">
          <p className="font-medium">
            {view === "results" ? "尚無比賽結果" : "目前沒有已排定的比賽"}
          </p>
          {competitions.length === 0 && (
            <>
              <p className="mt-2 text-sm text-muted">匯入賽程資料，或先載入示範資料：</p>
              <pre className="mx-auto mt-3 w-fit rounded-md bg-surface-raised px-4 py-2 text-left text-sm">
                npm run demo:seed
              </pre>
            </>
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {groups.map((g) => (
            <section key={g.date} aria-labelledby={`day-${g.date}`}>
              <h2 id={`day-${g.date}`} className="mb-2 text-sm font-semibold">
                {dayLabel.format(new Date(`${g.date}T00:00:00Z`))}
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                {g.series.map((s) => (
                  <li key={s.id}>
                    <MatchRow series={s} team1Probability={probabilityOf(s.id)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageShell>
  );
}
