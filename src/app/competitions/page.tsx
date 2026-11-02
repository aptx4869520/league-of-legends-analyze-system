import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import { getCompetitionService } from "@/server/services/esports/competition-service";

export default function CompetitionsPage() {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">賽事</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <CompetitionList />
      </Suspense>
    </PageShell>
  );
}

async function CompetitionList() {
  await connection();
  const list = getCompetitionService().list();
  if (list.length === 0) {
    return (
      <div className="mt-6 rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
        尚無賽事資料。匯入賽程或執行 <code>npm run demo:seed</code> 載入示範資料。
      </div>
    );
  }
  return (
    <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((c) => (
        <li key={c.competition.id}>
          <Link
            href={`/competitions/${c.competition.id}`}
            className="flex h-full flex-col gap-2 rounded-lg border border-border bg-surface p-5 hover:border-muted"
          >
            <span className="flex items-center justify-between">
              <span className="text-2xl font-bold">{c.competition.code}</span>
              {c.ongoing ? (
                <span className="text-xs text-win">● 進行中</span>
              ) : (
                <span className="text-xs text-muted">已結束</span>
              )}
            </span>
            <span className="text-sm text-muted">{c.competition.name}</span>
            <span className="mt-auto text-xs text-muted tabular-nums">
              {c.seriesCount} 場系列賽
              {c.firstAt && ` · ${formatDateTime(c.firstAt)} – ${formatDateTime(c.lastAt)}`}
              {c.years.length > 0 && ` · ${c.years.join("、")}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
