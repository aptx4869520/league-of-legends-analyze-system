import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import { getScheduleService } from "@/server/services/esports/schedule-service";

export const metadata: Metadata = { title: "BP 看板 · LOL 觀賽分析系統" };

export default function DraftIndexPage() {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">BP 看板</h1>
      <p className="mt-2 text-sm text-muted">
        選擇對局開啟 BP 看板。尚未開始的系列賽請先在系列賽頁「開始第 N 局」。
      </p>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <GameList />
      </Suspense>
    </PageShell>
  );
}

async function GameList() {
  await connection();
  const service = getScheduleService();
  const upcoming = service.schedule("schedule", null).flatMap((g) => g.series);
  const rows = upcoming.map((s) => ({ s, detail: service.seriesDetail(s.id)! }));
  if (rows.length === 0)
    return <p className="mt-6 text-sm text-muted">目前沒有進行中或即將開始的系列賽。</p>;
  return (
    <ul className="mt-6 divide-y divide-border rounded-lg border border-border bg-surface">
      {rows.map(({ s, detail }) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span className="w-28 tabular-nums text-muted">{formatDateTime(s.scheduledAt)}</span>
          <span className="min-w-0 flex-1 font-medium">
            {s.team1?.code ?? "待定"} vs {s.team2?.code ?? "待定"}
            <span className="ml-2 text-xs text-muted">
              {s.competition.code} · BO{s.bestOf}
            </span>
          </span>
          {detail.games.length === 0 ? (
            <Link href={`/series/${s.id}`} className="text-xs text-muted hover:text-foreground">
              系列賽頁 →
            </Link>
          ) : (
            detail.games.map((g) => (
              <Link
                key={g.id}
                href={`/series/${s.id}/games/${g.ordinal}/draft`}
                className="rounded-full border border-border px-3 py-1 text-xs hover:border-muted"
              >
                第 {g.ordinal} 局 BP
              </Link>
            ))
          )}
        </li>
      ))}
    </ul>
  );
}
